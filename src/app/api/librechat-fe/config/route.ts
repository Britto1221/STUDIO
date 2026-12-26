import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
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
    },
    modelSpecs: {
      enforce: false,
      prioritize: true,
      list: [],
    },
  });
}
