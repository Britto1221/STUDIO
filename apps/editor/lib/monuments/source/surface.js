import * as THREE from 'three';

// Procedural surfaces for the stone, brick and earth materials. Everything is computed in the
// shader from world-space position, so no texture files are needed and a 1 m block is the same
// size on every model regardless of how its geometry was built. Each kind also adds a bump
// from the same pattern, weathering (grime and damp at the foot of walls, rain streaks, broad
// patches of soot and age; strongest on brick, about half on marble, none on gilt) and a small
// per-object tint so that repeated pieces don't look cloned. Water is its own kind: moving ripples
// that tilt the normal, so the sky reflects in a broken, shifting band instead of a flat sheen.
export const KINDS = { none: 0, masonry: 1, marble: 2, brick: 3, rock: 4, ground: 5, lattice: 6, tiles: 7, foliage: 8, water: 9, script: 10, frieze: 11, carved: 12, facade: 13, calligraphy: 14, pietra: 15, reliefs: 16, banded: 17, paving: 18, plates: 19, reeds: 20, copper: 21, giltsheet: 22, terracotta: 23, plaques: 24, scallop: 25, cladding: 26, blocks: 27, terrain: 28 };

// Seconds since the page opened, shared by every water material; main.js advances it each frame.
export const waterTime = { value: 0 };
// The colour of the open land (--ground), which the open edges of lawns and water fade into.
export const landColor = { value: new THREE.Color() };
// The monument mirrored in its sea, river or lake: main.js renders it each frame into map, and
// matrix takes a point on the water to where it lands in that image.
export const reflection = { map: { value: null }, matrix: { value: new THREE.Matrix4() }, on: { value: 0 } };

// Photo textures (CC0, Poly Haven) are registered by key and blended in by triplanar projection.
// The shade a building casts on the ground at its foot, so a wall does not meet a lawn or a
// pavement along a hard line. main.js draws the shown monument once from straight above into `map`
// (each texel the height of the highest thing there, 0 to 1 over SHADE_SPAN metres); a surface that
// faces up is then darkened where the blurred map stands well above it: at the foot of a wall,
// under an eave, in the corner of a court, on a terrace beside a tower. box is the map's footprint
// in the world (min x, min z, width, depth).
export const SHADE_SPAN = 8;
export const groundShade = { map: { value: null }, box: { value: new THREE.Vector4(0, 0, 1, 1) }, on: { value: 0 } };

// The Anatomy view (js/anatomy.js): every vertex of a tagged component carries its number, and
// the shader tints by it. mode 0 draws the monument as it is; mode 1 tints each component with its
// colour from `pal` (a strip of 64 colours, one per number). With `sel` set, that component alone
// is tinted and everything else is greyed and dimmed, so it stands out.
const PART_SLOTS = 64;
const partPal = new THREE.DataTexture(new Uint8Array(PART_SLOTS * 4), PART_SLOTS, 1);
partPal.colorSpace = THREE.SRGBColorSpace;
export const partView = { mode: { value: 0 }, sel: { value: 0 }, pal: { value: partPal } };
// colours[n] is the colour (any CSS colour three.js reads) of component number n.
export function setPartColours(colours) {
  const c = new THREE.Color(), d = partPal.image.data;
  d.fill(0);
  colours.forEach((hex, n) => {
    if (!hex || n >= PART_SLOTS) return;
    // The strip is read as sRGB, so it holds the colour as written (getHex gives it back so).
    const h = c.set(hex).getHex();
    d.set([(h >> 16) & 255, (h >> 8) & 255, h & 255, 255], n * 4);
  });
  partPal.needsUpdate = true;
}
const PART_TINT = /* glsl */ `
  if (sPartMode > 0.5) {
    float pN = floor(vPart + 0.5);
    float pL = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
    vec4 pT = texture2D(sPartPal, vec2((min(pN, ${PART_SLOTS - 1}.0) + 0.5) / ${PART_SLOTS}.0, 0.5));
    // A number with no colour set is a component the view does not list: drawn as untagged.
    if (pT.a < 0.5) pN = 0.0;
    vec3 pC = pT.rgb * (0.3 + 0.9 * pL);
    if (sPartSel > 0.5) {
      outgoingLight = abs(pN - sPartSel) < 0.5 ? mix(outgoingLight, pC, 0.6) : mix(vec3(pL), outgoingLight, 0.3) * 0.55;
    } else if (pN > 0.5) {
      outgoingLight = mix(outgoingLight, pC, 0.42);
    } else {
      outgoingLight = mix(vec3(pL), outgoingLight, 0.55) * 0.9;
    }
  }`;
function patchPart(shader) {
  shader.uniforms.sPartMode = partView.mode;
  shader.uniforms.sPartSel = partView.sel;
  shader.uniforms.sPartPal = partView.pal;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float part;\nvarying float vPart;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vPart = part;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vPart;\nuniform float sPartMode;\nuniform float sPartSel;\nuniform sampler2D sPartPal;')
    .replace('#include <opaque_fragment>', PART_TINT + '\n#include <opaque_fragment>');
}

export const PHOTOS = {};
// Sets are fetched when a material that wants one is first drawn: js/textures.js puts its loader here.
export const photoRequest = { load: null };
const surfaced = new Set();
export function photoLoaded(key) { surfaced.forEach((m) => { if (m.userData.photoKey === key) m.needsUpdate = true; }); }

