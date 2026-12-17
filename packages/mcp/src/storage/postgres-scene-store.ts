import { createHash } from 'node:crypto'
import type { Sql } from 'postgres'
import {
  ensurePascalPostgresSchema,
  getPostgresClient,
  resolvePostgresUrl,
} from './postgres-client'
import {
  assertValidName,
  DEFAULT_LIST_LIMIT,
  editorUrlForScene,
  hashGraphJson,
  type ProjectPlaceholder,
  parseGraph,
  placeholderToProjectStatus,
  resolveMaxSceneBytes,
  rowToMeta,
  rowToProjectStatus,
  rowToSceneEvent,
  type SceneEventRow,
  type SceneRow,
  type SceneSummaryRow,
  serializeGraph,
} from './scene-store-shared'
import { generateSlug, isValidSlug, sanitizeSlug } from './slug'
import {
  type ProjectCreateOptions,
  type ProjectStatus,
  type SceneDeleteResult,
  type SceneEvent,
  type SceneEventAppendOptions,
  type SceneEventListOptions,
  SceneInvalidError,
  type SceneListOptions,
  type SceneMeta,
  type SceneMutateOptions,
  SceneNotFoundError,
  type SceneSaveOptions,
  type SceneStore,
  SceneTooLargeError,
  SceneVersionConflictError,
  type SceneVersionStamp,
  type SceneWithGraph,
} from './types'

export interface PostgresSceneStoreOptions {
  env?: NodeJS.ProcessEnv
  maxSceneBytes?: number
  sql?: Sql
}

export class PostgresSceneStore implements SceneStore {
  readonly backend = 'supabase' as const

  private readonly env: NodeJS.ProcessEnv
  private readonly maxSceneBytes: number
  private readonly providedSql?: Sql
  private readonly projectPlaceholders = new Map<string, ProjectPlaceholder>()

  constructor(opts: PostgresSceneStoreOptions = {}) {
    this.env = opts.env ?? process.env
    this.maxSceneBytes = resolveMaxSceneBytes(this.env, opts.maxSceneBytes)
    this.providedSql = opts.sql
  }

  async createProject(opts: ProjectCreateOptions): Promise<ProjectStatus> {
    const sql = await this.database()
    assertValidName(opts.name)
    const id = opts.id ? sanitizeSlug(opts.id) : await this.generateUniqueId(sql)
    if (!isValidSlug(id)) {
      throw new SceneInvalidError(`Invalid project id after sanitization: "${id}"`)
    }
    if (await this.getRow(sql, id)) {
      throw new SceneInvalidError(`Project with id "${id}" already exists`)
    }
    const now = new Date().toISOString()
    const project: ProjectPlaceholder = {
      id,
      name: opts.name,
      ownerId: opts.ownerId ?? null,
      thumbnailUrl: null,
      createdAt: now,
      updatedAt: now,
    }
    this.projectPlaceholders.set(id, project)
    return placeholderToProjectStatus(project)
  }

  async getProjectStatus(id: string): Promise<ProjectStatus | null> {
    const sql = await this.database()
    const safeId = sanitizeSlug(id)
    const row = await this.getRow(sql, safeId)
    if (row) return rowToProjectStatus(row)
    const placeholder = this.projectPlaceholders.get(safeId)
    return placeholder ? placeholderToProjectStatus(placeholder) : null
  }

