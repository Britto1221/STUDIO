/**
 * Local, test-only stand-in for the parts of Supabase that Studio uses (Auth password
 * sign-in, PostgREST, RPC, Storage). It runs the REAL migrations on PGlite and executes every
 * data request as the `authenticated` role with the caller's id, so the real RLS policies,
 * composite foreign keys and triggers decide what each user can see. Never imported by src/.
 *
 *   node tests/mock-supabase/server.mjs            # port 54329
 *   NEXT_PUBLIC_SUPABASE_URL=http://localhost:54329 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=mock-publishable-key-for-local-tests npm run dev
 */
import { createServer } from "node:http";
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SECRET = randomBytes(32);
export const TEST_USERS = [
  { email: process.env.E2E_EMAIL ?? "studio@example.test", password: process.env.E2E_PASSWORD ?? "studio-k-test-pass", name: "Zuhaira" },
  { email: "other@example.test", password: "other-user-test-pass", name: "Other" },
];

const STUBS = `
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email text unique, raw_user_meta_data jsonb default '{}'::jsonb, password_hash text, created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, metadata jsonb, owner uuid,
  created_at timestamptz default now(), updated_at timestamptz default now(), unique (bucket_id, name));
alter table storage.objects enable row level security;
create table storage.blobs (bucket_id text, name text, data bytea, primary key (bucket_id, name));
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
`;
const GRANTS = `
grant usage on schema public, auth, storage to authenticated, anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
grant execute on all functions in schema auth, public to authenticated;
`;

// ---------------------------------------------------------------- helpers
const b64u = (buf) => Buffer.from(buf).toString("base64url");
function signJwt(payload) {
  const head = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64u(JSON.stringify(payload));
  return `${head}.${body}.${b64u(createHmac("sha256", SECRET).update(`${head}.${body}`).digest())}`;
}
function verifyJwt(token) {
  const [h, p, s] = String(token ?? "").split(".");
  if (!h || !p || !s) return null;
  const expected = createHmac("sha256", SECRET).update(`${h}.${p}`).digest();
  const given = Buffer.from(s, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const claims = JSON.parse(Buffer.from(p, "base64url").toString());
  return claims.exp * 1000 > Date.now() ? claims : null;
}
const hashPassword = (pw, salt = randomBytes(16).toString("hex")) => `${salt}:${scryptSync(pw, salt, 32).toString("hex")}`;
function checkPassword(pw, stored) {
  const [salt, hash] = String(stored ?? "").split(":");
  if (!salt || !hash) return false;
  return timingSafeEqual(Buffer.from(hash, "hex"), scryptSync(pw, salt, 32));
}
const ident = (name) => {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) throw httpError(400, "PGRST100", `invalid identifier ${name}`);
  return `"${name}"`;
};
function httpError(status, code, message) {
  return Object.assign(new Error(message), { status, body: { code, message, details: null, hint: null } });
}

// Split on commas that are not inside parentheses or double quotes.
function splitTop(text) {
  const out = []; let depth = 0, quoted = false, cur = "";
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === "(") depth++;
    if (!quoted && ch === ")") depth--;
    if (!quoted && depth === 0 && ch === ",") { out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}
const unquote = (v) => (v.startsWith('"') && v.endsWith('"') ? v.slice(1, -1) : v);

