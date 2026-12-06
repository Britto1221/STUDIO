/**
 * members/parapet.js — パラペット/立上り壁ジェネレータ。パラメータ → 検証結果 / MemberSpec[]
 * の純粋関数群。DOM・three.js・IFC 依存なし。ジオメトリは geometry.js の SolidSpec
 * 中間表現で返す（handrail.js / fence.js と同じ形）。
 *
 * 構成（spec §0.5・§1）:
 * - member[0]: 立上り壁（IfcWall、predefinedType PARAPET）
 * - member[1]: アルミ笠木（IfcCovering、predefinedType COPING）。下向きコの字 1 ソリッド
 *
 * 座標系: 延長方向 +X、原点 z=0（地盤面）。
 */

import { dimLabel } from '../preview-shapes.js';

// ============================================================================
// パラメータスキーマ
// ============================================================================

/**
 * パラペットパラメータのスキーマ（spec §3.1 の表そのまま。表示順）。
 * @type {import('./registry.js').ParamSpec[]}
 */
export const PARAPET_PARAMS = [
  {
    key: 'length',
    type: 'number',
    default: 3000,
    min: 500,
    max: 30000,
    step: 100,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'param.parapet.length',
  },
  {
    key: 'upstandHeight',
    type: 'number',
    default: 600,
    min: 300,
    max: 1500,
    step: 50,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'param.parapet.upstandHeight',
  },
  {
    key: 'wallThickness',
    type: 'number',
    default: 150,
    min: 100,
    max: 300,
    step: 10,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'param.parapet.wallThickness',
  },
  {
    key: 'copingOverhang',
    type: 'number',
    default: 70,
    min: 0,
    max: 150,
    step: 5,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'param.parapet.copingOverhang',
  },
];

// ============================================================================
// バリデーション
// ============================================================================

/**
 * パラペット固有の整合性を検証する。spec §3.1: 常に ok。
 * @param {Object} _params
 * @returns {{ok: boolean, errors: string[], warnings: string[]}}
 */
export function validateParapetParams(_params) {
  return { ok: true, errors: [], warnings: [] };
}

// ============================================================================
// ジオメトリ生成
// ============================================================================

/** 壁（立上り）の既定色（spec §1）。 */
const WALL_COLOR = { r: 0.78, g: 0.77, b: 0.74 };
/** 笠木（アルミ）の既定色（spec §1）。 */
const ALUM_COLOR = { r: 0.75, g: 0.76, b: 0.78 };
/** 本体名の既定値（文字列リテラル。i18n 解決は行わない）。 */
const DEFAULT_PARAPET_NAME = 'Parapet';

/** 笠木の固定定数（spec §3.2）。 */
const COPING_TOP_T = 0.02;     // 天板厚
const COPING_LEG = 0.04;       // のみこみ（下足の高さ）
const COPING_LEG_T = 0.005;    // 側板厚

/**
 * 立上り壁のソリッド（XY 矩形を z 方向に押出し。identity。spec §3.2）。
 * @param {number} L 壁の延長 [m]
 * @param {number} t 壁厚 [m]
 * @param {number} H 立上り高さ [m]
 * @returns {import('../geometry.js').SolidSpec}
 */
function wallSolid(L, t, H) {
  return {
    outer: [[0, 0], [L, 0], [L, t], [0, t]],
    depth: H,
    origin: [0, 0, 0],
  };
}

/**
 * 笠木（アルミ）のソリッド。YZ 面の下向きコの字リングを +X に L 押出し
 * (spec §3.2)。
 *
 * y0=−ov、y1=t+ov、zt=H+COPING_TOP_T、zb=H−COPING_LEG として頂点(CCW):
 * (y0, zb), (y0+COPING_LEG_T, zb), (y0+COPING_LEG_T, H),
 * (y1−COPING_LEG_T, H), (y1−COPING_LEG_T, zb), (y1, zb),
 * (y1, zt), (y0, zt)。
 *
 * @param {number} L 笠木の延長 [m]
 * @param {number} t 壁厚 [m]
 * @param {number} H 立上り高さ [m]
 * @param {number} ov 笠木の出（両側等値）[m]
 * @returns {import('../geometry.js').SolidSpec}
 */
