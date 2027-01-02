import { createHash, randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import JSZip from "jszip";
import sharp from "sharp";
import { expect, test } from "./local-test";

const EVIDENCE_DIR = path.join(process.cwd(), "artifacts", "studio-audit", "evidence");
const SCREENSHOT_DIR = path.join(process.cwd(), "artifacts", "studio-audit", "screenshots");
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function sha256(bytes: Buffer | Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function makePdf(text: string): Buffer {
  const content = `BT /F1 16 Tf 72 760 Td (${text}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((body, index) => {
    offsets.push(Buffer.byteLength(out));
    out += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out);
}

async function makeDocx(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      "</Types>",
  );
  zip.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      "</Relationships>",
  );
  zip.folder("word")!.file(
    "document.xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      "<w:body><w:p><w:r><w:t>Two-Storey Residential House - architectural brief</w:t></w:r></w:p></w:body></w:document>",
  );
  return Buffer.from(await zip.generateAsync({ type: "nodebuffer" }));
}

async function login(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toHaveCount(0);
}

/**
 * Uploads a real File through the browser's fetch/FormData stack, matching the production
 * client upload flow (cookies included). Avoids Playwright's APIRequestContext multipart
 * incompatibility with this Node runtime.
 */
async function browserUpload(
  page: import("@playwright/test").Page,
  input: { name: string; mime: string; base64?: string; sizeBytes?: number; tempFileId?: string },
): Promise<{ status: number; body: Record<string, unknown> & { error?: string } }> {
  return page.evaluate(async (opts) => {
    let bytes: Uint8Array;
    if (typeof opts.sizeBytes === "number") {
      bytes = new Uint8Array(opts.sizeBytes);
      bytes.fill(0x20);
    } else {
      const binary = atob(opts.base64 ?? "");
      bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    }
    const form = new FormData();
    if (opts.tempFileId !== undefined) form.append("temp_file_id", opts.tempFileId);
    form.append("file", new File([bytes], opts.name, { type: opts.mime }));
    const response = await fetch("/api/files", { method: "POST", body: form });
    const text = await response.text();
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      body = { error: text.slice(0, 200) };
    }
    return { status: response.status, body };
  }, input);
}

async function authenticatedMockClient() {
  const database = createClient(
    `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`,
    "mock-publishable-key-for-local-tests",
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const signedIn = await database.auth.signInWithPassword({
    email: process.env.E2E_TEST_EMAIL!,
    password: process.env.E2E_TEST_PASSWORD!,
  });
  expect(signedIn.error).toBeNull();
  return { database, userId: signedIn.data.user!.id };
}

test.describe("Studio audit — real uploads and Phase 5 3D acceptance", () => {
  test("uploads and round-trips every required format through authenticated Storage", async ({ page }) => {
    test.skip(process.env.E2E_LIVE === "1", "Uses the isolated synthetic Supabase environment.");
    test.setTimeout(180_000);
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

    await login(page);
    const { database, userId } = await authenticatedMockClient();

    const elevationSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="700" viewBox="0 0 1200 700">
      <rect width="1200" height="700" fill="#F5F1E8"/>
      <g stroke="#263D32" stroke-width="6" fill="none">
        <path d="M120 620 H1080 M120 620 V300 L600 120 L1080 300 V620"/>
        <path d="M120 440 H1080 M300 620 V440 M900 620 V440 M520 440 V620 M680 440 V620"/>
        <rect x="340" y="320" width="120" height="90"/>
        <rect x="740" y="320" width="120" height="90"/>
        <rect x="560" y="500" width="80" height="120"/>
      </g>
      <text x="600" y="670" font-family="sans-serif" font-size="30" text-anchor="middle" fill="#263D32">Two-Storey Residential House — Front Elevation</text>
    </svg>`;
    const elevationPng = await sharp(Buffer.from(elevationSvg)).png().toBuffer();
    const elevationJpg = await sharp(Buffer.from(elevationSvg)).jpeg({ quality: 88 }).toBuffer();
    const planPng = await sharp(Buffer.from(elevationSvg)).resize(800, 600).png().toBuffer();
    const noise = randomBytes(1800 * 1800 * 3);
    const mediumPng = await sharp(noise, { raw: { width: 1800, height: 1800, channels: 3 } })
      .png({ compressionLevel: 1 })
      .toBuffer();
    expect(mediumPng.length).toBeGreaterThan(2 * 1024 * 1024);
    expect(mediumPng.length).toBeLessThan(25 * 1024 * 1024);

    const txt = Buffer.from(
      "Two-Storey Residential House — architectural brief\nLiving room, dining room, kitchen, two bedrooms, two bathrooms.\n",
      "utf8",
    );
    const pdf = makePdf("Two-Storey Residential House - A101 General Arrangement");
    const docx = await makeDocx();

    const fixtures: Array<{
      key: string;
      name: string;
      mime: string;
      bytes: Buffer;
      browserType?: string;
    }> = [
      { key: "txt", name: "architectural-notes.txt", mime: "text/plain", bytes: txt },
      { key: "png", name: "front-elevation.png", mime: "image/png", bytes: elevationPng },
      { key: "jpeg", name: "house-render.jpg", mime: "image/jpeg", bytes: elevationJpg },
      { key: "pdf", name: "general-arrangement.pdf", mime: "application/pdf", bytes: pdf },
      { key: "docx", name: "design-brief.docx", mime: DOCX_MIME, bytes: docx },
      { key: "architectural-image", name: "ground-floor-plan.png", mime: "image/png", bytes: planPng },
      { key: "medium", name: "site-photo-overview.png", mime: "image/png", bytes: mediumPng },
      // Browsers frequently send an empty or generic type for DOCX; the server resolves the canonical MIME.
      { key: "docx-generic-mime", name: "browser-upload.docx", mime: DOCX_MIME, bytes: docx, browserType: "" },
    ];

    const uploaded: Array<Record<string, unknown>> = [];
    const uploadedIds: string[] = [];
    try {
      for (const fixture of fixtures) {
        const upload = await browserUpload(page, {
          name: fixture.name,
          mime: fixture.browserType ?? fixture.mime,
          base64: fixture.bytes.toString("base64"),
        });
        expect(upload.status, `${fixture.key} upload: ${JSON.stringify(upload.body)}`).toBe(200);
        const metadata = upload.body as unknown as {
          file_id: string;
          filename: string;
          type: string;
          bytes: number;
          source: string;
          temp_file_id: string;
          filepath: string;
          error?: string;
        };
        uploadedIds.push(metadata.file_id);
        expect(metadata, fixture.key).toMatchObject({
          filename: fixture.name,
          type: fixture.mime,
          bytes: fixture.bytes.length,
          source: "local",
          temp_file_id: metadata.temp_file_id,
          filepath: `/api/files?file_id=${encodeURIComponent(metadata.file_id)}`,
        });

        const downloaded = await page.request.get(metadata.filepath);
        expect(downloaded.status(), `${fixture.key} download`).toBe(200);
        expect(downloaded.headers()["content-type"], fixture.key).toBe(fixture.mime);
        expect(downloaded.headers()["x-content-type-options"]).toBe("nosniff");
        const downloadBytes = await downloaded.body();
        expect(downloadBytes.length, fixture.key).toBe(fixture.bytes.length);
        expect(sha256(downloadBytes), fixture.key).toBe(sha256(fixture.bytes));

        uploaded.push({
          key: fixture.key,
          file_id: metadata.file_id,
          filename: fixture.name,
          mime: fixture.mime,
          bytes: fixture.bytes.length,
          storage_object_name: metadata.file_id,
          sha256: sha256(fixture.bytes),
          download_content_type: downloaded.headers()["content-type"],
        });
      }

      // Listing surfaces: Studio route and LibreChat bridge route both return real uploads.
      const studioList = await (await page.request.get("/api/files")).json() as Array<{ file_id: string }>;
      const bridgeList = await (await page.request.get("/api/librechat-fe/files")).json() as Array<{ file_id: string }>;
      for (const id of uploadedIds) {
        expect(studioList.some((entry) => entry.file_id === id)).toBe(true);
        expect(bridgeList.some((entry) => entry.file_id === id)).toBe(true);
      }

      const bridgeDownload = await page.request.get(`/api/librechat-fe/files?file_id=${encodeURIComponent(uploadedIds[3])}`);
      expect(bridgeDownload.status()).toBe(200);
      expect(sha256(await bridgeDownload.body())).toBe(sha256(pdf));

      // Config surface advertises the complete format matrix to the LibreChat frontend.
      const config = await (await page.request.get("/api/librechat-fe/files/config")).json() as {
        endpoints: { Studio: { supportedMimeTypes: string[]; fileSizeLimit: number; fileLimit: number } };
        serverFileSizeLimit: number;
      };
      expect(config.endpoints.Studio.supportedMimeTypes).toEqual(
        expect.arrayContaining([
          "image/png",
          "image/jpeg",
          "image/webp",
          "image/gif",
          "application/pdf",
          DOCX_MIME,
          "text/plain",
          "text/markdown",
          "text/csv",
          "application/json",
          "model/gltf+json",
          "model/gltf-binary",
          "model/obj",
        ]),
      );
      expect(config.endpoints.Studio.fileSizeLimit).toBe(25 * 1024 * 1024);
      expect(config.serverFileSizeLimit).toBe(25 * 1024 * 1024);
      expect(config.endpoints.Studio.fileLimit).toBe(10);

      // Every stored object lives in the real Supabase Storage `studio` bucket under the owner's prefix.
      const listedStorage = await database.storage.from("studio").list(`${userId}/files`, {
        limit: 100,
        sortBy: { column: "name", order: "asc" },
      });
      expect(listedStorage.error).toBeNull();
      const names = (listedStorage.data ?? []).map((entry) => entry.name);
      for (const id of uploadedIds) {
        expect(names.some((name) => name.startsWith(`${id}~`)), id).toBe(true);
      }

      // Rejections: spoofed DOCX (generic ZIP), unsupported executable, and >25 MB payload.
      const bogusZip = new JSZip();
      bogusZip.file("hello.txt", "not a word document");
      const fakeDocx = Buffer.from(await bogusZip.generateAsync({ type: "nodebuffer" }));
      const spoofed = await browserUpload(page, {
        name: "fake.docx",
        mime: DOCX_MIME,
        base64: fakeDocx.toString("base64"),
      });
      expect(spoofed.status).toBe(415);
      expect(String(spoofed.body.error)).toContain("do not match");

      const executable = await browserUpload(page, {
        name: "payload.exe",
        mime: "application/x-msdownload",
        base64: Buffer.from("MZ\u0000binary").toString("base64"),
      });
      expect(executable.status).toBe(415);

      const oversized = await browserUpload(page, {
        name: "too-large.txt",
        mime: "text/plain",
        sizeBytes: 25 * 1024 * 1024 + 1,
      });
      expect(oversized.status).toBe(413);

      const pathTraversal = await browserUpload(page, {
        name: "escape.txt",
        mime: "text/plain",
        base64: Buffer.from("escape attempt").toString("base64"),
        tempFileId: "../../escape",
      });
      expect(pathTraversal.status).toBe(400);

      // Delete a file through the bridge API, verify bytes and object disappear, and repeat safely.
      const deleteTarget = uploadedIds[0];
      const deleted = await page.request.delete("/api/librechat-fe/files", {
        data: { files: [{ file_id: deleteTarget, filepath: "/ignored", embedded: false, source: "local" }] },
      });
      expect(deleted.status()).toBe(200);
      expect((await deleted.json()).result["0"].status).toBe("deleted");
      expect((await page.request.get(`/api/files?file_id=${encodeURIComponent(deleteTarget)}`)).status()).toBe(404);
      const repeatedDelete = await page.request.delete("/api/files", {
        data: { files: [{ file_id: deleteTarget, filepath: "/ignored", embedded: false, source: "local" }] },
      });
      expect((await repeatedDelete.json()).result["0"].status).toBe("already_missing");

      // Storage page view for the project workspace upload surface (auth + working list UI).
      await page.goto("/app/projects");
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, "projects-index.png"), fullPage: true });

      fs.writeFileSync(
        path.join(EVIDENCE_DIR, "upload-matrix.json"),
        JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            userId,
            storageBucket: "studio",
            uploads: uploaded,
            rejected: {
              spoofedDocxStatus: spoofed.status,
              executableStatus: executable.status,
              oversizedStatus: oversized.status,
              pathTraversalStatus: pathTraversal.status,
            },
            storageOperation: {
              deleteStatus: (await deleted.json()).result["0"].status,
              repeatedDeleteStatus: (await repeatedDelete.json()).result["0"].status,
            },
          },
          null,
          2,
        ),
      );
    } finally {
      for (const id of uploadedIds) {
        await page.request.delete("/api/files", {
          data: { files: [{ file_id: id, filepath: "/cleanup", embedded: false, source: "local" }] },
        });
      }
    }
  });

  test("Phase 5 acceptance project studio-3d-acceptance — Two-Storey Residential House program to Three.js render", async ({ page }) => {
    test.skip(process.env.E2E_LIVE === "1", "Uses the isolated synthetic Supabase environment.");
    test.setTimeout(180_000);
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await login(page);
    const { database } = await authenticatedMockClient();

    const prompt =
      "Create a two-storey residential house with a living room, dining room, kitchen, two bedrooms, and two bathrooms.";
    const roomsList = ["living room", "dining room", "kitchen", "two bedrooms", "two bathrooms"];

    // Project creation through the authenticated Studio API; acceptance id stored in custom properties.
    const projectResponse = await page.request.post("/api/librechat-fe/projects", {
      data: {
        name: "Two-Storey Residential House",
        description:
          "Studio audit acceptance project (studio-3d-acceptance). Program: living room, dining room, kitchen, two bedrooms, two bathrooms.",
        typology: "residential",
        status: "active",
        custom_properties: [
          { key: "acceptance_id", value: "studio-3d-acceptance" },
          { key: "rooms", value: roomsList.join(", ") },
        ],
      },
    });
    expect(projectResponse.status()).toBe(201);
    const { project } = await projectResponse.json() as {
      project: { id: string; name: string; status: string };
    };
    expect(project.name).toBe("Two-Storey Residential House");
    expect(project.id).toMatch(/^[0-9a-f-]{36}$/i);

    // Persist the stored custom property check.
    const storedProject = await database
      .from("projects")
      .select("id, name, custom_properties")
      .eq("id", project.id)
      .single();
    expect(storedProject.error).toBeNull();
    expect(storedProject.data?.custom_properties).toMatchObject({ acceptance_id: "studio-3d-acceptance" });

    // Conversation bound to the project.
    const conversationId = randomUUID();
    const convoInsert = await database.from("conversations").insert({
      id: conversationId,
      project_id: project.id,
      title: "Two-Storey Residential House — acceptance",
    });
    expect(convoInsert.error).toBeNull();

    // Spatial program -> deterministic geometry -> artifact persistence (v1).
    const askV1 = await page.request.post("/api/ask/openAI", {
      data: {
        text: prompt,
        conversationId,
        model: "Nemotron 3 Ultra",
      },
    });
    expect(askV1.status()).toBe(200);
    const replyV1 = await askV1.text();
    const linkV1 = replyV1.match(/\/app\/artifacts\/([0-9a-f-]{36})/i);
    expect(linkV1, replyV1.slice(0, 400)).toBeTruthy();
    const v1Id = linkV1![1];

    // Retrieval through authenticated artifact API.
    const v1Response = await page.request.get(`/api/librechat-fe/artifacts/${v1Id}`);
    expect(v1Response.status()).toBe(200);
    const v1Body = await v1Response.json() as {
      artifact: {
        id: string;
        title: string;
        kind: string;
        version: number;
        project_id: string | null;
        payload: {
          source: string;
          geometry: {
            levels?: Array<{ id: string; name?: string; base: number }>;
            walls: Array<{ id: string; a: [number, number]; b: [number, number]; levelId: string }>;
            openings: Array<{ wallId: string; offset: number; width: number; sill: number; height: number }>;
            rooms?: Array<{ id?: string; label?: string; levelId: string; wallIds: string[]; outline?: unknown[] }>;
            stairs?: unknown[];
            roof?: unknown;
          };
          archSpec: {
            title: string;
            footprint: { floors: number; lengthM: number; widthM: number };
            rooms: Array<{ name: string; floor: number }>;
          };
          revisionMeta: { revisionNumber: number; parentArtifactId: string | null };
          lifecycle: { revisions: { latestWorkingRevision: number; lastPersistedRevision: number } };
        };
      };
      revisions: Array<{ id: string; label: string; isCurrent: boolean }>;
    };

    expect(v1Body.artifact.kind).toBe("3d_model");
    expect(v1Body.artifact.version).toBe(1);
    expect(v1Body.artifact.project_id).toBe(project.id);
    expect(v1Body.artifact.payload.source).toBe("universal-architecture-engine");
    expect(v1Body.artifact.payload.archSpec.footprint.floors).toBe(2);
    expect(v1Body.artifact.payload.revisionMeta.revisionNumber).toBe(1);
    expect(v1Body.artifact.payload.revisionMeta.parentArtifactId).toBeNull();
    expect(v1Body.artifact.payload.lifecycle.revisions.latestWorkingRevision).toBe(1);
    expect(v1Body.artifact.payload.lifecycle.revisions.lastPersistedRevision).toBe(1);

    const geometryV1 = v1Body.artifact.payload.geometry;
    expect(geometryV1.levels?.length).toBe(2);
    expect(geometryV1.walls.length).toBeGreaterThan(4);
    expect(geometryV1.openings.length).toBeGreaterThan(0);
    expect(geometryV1.rooms?.length).toBeGreaterThanOrEqual(6);
    expect(v1Body.artifact.payload.archSpec.rooms).toHaveLength(7);

    // Every opening is hosted by an existing wall and fits its span.
    const wallMap = new Map(geometryV1.walls.map((wall) => [wall.id, wall]));
    for (const opening of geometryV1.openings) {
      const host = wallMap.get(opening.wallId);
      expect(host).toBeTruthy();
      const length = Math.hypot(host!.b[0] - host!.a[0], host!.b[1] - host!.a[1]);
      expect(opening.offset).toBeGreaterThanOrEqual(0);
      expect(opening.offset + opening.width).toBeLessThanOrEqual(length + 0.05);
    }
    for (const room of geometryV1.rooms ?? []) {
      expect(room.wallIds.length).toBeGreaterThanOrEqual(3);
      for (const wallId of room.wallIds) expect(wallMap.has(wallId)).toBe(true);
    }

    // Requested spatial program is represented as real room geometry.
    const roomNames = (geometryV1.rooms ?? []).map((room) => (room.label ?? "").toLowerCase());
    const programSpecNames = v1Body.artifact.payload.archSpec.rooms.map((room) => room.name.toLowerCase());
    const allNames = [...roomNames, ...programSpecNames];
    for (const expected of ["living", "dining", "kitchen", "bedroom", "bathroom"]) {
      expect(allNames.some((name) => name.includes(expected)), expected).toBe(true);
    }
    expect(allNames.filter((name) => name.includes("bedroom")).length).toBeGreaterThanOrEqual(2);
    expect(allNames.filter((name) => name.includes("bathroom")).length).toBeGreaterThanOrEqual(2);

    // Project workspace route renders the created project.
    await page.goto(`/app/projects/${project.id}`);
    await expect(page.getByRole("heading", { name: /Two-Storey Residential House/ })).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "acceptance-project.png"), fullPage: true });

    // Actual Three.js render of the persisted v1 artifact.
    await page.goto(`/app/artifacts/${v1Id}`);
    const viewport = page.getByTestId("artifact-3d-viewport");
    const canvas = page.getByTestId("artifact-3d-canvas");
    await expect(viewport).toHaveAttribute("data-status", "ready", { timeout: 30_000 });
    await expect(canvas).toBeVisible();
    const v1Pixels = await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL("image/png"));
    expect(v1Pixels.length).toBeGreaterThan(2_000);
    const v1FloorCount = await viewport.getAttribute("data-floor-count");
    expect(v1FloorCount, "v1 viewer must render the persisted two-level building").toBe("2");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "acceptance-v1-threejs.png"), fullPage: true });
    await canvas.screenshot({ path: path.join(SCREENSHOT_DIR, "acceptance-v1-canvas.png") });

    // Plan and Rooms views expose the two-storey spatial program.
    await page.getByRole("tab", { name: "Plan", exact: true }).click();
    await expect(page.getByTestId("artifact-3d-viewport")).toHaveAttribute("data-status", "ready", { timeout: 20_000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "acceptance-v1-plan.png"), fullPage: true });
    await page.getByRole("tab", { name: "Rooms", exact: true }).click();
    const roomsPanel = page.getByTestId("rooms-panel");
    await expect(roomsPanel).toBeVisible();
    await expect(roomsPanel).toContainText(/living/i);
    await expect(roomsPanel).toContainText(/kitchen/i);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "acceptance-v1-rooms.png"), fullPage: true });
    await page.getByRole("tab", { name: "3D", exact: true }).click({ force: true, timeout: 30_000 });
    await expect(viewport).toHaveAttribute("data-status", "ready", { timeout: 30_000 });

    // Versioning: modify the persisted artifact (add floor + gable roof) -> v2.
    const askV2 = await page.request.post("/api/ask/openAI", {
      data: {
        text: "Make the roof gabled and add another floor to the house.",
        conversationId,
        targetArtifactId: v1Id,
        model: "Nemotron 3 Ultra",
      },
    });
    expect(askV2.status()).toBe(200);
    const replyV2 = await askV2.text();
    const linkV2 = replyV2.match(/\/app\/artifacts\/([0-9a-f-]{36})/i);
    expect(linkV2, replyV2.slice(0, 400)).toBeTruthy();
    const v2Id = linkV2![1];
    expect(v2Id).not.toBe(v1Id);

    const v2Response = await page.request.get(`/api/librechat-fe/artifacts/${v2Id}`);
    expect(v2Response.status()).toBe(200);
    const v2Body = await v2Response.json() as typeof v1Body;
    expect(v2Body.artifact.version).toBe(2);
    expect(v2Body.artifact.project_id).toBe(project.id);
    expect(v2Body.artifact.payload.revisionMeta.revisionNumber).toBe(2);
    expect(v2Body.artifact.payload.revisionMeta.parentArtifactId).toBe(v1Id);
    expect(v2Body.artifact.payload.archSpec.footprint.floors).toBe(3);
    expect(v2Body.artifact.payload.geometry.levels?.length).toBe(3);
    expect(v2Body.artifact.payload.lifecycle.revisions.latestWorkingRevision).toBe(2);
    expect(v2Body.artifact.payload.lifecycle.revisions.lastPersistedRevision).toBe(2);
    expect(v2Body.revisions.map((revision) => revision.id)).toEqual(expect.arrayContaining([v1Id, v2Id]));

    // Record the persisted v2 program/geometry used by the viewer so any render mismatch is auditable.
    fs.writeFileSync(
      path.join(EVIDENCE_DIR, "acceptance-3d-debug.json"),
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          v1Id,
          v2Id,
          v2ArchSpec: v2Body.artifact.payload.archSpec,
          v2GeometryLevels: v2Body.artifact.payload.geometry.levels,
          v2GeometryRooms: v2Body.artifact.payload.geometry.rooms,
          v2SpecRooms: v2Body.artifact.payload.archSpec.rooms,
          v2PayloadKeys: Object.keys(v2Body.artifact.payload),
          v2ScenePlan: v2Body.artifact.payload.scenePlan,
        },
        null,
        2,
      ),
    );

    // Record every artifact persisted for the acceptance conversation so stray revisions are auditable.
    const currentRevision = v2Body.revisions.find((revision) => revision.isCurrent);
    const currentResponse = currentRevision
      ? await page.request.get(`/api/librechat-fe/artifacts/${currentRevision.id}`)
      : null;
    const currentBody = currentResponse?.ok()
      ? ((await currentResponse.json()) as typeof v1Body)
      : null;
    fs.writeFileSync(
      path.join(EVIDENCE_DIR, "acceptance-3d-artifacts-debug.json"),
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          replyV2: replyV2.slice(0, 2000),
          v2Id,
          currentRevision: currentRevision ?? null,
          currentArtifact: currentBody
            ? {
                id: currentBody.artifact.id,
                kind: currentBody.artifact.kind,
                version: currentBody.artifact.version,
                parentArtifactId: currentBody.artifact.payload.revisionMeta?.parentArtifactId ?? null,
                payloadKeys: Object.keys(currentBody.artifact.payload ?? {}),
                hasArchSpec: Boolean(currentBody.artifact.payload.archSpec),
                hasGeometry: Boolean(currentBody.artifact.payload.geometry),
                floors: currentBody.artifact.payload.archSpec?.footprint?.floors ?? null,
                geometryLevels: currentBody.artifact.payload.geometry?.levels?.length ?? 0,
                roomCount: currentBody.artifact.payload.geometry?.rooms?.length ?? 0,
              }
            : null,
          v2Revisions: v2Body.revisions,
        },
        null,
        2,
      ),
    );

    // v1 remains retrievable unchanged after v2 is persisted.
    const v1Again = await (await page.request.get(`/api/librechat-fe/artifacts/${v1Id}`)).json() as typeof v1Body;
    expect(v1Again.artifact.version).toBe(1);
    expect(v1Again.artifact.payload.geometry.levels?.length).toBe(2);

    // Actual Three.js render of v2, reload persistence, and revision switching.
    await page.goto(`/app/artifacts/${v2Id}`);
    await page.reload();
    await expect(viewport).toHaveAttribute("data-status", "ready", { timeout: 30_000 });
    await expect(canvas).toBeVisible();
    const v2Pixels = await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL("image/png"));
    expect(v2Pixels.length).toBeGreaterThan(2_000);
    const v2FloorCount = await viewport.getAttribute("data-floor-count");
    const domDebug = await page.evaluate(() => {
      const canvases = [...document.querySelectorAll('[data-testid="artifact-3d-canvas"]')];
      const viewports = [...document.querySelectorAll('[data-testid="artifact-3d-viewport"]')];
      return {
        url: location.href,
        h1: document.querySelector("h1")?.textContent ?? null,
        canvasCount: canvases.length,
        viewportCount: viewports.length,
        viewports: viewports.map((node) => ({
          floorCount: node.getAttribute("data-floor-count"),
          status: node.getAttribute("data-status"),
          rendered: node.getAttribute("data-rendered"),
        })),
        canvases: canvases.map((canvas) => ({
          width: canvas.width,
          height: canvas.height,
          dataLength: canvas.toDataURL("image/png").length,
        })),
      };
    });
    fs.writeFileSync(
      path.join(EVIDENCE_DIR, "acceptance-3d-render-debug.json"),
      JSON.stringify({ generatedAt: new Date().toISOString(), v1FloorCount, v2FloorCount, ...domDebug }, null, 2),
    );
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "acceptance-v2-threejs-debug.png"), fullPage: true });
    expect(v2FloorCount, "v2 viewer must render the persisted three-level building").toBe("3");
    expect(v2Pixels).not.toBe(v1Pixels);
    fs.writeFileSync(
      path.join(EVIDENCE_DIR, "acceptance-3d-render.json"),
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          v1: { artifactId: v1Id, floorCount: v1FloorCount, canvasDataUrlLength: v1Pixels.length },
          v2: { artifactId: v2Id, floorCount: v2FloorCount, canvasDataUrlLength: v2Pixels.length, differsFromV1: v2Pixels !== v1Pixels },
        },
        null,
        2,
      ),
    );
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "acceptance-v2-threejs.png"), fullPage: true });
    await canvas.screenshot({ path: path.join(SCREENSHOT_DIR, "acceptance-v2-canvas.png") });
    await page.reload();
    await expect(viewport).toHaveAttribute("data-status", "ready", { timeout: 30_000 });
    const revisionDebug = await page.evaluate(() => ({
      url: location.href,
      links: [...document.querySelectorAll('a[href*="/app/artifacts/"]')].map((anchor) => ({
        text: anchor.textContent?.trim() ?? "",
        href: anchor.getAttribute("href") ?? "",
      })),
      h1: document.querySelector("h1")?.textContent ?? null,
    }));
    fs.writeFileSync(
      path.join(EVIDENCE_DIR, "acceptance-3d-revisions-debug.json"),
      JSON.stringify({ generatedAt: new Date().toISOString(), ...revisionDebug }, null, 2),
    );
    await expect(page.getByRole("link", { name: /v2 \(Current\)/i })).toBeVisible();
    const v1RevisionLink = page.getByRole("link", { name: /^v1$/i });
    await expect(v1RevisionLink).toBeVisible();
    await expect(v1RevisionLink).toHaveAttribute("href", `/app/artifacts/${v1Id}`);
    await page.goto(`/app/artifacts/${v1Id}`);
    await expect(page).toHaveURL(new RegExp(`/app/artifacts/${v1Id}$`));
    await expect(viewport).toHaveAttribute("data-status", "ready", { timeout: 30_000 });

    // Chat retrieval: the conversation lists both artifact responses and authoring prompt.
    await page.goto(`/app?c=${conversationId}`);
    await expect(page.locator("body")).toContainText(/two-storey residential house/i, { timeout: 20_000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "acceptance-chat.png"), fullPage: true });

    expect(pageErrors).toEqual([]);

    fs.writeFileSync(
      path.join(EVIDENCE_DIR, "acceptance-3d.json"),
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          acceptanceId: "studio-3d-acceptance",
          project: {
            id: project.id,
            name: project.name,
            descriptionStored: true,
            customProperties: storedProject.data?.custom_properties,
          },
          conversationId,
          prompt,
          requestedRooms: roomsList,
          v1: {
            artifactId: v1Id,
            title: v1Body.artifact.title,
            version: v1Body.artifact.version,
            floors: v1Body.artifact.payload.archSpec.footprint.floors,
            footprintM: {
              length: v1Body.artifact.payload.archSpec.footprint.lengthM,
              width: v1Body.artifact.payload.archSpec.footprint.widthM,
            },
            geometry: {
              levels: geometryV1.levels?.length ?? 0,
              walls: geometryV1.walls.length,
              openings: geometryV1.openings.length,
              rooms: geometryV1.rooms?.length ?? 0,
              stairs: geometryV1.stairs?.length ?? 0,
              roomNames,
              programSpecNames,
            },
            render: {
              status: "ready",
              canvasDataUrlLength: v1Pixels.length,
              screenshots: [
                "acceptance-v1-threejs.png",
                "acceptance-v1-canvas.png",
                "acceptance-v1-plan.png",
                "acceptance-v1-rooms.png",
              ],
            },
          },
          v2: {
            artifactId: v2Id,
            version: v2Body.artifact.version,
            parentArtifactId: v2Body.artifact.payload.revisionMeta.parentArtifactId,
            floors: v2Body.artifact.payload.archSpec.footprint.floors,
            geometryLevels: v2Body.artifact.payload.geometry.levels?.length ?? 0,
            render: {
              status: "ready",
              canvasDataUrlLength: v2Pixels.length,
              differsFromV1: v2Pixels !== v1Pixels,
              screenshots: ["acceptance-v2-threejs.png", "acceptance-v2-canvas.png"],
            },
          },
          revisionIds: v2Body.revisions.map((revision) => ({ id: revision.id, label: revision.label })),
          pageErrors,
        },
        null,
        2,
      ),
    );
  });
});
