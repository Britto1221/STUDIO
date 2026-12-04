import { analyzeVision } from "@/lib/gemini/vision";

export const runtime = "nodejs";
// Multipass recognition makes up to 10 model calls in one request, so the default function duration is too short.
export const maxDuration = 300;
export const POST = analyzeVision;