  async save(opts: SceneSaveOptions): Promise<SceneMeta> {
    const sql = await this.database()
    assertValidName(opts.name)
    if (!opts.graph || typeof opts.graph !== 'object') {
      throw new SceneInvalidError('graph is required')
    }

    const providedId = opts.id
    const id = providedId ? sanitizeSlug(providedId) : await this.generateUniqueId(sql)
    if (!isValidSlug(id)) {
      throw new SceneInvalidError(`Invalid scene id after sanitization: "${id}"`)
    }

    const graphJson = serializeGraph(opts.graph)
    const sizeBytes = Buffer.byteLength(graphJson, 'utf8')
    if (sizeBytes > this.maxSceneBytes) {
      throw new SceneTooLargeError(
        `Scene "${id}" is ${sizeBytes} bytes, exceeds cap of ${this.maxSceneBytes} bytes`,
      )
    }

    return sql.begin(async (tx) => {
      const q = tx as unknown as Sql
      const rows = await q<SceneRow[]>`
        SELECT id, name, project_id, owner_id, thumbnail_url, version,
               created_at, updated_at, size_bytes, node_count, graph_json
          FROM pascal_scenes
         WHERE id = ${id}
         FOR UPDATE
      `
      const existing = rows[0] ?? null
      const placeholder = this.projectPlaceholders.get(id)

      if (existing && providedId !== undefined && opts.expectedVersion === undefined) {
        throw new SceneInvalidError(
          `Scene with id "${id}" already exists. Pass a different id or provide expectedVersion to overwrite.`,
        )
      }

      if (opts.expectedVersion !== undefined) {
        const currentVersion = existing ? Number(existing.version) : 0
        if (currentVersion !== opts.expectedVersion) {
          throw new SceneVersionConflictError(
            `Scene "${id}" version mismatch: expected ${opts.expectedVersion}, got ${currentVersion}`,
          )
        }
      }

      const now = new Date().toISOString()
      const version = (existing ? Number(existing.version) : 0) + 1
      const createdAt = existing?.created_at ?? placeholder?.createdAt ?? now
      const nodeCount = Object.keys(opts.graph.nodes ?? {}).length
      const projectId = opts.projectId ?? existing?.project_id ?? (placeholder ? id : null)
      const ownerId = opts.ownerId ?? existing?.owner_id ?? placeholder?.ownerId ?? null
      const thumbnailUrl =
        opts.thumbnailUrl ?? existing?.thumbnail_url ?? placeholder?.thumbnailUrl ?? null

      if (existing) {
        await q`
          UPDATE pascal_scenes
             SET name = ${opts.name},
                 project_id = ${projectId},
                 owner_id = ${ownerId},
                 thumbnail_url = ${thumbnailUrl},
                 version = ${version},
                 updated_at = ${now},
                 size_bytes = ${sizeBytes},
                 node_count = ${nodeCount},
                 graph_json = ${graphJson}
           WHERE id = ${id}
        `
      } else {
        await q`
          INSERT INTO pascal_scenes (
            id, name, project_id, owner_id, thumbnail_url, version,
            created_at, updated_at, size_bytes, node_count, graph_json
          ) VALUES (
            ${id}, ${opts.name}, ${projectId}, ${ownerId}, ${thumbnailUrl}, ${version},
            ${createdAt}, ${now}, ${sizeBytes}, ${nodeCount}, ${graphJson}
          )
        `
      }

      await q`
        INSERT INTO pascal_scene_revisions (
          scene_id, version, graph_json, author_kind, author_id, created_at
        ) VALUES (${id}, ${version}, ${graphJson}, 'mcp', ${ownerId}, ${now})
      `

      this.projectPlaceholders.delete(id)

      return {
        id,
        name: opts.name,
        projectId,
        ownerId,
        thumbnailUrl,
        version,
        createdAt,
        updatedAt: now,
        sizeBytes,
        nodeCount,
        editorUrl: editorUrlForScene(id),
        url: editorUrlForScene(id),
        published: true,
        graphHash: hashGraphJson(graphJson),
      }
    })
  }

  async load(id: string): Promise<SceneWithGraph | null> {
    const sql = await this.database()
    const row = await this.getRow(sql, sanitizeSlug(id))
    if (!row) return null
    return {
      ...rowToMeta(row),
      graph: parseGraph(row.graph_json, row.id),
    }
  }

  async getSceneVersion(id: string): Promise<SceneVersionStamp | null> {
    const sql = await this.database()
    const rows = await sql<Array<{ version: number; updated_at: string }>>`
      SELECT version, updated_at FROM pascal_scenes WHERE id = ${sanitizeSlug(id)}
    `
    const row = rows[0]
    return row ? { version: Number(row.version), updatedAt: row.updated_at } : null
  }

