/**
 * Row types mirroring supabase/migrations. Hand-maintained (no generator in this repo):
 * update together with any migration.
 */
export type Profile = {
  id: string;
  display_name: string | null;
  theme: "system" | "light" | "dark";
  units: "metric" | "imperial";
  ai_enabled: boolean;
  ai_consent_at: string | null;
  memory_enabled: boolean;
  dashboard: { hidden?: string[] };
  storage_bytes: number;
  created_at: string;
  updated_at: string;
};

export const PROJECT_STATUSES = ["planning", "active", "review", "submitted", "archived"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export type Project = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  typology: string | null;
  location: string | null;
  semester: string | null;
  subject: string | null;
  concept: string | null;
  site_area_m2: number | null;
  start_date: string | null;
  submission_date: string | null;
  status: ProjectStatus;
  cover_path: string | null;
  custom_properties: Record<string, string>;
  last_opened_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TaskStatus = "todo" | "doing" | "done";
export type Priority = "low" | "normal" | "high";

export type ProjectTask = {
  id: string;
  user_id: string;
  project_id: string;
  parent_id: string | null;
  title: string;
  notes: string | null;
  stage: string | null;
  status: TaskStatus;
  priority: Priority;
  due_date: string | null;
  position: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ProjectMilestone = {
  id: string;
  user_id: string;
  project_id: string;
  title: string;
  due_date: string | null;
  done: boolean;
  created_at: string;
};

export type FileKind = "image" | "drawing" | "sketch" | "render" | "reference" | "document" | "other";
export type ProjectFile = {
  id: string;
  user_id: string;
  project_id: string;
  storage_path: string;
  name: string;
  mime: string;
  size_bytes: number;
  kind: FileKind;
  created_at: string;
};

export type ProjectNote = {
  id: string;
  user_id: string;
  project_id: string;
  title: string;
  body: string;
  created_at: string;
  updated_at: string;
};

export type ProjectFeedback = {
  id: string;
  user_id: string;
  project_id: string;
  feedback_date: string;
  given_by: string | null;
  related_to: string | null;
  feedback: string;
  required_correction: string | null;
  priority: Priority;
  status: "open" | "in_progress" | "resolved";
  created_at: string;
  updated_at: string;
};

export type SpecProvenance = "confirmed" | "extracted" | "inferred" | "suggested" | "unknown";
export type ProjectSpec = {
  id: string;
  user_id: string;
  project_id: string;
  key: string;
  label: string;
  category: string;
  value: unknown;
  unit: string | null;
  provenance: SpecProvenance;
  source: string | null;
  protected: boolean;
  created_at: string;
  updated_at: string;
};

export type CalculatorEntry = {
  id: string;
  user_id: string;
  calculator: string;
  label: string | null;
  inputs: Record<string, unknown>;
  result: Record<string, unknown>;
  summary: string;
  project_id: string | null;
  created_at: string;
};

export type VisionStage = "input" | "analysis" | "clarify" | "constraints" | "prepare" | "geometry" | "prompt" | "verify";
export type VisionSession = {
  id: string;
  user_id: string;
  project_id: string | null;
  title: string;
  task_mode: string;
  depth: "quick" | "guided" | "precision";
  instruction: string;
  stage: VisionStage;
  state: unknown; // parse with SessionState
  ai_calls: number;
  created_at: string;
  updated_at: string;
};

export type VisionAssetRole =
  | "source"
  | "cleaned"
  | "annotated"
  | "constraint_map"
  | "mask_editable"
  | "mask_protected"
  | "geometry"
  | "render"
  | "reference";
export type VisionAsset = {
  id: string;
  user_id: string;
  session_id: string;
  role: VisionAssetRole;
  storage_path: string;
  name: string;
  mime: "image/png" | "image/jpeg" | "image/webp";
  size_bytes: number;
  width: number | null;
  height: number | null;
  created_at: string;
};

export type VisionPromptVersion = {
  id: string;
  user_id: string;
  session_id: string;
  target: "general" | "chatgpt" | "gemini" | "midjourney" | "sd-flux";
  label: string | null;
  concise: string;
  detailed: string;
  constraints_text: string;
  negative: string | null;
  edited: boolean;
  created_at: string;
};

export type VisionVerification = {
  id: string;
  user_id: string;
  session_id: string;
  render_asset_id: string | null;
  report: unknown; // parse with VerificationReport
  created_at: string;
};

export type ConversationRow = {
  id: string;
  user_id: string;
  project_id: string | null;
  title: string;
  summary: string | null;
  model_id: string | null;
  active_leaf_message_id?: string | null;
  archived: boolean;
  created_at: string;
  updated_at: string;
};

export type ChatMessageRole = "user" | "assistant" | "system";
export type ChatMessageStatus = "pending" | "streaming" | "completed" | "cancelled" | "error";
export type ChatMessageRow = {
  id: string;
  user_id: string;
  conversation_id: string;
  parent_message_id?: string | null;
  branch_id?: string | null;
  is_active_branch?: boolean;
  model_name?: string | null;
  reasoning_effort?: "low" | "medium" | "high" | null;
  token_usage?: Record<string, unknown> | null;
  status?: ChatMessageStatus;
  role: ChatMessageRole;
  content: string;
  attachments: unknown[];
  blocks: unknown[];
  tool_calls: unknown[];
  error_code: string | null;
  created_at: string;
};

export type ArtifactKind =
  | "3d_model"
  | "palette"
  | "material_board"
  | "calculation"
  | "sheet"
  | "comparison"
  | "document"
  | "render"
  | "checklist";

export type ArtifactRow = {
  id: string;
  user_id: string;
  conversation_id: string | null;
  message_id: string | null;
  project_id: string | null;
  kind: ArtifactKind;
  title: string;
  summary: string;
  version: number;
  parent_id: string | null;
  payload: Record<string, unknown>;
  thumbnail_url: string | null;
  camera_state: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
};
