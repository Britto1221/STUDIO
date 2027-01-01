import { z } from "zod";
import { Geometry } from "@/lib/vision/schemas";
import { ClaudeModelId, ReasoningEffort } from "@/lib/claude/registry";

export const ChatAttachment = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(200),
  mime: z.string().min(1).max(120),
  kind: z.enum(["image", "file", "model", "project"]),
  sizeBytes: z.number().int().min(0).optional(),
  dataUrl: z.string().max(400_000).optional(),
  artifactId: z.string().optional(),
  projectId: z.string().optional(),
});
export type ChatAttachment = z.infer<typeof ChatAttachment>;

export const CalculatorFieldSpec = z.object({
  key: z.string(),
  label: z.string(),
  type: z.enum(["number", "select"]),
  unit: z.string().optional(),
  step: z.number().optional(),
  min: z.number().optional(),
  options: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
});
export type CalculatorFieldSpec = z.infer<typeof CalculatorFieldSpec>;

export const CalculatorBlock = z.object({
  type: z.literal("calculator"),
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  subtitle: z.string().optional(),
  inputs: z.record(z.string(), z.unknown()),
  fields: z.array(CalculatorFieldSpec).default([]),
  outcome: z.union([
    z.object({
      ok: z.literal(true),
      summary: z.string(),
      values: z.array(z.object({ label: z.string(), value: z.string(), unit: z.string().optional() })),
      steps: z.array(z.string()).default([]),
      warnings: z.array(z.string()).default([]),
      diagram: z.string().optional(),
    }),
    z.object({
      ok: z.literal(false),
      error: z.string(),
    }),
  ]),
});
export type CalculatorBlock = z.infer<typeof CalculatorBlock>;

export const PaletteBlock = z.object({
  type: z.literal("palette"),
  id: z.string(),
  title: z.string(),
  subtitle: z.string().optional(),
  tone: z.enum(["matcha", "strawberry", "butter", "lavender", "cloud"]).default("matcha"),
  swatches: z.array(
    z.object({
      name: z.string(),
      hex: z.string(),
      material: z.string().optional(),
      finish: z.string().optional(),
      role: z.string().optional(),
    }),
  ),
});
export type PaletteBlock = z.infer<typeof PaletteBlock>;

export const MaterialBoardBlock = z.object({
  type: z.literal("material_board"),
  id: z.string(),
  title: z.string(),
  zones: z.array(
    z.object({
      zone: z.string(),
      material: z.string(),
      finish: z.string(),
      provenance: z.enum(["confirmed", "observed", "inferred", "suggested", "unknown"]),
      notes: z.string().optional(),
    }),
  ),
});
export type MaterialBoardBlock = z.infer<typeof MaterialBoardBlock>;

export const ComparisonBlock = z.object({
  type: z.literal("comparison"),
  id: z.string(),
  title: z.string(),
  columns: z.array(z.string()),
  rows: z.array(
    z.object({
      aspect: z.string(),
      values: z.array(z.string()),
    }),
  ),
  recommendation: z.string().optional(),
});
export type ComparisonBlock = z.infer<typeof ComparisonBlock>;

export const GeometryProtectionBlock = z.object({
  type: z.literal("geometry_protection"),
  id: z.string(),
  title: z.string(),
  preservedCount: z.number().int().min(0),
  unseenNote: z.string().optional(),
  lockedItems: z.array(
    z.object({
      label: z.string(),
      rule: z.string(),
      severity: z.enum(["locked", "caution"]),
    }),
  ),
});
export type GeometryProtectionBlock = z.infer<typeof GeometryProtectionBlock>;

export const ChecklistBlock = z.object({
  type: z.literal("checklist"),
  id: z.string(),
  title: z.string(),
  items: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      detail: z.string().optional(),
      done: z.boolean(),
      tag: z.string().optional(),
    }),
  ),
});
export type ChecklistBlock = z.infer<typeof ChecklistBlock>;

export const TableBlock = z.object({
  type: z.literal("table"),
  id: z.string(),
  title: z.string(),
  headers: z.array(z.string()),
  rows: z.array(z.array(z.string())),
  caption: z.string().optional(),
});
export type TableBlock = z.infer<typeof TableBlock>;

