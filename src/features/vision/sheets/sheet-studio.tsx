"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Notice, Panel, PanelHeader } from "@/components/ui/misc";
import type { DesignSpec, DrawingPreferences, Geometry, SheetDraft, SpecFact } from "@/lib/vision/schemas";
import { boardCss, SheetBoard, type SheetImage } from "./board";
import { printSheet, sheetPrintDocument } from "./print";
import { sheetImage } from "./image-export";
import { sheetPdf } from "./pdf-export";
import {
  automaticSheetKind, drawingPreferences, drawingStyles, modelSheetContent, sheetDimensions, sheetDraft, sheetRecipes, sheetSectionIds, sheetSections, sheetSizes, sheetTextLimit, sheetTitleLimit,
  SKETCH_VIEWS, type SketchView, type SheetKind, type SheetOrientation, type SheetSectionId, type SheetSize,
} from "./model";

type SheetStudioProps = {
  projectTitle: string;
  kind?: SheetKind;
  initialSize?: SheetSize;
  initialOrientation?: SheetOrientation;
  spec?: DesignSpec | null;
  confirmedFacts?: readonly SpecFact[];
  incompleteDraft?: boolean;
  modelRevision?: number;
  assets?: readonly (SheetImage & { id: string })[];
  geometry?: Geometry | null;
  initialDraft?: SheetDraft;
  onDraftChange?: (draft: SheetDraft) => void;
  onSaveDraft?: (draft: SheetDraft) => Promise<boolean>;
  onUploadImage?: (file: File) => Promise<{ id: string }>;
};

const emptySheetDraft: SheetDraft = {};
const modelViewLabels = {
  exterior: "Exterior view generated from the current model",
  elevation: "Front elevation generated from the current model",
  section: "Section through the centre of the current model",
  overhead: "Overhead model view with roof hidden",
  cutaway: "Axonometric model view with roof hidden",
  interior: "Eye-level interior generated from the current model",
} as const;
type ModelView = keyof typeof modelViewLabels | "upperPlan";
const viewCaptions: Partial<Record<ModelView, string>> = {
  elevation: "Front elevation", section: "Central section", overhead: "Overhead", cutaway: "Roof-off axonometric",
};
const imageViews: Partial<Record<SheetSectionId, ModelView[]>> = {
  exterior: ["exterior"], plans: ["overhead", "upperPlan", "cutaway"], sections_elevations: ["elevation", "section"], interior: ["interior"],
};