  async list(opts: SceneListOptions = {}): Promise<SceneMeta[]> {
    const sql = await this.database()
    const requestedLimit = opts.limit ?? DEFAULT_LIST_LIMIT
    const limit = Number.isInteger(requestedLimit) && requestedLimit >= 0 ? requestedLimit : 0
    const withHash = opts.includeGraphHash !== false

    let rows: SceneSummaryRow[]
    if (withHash) {
      if (opts.projectId !== undefined && opts.ownerId !== undefined) {
        rows = await sql<SceneRow[]>`
          SELECT id, name, project_id, owner_id, thumbnail_url, version,
                 created_at, updated_at, size_bytes, node_count, graph_json
            FROM pascal_scenes
           WHERE project_id = ${opts.projectId} AND owner_id = ${opts.ownerId}
           ORDER BY updated_at DESC, id ASC
           LIMIT ${limit}
        `
      } else if (opts.projectId !== undefined) {
        rows = await sql<SceneRow[]>`
          SELECT id, name, project_id, owner_id, thumbnail_url, version,
                 created_at, updated_at, size_bytes, node_count, graph_json
            FROM pascal_scenes
           WHERE project_id = ${opts.projectId}
           ORDER BY updated_at DESC, id ASC
           LIMIT ${limit}
        `
      } else if (opts.ownerId !== undefined) {
        rows = await sql<SceneRow[]>`
          SELECT id, name, project_id, owner_id, thumbnail_url, version,
                 created_at, updated_at, size_bytes, node_count, graph_json
            FROM pascal_scenes
           WHERE owner_id = ${opts.ownerId}
           ORDER BY updated_at DESC, id ASC
           LIMIT ${limit}
        `
      } else {
        rows = await sql<SceneRow[]>`
          SELECT id, name, project_id, owner_id, thumbnail_url, version,
                 created_at, updated_at, size_bytes, node_count, graph_json
            FROM pascal_scenes
           ORDER BY updated_at DESC, id ASC
           LIMIT ${limit}
        `
      }
    } else if (opts.projectId !== undefined && opts.ownerId !== undefined) {
      rows = await sql<SceneSummaryRow[]>`
        SELECT id, name, project_id, owner_id, thumbnail_url, version,
               created_at, updated_at, size_bytes, node_count
          FROM pascal_scenes
         WHERE project_id = ${opts.projectId} AND owner_id = ${opts.ownerId}
         ORDER BY updated_at DESC, id ASC
         LIMIT ${limit}
      `
    } else if (opts.projectId !== undefined) {
      rows = await sql<SceneSummaryRow[]>`
        SELECT id, name, project_id, owner_id, thumbnail_url, version,
               created_at, updated_at, size_bytes, node_count
          FROM pascal_scenes
         WHERE project_id = ${opts.projectId}
         ORDER BY updated_at DESC, id ASC
         LIMIT ${limit}
      `
    } else if (opts.ownerId !== undefined) {
      rows = await sql<SceneSummaryRow[]>`
        SELECT id, name, project_id, owner_id, thumbnail_url, version,
               created_at, updated_at, size_bytes, node_count
          FROM pascal_scenes
         WHERE owner_id = ${opts.ownerId}
         ORDER BY updated_at DESC, id ASC
         LIMIT ${limit}
      `
    } else {
      rows = await sql<SceneSummaryRow[]>`
        SELECT id, name, project_id, owner_id, thumbnail_url, version,
               created_at, updated_at, size_bytes, node_count
          FROM pascal_scenes
         ORDER BY updated_at DESC, id ASC
         LIMIT ${limit}
      `
    }
    return rows.map((row) => rowToMeta(row))
  }

  async delete(id: string, opts: SceneMutateOptions = {}): Promise<SceneDeleteResult> {
    const sql = await this.database()
    const safeId = sanitizeSlug(id)
    return sql.begin(async (tx) => {
      const q = tx as unknown as Sql
      const rows = await q<Array<{ version: number }>>`
        SELECT version FROM pascal_scenes WHERE id = ${safeId} FOR UPDATE
      `
      const existing = rows[0]
      if (!existing) return { deleted: false, hidden: false }
      const currentVersion = Number(existing.version)
      if (opts.expectedVersion !== undefined && currentVersion !== opts.expectedVersion) {
        throw new SceneVersionConflictError(
          `Scene "${safeId}" version mismatch: expected ${opts.expectedVersion}, got ${currentVersion}`,
        )
      }
      await q`DELETE FROM pascal_scenes WHERE id = ${safeId}`
      return { deleted: true, hidden: false }
    })
  }

  async rename(id: string, newName: string, opts: SceneMutateOptions = {}): Promise<SceneMeta> {
    const sql = await this.database()
    assertValidName(newName)
    const safeId = sanitizeSlug(id)
    return sql.begin(async (tx) => {
      const q = tx as unknown as Sql
      const rows = await q<SceneRow[]>`
        SELECT id, name, project_id, owner_id, thumbnail_url, version,
               created_at, updated_at, size_bytes, node_count, graph_json
          FROM pascal_scenes
         WHERE id = ${safeId}
         FOR UPDATE
      `
      const existing = rows[0]
      if (!existing) {
        throw new SceneNotFoundError(`Scene "${safeId}" not found`)
      }
      const currentVersion = Number(existing.version)
      if (opts.expectedVersion !== undefined && currentVersion !== opts.expectedVersion) {
        throw new SceneVersionConflictError(
          `Scene "${safeId}" version mismatch: expected ${opts.expectedVersion}, got ${currentVersion}`,
        )
      }

      const now = new Date().toISOString()
      const nextVersion = currentVersion + 1
      await q`
        UPDATE pascal_scenes
           SET name = ${newName}, version = ${nextVersion}, updated_at = ${now}
         WHERE id = ${safeId}
      `
      await q`
        INSERT INTO pascal_scene_revisions (
          scene_id, version, graph_json, author_kind, author_id, created_at
        ) VALUES (${safeId}, ${nextVersion}, ${existing.graph_json}, 'mcp', ${existing.owner_id}, ${now})
      `
      return {
        ...rowToMeta(existing),
        name: newName,
        version: nextVersion,
        updatedAt: now,
      }
    })
  }

