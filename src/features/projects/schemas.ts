import { z } from "zod";
import { PROJECT_STATUSES } from "@/types/db";
import { STARTER_STAGE_NAMES, slugifyKey } from "./helpers";

const text = (max: number) => z.string().trim().max(max).transform((v) => (v === "" ? null : v));
const date = z.string().trim().regex(/^(\d{4}-\d{2}-\d{2})?$/, "Use a valid date").transform((v) => (v === "" ? null : v));
const num = z.string().trim().transform((v) => (v === "" ? null : Number(v))).refine((v) => v === null || (Number.isFinite(v) && v >= 0 && v < 1e9), "Enter a positive number");

export const projectInput = z.object({
  name: z.string().trim().min(1, "Give the project a name").max(160),
  description: text(4000),
  typology: text(120),
  location: text(200),
  semester: text(40),
  subject: text(120),
  concept: text(4000),
  site_area_m2: num,
  start_date: date,
  submission_date: date,
  status: z.enum(PROJECT_STATUSES),
  custom_properties: z
    .array(z.object({ key: z.string().trim().max(60), value: z.string().trim().max(300) }))
    .max(30)
    .transform((rows) => Object.fromEntries(rows.filter((r) => r.key !== "").map((r) => [r.key, r.value]))),
  starterStages: z.array(z.enum(STARTER_STAGE_NAMES as [string, ...string[]])).max(30).optional(),
}).refine(
  (v) => !v.start_date || !v.submission_date || v.submission_date >= v.start_date,
  { message: "Submission date must be on or after the start date", path: ["submission_date"] },
);
export type ProjectFormInput = z.input<typeof projectInput>;

export const id = z.uuid();
const optDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable();

export const taskInput = z.object({
  projectId: id,
  parentId: id.nullable().optional(),
  title: z.string().trim().min(1, "Give the task a title").max(300),
  notes: text(8000).optional(),
  stage: text(80).optional(),
  priority: z.enum(["low", "normal", "high"]).default("normal"),
  status: z.enum(["todo", "doing", "done"]).default("todo"),
  due_date: optDate.optional(),
});
export type TaskFormInput = z.input<typeof taskInput>;

export const milestoneInput = z.object({
  title: z.string().trim().min(1, "Give the milestone a title").max(200),
  due_date: optDate,
  done: z.boolean().optional(),
});

export const fileInput = z.object({
  projectId: id,
  path: z.string().max(400),
  name: z.string().trim().min(1).max(200),
  mime: z.string().max(100),
  size: z.number().int().positive(),
  kind: z.enum(["image", "drawing", "sketch", "render", "reference", "document", "other"]),
});

export const noteInput = z.object({
  title: z.string().trim().min(1, "A note needs a title").max(200),
  body: z.string().max(20000),
});

export const feedbackInput = z.object({
  feedback_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date"),
  given_by: text(120),
  related_to: text(200),
  feedback: z.string().trim().min(1, "Write the feedback").max(4000),
  required_correction: text(4000),
  priority: z.enum(["low", "normal", "high"]),
  status: z.enum(["open", "in_progress", "resolved"]),
});

export const specInput = z.object({
  projectId: id,
  id: id.optional(),
  label: z.string().trim().min(1, "Give the specification a label").max(120),
  category: z.string().trim().min(1).max(40),
  value: z.string().trim().min(1, "Enter a value").max(2000),
  unit: text(20),
  provenance: z.enum(["confirmed", "extracted", "inferred", "suggested", "unknown"]).default("confirmed"),
  source: text(300),
  protected: z.boolean().default(false),
});
export type SpecFormInput = z.input<typeof specInput>;

export const proposedFact = z.object({
  key: z.string().regex(/^[a-z0-9_.-]{1,80}$/),
  label: z.string().trim().min(1).max(120),
  category: z.string().trim().max(40),
  value: z.string().trim().min(1).max(2000),
  unit: z.string().trim().max(20).nullable(),
  provenance: z.enum(["extracted", "inferred", "suggested"]),
  source: z.string().trim().max(300),
});

export { slugifyKey };