const COMMON = /* glsl */ `
varying vec3 vSurfPos;
varying vec3 vSurfNormal;
varying float vSurfVar;
#ifdef SURF_PHOTO
uniform sampler2D sPhoto;
uniform vec3 sPhotoAvg;
uniform float sPhotoScale;
uniform float sPhotoMix;
#ifdef SURF_NR
uniform sampler2D sNR; // normal x, y in red and green; roughness in blue
uniform float sNRRough; // the roughness map's average
#endif
#endif
float sHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float sNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sHash(i), sHash(i + vec3(1, 0, 0)), f.x), mix(sHash(i + vec3(0, 1, 0)), sHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(sHash(i + vec3(0, 0, 1)), sHash(i + vec3(1, 0, 1)), f.x), mix(sHash(i + vec3(0, 1, 1)), sHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float sFbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * sNoise(p); p *= 2.03; a *= 0.5; } return s; }
#ifdef SURF_PATCH
uniform vec4 sPatchB, sPatchF; // footprint (min x, min z, max x, max z); fade margins (min x, max x, min z, max z)
uniform vec3 sLand;
#endif
#if SURF_KIND == 28
uniform vec3 tRockA, tRockB, tRockC, tCover, tSnowCol;
uniform vec4 tWet; // a straight water's edge: its inland normal (x, z), its offset, and the width (m) of wet ground beside it (0 for none)
uniform vec4 tPar; // the slope (normal's y) below which rock shows; the depth of a bed of rock (m); the snow line (m); how far the cover is forest canopy (0 to 1)
#endif
#if SURF_KIND != 9
uniform sampler2D sShadeMap;
uniform vec4 sShadeBox;
uniform float sShadeOn;
#endif
#if SURF_KIND == 9
uniform float sTime;
#ifdef SURF_REFLECT
uniform sampler2D sReflMap;
uniform mat4 sReflMatrix;
uniform float sReflOn;
#endif
uniform vec3 sWave; // wavelength in metres, speed, steepness
// Wave height in metres: four octaves of drifting noise, each turning in a new direction. An octave
// fades out once its wavelength nears a few pixels (fw is metres per pixel), so distant water stays calm.
float sWaterH(vec2 p, float fw) {
  float t = sTime * sWave.y, h = 0.0, a = 1.0, f = 1.0 / sWave.x;
  vec2 dir = vec2(0.8, 0.6);
  for (int i = 0; i < 4; i++) {
    float fade = 1.0 - smoothstep(0.12, 0.35, fw * f);
    h += a * fade * sNoise(vec3(p * f + dir * t * f * sWave.x * 0.25, t * 0.35 + float(i) * 7.1));
    f *= 2.13; a *= 0.48; dir = vec2(-dir.y * 0.9 + dir.x * 0.44, dir.x * 0.9 + dir.y * 0.44);
  }
  return h * sWave.x * sWave.z;
}
#endif
// The openings of a pierced stone screen (jali): octagons on a 22 cm grid with a small diamond
// between each four, the pattern of Mughal and Rajput screens. 1 in an opening, 0 on the stone.
float sJaliHole(vec2 uv) {
  vec2 p = abs(fract(uv / 0.22) - 0.5);
  float oct = step(max(p.x, p.y), 0.34) * step(p.x + p.y, 0.47);
  float dia = step(1.0 - p.x - p.y, 0.13);
  return max(oct, dia);
}
// Face coordinates: horizontal faces use (x, z); walls use their horizontal axis and height.
vec2 sFaceUV(vec3 p, vec3 n) { vec3 a = abs(n); return a.y > 0.7 ? p.xz : vec2(a.x > a.z ? p.z : p.x, p.y); }
// Running-bond joints for blocks of size s: returns 1 on a joint, 0 on the face of a block.
float sJoints(vec3 p, vec3 n, vec2 s, out vec2 cell) {
  vec2 uv = sFaceUV(p, n) / s;
  float row = floor(uv.y);
  uv.x += 0.5 * mod(row, 2.0);
  cell = floor(uv);
  vec2 f = fract(uv), d = min(f, 1.0 - f) * s;
  return 1.0 - smoothstep(0.012, 0.035, min(d.x, d.y));
}
vec3 sPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection) {
  vec3 vSigmaX = normalize(dFdx(surf_pos)), vSigmaY = normalize(dFdy(surf_pos));
  vec3 R1 = cross(vSigmaY, surf_norm), R2 = cross(surf_norm, vSigmaX);
  float fDet = dot(vSigmaX, R1) * faceDirection;
  vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
  return normalize(abs(fDet) * surf_norm - vGrad);
}
`;

// Cuts the lattice holes out, while they are big enough on screen not to shimmer. It runs at the
// clipping stage, before any colour or lighting work. Shadows come from the stone around the
// screen, since the shadow pass draws with its own material.
const JALI_CUT = /* glsl */ `
#if SURF_KIND == 6
  {
    if (length(fwidth(vSurfPos)) < 0.04 && sJaliHole(sFaceUV(vSurfPos, normalize(vSurfNormal))) > 0.5) discard;
  }
#endif`;

