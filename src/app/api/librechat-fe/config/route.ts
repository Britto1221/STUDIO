import { NextResponse } from "next/server";
import { OPENROUTER_MODEL_REGISTRY } from "@/lib/openrouter/registry";
import { DEFAULT_VERIFIED_CHAT_MODEL_ID } from "@/lib/chat/execution-contract";

const MODEL_AVATARS = [
  "/model-avatars/avatar-1.jpg",
  "/model-avatars/avatar-2.png",
  "/model-avatars/avatar-3.jpg",
  "/model-avatars/avatar-4.jpg",
  "/model-avatars/avatar-5.jpg",
  "/model-avatars/avatar-6.jpg",
  "/model-avatars/avatar-7.jpg",
  "/model-avatars/avatar-8.jpg",
  "/model-avatars/avatar-9.jpg",
] as const;

export async function GET() {
  const availableModels = OPENROUTER_MODEL_REGISTRY.filter(
    (m) => m.enabled && m.openrouterModelId !== null,
  );

  return NextResponse.json(
    {
      appTitle: "Studio",
    customFooter: "Studio — AI Architectural & 3D Design Workspace",
    socialLogins: [],
    emailLoginEnabled: true,
    registrationEnabled: false,
    passwordResetEnabled: true,
    checkBalance: false,
    showBirthdayIcon: false,
    interface: {
      endpointsMenu: true,
      modelSelect: true,
      parameters: true,
      sidePanel: true,
      presets: false,
      multiConvo: false,
      bookmarks: true,
      prompts: true,
      agents: false,
      temporaryChat: false,
    },
    modelSpecs: {
      enforce: false,
      prioritize: true,
      list: availableModels.map((m, idx) => ({
        name: m.internalId ?? m.displayName.toLowerCase().replace(/\s+/g, "-"),
        label: `${m.displayName}${m.pricing?.inputPerMillionUsd === 0 ? " (Free)" : ""}`,
        description: m.description ?? m.studioRole ?? "Studio model",
        default: m.openrouterModelId === DEFAULT_VERIFIED_CHAT_MODEL_ID,
        iconURL: MODEL_AVATARS[idx % MODEL_AVATARS.length],
        showIconInMenu: true,
        showIconInHeader: true,
        preset: {
          endpoint: "Studio",
          model: m.openrouterModelId,
          modelLabel: m.displayName,
          reasoning_effort: m.defaultEffort,
        },
      })),
    },
    },
    {
      headers: {
        "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
      },
    },
  );
}
