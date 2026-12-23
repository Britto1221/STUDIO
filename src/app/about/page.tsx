import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/misc";

export const metadata: Metadata = { title: "About & Third-Party Notices" };

const NOTICES = [
  {
    name: "@pascal-app/core, @pascal-app/viewer, @pascal-app/nodes (1.1.6)",
    license: "MIT",
    notice: "Copyright (c) 2026 Pascal Group Inc. Used under the MIT License for canonical architectural scene representation and interactive viewing.",
  },
  {
    name: "Three.js (0.187.0)",
    license: "MIT",
    notice: "Copyright (c) 2010–2026 three.js authors. Used for 3D scene rendering, camera projection, and GLB export.",
  },
  {
    name: "sharp (0.35.6) & libvips",
    license: "Apache-2.0 / LGPL-3.0",
    notice: "sharp is licensed under Apache-2.0 (Lovell Fuller and contributors). Its prebuilt server binaries bundle libvips, licensed under the GNU Lesser General Public License v3.0 (LGPL-3.0).",
  },
  {
    name: "@techstark/opencv-js (4.12)",
    license: "Apache-2.0",
    notice: "Copyright (c) OpenCV authors and contributors. Used locally in the browser for drawing cleanup and contour analysis.",
  },
  {
    name: "onnxruntime-web & @huggingface/transformers",
    license: "MIT / Apache-2.0",
    notice: "Copyright (c) Microsoft Corporation and Hugging Face. Used for optional client-side inference.",
  },
  {
    name: "polygon-clipping (0.15.7)",
    license: "MIT",
    notice: "Copyright (c) Mike Fogel and contributors. Used for floor-plate, courtyard, and Boolean polygon operations.",
  },
  {
    name: "three-mesh-bvh (0.9.18) & three-gpu-pathtracer (0.0.28)",
    license: "MIT",
    notice: "Copyright (c) Garrett Johnson (gkjohnson) and contributors. Used for spatial acceleration and optional client WebGPU/WebGL path-traced stills.",
  },
  {
    name: "Poly Haven HDRI Environments",
    license: "CC0",
    notice: "Public-domain (CC0) HDR lighting textures curated via Poly Haven, loaded optionally for lighting staging.",
  },
  {
    name: "Getty Art & Architecture Thesaurus (AAT) subset",
    license: "ODC-By 1.0",
    notice: "Contains information from the Art & Architecture Thesaurus (AAT)®, which is made available under the ODC Attribution License (ODC-By 1.0).",
  },
];

export default function AboutPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-4xl bg-canvas px-4 py-10 text-ink sm:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 text-sm">
        <Link href="/app" className="font-medium text-accent hover:underline">Back to Studio</Link>
        <div className="flex flex-wrap gap-4 text-ink-muted">
          <Link href="/privacy" className="hover:text-ink hover:underline">Privacy notice</Link>
          <Link href="/terms" className="hover:text-ink hover:underline">Terms of use</Link>
        </div>
      </div>

      <PageHeader
        title="About Studio & Open-Source Notices"
        description="Architectural intelligence for students and designers — from intent to visual reality."
      />

      <div className="flex flex-col gap-6">
        <Panel>
          <PanelHeader title="Scope & Engineering Limitations" />
          <div className="space-y-2 p-4 text-sm leading-relaxed text-ink-muted">
            <p>
              Studio helps organise architectural briefs, perform preliminary dimensional and quantity checks, model conceptual 3D massing, and prepare presentation drawings.
            </p>
            <p>
              Outputs — including AI-interpreted dimensions, generative visual prompts or images, spatial checklists, and preliminary stair/site calculations — are design-assistance aids only. They are not certified structural, MEP, life-safety, or local building-code compliance deliverables. Photographs and unscaled sketches cannot guarantee dimensional accuracy without site survey or verified CAD measurements.
            </p>
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="Third-Party Software & Data Notices" />
          <ul className="divide-y divide-line">
            {NOTICES.map((item) => (
              <li key={item.name} className="space-y-1 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-sm font-semibold text-ink">{item.name}</h2>
                  <span className="rounded-full bg-surface px-2 py-0.5 text-xs text-ink-muted">{item.license}</span>
                </div>
                <p className="text-xs leading-relaxed text-ink-muted">{item.notice}</p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </main>
  );
}