const PATTERN = /* glsl */ `
  vec3 sp = vSurfPos, sn = normalize(vSurfNormal);
  float sFw = length(fwidth(sp));
  float sNear = 1.0 - smoothstep(0.04, 0.16, sFw);
  float sTint = 1.0, sH = 0.0, sRough = 0.0, sPhotoK = 1.0;
  vec3 sCol = vec3(1.0);
  vec2 sCell;
#if SURF_KIND == 1
  float big = sFbm(sp * 0.3), fine = sNoise(sp * 6.0);
  float j = sJoints(sp, sn, vec2(1.2, 0.6), sCell) * sNear;
  sTint = 0.86 + 0.24 * big + 0.08 * (fine - 0.5) + 0.06 * (sHash(vec3(sCell, 3.0)) - 0.5) - 0.2 * j;
  sH = fine * 0.5 + big * 0.3 - j;
#elif SURF_KIND == 2
  float v = sFbm(sp * 0.45);
  float vein = 1.0 - smoothstep(0.0, 0.05, abs(sin(sp.x * 0.7 + sp.y * 0.9 + sp.z * 0.5 + v * 7.0)));
  float j = sJoints(sp, sn, vec2(1.6, 0.8), sCell) * sNear;
  sTint = 0.97 + 0.05 * v - 0.1 * vein * sNear - 0.06 * j;
  sH = -j * 0.6;
  sRough = -0.12;
#elif SURF_KIND == 3
  float j = sJoints(sp, sn, vec2(0.42, 0.12), sCell) * (1.0 - smoothstep(0.015, 0.06, sFw));
  float b = sHash(vec3(sCell, 7.0));
  sTint = mix(0.84 + 0.26 * b + 0.1 * (sFbm(sp * 0.5) - 0.5), 1.3, j);
  sH = -j * 0.8 + sNoise(sp * 10.0) * 0.2;
#elif SURF_KIND == 4
  float big = sFbm(sp * 0.12), fine = sFbm(sp * 1.1);
  sTint = 0.72 + 0.42 * big + 0.16 * (fine - 0.5);
  sH = big * 2.0 + fine;
#elif SURF_KIND == 5
  sTint = 0.84 + 0.3 * sFbm(sp * 0.05) + 0.1 * (sNoise(sp * 2.5) - 0.5);
  sH = sNoise(sp * 3.0) * 0.3;
#elif SURF_KIND == 28
  // Terrain (js/parts/terrain.js): rock and cover decided at every pixel, not at the vertices of a
  // coarse grid. Rock shows where the ground is steep, the line between the two ragged, and breaks
  // through gentler slopes as outcrops; it lies in beds that dip a little and waver, each bed one
  // of the site's three rock colours, with a dark joint under it and upright cracks across it. The
  // cover (grass, forest floor, sand) has broad patches of greener and drier ground; where rock
  // and cover meet there is scree; above the snow line, snow on all but the steepest faces. The
  // fine detail fades out with distance (tFar), so far ranges do not shimmer.
  float tFar = 1.0 - smoothstep(1.5, 6.0, sFw);
  float tBig = sFbm(sp * 0.012 + 3.0), tMid = sFbm(sp * 0.07), tFine = mix(0.5, sFbm(sp * 0.6), tFar);
  float tUp = sn.y + 0.16 * (tMid - 0.5) + 0.1 * (tFine - 0.5);
  float tRock = 1.0 - smoothstep(tPar.x - 0.05, tPar.x + 0.05, tUp);
  tRock = max(tRock, 0.85 * smoothstep(0.6, 0.68, tMid * 0.7 + tFine * 0.3) * (1.0 - smoothstep(0.9, 0.995, sn.y)));
  // Open sand (no slope given for rock): no rock at all, and wind ripples across it instead.
  float tSand = step(tPar.x, 0.0);
  tRock *= 1.0 - tSand;
  float tBed = (sp.y + 0.22 * sp.x + 0.09 * sp.z) / tPar.y + 0.9 * (tMid - 0.5) + 2.2 * (tBig - 0.5);
  float tPick = sHash(vec3(floor(tBed), 3.0, 7.0));
  vec3 tR = tPick < 0.34 ? tRockA : (tPick < 0.67 ? tRockB : tRockC);
  float tJoint = (1.0 - smoothstep(0.0, 0.12, fract(tBed))) * (1.0 - smoothstep(0.1, 0.4, sFw / tPar.y));
  float tCrack = smoothstep(0.62, 0.8, sNoise(vec3(sp.x * 0.35, sp.y * 0.03, sp.z * 0.35))) * tFar;
  tR *= (0.8 + 0.34 * tMid + 0.2 * (tFine - 0.5)) * (1.0 - 0.14 * tJoint) * (1.0 - 0.2 * tCrack);
  vec3 tC = tCover * (0.82 + 0.32 * tBig + 0.16 * (tMid - 0.5) + 0.12 * (tFine - 0.5));
  tC = mix(tC, tC * vec3(1.18, 1.04, 0.78), 0.6 * (1.0 - tPar.w) * smoothstep(0.5, 0.75, sFbm(sp * 0.02 + 11.0)));
  // Forest seen from above: the crowns of the trees as close-set clumps, lit on top and dark
  // between, merging into an even green with distance. A hillside reads as wooded without a tree
  // being planted on every metre of it.
  float tCrown = mix(0.5, sNoise(sp * vec3(0.3, 0.12, 0.3)) * 0.65 + sNoise(sp * vec3(0.75, 0.3, 0.75)) * 0.35, 1.0 - smoothstep(0.6, 3.0, sFw));
  tC *= mix(1.0, 0.55 + 0.9 * tCrown, tPar.w);
  // Wet ground beside the water: the cover darkens and shines for a few metres inland of the
  // water's edge, the line wavering as the last wave left it.
  float tWetK = tWet.w > 0.0 ? 1.0 - smoothstep(0.0, tWet.w, dot(sp.xz, tWet.xy) + tWet.z + 4.0 * (tMid - 0.5)) : 0.0;
  tC *= mix(1.0, 0.58, tWetK);
  vec3 tCol = mix(tC, tR, tRock);
  tCol = mix(tCol, mix(tRockB, tCover, 0.35) * (0.85 + 0.3 * tFine), 2.0 * tRock * (1.0 - tRock));
  float tSnow = smoothstep(0.0, 14.0, sp.y - tPar.z - 30.0 * (tBig - 0.5) - 10.0 * (tMid - 0.5)) * smoothstep(0.35, 0.6, tUp);
  sCol = mix(tCol, tSnowCol, tSnow);
  float tRipple = tSand * (1.0 - smoothstep(0.12, 0.45, sFw)) * sin((sp.x * 0.9 + sp.z * 0.35) * 5.0 + 5.0 * tMid + 2.0 * tFine);
  sH = mix(tFine * 0.4 + tPar.w * tCrown * 2.5 + 0.5 * tRipple, tMid * 2.0 + tFine * 1.2 - tJoint * 1.5 - tCrack, tRock) * (1.0 - tSnow);
  sRough = -0.25 * tSnow - 0.4 * tWetK * (1.0 - tRock);
  sPhotoK = tRock * (1.0 - tSnow);
#elif SURF_KIND == 6
  // Up close the holes are cut out (see JALI_CUT); further away, where they would shimmer, the
  // screen darkens by the share of it that is open.
  float hole = sJaliHole(sFaceUV(sp, sn));
  float sFar = smoothstep(0.04, 0.08, sFw);
  sTint = mix(mix(1.0, 0.55, hole), 0.75, sFar);
  sH = -hole * (1.0 - sFar);
#elif SURF_KIND == 7
  vec2 q = sFaceUV(sp, sn) / 0.34;
  float d = abs(fract(q.x + q.y) - 0.5) + abs(fract(q.x - q.y) - 0.5);
  float line = (1.0 - smoothstep(0.03, 0.08, abs(d - 0.5))) * (1.0 - smoothstep(0.02, 0.06, sFw));
  sTint = 0.9 + 0.2 * sHash(vec3(floor(q.x + q.y), floor(q.x - q.y), 1.0)) + 0.6 * line;
  sH = line * 0.5;
  sRough = -0.25;
#elif SURF_KIND == 8
  float clump = sNoise(sp * 1.6), leaf = sNoise(sp * 7.0);
  sTint = 0.68 + 0.5 * clump + 0.18 * (leaf - 0.5);
  sH = clump * 1.2 + leaf * 0.6;
  sRough = 0.1;
#elif SURF_KIND == 10
  // Incised names: lines of short strokes, 9 cm characters on 14 cm lines. From further off the
  // strokes merge into faint lines of text, then into an even tone.
  vec2 uv = sFaceUV(sp, sn);
  vec2 g = vec2(uv.x / 0.09, uv.y / 0.14), gf = fract(g);
  float word = step(0.18, sHash(vec3(floor(g.x / 6.0), floor(g.y), 5.0)));
  float ink = word * step(0.45, sHash(vec3(floor(g), 3.0))) * step(0.25, gf.x) * step(gf.x, 0.6) * step(0.2, gf.y) * step(gf.y, 0.8);
  float line = word * step(0.2, gf.y) * step(gf.y, 0.8) * 0.45;
  float sMid = smoothstep(0.006, 0.02, sFw), sFar = smoothstep(0.03, 0.08, sFw);
  sTint = mix(mix(mix(1.0, 0.45, ink), mix(1.0, 0.7, line), sMid), 0.9, sFar);
  sH = -ink * 0.4 * (1.0 - sMid);
#elif SURF_KIND == 11
  // A carved band: a row of rosettes on a 42 cm repeat, some left plain so the run is not mechanical.
  vec2 uv = sFaceUV(sp, sn);
  float along = uv.x / 0.42, cell = floor(along);
  float flower = 1.0 - smoothstep(0.05, 0.16, abs(length(vec2(fract(along) - 0.5, fract(uv.y / 0.42) - 0.5)) - 0.22));
  float petal = step(0.28, sHash(vec3(cell, floor(uv.y / 0.42), 4.0)));
  sTint = mix(1.0, 0.68, flower * petal * sNear) * mix(1.0, 0.9, 1.0 - sNear);
  sH = flower * petal;
#elif SURF_KIND == 12
  // Carved stone, for sculpture: a fine chisel grain over a broad mottle, and no joints.
  float big = sFbm(sp * 0.35), fine = sNoise(sp * 9.0);
  sTint = 0.9 + 0.18 * big + 0.08 * (fine - 0.5);
  sH = fine * 0.35 + big * 0.25;
#elif SURF_KIND == 19 || SURF_KIND == 27
  // Cast bronze in plates, as the cladding of the Statue of Unity: plates about 3.2 m wide and 2.4 m
  // high in staggered courses, their joints fine dark lines, each plate's patina a shade different.
  // Or (27) a statue built of granite blocks, as Thiruvalluvar's: blocks about 2.2 by 1.5 m, their
  // joints darker and each block's stone a shade different.
  // The joints are worked out in space, not on a flat projection, so they run true over a curved
  // body: a joint plane x = c crosses the surface in a line whose width on the surface grows as the
  // surface turns towards it, so each axis's distance is divided by how far it lies along the skin.
  #if SURF_KIND == 27
  vec3 sPlSz = vec3(2.2, 1.5, 2.2), sPlQ = sp / sPlSz;
  #else
  vec3 sPlSz = vec3(3.2, 2.4, 3.2), sPlQ = sp / sPlSz;
  #endif
  float sPlRow = floor(sPlQ.y);
  sPlQ.xz += 0.5 * mod(sPlRow, 2.0);
  vec3 sPlCell = floor(sPlQ), sPlF = fract(sPlQ), sPlD = min(sPlF, 1.0 - sPlF) * sPlSz;
  vec3 sPlAl = sqrt(max(vec3(1e-3), 1.0 - sn * sn));
  float sPlJ = min(min(sPlD.x / sPlAl.x, sPlD.y / sPlAl.y), sPlD.z / sPlAl.z);
  float sPlSeam = (1.0 - smoothstep(0.015, 0.05, sPlJ)) * sNear;
  float sPlPat = sHash(sPlCell + 7.0);
  #if SURF_KIND == 27
  sTint = (0.92 + 0.14 * sPlPat) * mix(1.0, 0.62, sPlSeam);
  sH = -0.8 * sPlSeam;
  #else
  sTint = (0.96 + 0.06 * sPlPat) * mix(1.0, 0.86, sPlSeam);
  sH = -0.35 * sPlSeam;
  #endif
  sRough = 0.06 * (sPlPat - 0.5);
#elif SURF_KIND == 20
  // A penbey parapet: bundles of tamarisk twigs laid with their cut ends outwards and painted
  // maroon, so the band reads as a dense stubble of dark-edged ends in courses about 22 cm deep,
  // each bundle a shade different. Its top and underside are plain. From further off, an even,
  // slightly mottled tone.
  vec2 uv = sFaceUV(sp, sn);
  float sRdC = floor(uv.y / 0.22), sRdB = floor(uv.x / 0.5 + 0.5 * mod(sRdC, 2.0));
  float sRdEnd = sNoise(vec3(uv * 34.0, 1.0)), sRdFine = sNoise(vec3(uv * 80.0, 2.0));
  float sRdCourse = 1.0 - smoothstep(0.0, 0.025, min(fract(uv.y / 0.22), 1.0 - fract(uv.y / 0.22)) * 0.22);
  float sRdSide = 1.0 - step(0.7, abs(sn.y));
  sTint = mix(1.0, (0.78 + 0.34 * sRdEnd + 0.1 * (sRdFine - 0.5)) * (0.92 + 0.14 * sHash(vec3(sRdB, sRdC, 9.0))) * mix(1.0, 0.7, sRdCourse), sRdSide * sNear);
  sTint *= mix(1.0, 0.97, sRdSide * (1.0 - sNear));
  sH = sRdSide * (sRdEnd * 0.8 + sRdFine * 0.3 - sRdCourse * 0.6);
  sRough = 0.1;
#elif SURF_KIND == 21 || SURF_KIND == 22
  // Roofs sheathed in sheet copper (21), or in copper gilded (22): sheets 0.6 m wide and 2 m long
  // in staggered courses, their standing seams fine dark lines worked out in space as on the bronze
  // plates (19) so they run true over a curved roof, each sheet a shade different and dimpled by
  // the hammer. On copper, verdigris: green along the seams, in streaks washed down the slope and
  // in broad weathered patches; never on gilding.
  vec3 sCuSz = vec3(0.6, 2.0, 0.6), sCuQ = sp / sCuSz;
  float sCuRow = floor(sCuQ.y);
  sCuQ.xz += 0.5 * mod(sCuRow, 2.0);
  vec3 sCuCell = floor(sCuQ), sCuF = fract(sCuQ), sCuD = min(sCuF, 1.0 - sCuF) * sCuSz;
  vec3 sCuAl = sqrt(max(vec3(1e-3), 1.0 - sn * sn));
  float sCuJ = min(min(sCuD.x / sCuAl.x, sCuD.y / sCuAl.y), sCuD.z / sCuAl.z);
  float sCuSeam = (1.0 - smoothstep(0.01, 0.035, sCuJ)) * sNear;
  float sCuSheet = sHash(sCuCell + 3.0), sCuDent = sNoise(sp * 9.0);
  sTint = (0.94 + 0.1 * sCuSheet + 0.05 * (sCuDent - 0.5)) * mix(1.0, 0.72, sCuSeam);
  sH = sCuDent * 0.35 - sCuSeam * 0.8;
  sRough = 0.08 * (sCuSheet - 0.5);
  #if SURF_KIND == 21
  float sCuWash = sNoise(vec3(sp.x * 1.6, sp.y * 0.12, sp.z * 1.6)), sCuBig = sFbm(sp * 0.25);
  float sCuPat = clamp(smoothstep(0.55, 0.85, sCuBig + 0.25 * sCuWash) * 0.8 + (1.0 - smoothstep(0.0, 0.12, sCuJ)) * 0.45, 0.0, 0.85);
  sCol = mix(vec3(1.0), vec3(0.62, 1.32, 1.12), sCuPat);
  sRough += 0.25 * sCuPat;
  #endif
#elif SURF_KIND == 23
  // Terracotta brickwork, as the old brick temples and monasteries of the east were built: thin
  // fired-clay bricks about 32 × 6.5 cm in stretcher courses, laid close with fine joints; each brick
  // fired a shade of its own, from pale orange to deep red-brown, the odd one over-burnt nearly
  // black; their arrises worn round; and the wall stained by soot and lichen in streaks washed down
  // from the ledges and in broad patches near the ground.
  vec2 uv = sFaceUV(sp, sn);
  float sTcRow = floor(uv.y / 0.065), sTcX = uv.x / 0.32 + 0.5 * mod(sTcRow, 2.0);
  vec2 sTcCell = vec2(floor(sTcX), sTcRow), sTcF = vec2(fract(sTcX), fract(uv.y / 0.065));
  float sTcD = min(min(sTcF.x, 1.0 - sTcF.x) * 0.32, min(sTcF.y, 1.0 - sTcF.y) * 0.065);
  float sTcJ = (1.0 - smoothstep(0.003, 0.012, sTcD)) * (1.0 - smoothstep(0.004, 0.012, sFw)) * (1.0 - step(0.7, abs(sn.y)));
  // Each brick's own shade only where a brick is several pixels tall, else it shimmers in bands.
  float sTcFar = 1.0 - smoothstep(0.006, 0.02, sFw);
  float sTcB = 0.5 + (sHash(vec3(sTcCell, 11.0)) - 0.5) * sTcFar, sTcBurnt = step(0.93, sHash(vec3(sTcCell, 5.0))) * sTcFar;
  float sTcStain = smoothstep(0.45, 0.8, sNoise(vec3(sp.x * 0.9, sp.y * 0.08, sp.z * 0.9)) * 0.7 + 0.3 * sFbm(sp * 0.2)) * 0.6;
  sTint = (0.82 + 0.3 * sTcB - 0.45 * sTcBurnt + 0.06 * (sNoise(sp * 14.0) - 0.5)) * mix(1.0, 0.62, sTcJ) * (1.0 - 0.35 * sTcStain);
  sCol = mix(vec3(1.0), vec3(1.06, 0.94, 0.86), sTcB) * mix(vec3(1.0), vec3(0.8, 0.9, 0.85), sTcStain);
  sH = -sTcJ * 0.8 + sNoise(sp * 18.0) * 0.25 * sTcFar;
  sRough = 0.05;
#elif SURF_KIND == 24
  // Moulded terracotta plaques set in a band: tiles about 36 cm square with fine joints, each
  // framed by a raised rim, and in it, by turns, an open lotus (a ring of petals round a boss) or
  // a figure standing in a niche; the reliefs worn soft, their hollows darker. From further off,
  // an even band of warm clay.
  vec2 uv = sFaceUV(sp, sn);
  vec2 sPqQ = uv / 0.36, sPqC = floor(sPqQ), sPqF = fract(sPqQ) - 0.5;
  float sPqEdge = max(abs(sPqF.x), abs(sPqF.y));
  float sPqJoint = 1.0 - smoothstep(0.46, 0.49, sPqEdge);
  float sPqRim = smoothstep(0.36, 0.4, sPqEdge) * sPqJoint;
  float sPqKind = mod(sPqC.x + sPqC.y, 2.0), sPqR = length(sPqF), sPqA = atan(sPqF.y, sPqF.x);
  float sPqLotus = (1.0 - smoothstep(0.26, 0.3, sPqR)) * (0.5 + 0.5 * cos(sPqA * 8.0)) * smoothstep(0.06, 0.1, sPqR) + (1.0 - smoothstep(0.05, 0.08, sPqR));
  float sPqBody = (1.0 - smoothstep(0.05, 0.08, abs(sPqF.x) - 0.06 * (0.5 - sPqF.y))) * step(-0.3, sPqF.y) * step(sPqF.y, 0.12);
  float sPqHead = 1.0 - smoothstep(0.05, 0.07, length(sPqF - vec2(0.0, 0.2)));
  float sPqNiche = (1.0 - smoothstep(0.24, 0.27, abs(sPqF.x))) * step(sPqF.y, 0.3) * step(-0.34, sPqF.y);
  float sPqRelief = mix(sPqLotus, max(sPqBody, sPqHead), sPqKind) * sPqJoint;
  float sPqNear = 1.0 - smoothstep(0.02, 0.08, sFw), sPqSide = 1.0 - step(0.7, abs(sn.y));
  sTint = mix(1.0, (0.86 + 0.12 * sHash(vec3(sPqC, 2.0))) * mix(0.62, 1.0, sPqJoint) * (1.0 + 0.18 * sPqRelief + 0.1 * sPqRim - 0.14 * sPqKind * sPqNiche * (1.0 - sPqRelief)), sPqSide * sPqNear);
  sH = sPqSide * sPqNear * (sPqRelief * 1.0 + sPqRim * 0.6 - (1.0 - sPqJoint) * 0.8);
  sRough = 0.04;
#elif SURF_KIND == 25
  // A chadar's carved bed: rows of fish scales 28 cm across, each row half a scale over from the
  // last, cut so the water breaking over them glitters; the scales' lips light, their hollows dark.
  vec2 uv = sFaceUV(sp, sn);
  vec2 sScQ = vec2(uv.x / 0.28 + 0.5 * mod(floor(uv.y / 0.16), 2.0), uv.y / 0.16);
  vec2 sScF = vec2(fract(sScQ.x) - 0.5, fract(sScQ.y));
  float sScR = length(vec2(sScF.x, sScF.y * 0.56)), sScLip = smoothstep(0.38, 0.48, sScR) * (1.0 - smoothstep(0.48, 0.52, sScR));
  float sScNear = 1.0 - smoothstep(0.03, 0.1, sFw);
  sTint = mix(0.9, (0.62 + 0.5 * sScLip) * (0.8 + 0.25 * sScF.y), sScNear);
  sH = sScNear * (sScLip - sScR * 0.6);
#elif SURF_KIND == 26
  // A shell clad in marble panels, as the Lotus Temple's petals: panels about 1.4 m by 0.9 m in
  // staggered courses, their joints fine grey lines worked out in space (as the plates, 19) so they
  // follow the curve, each panel a shade different.
  vec3 sClSz = vec3(1.4, 0.9, 1.4), sClQ = sp / sClSz;
  float sClRow = floor(sClQ.y);
  sClQ.xz += 0.5 * mod(sClRow, 2.0);
  vec3 sClCell = floor(sClQ), sClF = fract(sClQ), sClD = min(sClF, 1.0 - sClF) * sClSz;
  vec3 sClAl = sqrt(max(vec3(1e-3), 1.0 - sn * sn));
  float sClJ = min(min(sClD.x / sClAl.x, sClD.y / sClAl.y), sClD.z / sClAl.z);
  float sClSeam = (1.0 - smoothstep(0.008, 0.03, sClJ)) * sNear;
  sTint = (0.97 + 0.05 * sHash(sClCell + 1.0)) * mix(1.0, 0.8, sClSeam);
  sH = -0.6 * sClSeam;
#elif SURF_KIND == 13
  // A tower's walls: a band of glazing on every floor (3.4 m), box-filtered over the pixel, so a
  // floor smaller than a pixel blends into an even tone instead of shimmering in bands. Roofs plain.
  #define S_FLOOR(t) (floor(t) * 0.38 + clamp(fract(t) - 0.3, 0.0, 0.38))
  float fy = sp.y / 3.4, fw = max(fwidth(fy), 1e-3);
  float glaze = (S_FLOOR(fy + fw * 0.5) - S_FLOOR(fy - fw * 0.5)) / fw;
  glaze *= step(1.2, sp.y) * (1.0 - step(0.5, abs(sn.y)));
  sTint = mix(1.0, 0.5, glaze);
  sRough = -0.4 * glaze;
#elif SURF_KIND == 14
  // Calligraphy inlaid in black marble on white: one line of tall upright strokes (alifs), bowls
  // and a running baseline with dots, on a 24 cm letter pitch. From afar it settles to a grey band.
  vec2 uv = sFaceUV(sp, sn);
  vec2 g = vec2(uv.x / 0.24, uv.y / 0.75), gi = floor(g), gf = fract(g);
  float h = sHash(vec3(gi, 7.0));
  float alif = step(0.55, h) * (1.0 - smoothstep(0.1, 0.17, abs(gf.x - 0.5))) * step(0.16, gf.y) * step(gf.y, 0.9);
  float bowl = step(0.08, h) * step(h, 0.55) * (1.0 - smoothstep(0.08, 0.15, abs(length(vec2(gf.x - 0.5, (gf.y - 0.38) * 1.4)) - 0.3))) * step(gf.y, 0.5);
  float base = (1.0 - smoothstep(0.04, 0.09, abs(gf.y - 0.2))) * step(0.2, h);
  float dot_ = step(0.8, sHash(vec3(gi, 9.0))) * (1.0 - smoothstep(0.08, 0.12, length(vec2(gf.x - 0.3, gf.y - 0.66))));
  float ink = max(max(alif, bowl), max(base, dot_));
  float sFar = smoothstep(0.03, 0.08, sFw);
  sTint = mix(mix(1.0, 0.1, ink), 0.6, sFar);
  sH = -ink * 0.3 * (1.0 - sFar);
  sRough = -0.2;
#elif SURF_KIND == 15
  // Pietra dura: coloured stone inlaid in white marble, an eight-pointed star in every 90 cm square
  // (brown or ochre) round a green rosette, outlined and framed in black. From afar, a warm tone.
  vec2 uv = sFaceUV(sp, sn) / 0.9;
  vec2 ci = floor(uv), cf = fract(uv) - 0.5;
  float q1 = max(abs(cf.x), abs(cf.y)), q2 = max(abs(cf.x + cf.y), abs(cf.x - cf.y)) * 0.7071;
  float ds = min(q1, q2), hv = sHash(vec3(ci, 11.0));
  float star = 1.0 - smoothstep(0.27, 0.29, ds), core = 1.0 - smoothstep(0.1, 0.12, ds);
  float line = max(1.0 - smoothstep(0.012, 0.03, abs(ds - 0.28)), smoothstep(0.465, 0.48, q1));
  vec3 c = mix(vec3(1.0), hv < 0.5 ? vec3(0.62, 0.42, 0.28) : vec3(0.84, 0.67, 0.34), star);
  c = mix(c, vec3(0.36, 0.48, 0.33), core);
  // The thin black lines go first as the pattern shrinks on screen; the 55 cm stars hold on longer.
  c = mix(c, vec3(0.2, 0.18, 0.17), line * (1.0 - smoothstep(0.02, 0.06, sFw)));
  float sFar = smoothstep(0.1, 0.25, sFw);
  sCol = mix(c, vec3(0.84, 0.75, 0.62), sFar);
  sH = star * 0.2 - line * 0.2;
  sRough = -0.15;
#elif SURF_KIND == 16
  // Sculpture panels: a figure in high relief in every panel, 1.1 m wide and 2.4 m high, each
  // standing a little differently, some with an arm raised, between plain pilasters and ledges.
  vec2 uv = sFaceUV(sp, sn);
  vec2 g = vec2(uv.x / 1.1, uv.y / 2.4), gi = floor(g), gf = fract(g);
  float u = gf.x - 0.5, v = gf.y, hv = sHash(vec3(gi, 13.0));
  float uu = u - (hv - 0.5) * 0.3 * (v - 0.1);
  float w = mix(0.1, 0.19, smoothstep(0.08, 0.4, v)) - 0.05 * smoothstep(0.42, 0.56, v) + 0.05 * smoothstep(0.58, 0.68, v);
  float body = step(0.07, v) * step(v, 0.73) * (1.0 - smoothstep(w - 0.01, w + 0.01, abs(uu)));
  float head = 1.0 - smoothstep(0.07, 0.085, length(vec2(uu, (v - 0.81) * 0.85)));
  float arm = step(0.5, hv) * (1.0 - smoothstep(0.015, 0.03, abs(uu - 0.13 - (v - 0.62) * 0.7))) * step(0.62, v) * step(v, 0.88);
  float fig = max(max(body, head), arm);
  float frame = clamp(smoothstep(0.42, 0.45, abs(u)) + smoothstep(0.93, 0.96, v) + 1.0 - smoothstep(0.02, 0.05, v), 0.0, 1.0);
  float sFar = smoothstep(0.03, 0.09, sFw);
  sTint = mix(mix(mix(0.5, 1.12, fig), 0.78, frame), 0.84, sFar);
  sH = (fig + frame * 0.7) * (1.0 - sFar);
#elif SURF_KIND == 17
  // Polychrome Gothic masonry: buff stone in courses, with a band of blue-grey basalt every 3.6 m
  // up the walls (roofs and sills stay buff).
  float j = sJoints(sp, sn, vec2(1.2, 0.6), sCell) * sNear;
  float big = sFbm(sp * 0.3);
  float band = step(0.8, fract(sp.y / 3.6)) * (1.0 - step(0.7, abs(sn.y)));
  sTint = 0.9 + 0.16 * big + 0.05 * (sHash(vec3(sCell, 3.0)) - 0.5) - 0.18 * j;
  sCol = mix(vec3(1.0), vec3(0.58, 0.66, 0.78), band);
  sH = big * 0.3 - j * 0.8;
#elif SURF_KIND == 18
  // Paving: flagstones in courses 70 cm deep, 1.1 m long with every third course of half-length
  // stones, the courses shifted so no joint runs on; each stone its own tone. Further off the
  // joints go, then the stones' tones, leaving an even, slightly mottled floor.
  vec2 uv = sFaceUV(sp, sn);
  float row = floor(uv.y / 0.7), wdt = mod(row, 3.0) < 0.5 ? 0.55 : 1.1, xo = uv.x + row * 0.37;
  vec2 fp = vec2(fract(xo / wdt) * wdt, fract(uv.y / 0.7) * 0.7);
  float j = (1.0 - smoothstep(0.012, 0.04, min(min(fp.x, wdt - fp.x), min(fp.y, 0.7 - fp.y)))) * sNear;
  float tone = (sHash(vec3(floor(xo / wdt), row, 5.0)) - 0.5) * (1.0 - smoothstep(0.08, 0.3, sFw));
  sTint = 0.95 + 0.18 * tone + 0.12 * (sFbm(sp * 0.25) - 0.5) + 0.05 * (sNoise(sp * 5.0) - 0.5) - 0.24 * j;
  sH = sNoise(sp * 6.0) * 0.3 + tone * 0.5 - j;
#elif SURF_KIND == 9
  // Broad patches of slightly darker and lighter water, as wind and depth vary, and wind slicks:
  // rough and glassy streaks a few hundred metres long that break up the sky's reflection.
  float slick = sFbm(vec3(sp.x / 260.0, sp.z / 110.0, sTime * 0.004));
  sTint = (0.9 + 0.2 * sNoise(vec3(sp.xz / (sWave.x * 12.0), sTime * 0.02))) * (0.92 + 0.16 * slick);
  sRough = 0.22 * smoothstep(0.35, 0.7, slick);
#endif
#ifdef SURF_PHOTO
  // Photo detail, projected along each world axis and blended by the surface normal, then
  // divided by the photo's average colour so the model keeps its own colour.
  vec3 sPw = pow(abs(sn), vec3(4.0));
  sPw /= (sPw.x + sPw.y + sPw.z);
  vec3 sPc = texture2D(sPhoto, sp.zy * sPhotoScale).rgb * sPw.x + texture2D(sPhoto, sp.xz * sPhotoScale).rgb * sPw.y + texture2D(sPhoto, sp.xy * sPhotoScale).rgb * sPw.z;
  diffuseColor.rgb *= mix(vec3(1.0), sPc / max(sPhotoAvg, vec3(0.02)), sPhotoMix * sPhotoK);
#ifdef SURF_NR
  // The photo's own normal and roughness maps, projected the same way: the tangent normals are
  // swung onto the surface's normal along each axis and blended, and the roughness varies about
  // the material's own by the map's departure from its average.
  vec3 sNa = texture2D(sNR, sp.zy * sPhotoScale).rgb, sNb = texture2D(sNR, sp.xz * sPhotoScale).rgb, sNc = texture2D(sNR, sp.xy * sPhotoScale).rgb;
  vec2 sTa = sNa.xy * 2.0 - 1.0, sTb = sNb.xy * 2.0 - 1.0, sTc = sNc.xy * 2.0 - 1.0;
  vec3 sNw = normalize(vec3(sn.x, sTa.y + sn.y, sTa.x + sn.z) * sPw.x + vec3(sTb.x + sn.x, sn.y, sTb.y + sn.z) * sPw.y + vec3(sTc.x + sn.x, sTc.y + sn.y, sn.z) * sPw.z);
  sRough += (dot(vec3(sNa.b, sNb.b, sNc.b), sPw) - sNRRough) * 0.6 * sPhotoMix * sPhotoK;
  sH *= 0.3;
#else
  sH = dot(sPc, vec3(0.333)) * 2.5 + sH * 0.3;
#endif
  sTint = mix(sTint, 1.0, 0.7);
#endif
#if SURF_KIND == 1 || SURF_KIND == 2 || SURF_KIND == 3 || SURF_KIND == 11 || SURF_KIND == 12 || SURF_KIND == 13 || SURF_KIND == 16 || SURF_KIND == 17 || SURF_KIND == 23 || SURF_KIND == 24
  // Weathering, from world position alone (no geometry): strongest on brick and old stone, about
  // half on marble, none on gilt, glass or ground (other kinds). sWx is that strength.
  #if SURF_KIND == 2
  float sWx = 0.5;
  #elif SURF_KIND == 3 || SURF_KIND == 23
  float sWx = 1.2;
  #else
  float sWx = 1.0;
  #endif
  float sWall = 1.0 - abs(sn.y);
  // Grime near the ground, and on walls a band of damp at their foot, darker and a little
  // green-brown, its top edge ragged.
  sTint *= mix(1.0 - 0.2 * sWx, 1.0, smoothstep(0.0, 5.0, sp.y));
  float sDamp = (1.0 - smoothstep(0.4, 1.6, sp.y + (sNoise(vec3(sp.xz * 1.7, 2.0)) - 0.5) * 0.9)) * sWall * sWx;
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.74, 0.66), 0.55 * sDamp);
  // Rain streaks down the walls, long and uneven, darker where the water runs off ledges.
  float sStreak = smoothstep(0.5, 0.88, sNoise(vec3(sp.x * 1.3, sp.y * 0.05, sp.z * 1.3))) * smoothstep(0.3, 0.7, sNoise(vec3(sp.x * 0.2, sp.y * 0.3, sp.z * 0.2)));
  #if SURF_KIND == 12
  // Free-standing sculpture weathers in deeper streaks, the rain running down it unbroken by ledges.
  sTint *= 1.0 - 0.3 * sStreak * sWall;
  #else
  sTint *= 1.0 - 0.16 * sWx * sStreak * sWall;
  #endif
  // Soot and age in broad patches over every face.
  sTint *= 1.0 - 0.1 * sWx * smoothstep(0.45, 0.8, sFbm(sp * 0.09 + vec3(5.0)));
#endif
#if SURF_KIND != 5 && SURF_KIND != 9
  sTint *= 0.95 + 0.1 * vSurfVar;
#endif
  diffuseColor.rgb *= sTint * sCol;
#if SURF_KIND != 9
  // The building's shade on the ground at its foot (groundShade, above).
  if (sShadeOn > 0.5 && sn.y > 0.6) {
    vec2 sSuv = vec2((sp.x - sShadeBox.x) / sShadeBox.z, 1.0 - (sp.z - sShadeBox.y) / sShadeBox.w);
    if (sSuv.x > 0.0 && sSuv.x < 1.0 && sSuv.y > 0.0 && sSuv.y < 1.0) {
      float sAt = sp.y / ${SHADE_SPAN.toFixed(1)};
      // Two fixed levels of the map's mipmaps are the blur: a tight one and a wide one. (A level is
      // asked for outright: a bias would be swallowed, the map being drawn far larger than itself.)
      float sOver = max(texture2DLodEXT(sShadeMap, sSuv, 3.0).r - sAt, 0.7 * (texture2DLodEXT(sShadeMap, sSuv, 5.0).r - sAt));
      diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.03, 0.38, sOver);
    }
  }
#endif
  float sKeep = 1.0;
#ifdef SURF_PATCH
  // Fade into the open land over the margin of each open edge. Noise moves the edge in and out, so
  // it never reads as a straight line, and the land takes the ground disc's own pattern.
  vec4 pe = vec4(sp.x - sPatchB.x, sPatchB.z - sp.x, sp.z - sPatchB.y, sPatchB.w - sp.z);
  vec4 pk = clamp((pe + (sNoise(vec3(sp.xz * 0.04, 3.0)) - 0.5) * sPatchF * 0.9) / max(sPatchF, vec4(1e-3)), 0.0, 1.0);
  pk = mix(vec4(1.0), pk, step(vec4(1e-3), sPatchF));
  sKeep = smoothstep(0.0, 1.0, pk.x * pk.y * pk.z * pk.w);
  diffuseColor.rgb = mix(sLand * (0.84 + 0.3 * sFbm(sp * 0.05) + 0.1 * (sNoise(sp * 2.5) - 0.5)), diffuseColor.rgb, sKeep);
  sH *= sKeep;
  sRough += (1.0 - sKeep) * 0.9;
#endif
`;