  async appendSceneEvent(opts: SceneEventAppendOptions): Promise<SceneEvent> {
    const sql = await this.database()
    const safeId = sanitizeSlug(opts.sceneId)
    const graphJson = serializeGraph(opts.graph)
    const now = new Date().toISOString()
    return sql.begin(async (tx) => {
      const q = tx as unknown as Sql
      const rows = await q<Array<{ id: string }>>`
        SELECT id FROM pascal_scenes WHERE id = ${safeId} FOR UPDATE
      `
      if (!rows[0]) {
        throw new SceneNotFoundError(`Scene "${safeId}" not found`)
      }
      const inserted = await q<Array<{ event_id: string | number }>>`
        INSERT INTO pascal_scene_events (
          scene_id, version, kind, created_at, graph_json
        ) VALUES (${safeId}, ${opts.version}, ${opts.kind}, ${now}, ${graphJson})
        RETURNING event_id
      `
      return {
        eventId: Number(inserted[0]?.event_id ?? 0),
        sceneId: safeId,
        version: opts.version,
        kind: opts.kind,
        createdAt: now,
        graph: opts.graph,
      }
    })
  }

  async listSceneEvents(sceneId: string, opts: SceneEventListOptions = {}): Promise<SceneEvent[]> {
    const sql = await this.database()
    const afterEventId = Math.max(0, opts.afterEventId ?? 0)
    const requestedLimit = opts.limit ?? 100
    const limit = Number.isInteger(requestedLimit) && requestedLimit > 0 ? requestedLimit : 100
    const rows = await sql<SceneEventRow[]>`
      SELECT event_id, scene_id, version, kind, created_at, graph_json
        FROM pascal_scene_events
       WHERE scene_id = ${sanitizeSlug(sceneId)}
         AND event_id > ${afterEventId}
       ORDER BY event_id ASC
       LIMIT ${limit}
    `
    return rows.map((row) => rowToSceneEvent(row))
  }

  private async database(): Promise<Sql> {
    if (this.providedSql) {
      await ensurePascalPostgresSchema(this.providedSql, 'custom')
      return this.providedSql
    }
    const url = resolvePostgresUrl(this.env) ?? 'default'
    const sql = getPostgresClient(this.env)
    await ensurePascalPostgresSchema(sql, url)
    return sql
  }

  private async getRow(sql: Sql, id: string): Promise<SceneRow | null> {
    const rows = await sql<SceneRow[]>`
      SELECT id, name, project_id, owner_id, thumbnail_url, version,
             created_at, updated_at, size_bytes, node_count, graph_json
        FROM pascal_scenes
       WHERE id = ${id}
    `
    return rows[0] ?? null
  }

  private async generateUniqueId(sql: Sql): Promise<string> {
    for (let attempt = 0; attempt < 20; attempt++) {
      const id = generateSlug()
      if (!(await this.getRow(sql, id))) return id
    }
    throw new SceneInvalidError('Failed to generate a unique scene id')
  }
}

export class PostgresArtifactStore {
  private readonly env: NodeJS.ProcessEnv
  private readonly providedSql?: Sql

  constructor(opts: { env?: NodeJS.ProcessEnv; sql?: Sql } = {}) {
    this.env = opts.env ?? process.env
    this.providedSql = opts.sql
  }

  async put(sha256: string, bytes: ArrayBuffer | Uint8Array): Promise<void> {
    if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error('Invalid artifact hash')
    const data = bytes instanceof Uint8Array ? Buffer.from(bytes) : Buffer.from(bytes)
    if (createHash('sha256').update(data).digest('hex') !== sha256) {
      throw new Error('Artifact hash mismatch')
    }
    const sql = await this.database()
    await sql`
      INSERT INTO pascal_artifacts (sha256, content)
      VALUES (${sha256}, ${data})
      ON CONFLICT (sha256) DO NOTHING
    `
  }

  async read(sha256: string): Promise<Uint8Array | null> {
    if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error('Invalid artifact hash')
    const sql = await this.database()
    const rows = await sql<Array<{ content: Uint8Array | Buffer }>>`
      SELECT content FROM pascal_artifacts WHERE sha256 = ${sha256}
    `
    const content = rows[0]?.content
    return content ? new Uint8Array(content) : null
  }

  private async database(): Promise<Sql> {
    if (this.providedSql) {
      await ensurePascalPostgresSchema(this.providedSql, 'custom')
      return this.providedSql
    }
    const sql = getPostgresClient(this.env)
    await ensurePascalPostgresSchema(sql, resolvePostgresUrl(this.env) ?? 'default')
    return sql
  }
}
