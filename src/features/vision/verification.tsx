"use client";

import { useState } from "react";
import { Clipboard, Download, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Badge, Notice, Panel, PanelHeader } from "@/components/ui/misc";
import type { DesignSpec, VerificationReport } from "@/lib/vision/schemas";
import { diagnoseReport, FAILURE_CAUSES } from "@/lib/vision/failure";
import { RENDER_METHODS } from "@/lib/vision/render-method";
import { downloadFile } from "./browser";
import { ReferencePreview, useVisionAsset } from "./reference-preview";
import type { VisionAsset } from "./session";

export type SavedReport = { report: VerificationReport; assetId: string | null };

export function Verification({ saved, asset, canVerify, busy, onVerify, spec, prompt, history }: {
  saved: SavedReport | null;
  asset?: VisionAsset;
  canVerify: boolean;
  busy: boolean;
  onVerify(file: File, issue: string): void;
  spec: DesignSpec | null;
  /** The prompt text used for the checked render. */
  prompt: string;
  /** Earlier reports for this session, newest first. */
  history: VerificationReport[];
}) {
  const { reference } = useVisionAsset(asset);
  const [file, setFile] = useState<File>();
  const [issue, setIssue] = useState("");
  const [status, setStatus] = useState("");
  const report = saved?.report;
  const diagnosis = report && spec ? diagnoseReport(report, { spec, prompt, history }) : null;
  const regions = report?.findings.flatMap((item) => item.region && item.status === "deviation" ? [{ id: item.id, region: item.region, label: item.element }] : []);
  return (
    <Panel className="mt-5">
      <PanelHeader title="Check a generated result" />
      <div className="grid gap-4 p-4">
        {canVerify ? <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); if (file) onVerify(file, issue); }}>
          <Field label="Generated image">
            {(fieldId) => <Input id={fieldId} type="file" accept="image/png,image/jpeg,image/webp" className="pt-2" required onChange={(event) => setFile(event.target.files?.[0])} />}
          </Field>
          <Field label="What looks wrong? (optional)">
            {(fieldId) => <Textarea id={fieldId} value={issue} maxLength={1000} className="min-h-16" placeholder="The roof changed and the render added a window." onChange={(event) => setIssue(event.target.value)} />}
          </Field>
          <p className="text-xs text-ink-muted">Compare sends the original and generated image to Gemini under your AI privacy settings.</p>
          <Button className="justify-self-start" variant="primary" type="submit" disabled={!file || busy}><ScanLine aria-hidden />Compare with the original</Button>
        </form> : <Notice>Checking a result requires Gemini and a source reference.</Notice>}
        {report ? (
          <div className="grid gap-3 border-t border-line pt-4">
            <p className="text-sm text-ink">{report.summary}</p>
            {diagnosis?.recommendation ? (
              <Notice tone="warn" title={`Try a different method: ${RENDER_METHODS[diagnosis.recommendation.method].label.toLowerCase()}`}>
                {diagnosis.recommendation.message}
              </Notice>
            ) : null}
            {diagnosis?.preserved.length ? <p className="text-sm text-ink-muted">Already correct, kept in the correction: {diagnosis.preserved.join(", ")}.</p> : null}
            {reference && asset ? <div className="justify-self-start"><ReferencePreview asset={asset} url={reference.url} regions={regions} /></div> : null}
            {report.findings.length ? <ul className="divide-y divide-line rounded border border-line">
              {report.findings.map((item) => <li key={item.id} className="grid gap-1 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium text-ink">{item.element || item.description}</p>
                  <Badge tone={item.status === "deviation" ? "clay" : "neutral"}>{item.status.replaceAll("_", " ")}</Badge>
                  <Badge>{item.severity}</Badge>
                  {(() => {
                    const d = diagnosis?.diagnoses.find((x) => x.id === item.id);
                    return d ? <Badge tone={d.cause === "model_limitation" ? "warn" : "outline"} title={FAILURE_CAUSES[d.cause].hint}>
                      {FAILURE_CAUSES[d.cause].label}{d.attempts > 1 ? ` · ${d.attempts} results` : ""}
                    </Badge> : null;
                  })()}
                </div>
                <p className="text-sm text-ink-muted">{item.description}</p>
                {item.expected ? <p className="text-sm text-ink-muted">Expected · {item.expected}</p> : null}
                {item.observed ? <p className="text-sm text-ink-muted">Observed · {item.observed}</p> : null}
                {item.uncertainty ? <p className="text-sm text-ink-muted">{item.uncertainty}</p> : null}
                {(() => {
                  const d = diagnosis?.diagnoses.find((x) => x.id === item.id);
                  return d ? <p className="text-xs text-ink-muted">{FAILURE_CAUSES[d.cause].hint}</p> : null;
                })()}
              </li>)}
            </ul> : null}
            {report.correctionPrompt ? (
              <>
                <Field label="Targeted correction prompt">{(fieldId) => <Textarea id={fieldId} readOnly value={report.correctionPrompt} />}</Field>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => void navigator.clipboard.writeText(report.correctionPrompt).then(() => setStatus("Correction copied."), () => setStatus("Could not copy the correction."))}><Clipboard aria-hidden />Copy correction</Button>
                  <Button onClick={() => downloadFile(new Blob([report.correctionPrompt], { type: "text/plain" }), "targeted-correction.txt")}><Download aria-hidden />Download correction</Button>
                  {regions?.length && asset && reference ? <Button onClick={async () => {
                    try {
                      const bitmap = await createImageBitmap(reference.blob);
                      try {
                        const canvas = document.createElement("canvas");
                        canvas.width = bitmap.width;
                        canvas.height = bitmap.height;
                        const context = canvas.getContext("2d");
                        if (!context) throw new Error("Image export unavailable.");
                        context.drawImage(bitmap, 0, 0);
                        context.strokeStyle = "#c93324";
                        context.lineWidth = Math.max(3, Math.min(bitmap.width, bitmap.height) * 0.008);
                        for (const { region } of regions) context.strokeRect(region.x * bitmap.width, region.y * bitmap.height, region.w * bitmap.width, region.h * bitmap.height);
                        canvas.toBlob((blob) => blob ? downloadFile(blob, "suspected-deviations.png") : setStatus("Could not export the region reference."));
                      } finally { bitmap.close(); }
                    } catch { setStatus("Could not export the region reference."); }
                  }}>Download region reference</Button> : null}
                </div>
                {status ? <p className="text-sm text-ink-muted" role="status">{status}</p> : null}
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </Panel>
  );
}
