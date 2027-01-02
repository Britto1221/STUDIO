import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-synthetic/**",
    // Prebuilt static LibreChat SPA bundle (MIT vendored build output).
    "public/librechat-app/**",
    // Vendored Three.js browser bundles served as static artifacts.
    "public/artifacts/vendor/**",
    // Generated offline render bundle (tests/visual/render-benchmarks.mjs).
    "tests/visual/.bundle/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Third-party skill tools are tracked verbatim and are not application code.
    ".claude/skills/**",
    "test-results/**",
    "playwright-report/**",
    // Generated audit evidence, screenshots, and Playwright HTML reports.
    "artifacts/**",
    // Local worktrees, vendored copies, and benchmark artifacts are not Studio application code.
    ".worktrees/**",
    ".tools/**",
    "vendor/**",
    "studio-pascal/**",
    "studio-autonomy-benchmark/**",
    "studio-quality-benchmark/**",
    "studio-repair-experiments/**",
    "studio-production-benchmark/**",
  ]),
]);

export default eslintConfig;