function copingSolid(L, t, H, ov) {
  const y0 = -ov;
  const y1 = t + ov;
  const zt = H + COPING_TOP_T;
  const zb = H - COPING_LEG;

  return {
    outer: [
      [y0, zb],
      [y0 + COPING_LEG_T, zb],
      [y0 + COPING_LEG_T, H],
      [y1 - COPING_LEG_T, H],
      [y1 - COPING_LEG_T, zb],
      [y1, zb],
      [y1, zt],
      [y0, zt],
    ],
    depth: L,
    origin: [0, 0, 0],
    zAxis: [1, 0, 0],
    xAxis: [0, 1, 0],
  };
}

/**
 * パラペットパラメータから MemberSpec 群を生成する（spec §1・§3.2）。
 *
 * member[0]: 立上り壁（IfcWall、predefinedType PARAPET）
 * member[1]: 笠木（IfcCovering、predefinedType COPING）
 *
 * @param {Object} paramsM 検証済みのパラペットパラメータ（PARAPET_PARAMS の全キー + 任意の name）
 * @param {number} paramsM.length 壁の延長 L [m]
 * @param {number} paramsM.upstandHeight 立上り高さ H [m]
 * @param {number} paramsM.wallThickness 壁厚 t [m]
 * @param {number} paramsM.copingOverhang 笠木の出（両側等値）ov [m]
 * @param {string} [paramsM.name] 部材名。省略時は 'Parapet'（文字列リテラル。i18n 解決なし）
 * @returns {import('../geometry.js').MemberSpec[]}
 */
export function generateParapet(paramsM) {
  const {
    length: L, upstandHeight: H, wallThickness: t, copingOverhang: ov,
  } = paramsM;
  const name = paramsM.name ?? DEFAULT_PARAPET_NAME;

  return [
    {
      name,
      ifcClass: 'wall',
      predefinedType: 'PARAPET',
      color: { ...WALL_COLOR },
      solids: [wallSolid(L, t, H)],
    },
    {
      name: `${name} coping`,
      ifcClass: 'covering',
      predefinedType: 'COPING',
      color: { ...ALUM_COLOR },
      solids: [copingSolid(L, t, H, ov)],
    },
  ];
}

// ============================================================================
// パラメータ寸法（プレビュー専用 — IFC 出力には一切関与しない）
// ============================================================================

/** 各寸法の offsetDist [m]（spec §3.3）。 */
const DIM_DIST = {
  length: 0.3,
  height: 0.3,
  copingWidth: 0.3,
};

/**
 * 主要パラメータの寸法線（DimSpec[]）を返す純関数（spec §3.3）。**プレビュー専用**で
 * IFC 出力には一切関与しない。
 *
 * 3 本: 全長 L → 立上り高さ H → 笠木幅（t+2·ov）。
 *
 * @param {Object} paramsM 検証済みのパラペットパラメータ（m 単位の generator params）
 * @param {import('../geometry.js').MemberSpec[]} members `generateParapet` の出力
 *   （現状は参照しない。handrail.js の署名との整合のため受け取る）
 * @returns {import('../preview-shapes.js').DimSpec[]}
 */
export function parapetDimensionSpecs(paramsM, members) {
  const { length: L, upstandHeight: H, wallThickness: t, copingOverhang: ov } = paramsM;

  const y0 = -ov;
  const y1 = t + ov;
  const zt = H + COPING_TOP_T;
  const copingWidth = t + 2 * ov;

  return [
    {
      from: [0, 0, 0],
      to: [L, 0, 0],
      offsetDir: [0, -1, 0],
      offsetDist: DIM_DIST.length,
      labelText: dimLabel(L),
    },
    {
      from: [0, 0, 0],
      to: [0, 0, H],
      offsetDir: [-1, 0, 0],
      offsetDist: DIM_DIST.height,
      labelText: dimLabel(H),
    },
    {
      from: [L, y0, zt],
      to: [L, y1, zt],
      offsetDir: [1, 0, 0],
      offsetDist: DIM_DIST.copingWidth,
      labelText: dimLabel(copingWidth),
    },
  ];
}
