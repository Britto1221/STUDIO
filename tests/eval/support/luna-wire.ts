import type { Content } from "@google/genai";
import { z } from "zod";
import { ConstructionPlan, Programs, ReferenceConstructionPlan } from "@/lib/vision/construction-schema";
import { SpatialProgram } from "@/lib/vision/spatial-program";

const fullSchemas = new Map(Object.entries({
  create_architectural_program: z.object({ plan: ConstructionPlan }),
  build_reference_model: z.object({ plan: ReferenceConstructionPlan }),
  create_spatial_program: z.object({ program: SpatialProgram }),
  create_reusable_assembly: z.object({ definition: Programs.shape.definitions.element }),
}).map(([name, schema]) => [name, z.toJSONSchema(schema, { io: "input" })]));

function responsesToolSchema(name: string, declared?: object) {
  const full = fullSchemas.get(name);
  if (name !== "create_architectural_program" || !full || !declared) return full ?? declared;
  // Keep full validation constraints for fields exposed by this stage only.
  const advertised = (declared as { properties?: { plan?: { properties?: object } } }).properties?.plan?.properties;
  const plan = full.properties?.plan;
  if (!advertised || !plan || typeof plan !== "object" || !plan.properties) return full;
  const fields = Object.fromEntries(Object.entries(plan.properties).filter(([key]) => key in advertised));
  return { ...full, properties: { ...full.properties, plan: { ...plan, properties: fields, required: plan.required?.filter((key) => key in fields) } } };
}

export type GoogleRequest = {
  contents: Content[];
  systemInstruction: Content;
  tools?: { functionDeclarations?: { name: string; description?: string; parametersJsonSchema?: object }[] }[];
};

type WireUserPart =
  | { type: "input_text"; text: string }
  | { type: "input_image"; image_url: string; detail: "auto" };

export function lunaInput(body: GoogleRequest, model: string) {
  const input = body.contents.flatMap((content) => {
    const role = content.role === "model" ? "assistant" : "user";
    const items: object[] = [];
    let userParts: WireUserPart[] = [];
    const flushUser = () => {
      if (userParts.length) {
        inputPush(userParts);
        userParts = [];
      }
    };
    const inputPush = (parts: WireUserPart[]) => {
      if (parts.length === 1 && parts[0].type === "input_text") {
        items.push({ role, content: parts[0].text });
      } else {
        items.push({ role, content: parts });
      }
    };
    for (const part of content.parts ?? []) {
      if (part.functionCall) {
        flushUser();
        const call = part.functionCall;
        items.push({ type: "function_call", name: call.name, call_id: call.id, arguments: JSON.stringify(call.args ?? {}) });
      } else if (part.functionResponse) {
        flushUser();
        const response = part.functionResponse;
        items.push({ type: "function_call_output", call_id: response.id, output: JSON.stringify(response.response ?? {}) });
      } else if (part.inlineData?.data) {
        if (role !== "user") continue;
        userParts.push({ type: "input_image", image_url: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`, detail: "auto" });
      } else if (part.text) {
        if (role === "user") userParts.push({ type: "input_text", text: part.text });
        else items.push({ role, content: part.text });
      }
    }
    flushUser();
    return items;
  });
  return {
    model, input, instructions: body.systemInstruction.parts?.map(({ text }) => text).filter(Boolean).join("\n"),
    // The Gemini declarations omit some size constraints. The Responses adapter retains them.
    tools: (body.tools ?? []).flatMap((tool) => (tool.functionDeclarations ?? []).map((declaration) => ({
      type: "function", name: declaration.name, description: declaration.description,
      parameters: responsesToolSchema(declaration.name, declaration.parametersJsonSchema), strict: false,
    }))),
  };
}
