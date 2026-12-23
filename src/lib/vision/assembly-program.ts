import type { ConstructionPlan } from "./construction-schema";
import { evaluateExpression, ExpressionError } from "./expr";
import { measurePath, sampleSpine } from "../geometry/parametric-form";
import { resolveLoftProfiles, type FormInstance } from "../geometry/form-schema";

type Point = [number, number];
type Point3 = [number, number, number];
type Program = NonNullable<ConstructionPlan["programs"]>;
type Placement = NonNullable<Program["definitions"][number]["instances"]>[number];
type Root = Program["instances"][number];
type Instruction = NonNullable<ConstructionPlan["forms"]>[number];
type EntryForm = NonNullable<Program["definitions"][number]["forms"]>[number]["form"];
type PlacedForm = Omit<Instruction, "finish"> & { id: string; displayLabel: string; finish?: { material: string; color?: string }; instances?: FormInstance[] };
type ComponentEntry = NonNullable<Program["definitions"][number]["components"]>[number]["component"];
type PlacedComponent = ComponentEntry & { id: string; displayLabel: string; assembly?: string; level?: number; visibleIn?: number[] };
type Assembly = { id: string; label: string; parentId?: string; parentName?: string; role: NonNullable<Program["definitions"][number]["role"]> };
type Frame = { point: (p: Point) => Point; offset: number; scale: number; heading: number; sign: 1 | -1; origin: Point };

const identity: Frame = { point: (p) => p, offset: 0, scale: 1, heading: 0, sign: 1, origin: [0, 0] };
const turn = ([x, y]: Point, angle: number): Point => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
class ProgramError extends Error {}

type SamplePose = { at: Point; dz: number; headingDeg: number; scale: number; sign: 1 | -1 };

function sampleArrayPoses(placement: Placement): SamplePose[] {
  const { linear, radial, pathArray, surfaceArray } = placement;
  const baseRot = placement.rotation ?? 0;
  const baseScale = placement.scale ?? 1;
  const sign: 1 | -1 = placement.mirror ? -1 : 1;

  if (pathArray) {
    const pts = sampleSpine({ curve: pathArray.curve, points: pathArray.points } as Parameters<typeof sampleSpine>[0]);
    const path = measurePath(pts);
    if (pts.length < 2 || path.length < 1e-6) throw new ProgramError(`${placement.key} pathArray has zero length.`);
    const zList = pathArray.elevations;
    if (zList && zList.length !== pathArray.points.length) throw new ProgramError(`${placement.key} pathArray elevations must match points.`);
    const zAt = (t: number) => {
      if (!zList?.length) return 0;
      const s = t * (zList.length - 1);
      const idx = Math.min(zList.length - 2, Math.max(0, Math.floor(s)));
      return mix(zList[idx], zList[idx + 1], s - idx);
    };
    const count = pathArray.count;
    return Array.from({ length: count }, (_, i) => {
      const t = path.closed ? i / count : i / (count - 1);
      const { point, angle } = path.frame(t * path.length);
      return {
        at: [placement.at[0] + point[0], placement.at[1] + point[1]],
        dz: zAt(t),
        headingDeg: baseRot + (pathArray.alignTangent ? (angle * 180) / Math.PI : 0),
        scale: baseScale,
        sign,
      };
    });
  }

  if (surfaceArray) {
    const [p00, p10, p11, p01] = surfaceArray.corners;
    const lerp3 = (a: Point3, b: Point3, t: number): Point3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
    const poses: SamplePose[] = [];
    for (let u = 0; u < surfaceArray.uCount; u++) {
      const tu = (u + 0.5) / surfaceArray.uCount;
      for (let v = 0; v < surfaceArray.vCount; v++) {
        const tv = (v + 0.5) / surfaceArray.vCount;
        const bot = lerp3(p00, p10, tu);
        const top = lerp3(p01, p11, tu);
        const p = lerp3(bot, top, tv);
        const tangent = [p10[0] - p00[0], p10[1] - p00[1]];
        const angle = Math.atan2(tangent[1], tangent[0]);
        poses.push({
          at: [placement.at[0] + p[0], placement.at[1] + p[1]],
          dz: p[2],
          headingDeg: baseRot + (angle * 180) / Math.PI,
          scale: baseScale,
          sign,
        });
      }
    }
    return poses;
  }

  if (radial) {
    return Array.from({ length: radial.count }, (_, i) => {
      const angleDeg = baseRot + i * radial.step;
      const rad = (angleDeg * Math.PI) / 180;
      const [dx, dy] = turn([radial.radius, 0], rad);
      return { at: [placement.at[0] + dx, placement.at[1] + dy], dz: 0, headingDeg: angleDeg, scale: baseScale, sign };
    });
  }

  if (linear) {
    return Array.from({ length: linear.count }, (_, i) => ({
      at: [placement.at[0] + i * linear.step[0], placement.at[1] + i * linear.step[1]],
      dz: 0,
      headingDeg: baseRot,
      scale: baseScale,
      sign,
    }));
  }

  return [{ at: placement.at, dz: 0, headingDeg: baseRot, scale: baseScale, sign }];
}