// ---------------------------------------------------------------- server
/** @param {{ port?: number, host?: string, log?: boolean, dataDir?: string }} [options] */
export async function startMockSupabase({ port = Number(process.env.MOCK_SUPABASE_PORT ?? 54329), host, log = true, dataDir } = {}) {
  const db = new PGlite(dataDir);
  try {
    const { rows: [state] } = await db.query("select to_regclass('auth.users') as users");
    if (!state.users) await db.transaction(async (tx) => {
      await tx.exec(STUBS);
      const dir = join(ROOT, "supabase", "migrations");
      for (const f of readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) await tx.exec(readFileSync(join(dir, f), "utf8"));
      await tx.exec(GRANTS);
      for (const u of TEST_USERS) {
        await tx.query("insert into auth.users (id, email, raw_user_meta_data, password_hash) values ($1, $2, $3, $4)",
          [randomUUID(), u.email, JSON.stringify({ display_name: u.name }), hashPassword(u.password)]);
      }
    });
  } catch (error) {
    await db.close();
    throw error;
  }

  // PGlite has one connection: serialise every unit of work.
  let chain = Promise.resolve();
  const exclusive = (fn) => { const run = chain.then(fn, fn); chain = run.catch(() => {}); return run; };
  async function asUser(uid, fn) {
    return exclusive(async () => {
      await db.exec("begin");
      try {
        await db.query("select set_config('request.jwt.claim.sub', $1, true)", [uid ?? ""]);
        await db.exec(uid ? "set local role authenticated" : "set local role anon");
        const result = await fn();
        await db.exec("commit");
        return result;
      } catch (e) {
        try { await db.exec("rollback"); } catch {}
        throw e;
      }
    });
  }
  const admin = (sql, params) => exclusive(() => db.query(sql, params));

  const columnCache = new Map();
  async function columns(table) {
    if (!columnCache.has(table)) {
      const r = await admin(`select a.attname as name, format_type(a.atttypid, a.atttypmod) as type
        from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = $1 and a.attnum > 0 and not a.attisdropped`, [table]);
      if (!r.rows.length) throw httpError(404, "PGRST205", `relation ${table} not found`);
      columnCache.set(table, new Map(r.rows.map((x) => [x.name, x.type])));
    }
    return columnCache.get(table);
  }
  async function primaryKey(table) {
    const r = await admin(`select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
      where i.indrelid = ('public.' || quote_ident($1))::regclass and i.indisprimary`, [table]);
    return r.rows.map((x) => x.attname);
  }

  function toParam(value, type) {
    if (value === null || value === undefined) return null;
    if (type === "jsonb" || type === "json") return JSON.stringify(value);
    if (Array.isArray(value)) return `{${value.map((v) => `"${String(v).replaceAll('"', '\\"')}"`).join(",")}}`;
    return typeof value === "object" ? JSON.stringify(value) : value;
  }

  // Builds a WHERE clause from PostgREST filter params.
  function whereClause(params, cols, values) {
    const parts = [];
    const cond = (col, expr) => {
      if (!cols.has(col)) throw httpError(400, "42703", `column ${col} does not exist`);
      const type = cols.get(col);
      let negate = false;
      let [op, ...rest] = expr.split(".");
      if (op === "not") { negate = true; [op, ...rest] = rest; }
      const raw = rest.join(".");
      const c = ident(col);
      const p = (v, t = type) => { values.push(v); return `$${values.length}::${t}`; };
      let sql;
      switch (op) {
        case "eq": sql = `${c} = ${p(raw)}`; break;
        case "neq": sql = `${c} <> ${p(raw)}`; break;
        case "gt": sql = `${c} > ${p(raw)}`; break;
        case "gte": sql = `${c} >= ${p(raw)}`; break;
        case "lt": sql = `${c} < ${p(raw)}`; break;
        case "lte": sql = `${c} <= ${p(raw)}`; break;
        case "like": sql = `${c}::text like ${p(raw.replaceAll("*", "%"), "text")}`; break;
        case "ilike": sql = `${c}::text ilike ${p(raw.replaceAll("*", "%"), "text")}`; break;
        case "is": sql = `${c} is ${{ null: "null", true: "true", false: "false" }[raw] ?? "null"}`; break;
        case "in": {
          const list = splitTop(raw.replace(/^\(|\)$/g, "")).map(unquote);
          sql = `${c} = any(${p(`{${list.map((v) => `"${v}"`).join(",")}}`, `${type}[]`)})`;
          break;
        }
        case "cs": sql = type.startsWith("json") ? `${c} @> ${p(raw)}` : `${c} @> ${p(raw)}`; break;
        case "cd": sql = `${c} <@ ${p(raw)}`; break;
        default: throw httpError(400, "PGRST100", `unsupported operator ${op}`);
      }
      return negate ? `not (${sql})` : sql;
    };
    const logical = (kind, body) => {
      const items = splitTop(body.replace(/^\(|\)$/g, "")).map((item) => {
        const m = /^(or|and|not\.or|not\.and)(\(.*\))$/.exec(item);
        if (m) return logical(m[1], m[2]);
        const [col, ...expr] = item.split(".");
        return cond(col, expr.join("."));
      });
      const joined = `(${items.join(kind.endsWith("or") ? " or " : " and ")})`;
      return kind.startsWith("not.") ? `not ${joined}` : joined;
    };
    for (const [key, value] of params) {
      if (["select", "order", "limit", "offset", "on_conflict", "columns"].includes(key)) continue;
      if (key === "or" || key === "and" || key === "not.or" || key === "not.and") parts.push(logical(key, value));
      else parts.push(cond(key, value));
    }
    return parts.length ? ` where ${parts.join(" and ")}` : "";
  }

  function selectList(params, cols) {
    const raw = params.get("select") ?? "*";
    if (raw.trim() === "*") return "*";
    return splitTop(raw).map((item) => {
      const [alias, col] = item.includes(":") ? item.split(":") : [null, item];
      const name = col.trim();
      if (name === "*") return "*";
      if (!cols.has(name)) throw httpError(400, "42703", `column ${name} does not exist (embedded resources are not supported by the mock)`);
      return alias ? `${ident(name)} as ${ident(alias.trim())}` : ident(name);
    }).join(", ");
  }

  function orderClause(params, cols) {
    const raw = params.get("order");
    if (!raw) return "";
    return ` order by ${raw.split(",").map((part) => {
      const [col, ...mods] = part.split(".");
      if (!cols.has(col)) throw httpError(400, "42703", `column ${col} does not exist`);
      return `${ident(col)} ${mods.includes("desc") ? "desc" : "asc"}${mods.includes("nullsfirst") ? " nulls first" : mods.includes("nullslast") ? " nulls last" : ""}`;
    }).join(", ")}`;
  }

  async function rest(req, url, uid, body) {
    const prefer = req.headers.prefer ?? "";
    const objectAccept = String(req.headers.accept ?? "").includes("vnd.pgrst.object");
    const parts = url.pathname.replace(/^\/rest\/v1\//, "").split("/");
    const params = url.searchParams;

    if (parts[0] === "rpc") {
      const fn = parts[1];
      const args = body ? JSON.parse(body) : {};
      const meta = await admin(`select p.proretset, t.typname, t.typtype, coalesce(p.proargnames, '{}') as names,
          array(select format_type(x, null) from unnest(p.proargtypes) x) as types
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_type t on t.oid = p.prorettype
        where n.nspname = 'public' and p.proname = $1`, [fn]);
      if (!meta.rows.length) throw httpError(404, "PGRST202", `function ${fn} not found`);
      const { names, types, typname } = meta.rows[0];
      const values = [];
      const argSql = Object.entries(args).map(([k, v]) => {
        const i = names.indexOf(k);
        if (i < 0) throw httpError(400, "PGRST202", `unknown argument ${k}`);
        values.push(toParam(v, types[i]));
        return `${ident(k)} => $${values.length}::${types[i]}`;
      }).join(", ");
      const r = await asUser(uid, () => db.query(`select public.${ident(fn)}(${argSql}) as result`, values));
      return { status: 200, json: typname === "void" ? null : r.rows[0]?.result ?? null };
    }

    const table = parts[0];
    const cols = await columns(table);
    const values = [];
    const where = whereClause(params, cols, values);
    const sel = selectList(params, cols);
    const wantsBody = prefer.includes("return=representation");
    const wantsCount = /count=exact/.test(prefer);
    const pick = (rows) => (sel === "*" ? rows : rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => sel.includes(`"${k}"`)))));

    if (req.method === "GET" || req.method === "HEAD") {
      let limit = params.get("limit"), offset = params.get("offset");
      const range = /^(\d+)-(\d+)$/.exec(req.headers.range ?? "");
      if (range) { offset = range[1]; limit = String(Number(range[2]) - Number(range[1]) + 1); }
      const page = `${limit ? ` limit ${Number(limit)}` : ""}${offset ? ` offset ${Number(offset)}` : ""}`;
      const { rows, total } = await asUser(uid, async () => {
        const r = await db.query(`select ${sel} from public.${ident(table)}${where}${orderClause(params, cols)}${page}`, values);
        const t = wantsCount ? (await db.query(`select count(*)::int as n from public.${ident(table)}${where}`, values)).rows[0].n : null;
        return { rows: r.rows, total: t };
      });
      return finish(rows, total, Number(offset ?? 0));
    }

    if (req.method === "POST") {
      const input = JSON.parse(body || "[]");
      const rowsIn = Array.isArray(input) ? input : [input];
      if (!rowsIn.length) return { status: 201, json: [] };
      const keys = [...new Set(rowsIn.flatMap((r) => Object.keys(r)))].filter((k) => cols.has(k));
      const v = [];
      const tuples = rowsIn.map((r) => `(${keys.map((k) => {
        if (!(k in r)) return "default";
        v.push(toParam(r[k], cols.get(k)));
        return `$${v.length}::${cols.get(k)}`;
      }).join(", ")})`).join(", ");
      let conflict = "";
      const resolution = /resolution=(merge|ignore)-duplicates/.exec(prefer)?.[1];
      if (resolution) {
        const target = params.get("on_conflict")?.split(",") ?? await primaryKey(table);
        target.forEach((t) => { if (!cols.has(t)) throw httpError(400, "42703", `column ${t} does not exist`); });
        const updates = keys.filter((k) => !target.includes(k));
        conflict = ` on conflict (${target.map(ident).join(", ")}) ${resolution === "ignore" || !updates.length ? "do nothing" : `do update set ${updates.map((k) => `${ident(k)} = excluded.${ident(k)}`).join(", ")}`}`;
      }
      const rows = await asUser(uid, async () => (await db.query(`insert into public.${ident(table)} (${keys.map(ident).join(", ")}) values ${tuples}${conflict} returning *`, v)).rows);
      return wantsBody ? finish(pick(rows), null, 0, 201) : { status: 201, json: null };
    }

    if (req.method === "PATCH") {
      const patch = JSON.parse(body || "{}");
      const keys = Object.keys(patch).filter((k) => cols.has(k));
      if (!keys.length) throw httpError(400, "PGRST102", "empty update");
      const set = keys.map((k) => { values.push(toParam(patch[k], cols.get(k))); return `${ident(k)} = $${values.length}::${cols.get(k)}`; }).join(", ");
      const rows = await asUser(uid, async () => (await db.query(`update public.${ident(table)} set ${set}${where} returning *`, values)).rows);
      return wantsBody ? finish(pick(rows), null, 0) : { status: 204, json: null };
    }

    if (req.method === "DELETE") {
      const rows = await asUser(uid, async () => (await db.query(`delete from public.${ident(table)}${where} returning *`, values)).rows);
      return wantsBody ? finish(pick(rows), null, 0) : { status: 204, json: null };
    }
    throw httpError(405, "PGRST000", "method not allowed");

    function finish(rows, total, offset, status = 200) {
      const headers = {};
      if (total !== null) headers["Content-Range"] = `${rows.length ? `${offset}-${offset + rows.length - 1}` : "*"}/${total}`;
      if (objectAccept) {
        if (rows.length !== 1) throw httpError(406, "PGRST116", "JSON object requested, multiple (or no) rows returned");
        return { status, json: rows[0], headers };
      }
      return { status, json: req.method === "HEAD" ? null : rows, headers };
    }
  }

  // ---------------------------------------------------------------- auth
  const refreshTokens = new Map();
  async function session(user) {
    const now = Math.floor(Date.now() / 1000);
    const refresh = randomBytes(24).toString("hex");
    refreshTokens.set(refresh, user.id);
    return {
      access_token: signJwt({ sub: user.id, email: user.email, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600, session_id: randomUUID() }),
      token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: refresh, user: userJson(user),
    };
  }
  const userJson = (u) => ({
    id: u.id, aud: "authenticated", role: "authenticated", email: u.email, email_confirmed_at: u.created_at,
    app_metadata: { provider: "email", providers: ["email"] }, user_metadata: u.raw_user_meta_data ?? {}, created_at: u.created_at,
  });
  const authError = (status, code, msg) => ({ status, json: { code: status, error_code: code, msg, error: code, error_description: msg } });

  async function auth(req, url, claims, body) {
    const route = url.pathname.replace(/^\/auth\/v1/, "");
    const input = body ? JSON.parse(body) : {};
    if (route === "/token" && url.searchParams.get("grant_type") === "password") {
      const r = await admin("select * from auth.users where lower(email) = lower($1)", [String(input.email ?? "")]);
      const user = r.rows[0];
      if (!user || !checkPassword(String(input.password ?? ""), user.password_hash)) return authError(400, "invalid_credentials", "Invalid login credentials");
      return { status: 200, json: await session(user) };
    }
    if (route === "/token" && url.searchParams.get("grant_type") === "refresh_token") {
      const uid = refreshTokens.get(input.refresh_token);
      if (!uid) return authError(400, "refresh_token_not_found", "Invalid Refresh Token");
      refreshTokens.delete(input.refresh_token);
      const r = await admin("select * from auth.users where id = $1", [uid]);
      return { status: 200, json: await session(r.rows[0]) };
    }
    if (route === "/signup") return authError(422, "signup_disabled", "Signups not allowed for this instance");
    if (route === "/recover") return { status: 200, json: {} };
    if (route === "/logout") return { status: 204, json: null };
    if (route === "/user") {
      if (!claims) return authError(401, "bad_jwt", "invalid JWT");
      if (req.method === "PUT" && input.password) {
        if (String(input.password).length < 10) return authError(422, "weak_password", "Password should be at least 10 characters.");
        await admin("update auth.users set password_hash = $1 where id = $2", [hashPassword(input.password), claims.sub]);
      }
      const r = await admin("select * from auth.users where id = $1", [claims.sub]);
      return r.rows[0] ? { status: 200, json: userJson(r.rows[0]) } : authError(404, "user_not_found", "User not found");
    }
    if (route === "/settings") return { status: 200, json: { disable_signup: true, external: { email: true } } };
    return authError(404, "not_found", "Not found");
  }

  // ---------------------------------------------------------------- storage
  const signToken = (path, exp) => b64u(createHmac("sha256", SECRET).update(`${path}|${exp}`).digest()) + `.${exp}`;
  async function storage(req, url, uid, raw) {
    const route = decodeURIComponent(url.pathname.replace(/^\/storage\/v1/, ""));
    let m;
    if (req.method === "GET" && (m = /^\/object\/sign\/([^/]+)\/(.+)$/.exec(route))) {
      const [sig, exp] = String(url.searchParams.get("token") ?? "").split(".");
      const full = `${m[1]}/${m[2]}`;
      if (!exp || Number(exp) < Date.now() / 1000 || signToken(full, exp).split(".")[0] !== sig) return { status: 400, json: { statusCode: "400", error: "InvalidJWT", message: "invalid signature" } };
      const object = await blob(m[1], m[2]);
      if (object.status === 200 && url.searchParams.has("download")) {
        const filename = url.searchParams.get("download") || full.split("/").at(-1);
        const encoded = encodeURIComponent(filename).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16)}`);
        object.headers["Content-Disposition"] = `attachment; filename*=UTF-8''${encoded}`;
      }
      return object;
    }
    if (!uid) return { status: 400, json: { statusCode: "403", error: "Unauthorized", message: "missing auth" } };
    const visible = (bucket, name) => asUser(uid, async () => (await db.query("select * from storage.objects where bucket_id = $1 and name = $2", [bucket, name])).rows[0]);

    if (req.method === "POST" && (m = /^\/object\/sign\/([^/]+)$/.exec(route))) {
      const input = JSON.parse(raw.toString() || "{}");
      const out = [];
      for (const path of input.paths ?? []) {
        const ok = await visible(m[1], path);
        const exp = Math.floor(Date.now() / 1000) + Number(input.expiresIn ?? 60);
        out.push(ok ? { path, error: null, signedURL: `/object/sign/${m[1]}/${encodeURI(path)}?token=${signToken(`${m[1]}/${path}`, exp)}` } : { path, error: "Either the object does not exist or you do not have access to it", signedURL: null });
      }
      return { status: 200, json: out };
    }
    if (req.method === "POST" && (m = /^\/object\/sign\/([^/]+)\/(.+)$/.exec(route))) {
      const input = JSON.parse(raw.toString() || "{}");
      if (!(await visible(m[1], m[2]))) return { status: 400, json: { statusCode: "404", error: "not_found", message: "Object not found" } };
      const exp = Math.floor(Date.now() / 1000) + Number(input.expiresIn ?? 60);
      return { status: 200, json: { signedURL: `/object/sign/${m[1]}/${encodeURI(m[2])}?token=${signToken(`${m[1]}/${m[2]}`, exp)}` } };
    }
    if (req.method === "GET" && (m = /^\/object\/info\/(?:authenticated\/)?([^/]+)\/(.+)$/.exec(route))) {
      const o = await visible(m[1], m[2]);
      if (!o) return { status: 400, json: { statusCode: "404", error: "not_found", message: "Object not found" } };
      return { status: 200, json: { id: o.id, name: o.name, size: o.metadata.size, content_type: o.metadata.mimetype, metadata: o.metadata, created_at: o.created_at, last_modified: o.updated_at } };
    }
    if (req.method === "POST" && (m = /^\/object\/list\/([^/]+)$/.exec(route))) {
      const input = JSON.parse(raw.toString() || "{}");
      const prefix = String(input.prefix ?? "").replace(/\/$/, "");
      const rows = await asUser(uid, async () => (await db.query("select * from storage.objects where bucket_id = $1 and name like $2 order by name", [m[1], prefix ? `${prefix}/%` : "%"])).rows);
      const seen = new Map();
      for (const o of rows) {
        const rest = prefix ? o.name.slice(prefix.length + 1) : o.name;
        const [head, ...tail] = rest.split("/");
        if (tail.length) seen.set(head, { name: head, id: null, metadata: null });
        else seen.set(head, { name: head, id: o.id, metadata: o.metadata, created_at: o.created_at, updated_at: o.updated_at });
      }
      const all = [...seen.values()];
      const off = Number(input.offset ?? 0);
      return { status: 200, json: all.slice(off, off + Number(input.limit ?? 100)) };
    }
    if ((req.method === "POST" || req.method === "PUT") && (m = /^\/object\/([^/]+)\/(.+)$/.exec(route))) {
      const [bucket, name] = [m[1], m[2]];
      let bytes = raw, mime = req.headers["content-type"] ?? "application/octet-stream";
      if (mime.startsWith("multipart/form-data")) {
        const form = await new Request("http://x", { method: "POST", headers: { "content-type": mime }, body: raw }).formData();
        const file = [...form.values()].find((v) => typeof v === "object");
        bytes = Buffer.from(await file.arrayBuffer());
        mime = file.type || "application/octet-stream";
      }
      const b = (await admin("select * from storage.buckets where id = $1", [bucket])).rows[0];
      if (!b) return { status: 400, json: { statusCode: "404", error: "Bucket not found", message: "Bucket not found" } };
      if (b.file_size_limit && bytes.length > Number(b.file_size_limit)) return { status: 413, json: { statusCode: "413", error: "Payload too large", message: "The object exceeded the maximum allowed size" } };
      if (b.allowed_mime_types && !b.allowed_mime_types.includes(mime)) return { status: 400, json: { statusCode: "415", error: "invalid_mime_type", message: `mime type ${mime} is not supported` } };
      try {
        const o = await asUser(uid, async () => (await db.query("insert into storage.objects (bucket_id, name, owner, metadata) values ($1, $2, $3, $4) returning id",
          [bucket, name, uid, JSON.stringify({ size: bytes.length, mimetype: mime })])).rows[0]);
        await admin("insert into storage.blobs (bucket_id, name, data) values ($1, $2, $3)", [bucket, name, new Uint8Array(bytes)]);
        return { status: 200, json: { Id: o.id, Key: `${bucket}/${name}` } };
      } catch (e) {
        if (e.code === "23505") return { status: 400, json: { statusCode: "409", error: "Duplicate", message: "The resource already exists" } };
        return { status: 400, json: { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" } };
      }
    }
    if (req.method === "GET" && (m = /^\/object\/(?:authenticated\/)?([^/]+)\/(.+)$/.exec(route))) {
      if (!(await visible(m[1], m[2]))) return { status: 400, json: { statusCode: "404", error: "not_found", message: "Object not found" } };
      return blob(m[1], m[2]);
    }
    if (req.method === "DELETE" && (m = /^\/object\/([^/]+)$/.exec(route))) {
      const input = JSON.parse(raw.toString() || "{}");
      const removed = await asUser(uid, async () => (await db.query("delete from storage.objects where bucket_id = $1 and name = any($2::text[]) returning name, id", [m[1], input.prefixes ?? []])).rows);
      for (const r of removed) await admin("delete from storage.blobs where bucket_id = $1 and name = $2", [m[1], r.name]);
      return { status: 200, json: removed.map((r) => ({ name: r.name, id: r.id })) };
    }
    return { status: 404, json: { statusCode: "404", error: "not_found", message: "Not found" } };

    async function blob(bucket, name) {
      const r = await admin("select b.data, o.metadata from storage.blobs b join storage.objects o using (bucket_id, name) where bucket_id = $1 and name = $2", [bucket, name]);
      if (!r.rows[0]) return { status: 400, json: { statusCode: "404", error: "not_found", message: "Object not found" } };
      return { status: 200, raw: Buffer.from(r.rows[0].data), headers: { "Content-Type": r.rows[0].metadata.mimetype } };
    }
  }

  const server = createServer(async (req, res) => {
    const origin = req.headers.origin;
    const cors = {
      "Access-Control-Allow-Origin": origin ?? "*", "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,HEAD,OPTIONS",
      "Access-Control-Allow-Headers": "apikey,authorization,content-type,x-client-info,prefer,range,accept,accept-profile,content-profile,x-upsert,cache-control,x-supabase-api-version,x-metadata",
      "Access-Control-Expose-Headers": "Content-Range,X-Supabase-Api-Version",
    };
    if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    const url = new URL(req.url, "http://localhost");
    const bearer = /^Bearer (.+)$/i.exec(req.headers.authorization ?? "")?.[1];
    const claims = verifyJwt(bearer);
    let out;
    try {
      if (url.pathname.startsWith("/auth/v1")) out = await auth(req, url, claims, raw.toString());
      else if (url.pathname.startsWith("/rest/v1")) out = await rest(req, url, claims?.sub ?? null, raw.toString());
      else if (url.pathname.startsWith("/storage/v1")) out = await storage(req, url, claims?.sub ?? null, raw);
      else out = { status: 404, json: { message: "not found" } };
    } catch (e) {
      const pgStatus = { "23505": 409, "42501": 403, "23503": 409, "23514": 400, "22P02": 400, P0001: 400 }[e.code];
      out = e.status ? { status: e.status, json: e.body } : { status: pgStatus ?? 400, json: { code: e.code ?? "PGRST000", message: e.message, details: e.detail ?? null, hint: e.hint ?? null } };
    }
    if (log) console.log(`${req.method} ${url.pathname} ${out.status}`);
    res.writeHead(out.status, { ...cors, ...(out.raw ? {} : { "Content-Type": "application/json" }), ...(out.headers ?? {}) });
    res.end(out.raw ?? (out.json === null || out.json === undefined ? "" : JSON.stringify(out.json)));
  });
  server.keepAliveTimeout = 60_000;
  server.headersTimeout = 65_000;
  server.requestTimeout = 120_000;
  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, host, () => {
        server.off("error", reject);
        resolve();
      });
    });
  } catch (error) {
    await db.close();
    throw error;
  }
  const address = server.address();
  return { url: `http://${host ?? "localhost"}:${address.port}`, close: () => new Promise((r) => server.close(() => db.close().then(r))) };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await startMockSupabase();
  console.log(`Mock Supabase on ${url}. Users: ${TEST_USERS.map((u) => u.email).join(", ")}`);
}
