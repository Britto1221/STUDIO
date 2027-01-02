import type { NextConfig } from "next";
import { resolve } from "node:path";

const supabaseOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
  } catch {
    return "";
  }
})();

const csp = [
  "default-src 'self'",
  // Next.js inlines bootstrap scripts; 'unsafe-eval' only in dev for React refresh.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""} blob:`,
  "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
  `img-src 'self' data: blob: ${supabaseOrigin}`.trim(),
  "font-src 'self' data:",
  // data: lets OpenCV.js fetch the wasm embedded in its own bundle; blocked, it still decoded it, but logged a violation.
  `connect-src 'self' data: ${supabaseOrigin} ${supabaseOrigin.replace("https://", "wss://")} https://huggingface.co https://*.hf.co https://cdn-lfs.huggingface.co https://cdn-lfs-us-1.huggingface.co https://cdn.jsdelivr.net`,
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  skipTrailingSlashRedirect: true,
  experimental: {
    // Route-handler uploads are up to 25 MB; Next.js clones request bodies for its proxy and
    // defaults that clone to 10 MB, which truncated the multipart body before /api/files saw it.
    proxyClientMaxBodySize: "50mb",
  },
  ...(process.env.STUDIO_SYNTHETIC_E2E === "1" ? {
    distDir: ".next-synthetic",
    typescript: { tsconfigPath: "tests/e2e/tsconfig.synthetic.json" },
    experimental: { proxyClientMaxBodySize: "50mb" },
  } : {}),
  ...(process.env.STUDIO_K_LOCAL_BUILD === "1" ? {
    experimental: {
      cpus: 1,
      staticGenerationMaxConcurrency: 1,
    },
  } : {}),
  turbopack: {
    resolveAlias: {
      "three-mesh-bvh/webgpu": "./src/lib/geometry/three-mesh-bvh-webgpu-shim.js",
    },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
      "**/node_modules/@techstark/opencv-js/dist/opencv.js": {
        loaders: [{ loader: require.resolve("./src/lib/image-processing/opencv-browser-loader.cjs"), options: { patchVersion: 1 } }],
        as: "*.js",
      },
    },
  },
  webpack(config) {
    config.resolve.alias = {
      ...config.resolve.alias,
      "three-mesh-bvh/webgpu$": resolve(process.cwd(), "src/lib/geometry/three-mesh-bvh-webgpu-shim.js"),
    };
    config.module.rules.push({
      test: /globals\.css$/,
      include: resolve(process.cwd(), "src/app"),
      enforce: "pre",
      use: { loader: require.resolve("@tailwindcss/turbopack"), options: { base: resolve(process.cwd(), "src"), optimize: false } },
    }, {
      test: /opencv\.js$/,
      use: [resolve(process.cwd(), "src/lib/image-processing/opencv-browser-loader.cjs")],
    });
    return config;
  },
  async headers() {
    const librechatCsp = csp
      .replace("frame-ancestors 'none'", "frame-ancestors 'self'")
      .replace(
        "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
        "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net",
      )
      .replace(
        "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
        "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
      )
      .concat("; frame-src 'self' https://*.codesandbox.io https://*.csb.app");
    return [
      {
        source: "/librechat-app/assets/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/librechat-app/exhibit/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/librechat-app/model-avatars/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/artifacts/vendor/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          ...(process.env.STUDIO_SYNTHETIC_E2E === "1" && process.env.STUDIO_SYNTHETIC_INSTANCE
            ? [{ key: "X-Studio-Synthetic-Instance", value: process.env.STUDIO_SYNTHETIC_INSTANCE }] : []),
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
      {
        source: "/embed/artifacts/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: csp.replace("frame-ancestors 'none'", "frame-ancestors 'self'"),
          },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
      {
        source: "/librechat-app/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: librechatCsp,
          },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/librechat-app/api/:path*",
        destination: "/api/librechat-fe/:path*",
      },
      {
        source: "/librechat-app/health",
        destination: "/api/health",
      },
      {
        source: "/librechat-app/c/:path*",
        destination: "/librechat-app/index.html",
      },
      {
        source: "/librechat-app/projects/:path*",
        destination: "/librechat-app/index.html",
      },
      {
        source: "/librechat-app/projects",
        destination: "/librechat-app/index.html",
      },
      {
        source: "/librechat-app/workspace/:path*",
        destination: "/librechat-app/index.html",
      },
      {
        source: "/librechat-app",
        destination: "/librechat-app/index.html",
      },
      {
        source: "/librechat-app/",
        destination: "/librechat-app/index.html",
      },
    ];
  },
};

export default nextConfig;