export function SheetStudio({ projectTitle, kind, initialSize, initialOrientation, spec, confirmedFacts, incompleteDraft, modelRevision, assets = [], geometry, initialDraft, onDraftChange, onSaveDraft, onUploadImage }: SheetStudioProps) {
  const [localDraft, setLocalDraft] = useState<SheetDraft>(initialDraft ?? {});
  const draftState = onDraftChange ? initialDraft ?? emptySheetDraft : localDraft;
  const draftRef = useRef(draftState);
  useEffect(() => { draftRef.current = draftState; }, [draftState]);
  const [selected, setSelected] = useState<SheetSectionId>();
  const [localImages, setLocalImages] = useState<Partial<Record<SheetSectionId, SheetImage>>>({});
  const [uploading, setUploading] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState<"png" | "jpeg" | "pdf" | "drawings" | "svg" | null>(null);
  const [sketchView, setSketchView] = useState<SketchView>("human-eye");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [modelView, setModelView] = useState<{ geometry: Geometry; images: Partial<Record<ModelView, SheetImage>>; error?: string }>();
  const preview = useRef<HTMLDivElement>(null);
  const printFrame = useRef<HTMLIFrameElement>(null);
  const drawingExport = useRef<AbortController | null>(null);
  const uploads = useRef(new Map<SheetSectionId, string>());
  const live = useRef(false);

  useEffect(() => {
    const registered = uploads.current;
    live.current = true;
    return () => {
      live.current = false;
      printFrame.current?.remove();
      for (const url of registered.values()) URL.revokeObjectURL(url);
      registered.clear();
    };
  }, []);

  useEffect(() => {
    if (!geometry) return;
    const controller = new AbortController();
    const urls: string[] = [];
    void import("./model-view").then(({ presentationModelViews }) => {
      controller.signal.throwIfAborted();
      return presentationModelViews(geometry, controller.signal);
    }).then((captures) => {
      if (controller.signal.aborted) return;
      const images: Partial<Record<ModelView, SheetImage>> = {};
      for (const view of Object.keys(modelViewLabels) as (keyof typeof modelViewLabels)[]) {
        const blob = captures[view];
        if (!blob) continue;
        const src = URL.createObjectURL(blob);
        urls.push(src);
        images[view] = view === "overhead" && captures.hasGroundFloorPlan
          ? { src, label: "Ground-floor plan with named spaces and a metre scale", caption: "Ground-floor plan" }
          : { src, label: modelViewLabels[view], caption: viewCaptions[view] };
      }
      if (captures.upperPlan) {
        const src = URL.createObjectURL(captures.upperPlan.image);
        urls.push(src);
        images.upperPlan = { src, label: `${captures.upperPlan.name} plan with named spaces and a metre scale`, caption: `${captures.upperPlan.name} plan` };
      }
      setModelView({ geometry, images });
    }).catch(() => {
      if (!controller.signal.aborted) setModelView({ geometry, images: {}, error: "The model views could not be generated. Add images to the sheet manually." });
    });
    return () => { controller.abort(); drawingExport.current?.abort(); urls.forEach((url) => URL.revokeObjectURL(url)); };
  }, [geometry]);

  const activeFormat = draftState.kind ?? kind ?? automaticSheetKind(geometry, confirmedFacts);
  const suggestedDrawings = { ...drawingPreferences(spec?.deliverables), northDeg: geometry?.siteEvidence?.northDeg };
  const drawingOptions = draftState.drawing ?? suggestedDrawings;
  const size = draftState.size ?? initialSize ?? "A3";
  const orientation = draftState.orientation ?? initialOrientation ?? "landscape";
  const dpi = draftState.dpi ?? 150;
  const recipe = sheetRecipes[activeFormat];
  const sectionId = selected ?? recipe.sections[0];
  const section = sheetSections[sectionId];
  const remainingSections = sheetSectionIds.filter((id) => !recipe.sections.some((preferred) => preferred === id));
  const draft = useMemo(() => sheetDraft(spec, confirmedFacts), [spec, confirmedFacts]);
  const modelContent = useMemo(() => modelSheetContent(geometry), [geometry]);
  const title = draftState.title ?? (projectTitle || "Untitled project").slice(0, sheetTitleLimit);
  const getText = (id: SheetSectionId) => {
    const proposed = recipe.sections.some((preferred) => preferred === id) || (id === "colours" && recipe.sections.some((preferred) => preferred === "materials")) || spec?.sheetContent?.sections[id]?.trim();
    return draftState.sections?.[id]?.text ?? (proposed ? draft[id] ?? modelContent[id] ?? "" : "");
  };
  const automaticImages = (id: SheetSectionId) => recipe.sections.some((section) => section === id) && !Object.hasOwn(draftState.sections?.[id] ?? {}, "assetId") && modelView?.geometry === geometry
    ? imageViews[id]?.map((view) => modelView?.images[view]).filter((view): view is SheetImage => Boolean(view)) : undefined;
  const getImage = (id: SheetSectionId) => localImages[id] ?? assets.find((asset) => asset.id === draftState.sections?.[id]?.assetId) ?? automaticImages(id)?.[0];
  const sections = [...recipe.sections, ...remainingSections].map((id) => ({ id, text: getText(id).trim(), image: getImage(id), supportingImages: automaticImages(id)?.slice(1) }))
    .filter(({ text, image }) => text || image);
  const viewsPending = Boolean(geometry && modelView?.geometry !== geometry && recipe.sections.some((id) => imageViews[id] && !Object.hasOwn(draftState.sections?.[id] ?? {}, "assetId")));
  const exportDisabled = printing || Boolean(exporting) || uploading || viewsPending || !title.trim();
  const { width, height } = sheetDimensions(size, orientation);

  function updateDraft(patch: Partial<SheetDraft>) {
    const next = { ...draftRef.current, ...patch };
    draftRef.current = next;
    if (onDraftChange) onDraftChange(next);
    else setLocalDraft(next);
  }

  function setDrawingOptions(update: (current: DrawingPreferences) => DrawingPreferences) {
    updateDraft({ drawing: update(draftRef.current.drawing ?? suggestedDrawings) });
  }

  function edit(id: SheetSectionId, patch: { text?: string; assetId?: string | null }) {
    updateDraft({ sections: { ...draftRef.current.sections, [id]: { ...draftRef.current.sections?.[id], ...patch } } });
  }

  async function saveDraft() {
    if (!onSaveDraft || saving) return;
    setSaving(true);
    setStatus("");
    setError("");
    try {
      if (!await onSaveDraft({ ...draftRef.current, title })) throw new Error();
      if (live.current) setStatus("Sheet draft saved.");
    } catch {
      if (live.current) setError("Could not save the sheet draft. Please retry.");
    } finally {
      if (live.current) setSaving(false);
    }
  }

  function setImage(id: SheetSectionId, assetId?: string, upload?: SheetImage) {
    const previous = uploads.current.get(id);
    if (previous) URL.revokeObjectURL(previous);
    if (upload) uploads.current.set(id, upload.src);
    else uploads.current.delete(id);
    setLocalImages((previous) => ({ ...previous, [id]: upload }));
    edit(id, { assetId: assetId ?? null });
  }

  async function uploadImage(id: SheetSectionId, file: File) {
    setError("");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Choose a PNG, JPEG, or WebP image.");
      return;
    }
    setUploading(true);
    const src = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = src;
      await image.decode();
      if (!live.current) {
        URL.revokeObjectURL(src);
        return;
      }
      if (onUploadImage) {
        const saved = await onUploadImage(file);
        URL.revokeObjectURL(src);
        if (live.current) setImage(id, saved.id);
      } else setImage(id, undefined, { src, label: file.name });
    } catch {
      URL.revokeObjectURL(src);
      if (live.current) setError("This image could not be saved or opened. Check the file and connection, then try again.");
    } finally {
      if (live.current) setUploading(false);
    }
  }

  async function exportPdf() {
    if (!preview.current || printing) return;
    printFrame.current?.remove();
    const frame = document.createElement("iframe");
    printFrame.current = frame;
    frame.title = "Presentation sheet print preview";
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("sandbox", "allow-same-origin allow-modals");
    frame.tabIndex = -1;
    frame.style.cssText = "position:fixed;left:-10000px;top:0;width:1px;height:1px;border:0";
    setPrinting(true);
    setError("");
    setStatus("Choose Save as PDF in the print dialog.");
    try {
      await printSheet(frame, sheetPrintDocument(preview.current.innerHTML, title, size, orientation), size, orientation);
    } catch (reason) {
      frame.remove();
      if (live.current) {
        setStatus("");
        setError(reason instanceof Error ? reason.message : "The sheet could not be printed.");
      }
    } finally {
      if (live.current) setPrinting(false);
    }
  }

  async function exportFile(format: "png" | "jpeg" | "pdf" | "drawings" | "svg") {
    if (exporting || (format === "drawings" || format === "svg" ? !geometry : !preview.current)) return;
    setExporting(format);
    setError("");
    setStatus("");
    const controller = new AbortController();
    try {
      let blob: Blob;
      const filename = title.trim().replace(/[\\/:*?"<>|]/g, "-") || "presentation-sheet";
      if (format === "drawings" && geometry) {
        drawingExport.current = controller;
        const { drawingSetPdf } = await import("./drawing-set");
        controller.signal.throwIfAborted();
        blob = await drawingSetPdf(geometry, title.trim(), size, orientation, controller.signal, {
          ...drawingOptions, exteriorStudies: drawingOptions.exteriorStudies ?? drawingOptions.style === "technical", revision: modelRevision,
        });
      } else if (format === "svg" && geometry) {
        drawingExport.current = controller;
        const { modelSketchSvg } = await import("./vector-sketch");
        controller.signal.throwIfAborted();
        blob = new Blob([modelSketchSvg(geometry, title, sketchView, drawingOptions.scale, controller.signal)], { type: "image/svg+xml" });
      } else if (preview.current) {
        const image = await sheetImage(preview.current, size, orientation, dpi, format === "jpeg" ? "jpeg" : "png");
        blob = format === "pdf" ? await sheetPdf(image, size, orientation) : image;
      } else return;
      if (!live.current || controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = format === "drawings" ? `${filename}-drawing-set.pdf`
        : format === "svg" ? `${filename}-${sketchView}.svg` : `${filename}.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setStatus(format === "drawings" ? "Drawing set PDF download prepared." : `${format.toUpperCase()} download prepared.`);
    } catch (reason) {
      if (live.current && !controller.signal.aborted) setError(reason instanceof Error ? reason.message : "The sheet could not be exported.");
    } finally {
      if (drawingExport.current === controller) drawingExport.current = null;
      if (live.current) setExporting(null);
    }
  }

  return (
    <Panel className="mt-5 min-w-0">
      <PanelHeader title="Presentation sheet" />
      <div className="grid gap-4 p-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
          <Field label="Sheet type">{(id) => <Select id={id} value={activeFormat} onChange={(event) => {
            updateDraft({ kind: event.target.value as SheetKind });
            setSelected(undefined);
          }}>
            {Object.entries(sheetRecipes).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
          </Select>}</Field>
          <Field label="Paper size">{(id) => <Select id={id} value={size} onChange={(event) => updateDraft({ size: event.target.value as SheetSize })}>
            {Object.keys(sheetSizes).map((paper) => <option key={paper}>{paper}</option>)}
          </Select>}</Field>
          <Field label="Raster export resolution">{(id) => <Select id={id} value={dpi} onChange={(event) => {
            const value = Number(event.target.value);
            if (value === 150 || value === 200 || value === 300) updateDraft({ dpi: value });
          }}>
            <option value={150}>150 DPI</option>
            <option value={200}>200 DPI</option>
            <option value={300}>300 DPI</option>
          </Select>}</Field>
          <Field label="Orientation">{(id) => <Select id={id} value={orientation} onChange={(event) => updateDraft({ orientation: event.target.value === "portrait" ? "portrait" : "landscape" })}>
            <option value="portrait">Portrait</option>
            <option value="landscape">Landscape</option>
          </Select>}</Field>
          <div className="flex flex-wrap gap-2">
            {onSaveDraft ? <Button disabled={saving || uploading || !title.trim()} onClick={() => void saveDraft()}>
              {saving ? "Saving…" : "Save sheet draft"}
            </Button> : null}
            <Button disabled={exportDisabled} onClick={() => void exportFile("png")}>
              <Download aria-hidden />{exporting === "png" ? "Preparing image…" : "Download PNG"}
            </Button>
            <Button disabled={exportDisabled} onClick={() => void exportFile("jpeg")}>
              <Download aria-hidden />{exporting === "jpeg" ? "Preparing JPEG…" : "Download JPEG"}
            </Button>
            <Button disabled={exportDisabled} onClick={() => void exportFile("pdf")}>
              <Download aria-hidden />{exporting === "pdf" ? "Preparing PDF…" : "Download PDF"}
            </Button>
            {geometry ? <Button disabled={exportDisabled} onClick={() => void exportFile("drawings")}>
              <Download aria-hidden />{exporting === "drawings" ? "Preparing drawings…" : "Download drawing set PDF"}
            </Button> : null}
            <Button variant="primary" disabled={exportDisabled} onClick={() => void exportPdf()}>
              <Printer aria-hidden />{printing ? "Preparing PDF…" : "Print / Save as PDF"}
            </Button>
          </div>
        </div>
        {geometry ? <details>
          <summary className="cursor-pointer text-sm font-medium">Drawing set options</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Field label="Drawing style">{(id) => <Select id={id} value={drawingOptions.style}
              onChange={(event) => setDrawingOptions((options) => ({ ...options, style: event.target.value as DrawingPreferences["style"] }))}>
              {Object.entries(drawingStyles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>}</Field>
            <Field label="Vector sketch view">{(id) => <Select id={id} value={sketchView}
              onChange={(event) => setSketchView(event.target.value as SketchView)}>
              {Object.entries(SKETCH_VIEWS).map(([view, name]) => <option key={view} value={view}>{name}</option>)}
            </Select>}</Field>
            <Button disabled={Boolean(exporting) || !geometry} onClick={() => void exportFile("svg")}>
              <Download aria-hidden />{exporting === "svg" ? "Preparing sketch…" : "Download editable SVG"}
            </Button>
            <Field label="Drawing scale">{(id) => <Select id={id} value={drawingOptions.scale ?? ""}
              onChange={(event) => setDrawingOptions((options) => ({ ...options, scale: (Number(event.target.value) || undefined) as DrawingPreferences["scale"] }))}>
              <option value="">Fit to paper</option>
              {[20, 50, 100, 200, 500].map((scale) => <option key={scale} value={scale}>1:{scale}</option>)}
            </Select>}</Field>
            {([{ id: "cutA", label: "Section A-A position" }, { id: "cutB", label: "Section B-B position" }] as const).map(({ id: cut, label }) =>
              <Field key={cut} label={label}>{(id) => <Select id={id} value={drawingOptions[cut] ?? 0.5}
                onChange={(event) => setDrawingOptions((options) => ({ ...options, [cut]: Number(event.target.value) }))}>
                {[0.25, 0.5, 0.75].map((position) => <option key={position} value={position}>{position * 100}% of footprint</option>)}
              </Select>}</Field>)}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={drawingOptions.perspectives ?? false} onChange={(event) => {
                const perspectives = event.target.checked;
                setDrawingOptions((options) => ({ ...options, perspectives }));
              }} />
              Include sectional perspectives
            </label>
            {drawingOptions.style !== "colour" ? <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={drawingOptions.exteriorStudies ?? drawingOptions.style === "technical"} onChange={(event) => {
                const exteriorStudies = event.target.checked;
                setDrawingOptions((options) => ({ ...options, exteriorStudies }));
              }} />
              Include vector exterior studies
            </label> : null}
            {(geometry.levels?.length ?? 0) > 1 ? <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={drawingOptions.exploded ?? false} onChange={(event) => {
                const exploded = event.target.checked;
                setDrawingOptions((options) => ({ ...options, exploded }));
              }} />
              Include exploded axonometric
            </label> : null}
            <Field label="Known north angle" hint="Degrees clockwise from the top of the plan. Leave blank if unspecified.">{(id, describedBy) =>
              <Input id={id} aria-describedby={describedBy} type="number" value={drawingOptions.northDeg ?? ""} min={-360} max={360}
                onChange={(event) => {
                  const input = event.currentTarget;
                  const northDeg = input.value && input.validity.valid ? input.valueAsNumber : undefined;
                  setDrawingOptions((options) => ({ ...options, northDeg }));
                }} />}</Field>
          </div>
        </details> : null}
        {status ? <p className="text-sm text-ink-muted" role="status">{status}</p> : null}
        {Object.values(localImages).some(Boolean) ? <p className="text-sm text-ink-muted">Uploaded sheet images stay in this browser view; add them again after reopening the session.</p> : null}
        {viewsPending ? <p className="text-sm text-ink-muted" role="status">Generating model views…</p> : null}
        {modelView?.geometry === geometry && modelView?.error ? <p className="text-sm text-ink-muted" role="status">{modelView.error}</p> : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(15rem,1fr)_minmax(0,2fr)]">
          <div className="grid min-w-0 content-start gap-3">
            <Field label="Project title">{(id) => <Input id={id} value={title} maxLength={sheetTitleLimit}
              onChange={(event) => updateDraft({ title: event.target.value })} />}</Field>
            <Field label="Edit section">{(id) => <Select id={id} value={sectionId} onChange={(event) => setSelected(event.target.value as SheetSectionId)}>
              <optgroup label="Suggested for this sheet">
                {recipe.sections.map((id) => <option key={id} value={id}>{sheetSections[id].label}</option>)}
              </optgroup>
              <optgroup label="Additional sections">
                {remainingSections.map((id) => <option key={id} value={id}>{sheetSections[id].label}</option>)}
              </optgroup>
            </Select>}</Field>
            <Field label={section.label} hint={sectionId === "form_evolution" ? "Use one confirmed stage per line for a sequence diagram." : undefined}>
              {(id, describedBy) => <Textarea id={id} aria-describedby={describedBy} key={sectionId} value={getText(sectionId)} maxLength={sheetTextLimit}
                onChange={(event) => edit(sectionId, { text: event.target.value })} />}
            </Field>
            {"image" in section ? (
              <div className="grid min-w-0 gap-2">
                {assets.length ? <Field label="Use a session image">{(id) => <Select id={id} value={draftState.sections?.[sectionId]?.assetId ?? ""} disabled={uploading}
                  onChange={(event) => setImage(sectionId, event.target.value || undefined)}>
                  <option value="">Choose a session image</option>
                  {assets.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                </Select>}</Field> : null}
                <Field label={getImage(sectionId) ? "Replace image" : "Add image"}>{(id) => <input id={id} type="file" key={sectionId}
                  accept="image/png,image/jpeg,image/webp" disabled={uploading} className="w-full text-sm file:mr-2 file:min-h-10 file:rounded-md file:border file:border-line file:bg-surface file:px-3 file:text-ink"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (file) void uploadImage(sectionId, file);
                  }} />}</Field>
                {getImage(sectionId) ? <Button className="justify-self-start" disabled={uploading} onClick={() => setImage(sectionId)}>Remove image</Button> : null}
              </div>
            ) : null}
          </div>
          <div className="min-w-0 rounded-md border border-line bg-surface p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm">
              <span className="font-medium text-ink">Preview</span>
              <span className="num text-ink-muted">{size} · {width} × {height} mm</span>
            </div>
            <style>{boardCss}</style>
            <div ref={preview} className={`mx-auto w-full shadow-md ${orientation === "portrait" ? "max-w-lg" : ""}`}>
              <SheetBoard title={title} kind={activeFormat} size={size} orientation={orientation} sections={sections} incompleteDraft={incompleteDraft} />
            </div>
          </div>
        </div>
      </div>
    </Panel>
  );
}
