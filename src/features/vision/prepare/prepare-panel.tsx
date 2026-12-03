"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import type { Annotation, TaskMode, Transform } from "@/lib/vision/schemas";
import { canEstimateDepth, estimateDepth, type DepthStage } from "@/lib/image-processing/depth";
import { DEPTH_FIRST_USE_MB } from "@/lib/image-processing/depth-model";
import { mapAnnotations, renderAnnotated, renderConstraintMap, renderMask } from "@/lib/image-processing/masks";
import { canvasToBlob, imgToCanvas, type Img, type Pt } from "@/lib/image-processing/ops";
import { extractPalette, type Swatch } from "@/lib/image-processing/palette";
import { runPipelineAsync } from "@/lib/image-processing/pipeline";
import { PLAN_STYLES, stylePlanPixels, supportsPlanStyling, type PlanStyle } from "@/lib/image-processing/plan-style";
import { decodeReference, prepareStructuralPixels, type PreparedAsset } from "@/lib/image-processing/structural";
import { suggestStructuralReferences, supportsRelativeDepth, type ImageKind, type StructuralEvidence } from "@/lib/image-processing/structural-plan";
import { PreparedAssetCard } from "./prepared-asset";
import { TransformControls } from "./transform-controls";

export type { PreparedAsset } from "@/lib/image-processing/structural";

type Preparation = { assets: PreparedAsset[]; evidence: StructuralEvidence };
type PreparedImage = Preparation & {
  original: Img; transformed: Img; imageUrl: string; transforms: Transform[];
  imageKind: ImageKind; mode?: TaskMode; planRegions?: Uint8Array;
};
type StyledPlan = {
  result: PreparedImage; annotations: Annotation[]; style: PlanStyle; materialHint: string;
  asset?: PreparedAsset; failed?: boolean;
};
type StyleChoice = "auto" | "technical" | PlanStyle;
type Props = {
  imageUrl: string;
  imageBlob?: Blob;
  width: number;
  height: number;
  transforms: Transform[];
  annotations: Annotation[];
  onTransformsChange: (transforms: Transform[]) => void;
  onAssets: (assets: PreparedAsset[]) => void;
  imageKind?: ImageKind;
  mode?: TaskMode;
  onEvidence?: (evidence: StructuralEvidence) => void;
  automatic?: boolean;
  planStyle?: PlanStyle;
  planMaterials?: readonly string[];
};
const emptyEvidence: StructuralEvidence = { source: "canvas", references: [] };
const cornerLabels = ["Top left", "Top right", "Bottom right", "Bottom left"];