// The water normal comes from the wave height's slope in world x and z, so it is right at any
// distance; only upward faces ripple, and a pool's stone sides keep their own normal.
const WATER_NORMAL = /* glsl */ `
  if (sn.y > 0.5) {
    float wFw = max(length(fwidth(sp)), 1e-4), we = sWave.x * 0.04;
    float w0 = sWaterH(sp.xz, wFw);
    vec3 wN = normalize(vec3(-(sWaterH(sp.xz + vec2(we, 0.0), wFw) - w0) / we, 1.0, -(sWaterH(sp.xz + vec2(0.0, we), wFw) - w0) / we));
    wN = normalize(mix(vec3(0.0, 1.0, 0.0), wN, sKeep));
    normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);
  }`;

// Seas, rivers and lakes mirror the monument: the reflected image, shaken by the ripples, replaces
// part of the lit water, more of it the lower the angle, as on real water.
const WATER_REFLECT = /* glsl */ `
#ifdef SURF_REFLECT
  if (sReflOn > 0.5) {
    vec4 rc = sReflMatrix * vec4(vSurfPos, 1.0);
    vec3 rN = (vec4(normal, 0.0) * viewMatrix).xyz;
    vec3 refl = texture2D(sReflMap, rc.xy / max(rc.w, 1e-4) + rN.xz * 0.06).rgb;
    float rF = 0.02 + 0.98 * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 5.0);
    // A reflection pixel that comes out as not-a-number shows as a black square (one did on the
    // sea at the Bandra-Worli Sea Link); the water keeps its own colour there instead.
    if (!any(isnan(refl)) && !any(isinf(refl))) outgoingLight = mix(outgoingLight, refl, rF * sKeep * 0.85);
  }
#endif`;