export const Artifact3dBlock = z.object({
  type: z.literal("artifact_3d"),
  id: z.string(),
  previewOnly: z.boolean().optional(),
  sketchUrl: z.string().startsWith("data:image/svg+xml;base64,").optional(),
  sketchLabel: z.string().max(80).optional(),
  artifactId: z.string().optional(),
  title: z.string(),
  subtitle: z.string().optional(),
  summary: z.string(),
  thumbnailUrl: z.string(),
  provenance: z.enum(["confirmed", "observed", "inferred", "suggested"]),
  stats: z.object({
    walls: z.number().int().min(0),
    forms: z.number().int().min(0),
    openings: z.number().int().min(0),
    levels: z.number().int().min(1),
    floorAreaSqm: z.number().nonnegative().optional(),
  }),
  geometry: Geometry,
  cameraState: z
    .object({
      view: z.string().optional(),
      presentation: z.string().optional(),
    })
    .optional(),
});
export type Artifact3dBlock = z.infer<typeof Artifact3dBlock>;

export const ArtifactMonumentBlock = z.object({
  type: z.literal("artifact_monument"),
  id: z.string(),
  artifactId: z.string().optional(),
  title: z.string(),
  monumentId: z.string().regex(/^[a-z0-9-]+$/).max(80),
  revision: z.literal("367d134e375ae20100b2e9b9c0726a014dfe02b4"),
});
export type ArtifactMonumentBlock = z.infer<typeof ArtifactMonumentBlock>;

export const ArtifactSheetBlock = z.object({
  type: z.literal("artifact_sheet"),
  id: z.string(),
  artifactId: z.string().optional(),
  pdfBase64: z.string().max(2_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/).optional(),
  title: z.string(),
  kind: z.string(),
  size: z.string(),
  orientation: z.enum(["portrait", "landscape"]),
  sections: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      text: z.string().optional(),
    }),
  ),
});
export type ArtifactSheetBlock = z.infer<typeof ArtifactSheetBlock>;

export const DocumentBlock = z.object({
  type: z.literal("document"),
  id: z.string(),
  title: z.string(),
  docKind: z.string(),
  sections: z.array(z.object({ heading: z.string(), body: z.string() })),
  copyText: z.string(),
});
export type DocumentBlock = z.infer<typeof DocumentBlock>;

export const ErrorRecoveryBlock = z.object({
  type: z.literal("error_recovery"),
  id: z.string(),
  title: z.string(),
  code: z.string(),
  message: z.string(),
  suggestions: z.array(z.object({ label: z.string(), prompt: z.string() })).default([]),
});
export type ErrorRecoveryBlock = z.infer<typeof ErrorRecoveryBlock>;

export const GenUiBlock = z.discriminatedUnion("type", [
  CalculatorBlock,
  PaletteBlock,
  MaterialBoardBlock,
  ComparisonBlock,
  GeometryProtectionBlock,
  ChecklistBlock,
  TableBlock,
  Artifact3dBlock,
  ArtifactMonumentBlock,
  ArtifactSheetBlock,
  DocumentBlock,
  ErrorRecoveryBlock,
]);
export type GenUiBlock = z.infer<typeof GenUiBlock>;

export const ToolCallSummary = z.object({
  name: z.string(),
  status: z.enum(["ok", "error"]),
  summary: z.string(),
});
export type ToolCallSummary = z.infer<typeof ToolCallSummary>;

export const ChatMessageView = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant", "system"]),
  content: z.string(),
  attachments: z.array(ChatAttachment).default([]),
  blocks: z.array(GenUiBlock).default([]),
  toolCalls: z.array(ToolCallSummary).default([]),
  errorCode: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type ChatMessageView = z.infer<typeof ChatMessageView>;

export const ChatTurnRequest = z.object({
  conversationId: z.string().optional(),
  existingUserMessageId: z.uuid().optional(),
  modelId: ClaudeModelId.optional(),
  effort: ReasoningEffort.optional(),
  projectId: z.uuid().nullable().optional(),
  message: z.string().trim().min(1).max(8000),
  attachments: z.array(ChatAttachment).max(6).default([]),
  activeArtifactId: z.string().optional(),
  activeGeometry: Geometry.optional(),
  toolPreference: z.string().max(60).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant", "system"]),
        content: z.string().max(12_000),
      }),
    )
    .max(24)
    .default([]),
});
export type ChatTurnRequest = z.infer<typeof ChatTurnRequest>;

export const ChatTurnResponse = z.object({
  conversationId: z.string(),
  conversationTitle: z.string(),
  assistantMessage: ChatMessageView,
  savedArtifactId: z.string().nullable().optional(),
});
export type ChatTurnResponse = z.infer<typeof ChatTurnResponse>;
