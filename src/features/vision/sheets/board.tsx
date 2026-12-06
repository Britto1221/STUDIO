import type { CSSProperties } from "react";
import { sheetDimensions, sheetRecipes, sheetSections, type SheetKind, type SheetOrientation, type SheetSectionId, type SheetSize } from "./model";

export type SheetImage = { label: string; src: string; caption?: string };
export type SheetSection = { id: SheetSectionId; text?: string; image?: SheetImage; supportingImages?: SheetImage[] };

export function SheetBoard({ title, kind, size, orientation, sections, incompleteDraft }: {
  title: string;
  kind: SheetKind;
  size: SheetSize;
  orientation: SheetOrientation;
  sections: SheetSection[];
  incompleteDraft?: boolean;
}) {
  const { width, height } = sheetDimensions(size, orientation);
  const recipe = sheetRecipes[kind];
  return (
    <div className="vision-sheet-paper" style={{ "--sheet-height": `${100 * height / width}cqw` } as CSSProperties}>
      <article className="vision-sheet" data-kind={kind} data-orientation={orientation} aria-label="Sheet preview">
        <header className="vision-sheet-heading">
          <p>{incompleteDraft ? "Incomplete design draft" : recipe.label}</p>
          <h3>{title}</h3>
        </header>
        <div className="vision-sheet-content">
          {sections.map(({ id, text, image, supportingImages = [] }) => {
            const stages = id === "form_evolution" && !image ? text?.split(/\n|→/).map((stage) => stage.trim()).filter(Boolean) ?? [] : [];
            const swatches = id === "colours" ? [...new Set(text?.match(/#[0-9a-f]{6}\b/gi))].slice(0, 12) : [];
            return (
              <section className="vision-sheet-section" data-section={id} data-main={id === recipe.main} data-pair={supportingImages.length > 0} key={id}>
                <h4>{id === "plans" && image?.label === "Overhead model view with roof hidden" ? "Overhead model view" : sheetSections[id].label}</h4>
                {image ? (
                  <div className="vision-sheet-image" data-pair={supportingImages.length > 0} data-count={1 + supportingImages.length}>
                    {[image, ...supportingImages].map((view) => (
                      <figure key={view.label}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={view.src} alt={view.label} />
                        {view.caption ? <figcaption>{view.caption}</figcaption> : null}
                      </figure>
                    ))}
                  </div>
                ) : null}
                {swatches.length ? <svg role="img" aria-label="Colour swatches" viewBox={`0 0 ${swatches.length * 20} 12`} className="vision-sheet-swatches">
                  {swatches.map((colour, index) => <rect key={colour} x={index * 20} y="0" width="18" height="12" fill={colour} />)}
                </svg> : null}
                {stages.length > 1 && stages.length <= 6 ? (
                  <ol className="vision-sheet-stages">
                    {stages.map((stage, index) => <li key={index}>
                      {index > 0 ? <svg aria-hidden="true" viewBox="0 0 14 14"><path d="M2 7h10M8 3l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg> : null}
                      <span>{stage}</span>
                    </li>)}
                  </ol>
                ) : text ? <p>{text}</p> : null}
              </section>
            );
          })}
        </div>
      </article>
    </div>
  );
}

// Shared by the preview and the isolated print document. Use board-width units to keep both compositions identical.
export const boardCss = `
.vision-sheet-paper { container-type: inline-size; color-scheme: light; }
.vision-sheet, .vision-sheet * { box-sizing: border-box; }
.vision-sheet {
  --sheet-accent: #4f5d43;
  --sheet-rule: #d6d0c3;
  --sheet-panel: #f2efe7;
  display: flex;
  flex-direction: column;
  min-height: var(--sheet-height);
  padding: 4.5cqw;
  background: #fbfaf6;
  color: #23241e;
  font: 400 1.7cqw/1.4 Arial, sans-serif;
  overflow-wrap: anywhere;
}
.vision-sheet[data-orientation="landscape"] { font-size: 1.3cqw; padding: 3.5cqw; }
.vision-sheet[data-kind="site_analysis_sheet"] { --sheet-accent: #3c5c5c; --sheet-panel: #edf0e9; }
.vision-sheet[data-kind="competition_sheet"] { --sheet-accent: #313e45; --sheet-panel: #ecefed; }
.vision-sheet[data-kind="material_study_sheet"] { --sheet-accent: #783f31; --sheet-panel: #f2e9e0; }
.vision-sheet[data-kind="portfolio_sheet"] { --sheet-accent: #282827; --sheet-panel: #efeeeb; }
.vision-sheet :is(h3, h4, p, ol) { margin: 0; }
.vision-sheet-heading { padding: 2cqw 0 3cqw; border-top: 0.4cqw solid var(--sheet-accent); }
.vision-sheet-heading p, .vision-sheet-section h4 { color: var(--sheet-accent); font-size: 0.82em; font-weight: 700; letter-spacing: 0.09em; text-transform: uppercase; }
.vision-sheet-heading h3 { margin-top: 0.8cqw; font: 500 6cqw/1.03 Georgia, serif; letter-spacing: -0.035em; }
.vision-sheet[data-orientation="landscape"] h3 { font-size: 4.8cqw; }
.vision-sheet-content {
  display: grid;
  align-content: start;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2.5cqw;
  flex: 1;
  padding-bottom: 2cqw;
  border-bottom: 0.15cqw solid var(--sheet-rule);
}
.vision-sheet[data-orientation="landscape"] .vision-sheet-content { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.8cqw; }
.vision-sheet[data-kind="competition_sheet"][data-orientation="landscape"] .vision-sheet-content {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.vision-sheet[data-kind="competition_sheet"][data-orientation="landscape"]:has([data-pair="true"]) .vision-sheet-content {
  grid-auto-flow: dense;
  row-gap: 1.25cqw;
}
.vision-sheet[data-kind="competition_sheet"][data-orientation="landscape"]:has([data-pair="true"]) .vision-sheet-heading {
  padding-block: 1.5cqw 2cqw;
}
.vision-sheet[data-kind="competition_sheet"][data-orientation="landscape"] .vision-sheet-section[data-main="true"] {
  grid-column: span 3;
}
.vision-sheet[data-kind="competition_sheet"][data-orientation="landscape"] .vision-sheet-section[data-pair="true"] {
  grid-column: span 2;
}
.vision-sheet[data-kind="competition_sheet"][data-orientation="landscape"]:has([data-pair="true"]) .vision-sheet-section[data-main="true"] { order: -3; }
.vision-sheet[data-kind="competition_sheet"][data-orientation="landscape"]:has([data-pair="true"]) .vision-sheet-section[data-section="interior"] { order: -2; }
.vision-sheet[data-kind="competition_sheet"][data-orientation="landscape"]:has([data-pair="true"]) .vision-sheet-section[data-pair="true"] { order: -1; }
.vision-sheet[data-kind="competition_sheet"][data-orientation="landscape"]:has([data-pair="true"]) .vision-sheet-section[data-section="annotations"] {
  grid-column: 1 / -1;
  order: 1;
}
.vision-sheet-section { min-width: 0; border-top: 0.15cqw solid var(--sheet-rule); padding-top: 0.8cqw; break-inside: avoid; }
.vision-sheet-section[data-main="true"] { grid-column: span 2; }
.vision-sheet-section p { margin-top: 0.65cqw; white-space: pre-wrap; }
.vision-sheet-image { height: 21cqw; margin-top: 0.7cqw; background: var(--sheet-panel); }
.vision-sheet-section[data-main="true"] .vision-sheet-image { height: 34cqw; }
.vision-sheet[data-orientation="landscape"] .vision-sheet-image { height: 11cqw; }
.vision-sheet[data-orientation="landscape"] .vision-sheet-section[data-main="true"] .vision-sheet-image { height: 21cqw; }
.vision-sheet[data-kind="competition_sheet"][data-orientation="landscape"] .vision-sheet-image { height: 9cqw; }
.vision-sheet[data-kind="competition_sheet"][data-orientation="landscape"] .vision-sheet-section[data-main="true"] .vision-sheet-image { height: 18cqw; }
.vision-sheet-image img { display: block; width: 100%; height: 100%; object-fit: contain; }
.vision-sheet-image figure { display: grid; grid-template-rows: minmax(0, 1fr) auto; height: 100%; min-width: 0; min-height: 0; margin: 0; }
.vision-sheet-image figcaption { padding: 0.15cqw 0.35cqw; font-size: 0.72em; }
.vision-sheet-image[data-pair="true"] {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-rows: minmax(0, 1fr);
  gap: 0.35cqw;
  overflow: hidden;
}
.vision-sheet-image[data-pair="true"] img { min-height: 0; min-width: 0; }
.vision-sheet-image[data-count="3"] { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.vision-sheet[data-kind="competition_sheet"][data-orientation="landscape"]:has([data-pair="true"]) .vision-sheet-section[data-main="true"] .vision-sheet-image { height: 16cqw; }
.vision-sheet[data-kind="competition_sheet"][data-orientation="landscape"]:has([data-pair="true"]) { font-size: 1.15cqw; padding: 2.8cqw; }
.vision-sheet[data-kind="competition_sheet"][data-orientation="landscape"]:has([data-pair="true"]) .vision-sheet-heading h3 { font-size: 4.2cqw; }
.vision-sheet[data-kind="competition_sheet"][data-orientation="landscape"]:has([data-pair="true"]) .vision-sheet-image { height: 8cqw; }
.vision-sheet[data-kind="competition_sheet"][data-orientation="landscape"] .vision-sheet-image[data-count="3"] { height: 9.5cqw; }
.vision-sheet[data-kind="competition_sheet"][data-orientation="landscape"]:has([data-pair="true"]) .vision-sheet-section[data-main="true"] .vision-sheet-image { height: 14cqw; }
.vision-sheet-swatches { display: block; max-width: 70%; height: 1.8cqw; margin-top: 0.7cqw; }
.vision-sheet .vision-sheet-stages {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 13cqw), 1fr));
  gap: 0.7cqw;
  padding: 0;
  list-style: none;
  margin-top: 0.7cqw;
}
.vision-sheet-stages li { display: flex; gap: 0.55cqw; padding: 0.85cqw; border-top: 0.2cqw solid var(--sheet-accent); background: var(--sheet-panel); }
.vision-sheet-stages svg { margin-top: 0.2em; width: 1em; height: 1em; flex: none; color: var(--sheet-accent); }
`;