function evalNumber(expr: string, vars: ReadonlyMap<string, number>, contextLabel: string): number {
  try {
    return evaluateExpression(expr, vars);
  } catch (error) {
    throw new ProgramError(`${contextLabel}: ${error instanceof ExpressionError ? error.message : "invalid expression."}`);
  }
}

/** Expand named modules into canonical form & component instructions. Validation and model creation stay in the main compiler. */
export function expandAssemblyPrograms(plan: ConstructionPlan) {
  const forms: PlacedForm[] = [], components: PlacedComponent[] = [], assemblies: Assembly[] = [];
  const { programs } = plan;
  if (!programs) return { forms, components, assemblies, issues: [] as string[] };
  const defs = new Map(programs.definitions.map((definition) => [definition.key, definition]));
  const declaredLabels = new Set([...(plan.forms ?? []), ...(plan.components ?? [])].map(({ label }) => label));
  const unique = (items: string[], label: string) => {
    if (new Set(items).size < items.length) throw new ProgramError(`${label} has duplicate names.`);
  };
  const checkCopies = (placement: Placement) => {
    const kinds = [placement.linear, placement.radial, placement.pathArray, placement.surfaceArray].filter(Boolean);
    if (kinds.length > 1) throw new ProgramError(`${placement.key} can use only one array mode at a time.`);
    if (placement.linear && !Math.hypot(...placement.linear.step)) throw new ProgramError(`${placement.key} needs a nonzero linear step.`);
    if (placement.radial && (placement.radial.count - 1) * placement.radial.step >= 360) throw new ProgramError(`${placement.key} repeats beyond a full turn.`);
  };

  function resolveFormValues(
    entry: NonNullable<Program["definitions"][number]["forms"]>[number],
    variables: Map<string, number>,
    id: string,
  ) {
    const form: Record<string, unknown> = { ...entry.form };
    for (const binding of entry.bindings ?? []) {
      let value: number;
      if (binding.expr !== undefined) {
        value = evalNumber(binding.expr, variables, id);
      } else {
        const variable = binding.variable ? variables.get(binding.variable) : undefined;
        if (variable === undefined) throw new ProgramError(`${id} uses undeclared variable ${binding.variable ?? ""}.`);
        value = variable * (binding.factor ?? 1) + (binding.add ?? 0);
      }
      if (!Number.isFinite(value) || Math.abs(value) > 1000) throw new ProgramError(`${id} produces an out-of-range ${binding.field}.`);
      form[binding.field] = value;
    }
    return form as typeof entry.form;
  }

  function mapFormToFrame(
    form: EntryForm,
    id: string,
    displayLabel: string,
    assembly: string,
    frame: Frame,
    root: Root,
    observed: boolean,
    scope: string,
    instances?: FormInstance[],
  ): PlacedForm {
    const dimension = (value?: number) => (value === undefined ? undefined : value * frame.scale);
    const headingDeg = (frame.heading * 180) / Math.PI;
    let startAngle = form.startAngle;
    if (form.kind === "revolve") {
      if (frame.sign < 0) startAngle = -((form.startAngle ?? 0) + (form.angle ?? 360)) + headingDeg;
      else if (Math.abs(headingDeg) > 1e-6) startAngle = (form.startAngle ?? 0) + headingDeg;
    }
    const transformOutline = (ring: Point[]) => {
      const mapped = ring.map(frame.point);
      return frame.sign < 0 ? mapped.reverse() : mapped;
    };
    const loft = form.kind === "loft" ? resolveLoftProfiles(form) : undefined;
    if (loft?.error) throw new ProgramError(`${displayLabel}: ${loft.error}`);
    return {
      ...form,
      role: form.role as PlacedForm["role"],
      id,
      label: id,
      displayLabel,
      assembly,
      level: root.level,
      offset: (form.on ? 0 : frame.offset) + (form.offset ?? 0) * frame.scale,
      on: form.on ? `${scope}.${form.on}` : undefined,
      visibleIn: observed ? root.visibleIn : undefined,
      points: form.points?.map(frame.point),
      center: form.center && frame.point(form.center),
      width: dimension(form.width),
      height: dimension(form.height),
      endWidth: dimension(form.endWidth),
      endHeight: dimension(form.endHeight),
      repeat: dimension(form.repeat),
      thickness: dimension(form.thickness),
      bevel: dimension(form.bevel),
      elevations: form.elevations?.map((z) => z * frame.scale),
      profileStages: undefined,
      profilePivot: undefined,
      profiles: (loft?.profiles ?? form.profiles)?.map((profile) => ({
        ...profile,
        elevation: profile.elevation * frame.scale,
        outline: transformOutline(profile.outline),
      })),
      profile: form.profile?.map(([radius, height]) => [radius * frame.scale, height * frame.scale]),
      outline: form.outline && transformOutline(form.outline),
      holes: form.holes?.map(transformOutline),
      startAngle,
      ...(instances ? { instances } : {}),
    };
  }

  function place(
    placement: Placement,
    parent: Frame,
    id: string,
    root: Root,
    stack: string[],
    parentVariables: Map<string, number>,
    observed: boolean,
    parentId?: string,
  ) {
    const definition = defs.get(placement.definition);
    if (!definition) throw new ProgramError(`${id} refers to missing definition ${placement.definition}.`);
    if (stack.includes(definition.key)) throw new ProgramError(`Assembly definition cycle through ${definition.key}.`);
    if (stack.length >= 3) throw new ProgramError(`${id} exceeds three nested assembly levels.`);
    const variables = new Map((definition.variables ?? []).map(({ name, initial }) => [name, initial]));
    for (const argument of placement.arguments ?? []) {
      const rule = definition.variables?.find(({ name }) => name === argument.name);
      const countSet = [argument.value !== undefined, argument.variable !== undefined, argument.expr !== undefined].filter(Boolean).length;
      if (countSet !== 1) throw new ProgramError(`${id} needs exactly one value, variable, or expr for ${argument.name}.`);
      const value = argument.expr !== undefined
        ? evalNumber(argument.expr, parentVariables, `${id}.${argument.name}`)
        : argument.variable !== undefined ? parentVariables.get(argument.variable) : argument.value;
      if (!rule || value === undefined || value < rule.min || value > rule.max) {
        throw new ProgramError(`${id} has an invalid value for ${argument.name}.`);
      }
      variables.set(argument.name, value);
    }

    const poses = sampleArrayPoses(placement);

    // Compact GPU-instanced array: emits ONE form per definition form with up to 1,000 instance transforms.
    if (placement.instanced && poses.length > 1 && !(definition.instances?.length) && !(definition.components?.length)) {
      if (poses.length > 1000) throw new ProgramError(`${id} exceeds 1,000 instances.`);
      if (assemblies.length + (plan.strategy?.assemblies.length ?? 0) >= 40) throw new ProgramError("Assembly program exceeds the model’s 40-assembly limit.");
      assemblies.push({
        id,
        label: definition.label,
        role: definition.role ?? "repetitive-detail",
        parentId,
        parentName: parentId ? undefined : root.assembly,
      });
      const baseOffset = parent.offset + (placement.offset ?? 0) * parent.scale;
      const localFrame: Frame = { point: (p) => p, offset: baseOffset, scale: 1, heading: 0, sign: 1, origin: [0, 0] };
      for (const entry of definition.forms ?? []) {
        const formId = `${id}.${entry.key}`;
        if (forms.length + (plan.forms?.length ?? 0) >= 160) throw new ProgramError("Assembly program exceeds the model’s 160-form limit.");
        if (declaredLabels.has(formId)) throw new ProgramError(`${formId} conflicts with a form or component label.`);
        const resolved = resolveFormValues(entry, variables, formId);
        const instances: FormInstance[] = poses.map((pose, i) => {
          const at = parent.point(pose.at);
          const headingDeg = ((parent.heading * 180) / Math.PI) + parent.sign * pose.headingDeg;
          return {
            id: `${formId}-${i + 1}`,
            at: [at[0], at[1], pose.dz * parent.scale],
            rotation: headingDeg,
            scale: pose.scale * parent.scale,
          };
        });
        forms.push(mapFormToFrame(
          resolved,
          formId,
          `${definition.label} / ${resolved.label}`.slice(0, 80),
          id,
          localFrame,
          root,
          observed,
          id,
          instances,
        ));
      }
      return;
    }

    for (let i = 0; i < poses.length; i++) {
      const pose = poses[i];
      const scope = `${id}${i > 0 ? `-${i + 1}` : ""}`;
      if (assemblies.length + (plan.strategy?.assemblies.length ?? 0) >= 40) throw new ProgramError("Assembly program exceeds the model’s 40-assembly limit.");
      const angle = (pose.headingDeg * Math.PI) / 180;
      const at = parent.point(pose.at);
      const sign = (pose.sign * parent.sign) as 1 | -1;
      const scale = pose.scale * parent.scale;
      const heading = parent.heading + parent.sign * angle;
      const frame: Frame = {
        offset: parent.offset + ((placement.offset ?? 0) + pose.dz) * parent.scale,
        scale,
        heading,
        sign,
        origin: at,
        point([x, y]) {
          const [u, v] = turn([x * sign * scale, y * scale], heading);
          return [at[0] + u, at[1] + v];
        },
      };
      assemblies.push({
        id: scope,
        label: `${definition.label}${poses.length > 1 ? ` ${i + 1}` : ""}`,
        role: definition.role ?? "repetitive-detail",
        parentId,
        parentName: parentId ? undefined : root.assembly,
      });
      for (const entry of definition.forms ?? []) {
        const formId = `${scope}.${entry.key}`;
        if (forms.length + (plan.forms?.length ?? 0) >= 160) throw new ProgramError("Assembly program exceeds the model’s 160-form limit.");
        if (declaredLabels.has(formId)) throw new ProgramError(`${formId} conflicts with a form or component label.`);
        const resolved = resolveFormValues(entry, variables, formId);
        forms.push(mapFormToFrame(
          resolved,
          formId,
          `${definition.label} / ${resolved.label}`.slice(0, 80),
          scope,
          frame,
          root,
          observed && i === 0 && Boolean(entry.observed),
          scope,
        ));
      }
      for (const entry of definition.components ?? []) {
        const compId = `${scope}.${entry.key}`;
        if (declaredLabels.has(compId)) throw new ProgramError(`${compId} conflicts with a form or component label.`);
        const comp = entry.component;
        const scaleLen = (v?: number) => (v === undefined ? undefined : v * frame.scale);
        const headingDeg = (frame.heading * 180) / Math.PI;
        components.push({
          ...comp,
          id: compId,
          label: compId,
          displayLabel: `${definition.label} / ${comp.label}`.slice(0, 80),
          assembly: scope,
          level: root.level,
          offset: (comp.on ? 0 : frame.offset) + (comp.offset ?? 0) * frame.scale,
          on: comp.on ? `${scope}.${comp.on}` : undefined,
          visibleIn: observed && i === 0 && entry.observed ? root.visibleIn : undefined,
          at: frame.point(comp.at),
          rotation: frame.sign < 0 ? -(comp.rotation ?? 0) + headingDeg : (comp.rotation ?? 0) + headingDeg,
          radius: scaleLen(comp.radius),
          height: scaleLen(comp.height),
          width: scaleLen(comp.width),
          length: scaleLen(comp.length),
          depth: scaleLen(comp.depth),
          span: scaleLen(comp.span),
          rise: scaleLen(comp.rise),
          thickness: scaleLen(comp.thickness),
          ring: scaleLen(comp.ring),
        });
      }
      for (const child of definition.instances ?? []) {
        place(child, frame, `${scope}.${child.key}`, root, [...stack, definition.key], variables, observed && i === 0, scope);
      }
    }
  }

  try {
    unique(programs.definitions.map(({ key }) => key), "Assembly definitions");
    unique(programs.instances.map(({ key }) => key), "Top-level assembly instances");
    for (const definition of programs.definitions) {
      const children = definition.instances ?? [], defForms = definition.forms ?? [], defComponents = definition.components ?? [], variables = definition.variables ?? [];
      unique([...children, ...defForms, ...defComponents].map(({ key }) => key), definition.key);
      unique(variables.map(({ name }) => name), `${definition.key} variables`);
      if (!children.length && !defForms.length && !defComponents.length) throw new ProgramError(`${definition.key} is an empty assembly.`);
      for (const rule of variables) {
        if (rule.initial < rule.min || rule.initial > rule.max) throw new ProgramError(`${definition.key} has an invalid range for ${rule.name}.`);
      }
      const keySet = new Set([...defForms.map(({ key }) => key), ...defComponents.map(({ key }) => key)]);
      for (const { form, bindings = [] } of defForms) {
        unique(bindings.map(({ field }) => field), `${definition.key} bindings`);
        for (const { field, variable, expr } of bindings) {
          if (expr !== undefined) {
            evalNumber(expr, new Map(variables.map((v) => [v.name, v.initial])), `${definition.key}.${field}`);
            continue;
          }
          const applicable = field === "offset" || field === "thickness" || (form.kind === "revolve" ? field === "angle" || field === "startAngle"
            : form.kind === "extrude" ? ["height", "taper", "twist"].includes(field)
            : form.kind === "sweep" && !["angle", "startAngle", "taper"].includes(field));
          if (!applicable || !variable || !variables.some(({ name }) => name === variable)) {
            throw new ProgramError(`${definition.key} has an invalid ${field} binding to ${variable ?? "none"}.`);
          }
        }
        if (form.on && !keySet.has(form.on)) throw new ProgramError(`${form.label} names a support outside its definition.`);
        if (form.on && (form.offset || bindings.some(({ field }) => field === "offset"))) {
          throw new ProgramError(`${form.label} has both a support and a height offset. Seat it directly on the support.`);
        }
      }
      for (const { component } of defComponents) {
        if (component.on && !keySet.has(component.on)) throw new ProgramError(`${component.label} names a support outside its definition.`);
      }
      for (const child of children) checkCopies(child);
    }
    for (const root of programs.instances) {
      if (root.level !== undefined && !plan.levels[root.level]) throw new ProgramError(`${root.key} refers to an unavailable storey.`);
      if (root.visibleIn?.some((source) => !plan.references.some((ref) => ref.source === source && ref.role !== "appearance"))) {
        throw new ProgramError(`${root.key} refers to unavailable or appearance-only evidence.`);
      }
      checkCopies(root);
      place(root, identity, `prog.${root.key}`, root, [], new Map(), true);
    }
    return { forms, components, assemblies, issues: [] as string[] };
  } catch (error) {
    if (!(error instanceof ProgramError)) throw error;
    return { forms: [], components: [], assemblies: [], issues: [error.message] };
  }
}