export function PreparePanel({
  imageUrl, imageBlob, width, height, transforms, annotations, onTransformsChange, onAssets,
  imageKind = "other", mode, onEvidence, automatic = true, planStyle, planMaterials,
}: Props) {
  const [result, setResult] = useState<PreparedImage>();
  const [overlays, setOverlays] = useState<{ assets: PreparedAsset[]; result: PreparedImage; annotations: Annotation[] }>();
  const [preparationMessage, setPreparationMessage] = useState("");
  const [prepareRequest, setPrepareRequest] = useState(0);
  const [removeRuledLines, setRemoveRuledLines] = useState(true);
  const [depthResult, setDepthResult] = useState<{ imageUrl: string; asset: PreparedAsset }>();
  const [depthStage, setDepthStage] = useState<DepthStage>();
  const [depthMessage, setDepthMessage] = useState("");
  const [pickingCorners, setPickingCorners] = useState(false);
  const [corners, setCorners] = useState<Pt[]>([]);
  const [palette, setPalette] = useState<Swatch[]>();
  const [comparing, setComparing] = useState(false);
  const [styleChoice, setStyleChoice] = useState<StyleChoice>("auto");
  const [planResult, setPlanResult] = useState<StyledPlan>();
  const depthRequest = useRef<AbortController | null>(null);
  const hasRegions = annotations.length > 0;
  const isPlan = supportsPlanStyling(imageKind);
  const requestedStyle = styleChoice === "auto" ? planStyle : styleChoice;
  const style = isPlan && requestedStyle !== "technical" ? requestedStyle : undefined;
  const materialHint = planMaterials?.join("\n") ?? "";
  const depthAsset = depthResult?.imageUrl === imageUrl && supportsRelativeDepth(imageKind) ? depthResult.asset : undefined;
  const prepared = result?.imageUrl === imageUrl && result.transforms === transforms &&
    result.imageKind === imageKind && result.mode === mode ? result : undefined;
  const currentOverlays = overlays?.result === prepared && overlays?.annotations === annotations ? overlays.assets : undefined;
  const currentPlan = planResult?.result === prepared && planResult?.annotations === annotations &&
    planResult.style === style && planResult.materialHint === materialHint ? planResult : undefined;
  const styledAsset = currentPlan?.asset;

  useEffect(() => {
    const abort = new AbortController();
    if (!automatic && !prepareRequest) return;
    const roles = suggestStructuralReferences(imageKind, mode);
    if (!roles.length && !transforms.length && !hasRegions) {
      queueMicrotask(() => {
        if (!abort.signal.aborted) {
          setResult(undefined);
          setPreparationMessage("");
        }
      });
      return () => abort.abort();
    }
    void (async () => {
      try {
        const blob = imageBlob ?? await readImage(imageUrl, abort.signal);
        abort.signal.throwIfAborted();
        setResult(undefined);
        setPreparationMessage("Preparing references…");
        const original = await decodeReference(blob);
        const transformed = await runPipelineAsync(original, transforms);
        const preparation = await prepareStructuralPixels(transformed, roles, transforms.length > 0, abort.signal, isPlan, removeRuledLines);
        if (abort.signal.aborted) return;
        setResult({ ...preparation, original, transformed, imageUrl, transforms, imageKind, mode });
        setPreparationMessage(preparation.evidence.source === "canvas" && roles.length
          ? "Some structural maps are unavailable in this browser." : "");
      } catch {
        if (!abort.signal.aborted) setPreparationMessage("Could not prepare this image. The original remains available.");
      }
    })();
    return () => abort.abort();
  }, [imageUrl, imageBlob, imageKind, mode, transforms, hasRegions, prepareRequest, automatic, isPlan, removeRuledLines]);

  useEffect(() => {
    if (!prepared || !annotations.length) return;
    let current = true;
    void prepareOverlays(prepared.original, prepared.transformed, annotations, prepared.transforms).then(
      (assets) => { if (current) setOverlays({ assets, result: prepared, annotations }); },
      () => { if (current) setPreparationMessage("Could not prepare the annotated references."); },
    );
    return () => { current = false; };
  }, [prepared, annotations]);

  useEffect(() => {
    if (!prepared || !style) return;
    const request = { result: prepared, annotations, style, materialHint };
    let current = true;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const mapped = mapAnnotations(annotations, prepared.transforms, prepared.original.width, prepared.original.height);
          const image = stylePlanPixels(prepared.transformed, style, {
            automaticRegions: prepared.planRegions, annotations: mapped, materialHint,
          });
          const asset: PreparedAsset | undefined = image && {
            role: "styled_plan", width: image.width, height: image.height, blob: await canvasToBlob(imgToCanvas(image)),
          };
          if (current) setPlanResult({ ...request, asset });
        } catch {
          if (current) setPlanResult({ ...request, failed: true });
        }
      })();
    });
    return () => { current = false; clearTimeout(timer); };
  }, [prepared, annotations, style, materialHint]);

  useEffect(() => () => depthRequest.current?.abort(), [imageUrl, imageKind]);
  const publish = useEffectEvent((prep?: Preparation, masks?: PreparedAsset[], depth?: PreparedAsset, plan?: PreparedAsset) => {
    onAssets([...(prep?.assets ?? []), ...(masks ?? []), ...(depth ? [depth] : []), ...(plan ? [plan] : [])]);
    onEvidence?.({ ...(prep?.evidence ?? emptyEvidence), ...(depth ? { relativeDepthAvailable: true } : {}) });
  });
  useEffect(() => {
    publish(prepared, currentOverlays, depthAsset, styledAsset);
  }, [prepared, currentOverlays, depthAsset, styledAsset]);

  async function getDepth() {
    if (!supportsRelativeDepth(imageKind) || depthRequest.current) return;
    const controller = new AbortController();
    depthRequest.current = controller;
    setDepthMessage("");
    setDepthStage({ stage: "loading" });
    try {
      const blob = imageBlob ?? await readImage(imageUrl, controller.signal);
      const { asset } = await estimateDepth(blob, controller.signal, setDepthStage);
      if (!controller.signal.aborted) setDepthResult({ imageUrl, asset });
    } catch (error) {
      setDepthMessage(controller.signal.aborted ? "Depth estimation cancelled." :
        error instanceof Error ? error.message : "Depth estimation is unavailable.");
    } finally {
      depthRequest.current = null;
      setDepthStage(undefined);
    }
  }

  async function getPalette() {
    try {
      const blob = imageBlob ?? await readImage(imageUrl);
      setPalette(extractPalette(await decodeReference(blob, 400), 5));
    } catch {
      setPalette([]);
    }
  }
  const previewAssets = [...(styledAsset ? [styledAsset] : []), ...(prepared?.assets ?? []), ...(currentOverlays ?? [])];

  return (
    <section className="space-y-4" aria-label="Prepare references">
      {(preparationMessage || (automatic && !prepared && suggestStructuralReferences(imageKind, mode).length > 0)) && (
        <p className="text-sm text-ink-muted" role="status">{preparationMessage || "Preparing references…"}</p>
      )}
      {style && prepared && !styledAsset && <p className="text-sm text-ink-muted" role="status">
        {currentPlan?.failed ? "The styled preview could not be prepared." : currentPlan ?
          "No paper could be styled. For open areas, draw an editable region in the constraint editor." : "Preparing styled plan…"}
      </p>}
      {previewAssets.length ? (
        <>
          <Button size="sm" onClick={() => setComparing((value) => !value)}>{comparing ? "Hide original" : "Compare with original"}</Button>
          <div className="grid gap-3 sm:grid-cols-2">
            {comparing && (
              <figure className="space-y-2 rounded-md border border-line bg-raised p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={imageUrl} alt="Original architecture reference" width={width} height={height}
                  className="aspect-video w-full rounded-sm bg-surface object-contain" />
                <figcaption className="text-sm">Original reference</figcaption>
              </figure>
            )}
            {previewAssets.map((asset) => <PreparedAssetCard key={asset.role} asset={asset} />)}
          </div>
        </>
      ) : null}
      {!automatic && <Button size="sm" onClick={() => setPrepareRequest((count) => count + 1)}>Prepare references</Button>}

      <details className="rounded-md border border-line p-3">
        <summary className="cursor-pointer text-sm font-medium">Advanced preparation</summary>
        <div className="mt-3 space-y-3">
          <label className="flex min-h-10 items-start gap-2 text-sm text-ink">
            <input type="checkbox" className="mt-1 size-4 accent-[var(--accent)]" checked={removeRuledLines}
              onChange={(event) => setRemoveRuledLines(event.target.checked)} />
            <span>Remove notebook lines<span className="block text-xs text-ink-muted">Faint, evenly spaced ruled lines on a photographed page are lifted out of the cleaned sketch. Pen strokes darker than the lines, and strokes that cross them, are kept. The original photo is never changed.</span></span>
          </label>
          {isPlan && <Field label="Plan preview style" hint="Styling uses closed areas or regions you draw and mark as editable in the constraint editor.">
            {(id, hint) => <Select id={id} aria-describedby={hint} value={styleChoice} onChange={(event) => setStyleChoice(event.target.value as StyleChoice)}>
              <option value="auto">{planStyle ? `Use request · ${PLAN_STYLES[planStyle]}` : "Use request"}</option>
              <option value="technical">Technical linework only</option>
              {Object.entries(PLAN_STYLES).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </Select>}
          </Field>}
          <TransformControls transforms={transforms} onChange={onTransformsChange} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={transforms.length >= 50 && !transforms.some(({ op }) => op === "perspective")}
              onClick={() => { setCorners([]); setPickingCorners((picking) => !picking); }}>Straighten from corners</Button>
            {transforms.length > 0 && <Button size="sm" onClick={() => onTransformsChange(transforms.slice(0, -1))}>Undo preparation edit</Button>}
            <Button size="sm" onClick={() => void getPalette()}>Extract colour palette</Button>
          </div>
          {palette && (palette.length > 0 ? (
            <ul className="flex flex-wrap gap-2" aria-label="Extracted colours">
              {palette.map(({ hex }) => (
                <li className="flex items-center gap-1 text-sm" key={hex}>
                  <span className="size-5 rounded-sm border border-line" style={{ backgroundColor: hex }} />{hex.toUpperCase()}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-ink-muted" role="status">Could not extract colours from this image.</p>)}
          {pickingCorners && (
            <div className="space-y-2">
              <p className="text-sm text-ink-muted" role="status">
                {corners.length === 4 ? "Four corners selected." : `Select the ${cornerLabels[corners.length].toLowerCase()} corner.`}
              </p>
              <CornerPicker imageUrl={imageUrl} width={width} height={height} corners={corners} onChange={setCorners} />
              <div className="flex gap-2">
                <Button size="sm" disabled={corners.length !== 4 || !validCorners(corners)}
                  onClick={() => {
                    onTransformsChange([{ op: "perspective", corners }, ...transforms.filter(({ op }) => op !== "perspective")]);
                    setPickingCorners(false);
                  }}>Apply correction</Button>
                <Button size="sm" onClick={() => setCorners([])}>Clear corners</Button>
              </div>
            </div>
          )}
          {supportsRelativeDepth(imageKind) && (
            <div className="space-y-2 border-t border-line pt-3">
              <p className="text-sm text-ink-muted">
                Estimate relative distance from this view. The first use downloads about {DEPTH_FIRST_USE_MB} MB. Your image is processed on this device.
              </p>
              {depthStage ? (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm" role="status">{depthStage.stage === "estimating" ? "Estimating distance…" :
                    depthStage.stage === "fallback" ? "Switching to the processor…" :
                    depthStage.progress === undefined ? "Loading depth model…" : `Loading depth model… ${depthStage.progress}%`}</span>
                  <Button size="sm" onClick={() => depthRequest.current?.abort()}>Cancel</Button>
                </div>
              ) : (
                <Button size="sm" disabled={!canEstimateDepth()} onClick={getDepth}>
                  {depthAsset ? "Estimate depth again" : "Allow download and estimate depth"}
                </Button>
              )}
              {depthMessage && <p className="text-sm text-ink-muted" role="status">{depthMessage}</p>}
              {depthAsset && <PreparedAssetCard asset={depthAsset} />}
            </div>
          )}
        </div>
      </details>
    </section>
  );
}

async function readImage(url: string, signal?: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Image could not be opened.");
  return response.blob();
}

async function prepareOverlays(
  original: Awaited<ReturnType<typeof decodeReference>>,
  prepared: Awaited<ReturnType<typeof decodeReference>>,
  annotations: Annotation[],
  transforms: Transform[],
): Promise<PreparedAsset[]> {
  if (!annotations.length) return [];
  const { width, height } = prepared;
  const mapped = mapAnnotations(annotations, transforms, original.width, original.height);
  const jobs: Array<[PreparedAsset["role"], Promise<Blob>]> = [
    ["annotated", renderAnnotated(imgToCanvas(prepared), mapped, { width, height })],
    ["constraint_map", renderConstraintMap(mapped, width, height)],
  ];
  if (mapped.some(({ intent }) => intent === "preserve")) jobs.push(["mask_protected", renderMask(mapped, width, height, "preserve")]);
  if (mapped.some(({ intent }) => intent === "modify")) jobs.push(["mask_editable", renderMask(mapped, width, height, "modify")]);
  return Promise.all(jobs.map(async ([role, blob]) => ({ role, blob: await blob, width, height })));
}

function validCorners(points: Pt[]) {
  return points.length === 4 && points.every(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % 4];
    const [ex, ey] = points[(i + 2) % 4];
    return (nx - x) * (ey - y) - (ny - y) * (ex - x) > 0.0001;
  });
}

function CornerPicker({ imageUrl, width, height, corners, onChange }: {
  imageUrl: string; width: number; height: number; corners: Pt[]; onChange(points: Pt[]): void;
}) {
  return (
    <>
      <button type="button" aria-label="Select perspective corner on image" className="relative block max-h-96 max-w-full overflow-hidden rounded-md"
        onClick={(event) => {
          if (!event.detail || corners.length >= 4) return;
          const rect = event.currentTarget.getBoundingClientRect();
          onChange([...corners, [Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
            Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))]]);
        }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imageUrl} alt="Original reference for choosing corners" width={width} height={height}
          className="max-h-96 w-auto max-w-full" />
        {corners.map(([x, y], i) => (
          <span key={cornerLabels[i]} style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
            className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-clay" />
        ))}
      </button>
      {corners.length === 4 && !validCorners(corners) &&
        <p role="status" className="text-sm text-danger">Choose four corners clockwise, starting at the top left.</p>}
    </>
  );
}

export default PreparePanel;
