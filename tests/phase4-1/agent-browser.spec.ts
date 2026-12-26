import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

const APP_ORIGIN = "http://127.0.0.1:48330";
const MOCK_ORIGIN = "http://127.0.0.1:48329";
const MOCK_KEY = "mock-publishable-key-for-local-tests";
const EVIDENCE = join(process.cwd(), "test-results", "phase-4-1");
const SHOTS = join(EVIDENCE, "screenshots");
const CLARIFY_FILE = join(EVIDENCE, "clarify-session.txt");

const USER_A = { email: "studio@example.test", password: "studio-k-test-pass" };
const USER_B = { email: "other@example.test", password: "other-user-test-pass" };

let tokenA = "";
let tokenB = "";
let uidA = "";
let uidB = "";
let clarifySessionId = "";

function decodeSub(jwt: string): string {
  return JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString("utf8")).sub;
}

async function mockRest(path: string, token: string, init: RequestInit = {}) {
  return fetch(`${MOCK_ORIGIN}${path}`, {
    ...init,
    headers: {
      apikey: MOCK_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

async function tokenFor(email: string, password: string) {
  const response = await fetch(`${MOCK_ORIGIN}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: MOCK_KEY },
    body: JSON.stringify({ email, password }),
  });
  expect(response.status).toBe(200);
  const body = await response.json() as { access_token: string };
  return body.access_token;
}

async function enableAiConsent(token: string, uid: string) {
  const response = await mockRest(`/rest/v1/profiles?id=eq.${uid}`, token, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ ai_enabled: true, ai_consent_at: new Date().toISOString() }),
  });
  expect(response.ok).toBe(true);
  const rows = await response.json() as { ai_enabled?: boolean }[];
  expect(rows[0]?.ai_enabled).toBe(true);
}

async function createProject(token: string, uid: string, name: string): Promise<string> {
  const response = await mockRest("/rest/v1/projects", token, {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ name, user_id: uid }),
  });
  expect(response.ok).toBe(true);
  const rows = await response.json() as { id: string }[];
  expect(rows[0]?.id).toBeTruthy();
  return rows[0].id;
}

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  tokenA = await tokenFor(USER_A.email, USER_A.password);
  tokenB = await tokenFor(USER_B.email, USER_B.password);
  uidA = decodeSub(tokenA);
  uidB = decodeSub(tokenB);
  await enableAiConsent(tokenA, uidA);
  await enableAiConsent(tokenB, uidB);
});

async function control(scenario: string) {
  const response = await fetch(`${APP_ORIGIN}/__phase41/control`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenario }),
  });
  expect(response.ok).toBe(true);
}

async function providerState() {
  const response = await fetch(`${APP_ORIGIN}/__phase41/state`);
  expect(response.ok).toBe(true);
  return response.json() as Promise<{
    scenario: string;
    counts: { understand: number; design: number; critique: number };
    calls: { provider: string; stage: string; model: string; status: number }[];
    blockedExternal: string[];
  }>;
}

async function shot(page: Page, name: string) {
  await page.locator("#ai-architect-title").scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.goto("/login");
  // An already authenticated session is redirected to /app by the real middleware.
  if (/\/app(?:\/|$)/.test(new URL(page.url()).pathname)) return;
  await page.getByLabel("Email", { exact: true }).fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/?$/);
}

async function syntheticElevation(page: Page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 440;
    const drawing = canvas.getContext("2d")!;
    drawing.fillStyle = "#f9f7f0";
    drawing.fillRect(0, 0, 640, 440);
    drawing.strokeStyle = "#202826";
    drawing.lineWidth = 5;
    drawing.strokeRect(135, 160, 370, 210);
    drawing.beginPath();
    drawing.moveTo(110, 160);
    drawing.lineTo(320, 72);
    drawing.lineTo(530, 160);
    drawing.closePath();
    drawing.stroke();
    drawing.strokeRect(178, 214, 72, 72);
    drawing.strokeRect(291, 255, 58, 115);
    drawing.fillStyle = "#202826";
    drawing.font = "15px sans-serif";
    drawing.fillText("PHASE 4.1 MOCK DRAWING • READING ROOM • SOUTH ELEVATION", 90, 409);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  return { name: "phase41-elevation.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") };
}

async function newAgentSession(
  page: Page,
  user: { email: string; password: string },
  title: string,
  projectId?: string,
): Promise<string> {
  await signIn(page, user);
  await page.goto("/app/vision");
  await page.getByLabel("Session name", { exact: true }).fill(title);
  if (projectId) await page.getByLabel("Project (optional)", { exact: true }).selectOption(projectId);
  await page.getByRole("button", { name: "Start session", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/vision\/[0-9a-f-]{36}$/);
  const sessionId = new URL(page.url()).pathname.split("/").pop()!;
  const file = await syntheticElevation(page);
  await page.getByLabel("Upload source images", { exact: true }).setInputFiles(file);
  await expect(page.getByText(file.name, { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "AI architect", exact: true })).toBeVisible();
  return sessionId;
}

const PANEL = 'section[aria-labelledby="ai-architect-title"]';

async function startAgent(page: Page, brief: string) {
  const panel = page.locator(PANEL);
  await expect(panel.getByText("$3.00").first()).toBeVisible();
  const start = panel.getByRole("button", { name: "Start the AI architect", exact: true });
  await expect(start).toBeDisabled();
  await panel.getByLabel("Architectural brief", { exact: true }).fill(brief);
  await expect(start).toBeDisabled();
  await panel.locator('label:has-text("Authorise this live AI session") input[type="checkbox"]').check();
  await expect(start).toBeEnabled();
  await start.click();
}

async function expectComplete(page: Page) {
  await expect(page.getByText("Design complete", { exact: true }).first()).toBeVisible({ timeout: 150_000 });
}

async function assertDatabaseBudgetDisplayed(page: Page) {
  const panel = page.locator(PANEL);
  await expect(panel.getByText("Authoritative database ledger (PostgreSQL)")).toBeVisible();
  const text = await panel.innerText();
  expect(text).toMatch(/of \$3\.00/);
  expect(text).toMatch(/\$\d+\.\d+ spent/);
  expect(text).not.toMatch(/\$0\.00 spent/);
}

async function apiSummary(page: Page, sessionId: string) {
  const response = await page.request.get(`/api/agent/coordinator?sessionId=${sessionId}`);
  expect(response.status()).toBe(200);
  const body = await response.json() as { summary: Record<string, unknown> };
  return body.summary;
}

async function sessionRow(token: string, sessionId: string) {
  const response = await mockRest(`/rest/v1/vision_sessions?id=eq.${sessionId}&select=id,project_id,state`, token);
  expect(response.ok).toBe(true);
  const rows = await response.json() as { id: string; project_id: string | null; state?: { geometry?: { walls?: unknown[] } } }[];
  return rows[0];
}

async function waitWalls(token: string, sessionId: string, expected: number) {
  await expect.poll(async () => (await sessionRow(token, sessionId))?.state?.geometry?.walls?.length ?? null, { timeout: 30_000 })
    .toBe(expected);
}

test("authenticated agent route rejects missing origin, wrong origin, wrong content type, malformed input and unauthenticated reads", async ({ page }) => {
  // Real running Next route: pre-auth checks.
  const noOrigin = await fetch(`${APP_ORIGIN}/api/agent/coordinator`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "resume", sessionId: "00000000-0000-4000-8000-00000000000a", expectedVersion: 1 }),
  });
  expect(noOrigin.status).toBe(403);
  const unauthenticatedRead = await fetch(`${APP_ORIGIN}/api/agent/coordinator?sessionId=00000000-0000-4000-8000-00000000000a`);
  expect(unauthenticatedRead.status).toBe(401);
  const badIdRead = await fetch(`${APP_ORIGIN}/api/agent/coordinator?sessionId=not-a-uuid`);
  expect(badIdRead.status).toBe(400);

  // Authenticated browser context with real session cookies.
  const token = tokenA;
  void token;
  await signIn(page, USER_A);
  const crossOrigin = await page.request.post("/api/agent/coordinator", {
    headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
    data: JSON.stringify({ action: "resume", sessionId: "00000000-0000-4000-8000-00000000000a", expectedVersion: 1 }),
  });
  expect(crossOrigin.status()).toBe(403);
  const wrongType = await page.request.post("/api/agent/coordinator", {
    headers: { Origin: APP_ORIGIN, "Content-Type": "text/plain" },
    data: "resume",
  });
  expect(wrongType.status()).toBe(415);
  const badJson = await page.request.post("/api/agent/coordinator", {
    headers: { Origin: APP_ORIGIN, "Content-Type": "application/json" },
    data: "{",
  });
  expect(badJson.status()).toBe(400);
  const invalidAction = await page.request.post("/api/agent/coordinator", {
    headers: { Origin: APP_ORIGIN, "Content-Type": "application/json" },
    data: JSON.stringify({ action: "delete_project", sessionId: "00000000-0000-4000-8000-00000000000a" }),
  });
  expect(invalidAction.status()).toBe(400);
  const body = await invalidAction.json() as { code?: string };
  expect(body.code).toBe("bad_request");
});

test("clarification flow: start, questions, progress, answer, completion, budget, viewer update, persistence", async ({ page }) => {
  await control("clarify");
  const sessionId = await newAgentSession(page, USER_A, "Phase 4.1 clarification");
  clarifySessionId = sessionId;
  writeFileSync(CLARIFY_FILE, sessionId);

  // Panel loads before start, with the authorisation control visible and start disabled.
  await expect(page.getByRole("heading", { name: "AI architect", exact: true })).toBeVisible();
  await expect(page.getByText("Live AI architect unavailable")).toHaveCount(0);

  await startAgent(page, "Design a single-storey 10 m by 8 m courtyard house with one bedroom.");
  await expect(page.getByText("Clarification needed before design")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Clarification needed", { exact: true }).first()).toBeVisible();
  await shot(page, "01-clarification");

  const beforeAnswer = await apiSummary(page, sessionId);
  expect(beforeAnswer).toMatchObject({ exists: true, status: "paused", stopReason: "missing_required_information", canAnswer: true });
  expect(beforeAnswer.questions).toEqual(expect.arrayContaining([expect.objectContaining({ question: "What are the plot width and depth?", status: "open" })]));

  await page.getByLabel("What are the plot width and depth?").fill("10 m wide by 8 m deep.");
  await page.getByRole("button", { name: "Send answers and continue" }).click();
  await expectComplete(page);

  const state = await providerState();
  expect(state.counts).toMatchObject({ understand: 1, design: 1, critique: 1 });
  expect(state.calls.filter((c) => c.provider === "gemini").every((c) => c.model === "gemini-4-hydrogen")).toBe(true);
  expect(state.calls.find((c) => c.provider === "openai")?.model).toBe("gpt-4o-mini");
  expect(state.blockedExternal).toEqual([]);

  await assertDatabaseBudgetDisplayed(page);
  await expect(page.getByRole("heading", { name: "The model", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "3D studio" })).toBeVisible();
  await waitWalls(tokenA, sessionId, 4);
  await shot(page, "02-clarify-complete");

  const summary = await apiSummary(page, sessionId) as {
    decisions: { title: string }[]; revisions: unknown[]; observations: unknown[]; assumptions: unknown[];
    visualEvidence: unknown[]; databaseBudget: { available: boolean; spentUsd: number; reservedUsd: number; remainingUsd: number };
    budget: { spentUsd: number };
  };
  expect(summary.decisions.some((d) => d.title.includes("Single-storey courtyard organisation"))).toBe(true);
  expect(summary.observations.length).toBeGreaterThanOrEqual(1);
  expect(summary.assumptions.length).toBeGreaterThanOrEqual(1);
  expect(summary.revisions.length).toBeGreaterThanOrEqual(1);
  expect(summary.visualEvidence.length).toBeGreaterThanOrEqual(6);
  expect(summary.databaseBudget.available).toBe(true);
  expect(summary.databaseBudget.spentUsd).toBeCloseTo(summary.budget.spentUsd, 5);
  expect(summary.databaseBudget.remainingUsd).toBeCloseTo(3 - summary.databaseBudget.spentUsd - summary.databaseBudget.reservedUsd, 5);

  // Refresh restores the persisted record, revision history, and the model in the viewer.
  await page.reload();
  await expectComplete(page);
  await expect(page.getByText("Single-storey courtyard organisation").first()).toBeVisible();
  await expect(page.getByText(/Revision history \(1\)/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "The model", exact: true })).toBeVisible();
});

test("approval flow: destructive proposal pauses, approval applies to viewer, updates budget and persists after refresh", async ({ page }) => {
  await control("approval");
  const projectId = await createProject(tokenA, uidA, "Phase 4.1 approval project");
  const sessionId = await newAgentSession(page, USER_A, "Phase 4.1 approval", projectId);
  await expect(page.getByText("Project · Phase 4.1 approval project")).toBeVisible();

  await startAgent(page, "Design a single-storey 10 m by 8 m courtyard house; open the living space to the south.");
  await expect(page.getByText("Approval needed before changing the model")).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText("Destructive operation remove_wall.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve change", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Reject", exact: true })).toBeEnabled();
  await shot(page, "03-approval-required");

  const pending = await apiSummary(page, sessionId);
  expect(pending).toMatchObject({
    status: "paused", stopReason: "approval_required", canApprove: true,
    pendingApproval: { toolName: "apply_architectural_operation", targetsConfirmed: false },
  });
  await waitWalls(tokenA, sessionId, 4);

  await page.getByRole("button", { name: "Approve change", exact: true }).click();
  await expectComplete(page);

  const state = await providerState();
  expect(state.counts).toMatchObject({ understand: 1, design: 1, critique: 2 });
  expect(state.blockedExternal).toEqual([]);
  await waitWalls(tokenA, sessionId, 3);
  await expect(page.getByRole("heading", { name: "The model", exact: true })).toBeVisible();
  await assertDatabaseBudgetDisplayed(page);
  await shot(page, "04-approval-complete");

  const summary = await apiSummary(page, sessionId) as {
    decisions: { title: string }[]; revisions: unknown[]; visualEvidence: { sceneRevision: number }[];
    operations: { accepted: number }; databaseBudget: { available: boolean; spentUsd: number; entries: number };
  };
  expect(summary.decisions.some((d) => d.title === "Approved proposal (cycle 1)")).toBe(true);
  expect(summary.revisions.length).toBe(2);
  expect(summary.operations.accepted).toBeGreaterThan(0);
  expect(summary.visualEvidence.length).toBeGreaterThanOrEqual(6);
  expect(summary.databaseBudget.available).toBe(true);
  expect(summary.databaseBudget.spentUsd).toBeGreaterThan(0);
  expect(summary.databaseBudget.entries).toBe(4);

  await page.reload();
  await expectComplete(page);
  await expect(page.getByText("Project · Phase 4.1 approval project")).toBeVisible();
  await expect(page.getByText("Approved proposal (cycle 1)").first()).toBeVisible();
  await expect(page.getByText(/Revision history \(2\)/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "The model", exact: true })).toBeVisible();
  await expect.poll(async () => (await sessionRow(tokenA, sessionId))?.project_id).toBe(projectId);
});

test("rejection flow: reject preserves geometry, resume completes, history persists, and a fourth live session is blocked before any provider call", async ({ page }) => {
  await control("reject");
  const sessionId = await newAgentSession(page, USER_A, "Phase 4.1 rejection");
  await startAgent(page, "Design a single-storey 10 m by 8 m courtyard house; keep the south wall.");
  await expect(page.getByText("Approval needed before changing the model")).toBeVisible({ timeout: 90_000 });
  await page.getByLabel("Reason for rejecting the proposal").fill("Keep the south wall for the brief.");
  await page.getByRole("button", { name: "Reject", exact: true }).click();
  await expect(page.getByText("Proposal rejected", { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Proposal rejected. The current accepted geometry is unchanged.")).toBeVisible();
  await shot(page, "05-rejected");

  const rejected = await apiSummary(page, sessionId) as {
    status: string; stopReason: string; canResume: boolean; decisions: { title: string }[];
  };
  expect(rejected).toMatchObject({ status: "paused", stopReason: "proposal_rejected", canResume: true });
  expect(rejected.decisions.some((d) => d.title.startsWith("Rejected proposal"))).toBe(true);
  await waitWalls(tokenA, sessionId, 4);
  const afterRejectCalls = await providerState();
  expect(afterRejectCalls.counts).toMatchObject({ understand: 1, design: 1, critique: 1 });

  await page.getByRole("button", { name: "Resume AI architect", exact: true }).click();
  await expectComplete(page);
  const state = await providerState();
  expect(state.counts).toMatchObject({ understand: 1, design: 1, critique: 2 });
  await waitWalls(tokenA, sessionId, 4);
  await assertDatabaseBudgetDisplayed(page);

  await page.reload();
  await expectComplete(page);
  await expect(page.getByText(/Rejected proposal \(cycle 1\)/).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "The model", exact: true })).toBeVisible();

  // User A now has three independently authorised live sessions; a fourth is refused before dispatch.
  const sessionsResponse = await mockRest("/rest/v1/agent_budget_sessions?select=record_id&live_authorized=eq.true", tokenA);
  expect(sessionsResponse.ok).toBe(true);
  const authorised = await sessionsResponse.json() as { record_id: string }[];
  expect(authorised.length).toBe(3);

  const callsBefore = (await providerState()).calls.length;
  const fourthSession = await newAgentSession(page, USER_A, "Phase 4.1 fourth session");
  await startAgent(page, "Design another house.");
  await expect(page.getByText("Live run not authorised", { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/at most three independently authorised live sessions/i)).toBeVisible();
  await shot(page, "06-session-limit");
  const callsAfter = await providerState();
  expect(callsAfter.calls.length).toBe(callsBefore);
  const sessionSummary = await apiSummary(page, fourthSession) as { exists: boolean; stopReason: string };
  expect(sessionSummary).toMatchObject({ exists: true, stopReason: "live_not_authorized" });
});

test("error state: provider failure pauses safely with understandable explanation and preserves budget accounting", async ({ page }) => {
  await control("error");
  const sessionId = await newAgentSession(page, USER_B, "Phase 4.1 provider error");
  await startAgent(page, "Design a single-storey 10 m by 8 m courtyard house.");
  await expect(page.getByText("Provider error", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/Gemini is unavailable/i).first()).toBeVisible();
  await expect(page.getByText(/last accepted revision was preserved/i).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Resume AI architect", exact: true })).toBeVisible();
  await shot(page, "07-provider-error");

  const state = await providerState();
  expect(state.counts).toMatchObject({ understand: 1, design: 1, critique: 0 });
  expect(state.calls.find((c) => c.provider === "gemini" && c.stage === "design")?.status).toBe(500);
  expect(state.blockedExternal).toEqual([]);

  await assertDatabaseBudgetDisplayed(page);
  const summary = await apiSummary(page, sessionId) as {
    status: string; stopReason: string; databaseBudget: { available: boolean; spentUsd: number; entries: number };
  };
  expect(summary).toMatchObject({ status: "paused", stopReason: "provider_error", databaseBudget: { available: true } });
  expect(summary.databaseBudget.spentUsd).toBeGreaterThan(0);
  expect(summary.databaseBudget.entries).toBeGreaterThanOrEqual(2);

  // Cross-user isolation through the real API: user B cannot read user A's session summary.
  if (!clarifySessionId) clarifySessionId = readFileSync(CLARIFY_FILE, "utf8").trim();
  const foreign = await page.request.get(`/api/agent/coordinator?sessionId=${clarifySessionId}`);
  expect(foreign.status()).toBe(200);
  const foreignBody = await foreign.json() as { summary: { exists: boolean; recordId: string } };
  expect(foreignBody.summary.exists).toBe(false);
  expect(foreignBody.summary.recordId).toBe(`vision-${clarifySessionId}`);
});

test("progress updates: persisted stage change is visible while the provider call is still running", async ({ page }) => {
  await control("progress");
  const sessionId = await newAgentSession(page, USER_B, "Phase 4.1 progress");
  await startAgent(page, "Design a single-storey 10 m by 8 m courtyard house.");
  await expect(page.getByText(/This can take several minutes/)).toBeVisible();
  // The design mock call sleeps 5.5 s; the panel polls the persisted record every 4 s.
  await expect(page.getByText("Designing the spatial programme", { exact: true }).first()).toBeVisible({ timeout: 25_000 });
  await shot(page, "08-progress-design");
  await expectComplete(page);
  const state = await providerState();
  expect(state.counts).toMatchObject({ understand: 1, design: 1, critique: 1 });
  const summary = await apiSummary(page, sessionId) as { stage: string; status: string };
  expect(summary).toMatchObject({ stage: "complete", status: "complete" });
});
