import { expect, test } from "./local-test";

// Runs without credentials: checks the private-by-default behaviour of the deployment.

for (const route of ["/app/projects", "/app/measure/scale-convert", "/app/vision", "/app/settings"]) {
  test(`signed-out visitors to ${route} are sent to sign in`, async ({ page }) => {
    await page.goto(route);
    await expect(page).toHaveURL(`/login?next=${encodeURIComponent(route)}`);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(page.getByText(/invitation only/i)).toBeVisible();
  });
}

test("there is no public sign-up path", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("link", { name: /sign up|register|create account/i })).toHaveCount(0);
});

test("sign-in form validates and does not reveal whether an account exists", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("nobody@example.test");
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(/email or password is incorrect|too many attempts|supabase is configured/i)).toBeVisible();
});

test("password reset request gives a neutral confirmation", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /forgotten your password/i }).click();
  await page.getByLabel("Email").fill("nobody@example.test");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/if that address has an account|supabase is configured/i)).toBeVisible();
});

test("vision API rejects unauthenticated calls", async ({ request }) => {
  for (const route of ["analyze", "resolve", "refine", "verify"]) {
    const res = await request.post(`/api/vision/${route}`, { data: {} });
    expect(res.status(), route).toBe(401);
    expect((await res.json()).code).toBe("unauthenticated");
  }
  const exp = await request.get("/api/account/export");
  expect(exp.status()).toBe(401);
});

test("security headers are present", async ({ request }) => {
  const res = await request.get("/login");
  const h = res.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-powered-by"]).toBeUndefined();
});

test("health endpoint and public legal disclosures render without authentication", async ({ page, request }) => {
  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  const json = await health.json();
  expect(json).toMatchObject({ ok: true, service: "studio" });

  await page.goto("/about");
  await expect(page.getByRole("heading", { name: "About Studio & Open-Source Notices", exact: true })).toBeVisible();
  await expect(page.getByText(/three-mesh-bvh \(0\.9\.18\) & three-gpu-pathtracer \(0\.0\.28\)/)).toBeVisible();
  await expect(page.getByText("Poly Haven HDRI Environments")).toBeVisible();

  await page.goto("/privacy");
  await expect(page.getByRole("heading", { name: "Privacy Notice", exact: true })).toBeVisible();
  await expect(page.getByText("Owner Review Required Before Publication")).toBeVisible();
  await expect(page.getByText(/Vercel for web hosting.*Supabase.*Google Gemini API/i)).toBeVisible();
  await expect(page.getByText(/delete_my_data\(\)/)).toBeVisible();

  await page.goto("/terms");
  await expect(page.getByRole("heading", { name: "Terms of Use", exact: true })).toBeVisible();
  await expect(page.getByText("3. Intellectual Property & Generated Content")).toBeVisible();
});
