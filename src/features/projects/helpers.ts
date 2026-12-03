/** Pure helpers (no I/O) shared by server and client code. */

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------- progress
export type Progress = { done: number; total: number; pct: number };

export function computeProgress(tasks: { status: string }[]): Progress {
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === "done").length;
  return { done, total, pct: total === 0 ? 0 : Math.round((done / total) * 100) };
}

// ---------------------------------------------------------------- dates
export function toIso(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function daysLeftLabel(days: number) {
  if (days === 0) return "Due today";
  if (days === 1) return "1 day left";
  if (days > 1) return `${days} days left`;
  if (days === -1) return "1 day overdue";
  return `${-days} days overdue`;
}

export type DateBucket = "overdue" | "today" | "week" | "later";
export const DATE_BUCKET_LABELS: Record<DateBucket, string> = {
  overdue: "Overdue",
  today: "Today",
  week: "Next 7 days",
  later: "Later",
};

/** Groups dated items by distance from `todayIso`. Items keep their input order inside a bucket. */
export function groupByDate<T extends { due_date: string }>(items: T[], todayIso: string) {
  const t = Date.parse(`${todayIso}T00:00:00Z`);
  const out: Record<DateBucket, T[]> = { overdue: [], today: [], week: [], later: [] };
  for (const item of items) {
    const diff = Math.round((Date.parse(`${item.due_date}T00:00:00Z`) - t) / 86_400_000);
    out[diff < 0 ? "overdue" : diff === 0 ? "today" : diff <= 7 ? "week" : "later"].push(item);
  }
  return out;
}

/** Monday-first month grid: an array of weeks, each 7 ISO dates (days outside the month included). */
export function monthGrid(year: number, month: number) {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const weeks: string[][] = [];
  for (let w = 0; w < 6; w++) {
    const week: string[] = [];
    for (let d = 0; d < 7; d++) week.push(toIso(new Date(year, month, 1 - offset + w * 7 + d)));
    if (w >= 4 && !week.some((iso) => iso.slice(0, 7) === toIso(first).slice(0, 7))) break;
    weeks.push(week);
  }
  return weeks;
}

// ---------------------------------------------------------------- tasks
export const STARTER_TEMPLATES: { stage: string; tasks: string[] }[] = [
  { stage: "Design brief", tasks: ["Read and annotate the brief", "List requirements and constraints"] },
  { stage: "Site analysis", tasks: ["Collect site data and base map", "Climate, sun and wind study", "Context, access and services"] },
  { stage: "Case study", tasks: ["Shortlist two or three case studies", "Redraw plans and note lessons"] },
  { stage: "Literature study", tasks: ["Gather standards and references", "Summarise findings"] },
  { stage: "Area statement", tasks: ["Prepare the area programme", "Check totals against site area"] },
  { stage: "Concept development", tasks: ["Write the concept statement", "Concept sketches"] },
  { stage: "Bubble diagrams", tasks: ["Adjacency matrix", "Bubble diagrams"] },
  { stage: "Zoning", tasks: ["Zoning options on site", "Circulation and access"] },
  { stage: "Form development", tasks: ["Massing studies", "Select the form"] },
  { stage: "Floor plans", tasks: ["Draft floor plans", "Dimension and annotate plans"] },
  { stage: "Sections", tasks: ["Key sections", "Check heights and levels"] },
  { stage: "Elevations", tasks: ["Draft elevations", "Openings and facade detail"] },
  { stage: "Structural considerations", tasks: ["Structural grid", "Column and beam sizing check"] },
  { stage: "Material study", tasks: ["Material palette", "Detail studies"] },
  { stage: "3D modelling", tasks: ["Build the 3D model", "Prepare views"] },
  { stage: "Rendering", tasks: ["Set up cameras and lighting", "Final renders"] },
  { stage: "Presentation sheets", tasks: ["Sheet layout", "Compose and proof sheets"] },
  { stage: "Physical model", tasks: ["Plan model scale and materials", "Build the model"] },
  { stage: "Jury preparation", tasks: ["Prepare the jury talk", "Print and pack submission"] },
];

export const STARTER_STAGE_NAMES = STARTER_TEMPLATES.map((t) => t.stage);

/** Tasks for the selected stages, in template order, positions counted from `startAt`. */
export function buildStarterTasks(selected: string[], startAt = 0) {
  const want = new Set(selected);
  let position = startAt;
  return STARTER_TEMPLATES.filter((t) => want.has(t.stage)).flatMap((t) =>
    t.tasks.map((title) => ({ title, stage: t.stage, position: position++ })),
  );
}

export type TaskLike = { id: string; parent_id: string | null; stage: string | null; position: number };

/** Top-level tasks grouped by stage (template order first, then custom stages, then "No stage"). */
export function groupByStage<T extends TaskLike>(tasks: T[]) {
  const groups = new Map<string, T[]>();
  for (const t of tasks.filter((x) => !x.parent_id).sort((a, b) => a.position - b.position)) {
    const key = t.stage ?? "";
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const order = (s: string) => (s === "" ? 1e6 : STARTER_STAGE_NAMES.indexOf(s) >= 0 ? STARTER_STAGE_NAMES.indexOf(s) : 1e5);
  return [...groups.entries()].sort((a, b) => order(a[0]) - order(b[0])).map(([stage, items]) => ({ stage, items }));
}

// ---------------------------------------------------------------- specs
export function slugifyKey(label: string) {
  const s = label
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
  return s || "spec";
}

/** Numeric text becomes a number, everything else stays text. */
export function parseSpecValue(text: string): string | number {
  const t = text.trim();
  return t !== "" && /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : t;
}

export function specValueText(value: unknown) {
  if (value === null || value === undefined) return "";
  return typeof value === "string" ? value : typeof value === "number" || typeof value === "boolean" ? String(value) : JSON.stringify(value);
}

export function hexColours(text: string) {
  return text.match(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi) ?? [];
}

export const SPEC_CATEGORIES = [
  "Concept", "Site", "Building", "Floors", "Rooms", "Walls", "Openings", "Structure",
  "Materials", "Colours", "Style", "Environment", "Constraints", "Other",
] as const;

export const SPEC_PRESETS: { label: string; category: (typeof SPEC_CATEGORIES)[number]; unit?: string; hint?: string }[] = [
  { label: "Site dimensions", category: "Site", unit: "m", hint: "e.g. 40 x 25" },
  { label: "Building footprint", category: "Building", unit: "m2" },
  { label: "Number of floors", category: "Floors" },
  { label: "Floor-to-floor height", category: "Floors", unit: "m" },
  { label: "Floor-to-ceiling height", category: "Floors", unit: "m" },
  { label: "Wall thickness", category: "Walls", unit: "mm" },
  { label: "Structural grid", category: "Structure", unit: "m", hint: "e.g. 6 x 6" },
  { label: "Door sizes", category: "Openings", unit: "mm", hint: "e.g. 1000 x 2100" },
  { label: "Window sizes", category: "Openings", unit: "mm", hint: "e.g. 1200 x 1200" },
  { label: "Material palette", category: "Materials", hint: "e.g. exposed brick, timber, glass" },
  { label: "Colour palette", category: "Colours", hint: "hex values, e.g. #4f5d43, #f4f2eb" },
  { label: "Architectural style", category: "Style" },
  { label: "Environmental requirements", category: "Environment" },
];

export const PROVENANCE_META = {
  confirmed: { label: "Confirmed", tone: "accent" },
  extracted: { label: "From drawing", tone: "neutral" },
  inferred: { label: "AI-inferred", tone: "warn" },
  suggested: { label: "Suggested", tone: "clay" },
  unknown: { label: "Unknown", tone: "outline" },
} as const;
