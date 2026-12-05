import type { ConstructionPlan } from "./construction-schema";

type Point = [number, number];
type Program = NonNullable<ConstructionPlan["programs"]>;
type Placement = NonNullable<Program["definitions"][number]["instances"]>[number];
type Root = Program["instances"][number];
type Instruction = NonNullable<ConstructionPlan["forms"]>[number];
type PlacedForm = Instruction & { id: string; displayLabel: string };
type Assembly = { id: string; label: string; parentId?: string; parentName?: string; role: NonNullable<Program["definitions"][number]["role"]> };
type Frame = { point: (p: Point) => Point; offset: number; scale: number; heading: number; sign: 1 | -1 };
const identity: Frame = { point: (p) => p, offset: 0, scale: 1, heading: 0, sign: 1 };
const turn = ([x, y]: Point, angle: number): Point => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];
class ProgramError extends Error {}

/** Expand named modules into the existing form instructions. Validation and model creation stay in the main compiler. */
export function expandAssemblyPrograms(plan: ConstructionPlan) {
  const forms: PlacedForm[] = [], assemblies: Assembly[] = [];
  const { programs } = plan;
  if (!programs) return { forms, assemblies, issues: [] as string[] };
  const defs = new Map(programs.definitions.map((definition) => [definition.key, definition]));
  const declaredLabels = new Set([...(plan.forms ?? []), ...(plan.components ?? [])].map(({ label }) => label));
  const unique = (items: string[], label: string) => {
    if (new Set(items).size < items.length) throw new ProgramError(`${label} has duplicate names.`);
  };
  const checkCopies = (placement: Placement) => {
    const { linear, radial } = placement;
    if (linear && radial) throw new ProgramError(`${placement.key} cannot repeat linearly and radially together.`);
    if (linear && !Math.hypot(...linear.step)) throw new ProgramError(`${placement.key} needs a nonzero linear step.`);
    if (radial && (radial.count - 1) * radial.step >= 360) throw new ProgramError(`${placement.key} repeats beyond a full turn.`);
  };

  function place(placement: Placement, parent: Frame, id: string, root: Root, stack: string[], parentVariables: Map<string, number>, observed: boolean, parentId?: string) {
    const definition = defs.get(placement.definition);
    if (!definition) throw new ProgramError(`${id} refers to missing definition ${placement.definition}.`);
    if (stack.includes(definition.key)) throw new ProgramError(`Assembly definition cycle through ${definition.key}.`);
    if (stack.length >= 3) throw new ProgramError(`${id} exceeds three nested assembly levels.`);
    const variables = new Map((definition.variables ?? []).map(({ name, initial }) => [name, initial]));
    for (const argument of placement.arguments ?? []) {
      const rule = definition.variables?.find(({ name }) => name === argument.name);
      if ((argument.variable === undefined) === (argument.value === undefined))
        throw new ProgramError(`${id} needs one value or parent variable for ${argument.name}.`);
      const value = argument.variable === undefined ? argument.value : parentVariables.get(argument.variable);
      if (!rule || value === undefined || value < rule.min || value > rule.max) throw new ProgramError(`${id} has an invalid value for ${argument.name}.`);
      variables.set(argument.name, value);
    }
    const { linear, radial } = placement;
    const count = linear?.count ?? radial?.count ?? 1;
    for (let i = 0; i < count; i++) {
      const scope = `${id}${i > 0 ? `-${i + 1}` : ""}`;
      if (assemblies.length + (plan.strategy?.assemblies.length ?? 0) >= 40) throw new ProgramError("Assembly program exceeds the model’s 40-assembly limit.");
      const angle = ((placement.rotation ?? 0) + i * (radial?.step ?? 0)) * Math.PI / 180;
      const [dx, dy] = radial ? turn([radial.radius, 0], angle) : linear ? linear.step.map((step) => i * step) : [0, 0];
      const at = parent.point([placement.at[0] + dx, placement.at[1] + dy]);
      const sign = placement.mirror ? -parent.sign : parent.sign;
      const scale = (placement.scale ?? 1) * parent.scale;
      const heading = parent.heading + parent.sign * angle;
      const frame: Frame = {
        offset: parent.offset + (placement.offset ?? 0) * parent.scale, scale,
        heading, sign: sign as 1 | -1,
        point([x, y]) {
          const [u, v] = turn([x * sign * scale, y * scale], heading);
          return [at[0] + u, at[1] + v];
        },
      };
      assemblies.push({ id: scope, label: `${definition.label}${count > 1 ? ` ${i + 1}` : ""}`,
        role: definition.role ?? "repetitive-detail", parentId, parentName: parentId ? undefined : root.assembly });
      for (const entry of definition.forms ?? []) {
        const id = `${scope}.${entry.key}`;
        if (forms.length + (plan.forms?.length ?? 0) >= 160) throw new ProgramError("Assembly program exceeds the model’s 160-form limit.");
        if (declaredLabels.has(id)) throw new ProgramError(`${id} conflicts with a form or component label.`);
        const form = { ...entry.form };
        for (const binding of entry.bindings ?? []) {
          const variable = variables.get(binding.variable);
          if (variable === undefined) throw new ProgramError(`${id} uses undeclared variable ${binding.variable}.`);
          const value = variable * (binding.factor ?? 1) + (binding.add ?? 0);
          if (Math.abs(value) > 1000) throw new ProgramError(`${id} produces an out-of-range ${binding.field}.`);
          form[binding.field] = value;
        }
        const dimension = (value?: number) => value === undefined ? undefined : value * frame.scale;
        if (form.kind === "revolve" && form.angle !== 360 && (frame.sign < 0 || Math.abs(Math.sin(frame.heading / 2)) > 1e-8))
          throw new ProgramError(`${id} is a partial revolution. Rotating or reflecting its sweep sector is unsupported.`);
        forms.push({ ...form, id, label: id, displayLabel: `${definition.label} / ${form.label}`.slice(0, 80), assembly: scope, level: root.level,
          offset: (form.on ? 0 : frame.offset) + (form.offset ?? 0) * frame.scale,
          on: form.on ? `${scope}.${form.on}` : undefined,
          visibleIn: observed && i === 0 && entry.observed ? root.visibleIn : undefined,
          points: form.points?.map(frame.point), center: form.center && frame.point(form.center),
          width: dimension(form.width), height: dimension(form.height), endWidth: dimension(form.endWidth),
          endHeight: dimension(form.endHeight), repeat: dimension(form.repeat),
          profiles: form.profiles?.map((profile) => ({ ...profile,
            elevation: profile.elevation * frame.scale, outline: profile.outline.map(frame.point) })),
          profile: form.profile?.map(([radius, height]) => [radius * frame.scale, height * frame.scale]),
        });
      }
      for (const child of definition.instances ?? []) place(child, frame, `${scope}.${child.key}`, root, [...stack, definition.key], variables, observed && i === 0, scope);
    }
  }

  try {
    unique(programs.definitions.map(({ key }) => key), "Assembly definitions");
    unique(programs.instances.map(({ key }) => key), "Top-level assembly instances");
    for (const definition of programs.definitions) {
      const children = definition.instances ?? [], forms = definition.forms ?? [], variables = definition.variables ?? [];
      unique([...children, ...forms].map(({ key }) => key), definition.key);
      unique(variables.map(({ name }) => name), `${definition.key} variables`);
      if (!children.length && !forms.length) throw new ProgramError(`${definition.key} is an empty assembly.`);
      for (const rule of variables) {
        if (rule.initial < rule.min || rule.initial > rule.max) throw new ProgramError(`${definition.key} has an invalid range for ${rule.name}.`);
      }
      for (const { form, bindings = [] } of forms) {
        unique(bindings.map(({ field }) => field), `${definition.key} bindings`);
        for (const { field, variable } of bindings) {
          const applicable = field === "offset" || (form.kind === "revolve" ? field === "angle" : form.kind === "sweep" && field !== "angle");
          if (!applicable || !variables.some(({ name }) => name === variable))
            throw new ProgramError(`${definition.key} has an invalid ${field} binding to ${variable}.`);
        }
        if (form.on && !forms.some(({ key }) => key === form.on))
          throw new ProgramError(`${form.label} names a support outside its definition.`);
        if (form.on && (form.offset || bindings.some(({ field }) => field === "offset")))
          throw new ProgramError(`${form.label} has both a support and a height offset. Seat it directly on the support.`);
      }
      for (const child of children) checkCopies(child);
    }
    for (const root of programs.instances) {
      if (root.level !== undefined && !plan.levels[root.level]) throw new ProgramError(`${root.key} refers to an unavailable storey.`);
      if (root.visibleIn?.some((source) => !plan.references.some((ref) => ref.source === source && ref.role !== "appearance")))
        throw new ProgramError(`${root.key} refers to unavailable or appearance-only evidence.`);
      checkCopies(root);
      place(root, identity, `prog.${root.key}`, root, [], new Map(), true);
    }
    return { forms, assemblies, issues: [] as string[] };
  } catch (error) {
    if (!(error instanceof ProgramError)) throw error;
    return { forms: [], assemblies: [], issues: [error.message] };
  }
}