function patch(shader, kind, bump, photo, wave, edge, reflect, terrain) {
  shader.defines = { ...(shader.defines || {}), SURF_KIND: kind };
  if (kind === KINDS.terrain) {
    const c = (h) => ({ value: new THREE.Color(h) });
    Object.assign(shader.uniforms, { tRockA: c(terrain.rock[0]), tRockB: c(terrain.rock[1]), tRockC: c(terrain.rock[2]), tCover: c(terrain.cover), tSnowCol: c(terrain.snowColor), tPar: { value: new THREE.Vector4(...terrain.par) }, tWet: { value: new THREE.Vector4(...(terrain.wet || [0, 0, 0, 0])) } });
  }
  if (edge) {
    shader.defines.SURF_PATCH = 1;
    shader.uniforms.sPatchB = { value: new THREE.Vector4(...edge.bounds) };
    shader.uniforms.sPatchF = { value: new THREE.Vector4(...edge.fade) };
    shader.uniforms.sLand = landColor;
  }
  if (kind !== KINDS.water) {
    shader.uniforms.sShadeMap = groundShade.map;
    shader.uniforms.sShadeBox = groundShade.box;
    shader.uniforms.sShadeOn = groundShade.on;
  }
  if (kind === KINDS.water) {
    if (reflect) {
      shader.defines.SURF_REFLECT = 1;
      shader.uniforms.sReflMap = reflection.map;
      shader.uniforms.sReflMatrix = reflection.matrix;
      shader.uniforms.sReflOn = reflection.on;
    }
    shader.uniforms.sTime = waterTime;
    shader.uniforms.sWave = { value: new THREE.Vector3(...wave) };
  }
  if (photo && photo.nr) {
    shader.defines.SURF_NR = 1;
    shader.uniforms.sNR = { value: photo.nr };
    shader.uniforms.sNRRough = { value: photo.rough };
  }
  if (photo) {
    shader.defines.SURF_PHOTO = 1;
    shader.uniforms.sPhoto = { value: photo.texture };
    shader.uniforms.sPhotoAvg = { value: photo.avg };
    shader.uniforms.sPhotoScale = { value: photo.scale };
    shader.uniforms.sPhotoMix = { value: photo.mix };
  }
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSurfPos;\nvarying vec3 vSurfNormal;\nvarying float vSurfVar;')
    .replace('#include <project_vertex>', `#include <project_vertex>
  vec4 sWp = vec4(transformed, 1.0);
  vec3 sWn = objectNormal;
  vec3 sOrigin = modelMatrix[3].xyz;
  #ifdef USE_INSTANCING
    sWp = instanceMatrix * sWp;
    sWn = mat3(instanceMatrix) * sWn;
    sOrigin += instanceMatrix[3].xyz;
  #endif
  sWp = modelMatrix * sWp;
  vSurfPos = sWp.xyz;
  vSurfNormal = normalize(mat3(modelMatrix) * sWn);
  vSurfVar = fract(sin(dot(sOrigin, vec3(12.9898, 78.233, 37.719))) * 43758.5453);`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + COMMON)
    .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + JALI_CUT)
    .replace('#include <color_fragment>', '#include <color_fragment>\n' + PATTERN)
    .replace('#include <opaque_fragment>', WATER_REFLECT + '\n#include <opaque_fragment>')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp(roughnessFactor + sRough, 0.05, 1.0);')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (kind === KINDS.water ? WATER_NORMAL
      : `#ifdef SURF_NR
  normal = normalize(mix(normal, normalize((viewMatrix * vec4(sNw, 0.0)).xyz) * faceDirection, sPhotoMix * sPhotoK * (0.3 + 0.7 * sNear)));
#endif
  normal = sPerturb(-vViewPosition, normal, vec2(dFdx(sH), dFdy(sH)) * ${bump.toFixed(2)} * (0.35 + 0.65 * sNear), faceDirection);`));
}

