import { describe, expect, it } from "vitest";
import { stillRenderDimensions, stillRenderFrameBudget } from "@/lib/geometry/still-render";

it("sets compact output size independently of the sample count and respects device limits", () => {
  const settings = { width: 1920, height: 1080, samples: 64, coarsePointer: false, size: "compact" } as const;
  expect(stillRenderDimensions(settings)).toEqual({ width: 1280, height: 720 });
  expect(stillRenderDimensions({ ...settings, samples: 16 })).toEqual({ width: 1280, height: 720 });
  expect(stillRenderDimensions({ ...settings, maxTextureDimension: 512 })).toEqual({ width: 512, height: 288 });
});
import { reduceStillGrain } from "@/lib/geometry/still-grain";
import { cloneStillPbr, pruneStillScene } from "@/lib/geometry/still-scene";
import { BoxGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PointLight, Scene } from "three";

import { surfaceFactory, surfaceKind } from "@/lib/geometry/pbr";

it("distinguishes bare steel, aluminium and oxidised corten in physical response", () => {
  const surfaces = surfaceFactory({ textures: false });
  const [steel, aluminium, patina] = ["steel", "aluminium", "corten"].map(name => {
    const material = surfaces.get(surfaceKind(name), "#909090");
    if (!(material instanceof MeshStandardMaterial)) throw new Error(name);
    return material;
  });
  expect(steel.roughness).toBeLessThan(aluminium.roughness);
  expect(patina.metalness).toBeLessThan(aluminium.metalness);
  expect(patina.roughness).toBeGreaterThan(aluminium.roughness);
});

describe("still render frame budget", () => {
  it("uses the path tracer default on an unconstrained device", () => {
    expect(stillRenderFrameBudget({ coarsePointer: false })).toBe(250_000);
  });

  it("reduces active path slots for touch and low-memory devices", () => {
    expect(stillRenderFrameBudget({ coarsePointer: true })).toBe(65_536);
    expect(stillRenderFrameBudget({ coarsePointer: false, memoryGb: 4 })).toBe(65_536);
  });
});

describe("still render dimensions", () => {
  it("sizes output independently of the viewport while preserving its composition", () => {
    expect(stillRenderDimensions({ width: 1440, height: 900, samples: 32, coarsePointer: false })).toEqual({ width: 1920, height: 1200 });
    expect(stillRenderDimensions({ width: 320, height: 180, samples: 32, coarsePointer: true })).toEqual({ width: 1280, height: 720 });
  });

  it("caps high sample renders on a touch device", () => {
    expect(stillRenderDimensions({ width: 4000, height: 3000, samples: 64, coarsePointer: true })).toEqual({ width: 1536, height: 1152 });
  });

  it("reduces output on a device with four gigabytes of memory", () => {
    expect(stillRenderDimensions({ width: 2560, height: 1440, samples: 32, coarsePointer: false, memoryGb: 4 })).toEqual({ width: 1280, height: 720 });
  });

  it("respects the WebGPU adapter texture limit", () => {
    expect(stillRenderDimensions({ width: 1920, height: 1080, samples: 64, coarsePointer: false, maxTextureDimension: 512 })).toEqual({ width: 512, height: 288 });
  });

  it("uses a safe 16:9 size when the viewport is not measurable", () => {
    expect(stillRenderDimensions({ width: 0, height: Number.NaN, samples: 16, coarsePointer: true })).toEqual({ width: 1024, height: 576 });
  });
});

describe("still grain reduction", () => {
  it("removes isolated bright and dark samples while preserving a one-pixel mullion", () => {
    const width = 9, height = 9;
    const pixels = new Uint8ClampedArray(width * height * 4);
    const at = (x: number, y: number) => (y * width + x) * 4;
    const write = (x: number, y: number, value: number) => pixels.set([value, value, value, 255], at(x, y));
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) write(x, y, x === 4 ? 65 : 160);
    write(2, 2, 255);
    write(6, 6, 32);
    const result = reduceStillGrain(pixels, width, height);
    expect(result[at(2, 2)]).toBe(160);
    expect(result[at(6, 6)]).toBe(160);
    expect(result[at(4, 4)]).toBe(65);
    expect(result[at(3, 4)]).toBe(160);
  });

  it("reduces local grain while retaining a strong neighbouring edge", () => {
    const colours = [80, 100, 80, 230, 230];
    const pixels = new Uint8ClampedArray(colours.flatMap((value) => [value, value, value, 255]));
    const result = reduceStillGrain(pixels, colours.length, 1);
    expect(result[4]).toBeLessThan(100);
    expect(result[4]).toBeGreaterThan(80);
    expect(result[12]).toBe(230);
    expect(result[19]).toBe(255);
  });
});

describe("preparing the still scene", () => {
  it("removes the ambient light and hidden groups without skipping their visible siblings", () => {
    const source = new Scene();
    const lights = new Group();
    lights.add(new HemisphereLight(), new DirectionalLight(), new PointLight());
    const hidden = new Group();
    hidden.visible = false;
    hidden.add(new Mesh(new BoxGeometry(1, 1, 1)));
    source.add(lights, hidden, new Mesh(new BoxGeometry(1, 1, 1)));

    const scene = source.clone(true);
    pruneStillScene(scene);
    const types: string[] = [];
    scene.traverse(({ type }) => { types.push(type); });
    expect(types).toEqual(["Scene", "Group", "DirectionalLight", "PointLight", "Mesh"]);
    expect(lights.children).toHaveLength(3);
  });

  it("makes architectural glass transmissive only in the still scene", () => {
    const source = new MeshPhysicalMaterial({ color: "#cfe3ea", transparent: true, opacity: 0.3, ior: 1.5 });
    source.userData.surface = "glass";
    const result = cloneStillPbr(source) as MeshPhysicalMaterial;
    expect(result).toMatchObject({ opacity: 1, transparent: false, ior: 1.5, transmission: 0.95, thickness: 0.02 });
    expect(result.attenuationColor.getHexString()).toBe("cfe3ea");
    expect(source).toMatchObject({ opacity: 0.3, transparent: true, transmission: 0 });
    source.dispose();
    result.dispose();
  });
});