const BUMP = { masonry: 1.2, marble: 0.6, brick: 1.4, rock: 2.2, ground: 0.6, lattice: 0.4, tiles: 0.6, foliage: 1.6, water: 0, script: 0.3, frieze: 0.8, carved: 0.5, facade: 0, calligraphy: 0.2, pietra: 0.3, reliefs: 1.4, banded: 1.0, paving: 0.9, plates: 0.5, reeds: 1.6, copper: 0.6, giltsheet: 0.5, terracotta: 1.3, plaques: 1.6, scallop: 1.5, cladding: 0.4, blocks: 0.6, terrain: 2.0 };

// Choose a surface for a material from its look, unless one was set with surface().
function guess(m) {
  if (m.userData.surface) return m.userData.surface;
  if (m.metalness >= 0.35 || m.roughness < 0.3 || m.transparent) return 'none';
  if (m.flatShading) return 'rock';
  const hsl = m.color.getHSL({});
  if (hsl.h > 0.17 && hsl.h < 0.45 && hsl.s > 0.12) return 'ground';
  if (hsl.l > 0.8 && hsl.s < 0.4) return 'marble';
  return 'masonry';
}

// Hook the procedural surface into a MeshStandardMaterial (done for every material made with mat()).
export function attachSurface(m) {
  if (!m.isMeshStandardMaterial) return m;
  surfaced.add(m);
  const photo = () => (m.userData.photoKey && PHOTOS[m.userData.photoKey]) || null;
  m.onBeforeCompile = (shader) => {
    const kind = guess(m), key = m.userData.photoKey;
    if (kind !== 'none' && key && !PHOTOS[key] && photoRequest.load) photoRequest.load(key);
    if (kind !== 'none') patch(shader, KINDS[kind], BUMP[kind], photo(), m.userData.wave, m.userData.patch, m.userData.reflect, m.userData.terrain);
    patchPart(shader);
  };
  m.customProgramCacheKey = () => 'surf:' + guess(m) + (photo() ? ':' + m.userData.photoKey + (photo().nr ? ':nr' : '') : '') + (m.userData.patch ? ':patch' : '') + (m.userData.reflect ? ':reflect' : '');
  return m;
}

// Force a particular surface: 'brick', 'lattice', 'tiles', 'none', etc.
export function surface(m, kind) {
  m.userData.surface = kind;
  return m;
}
