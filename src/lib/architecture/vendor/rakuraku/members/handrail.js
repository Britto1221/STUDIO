/**
 * members/handrail.js — 手すり単体ジェネレータ。パラメータ → 検証結果 / MemberSpec[] の
 * 純粋関数群。DOM・three.js・IFC 依存なし。ジオメトリは geometry.js の SolidSpec
 * 中間表現で返す（stair.js と同じ形）。
 *
 * M2 で新設する独立部材モジュールの雛形（ladder.js / gutter.js もこの型を踏襲する）。
 *
 * 座標系: 経路 +X、パイプ中心 y=0、床 z=0。
 */

import { regularPolygon } from '../geometry.js';
import { dimLabel } from '../preview-shapes.js';

// ============================================================================
// パラメータスキーマ
// ============================================================================

/**
 * 手すりパラメータのスキーマ（spec §1 の表そのまま。表示順）。
 * app 層はこの配列からフォームを生成し、有限性・範囲の機械チェックを行う。
 * 型は registry.js の共通 ParamSpec（ladder.js / gutter.js とスキーマ型を共有する）。
 * @type {import('./registry.js').ParamSpec[]}
 */
export const HANDRAIL_PARAMS = [
  {
    key: 'length',
    type: 'number',
    default: 2000,
    min: 500,
    max: 20000,
    step: 50,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'member.handrail.param.length',
  },
  {
    key: 'railHeight',
    type: 'number',
    default: 850,
    min: 500,
    max: 1500,
    step: 10,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'member.handrail.param.railHeight',
  },
  {
    key: 'railDiameter',
    type: 'number',
    default: 34,
    min: 10,
    max: 100,
    step: 1,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'member.handrail.param.railDiameter',
  },
  {
    key: 'postPitch',
    type: 'number',
    default: 900,
    min: 300,
    max: 3000,
    step: 50,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'member.handrail.param.postPitch',
  },
  {
    key: 'midRails',
    type: 'int',
    default: 1,
    min: 0,
    max: 3,
    step: 1,
    labelKey: 'member.handrail.param.midRails',
  },
  {
    key: 'toeboard',
    type: 'boolean',
    default: false,
    labelKey: 'member.handrail.param.toeboard',
  },
];

// ============================================================================
// バリデーション
// ============================================================================

/** 労働安全衛生規則第552条: 手すりの高さは 850mm 以上（下限のみ。stair.js と同じ緩衝値）。 */
const OSH_RAIL_HEIGHT_MIN = 0.85;
/** 境界比較の許容誤差 [m]（1nm。stair.js の RULE_2RT_EPSILON と同じ考え方）。 */
const EPSILON = 1e-9;

/**
 * 手すり固有の整合性を検証する。数値の有限性・範囲は HANDRAIL_PARAMS からの
 * 機械チェック（app 層）の担当で、ここでは形式・構造に依存する規則のみを見る。
 *
 * 警告（生成は続行）:
 * - `warning.stair.railHeightShr`  railHeight が労働安全衛生規則の 850mm 基準を
 *   下回る（stair.js の既存キーを再利用。部材非依存の安衛則注記のため、
 *   キー名に stair が残るのは既知の負債として許容 — spec §1）
 *
 * @param {Object} params
 * @returns {{ok: boolean, errors: string[], warnings: string[]}}
 */
export function validateHandrailParams(params) {
  const warnings = [];
  if (params.railHeight < OSH_RAIL_HEIGHT_MIN - EPSILON) {
    warnings.push('warning.stair.railHeightShr');
  }
  return { ok: true, errors: [], warnings };
}

// ============================================================================
// ジオメトリ生成
// ============================================================================

/** パイプ断面の近似分割数（円は使わず正多角形で近似する — 全部材共通の方針）。 */
const RAIL_SEGMENTS = 16;
/** 手すりの既定色（spec 共通オプション）。 */
const RAIL_COLOR = { r: 0.75, g: 0.75, b: 0.78 };
/** 幅木（爪先板）の固定寸法 [m]（spec §1: 厚6mm・高さ100mm）。 */
const TOEBOARD_THICKNESS = 0.006;
const TOEBOARD_HEIGHT = 0.1;
/**
 * 本体名の既定値（文字列リテラル。i18n 解決は行わない）。stair.js の
 * DEFAULT_STAIR_NAME と同じ扱い。
 */
const DEFAULT_HANDRAIL_NAME = 'Handrail';

/**
 * 支柱を立てる X 座標の列（両端含む等配）。
 * `nPost = max(2, ceil(L/pp − ε) + 1)`、`x_i = i·L/(nPost−1)`（spec §1、2026-09-02 修正版）。
 *
 * `L/pp` は toGeneratorParams 経由（表示 mm × 0.001）で来るため、L=2100mm・pp=300mm
 * のような「割り切れるはず」の組でも `2.1/0.3 = 7.000000000000001` のような
 * double 誤差が乗ることがある。`ceil` にそのまま渡すと本来ちょうど整数のところへ
 * 幻の支柱が1本増える（stair.js の RULE_2RT_EPSILON、ladder の `k·pitch ≤ H+1e-9` と
 * 同じ考え方で −EPSILON を引いてから ceil する）。
 * @param {number} L  全長
 * @param {number} pp 支柱の最大ピッチ
 * @returns {number[]}
 */
function postXs(L, pp) {
  const nPost = Math.max(2, Math.ceil(L / pp - EPSILON) + 1);
  const xs = [];
  for (let i = 0; i < nPost; i++) xs.push((i * L) / (nPost - 1));
  return xs;
}

/**
 * 水平パイプ1本（笠木・中桟共通形状）。中心線 z=height、x∈[0, L] を占める。
 * 断面は呼び出しごとに regularPolygon で作り直す（SolidSpec 間で頂点配列を共有しない）。
 * @param {number} L 全長
 * @param {number} radius パイプ半径
 * @param {number} height 中心線の高さ
 * @returns {import('../geometry.js').SolidSpec}
 */
function horizontalRailSolid(L, radius, height) {
  return {
    outer: regularPolygon(radius, RAIL_SEGMENTS),
    depth: L,
    origin: [0, 0, height],
    zAxis: [1, 0, 0],
    xAxis: [0, 1, 0],
  };
}

/**
 * 手すりパラメータから MemberSpec 群（1 member = IFC 要素 1 個）を生成する。
 *
 * ソリッド順は spec §1 のとおり **[笠木, 中桟（k 昇順）, 支柱（x 昇順）, 幅木?]** に固定。
 *
 * - 笠木: origin [0,0,rh]、zAxis [1,0,0]、xAxis [0,1,0]、depth=L（端部延長なし）。
 * - 中桟 k=1..midRails: 高さ rh·k/(midRails+1)、笠木と同形。
 * - 支柱: x_i に立てる垂直パイプ。origin [x_i,0,0]、depth=rh（上端=笠木中心。
 *   半径分めり込み許容 — 踊り場手すりと同じ）。垂直押出しの既定基底のままで
 *   正しいので zAxis/xAxis は省略する（normalizeSolid が既定値を補う）。
 * - 幅木（toeboard=true）: 板 t=6mm・高さ100mm 固定のプロファイル矩形、
 *   origin [0,0,0]、depth=0.1、identity。
 *
 * @param {Object} paramsM 検証済みの手すりパラメータ（HANDRAIL_PARAMS の全キー + 任意の name）
 * @param {number} paramsM.length     全長 L [m]
 * @param {number} paramsM.railHeight 笠木中心高さ rh [m]
 * @param {number} paramsM.railDiameter パイプ径 [m]
 * @param {number} paramsM.postPitch  支柱の最大ピッチ [m]
 * @param {number} paramsM.midRails   中桟本数
 * @param {boolean} paramsM.toeboard  幅木の有無
 * @param {string} [paramsM.name] 部材名。省略時は 'Handrail'（文字列リテラル。i18n 解決なし）
 * @returns {import('../geometry.js').MemberSpec[]}
 */
export function generateHandrail(paramsM) {
  const {
    length: L, railHeight: rh, railDiameter: rd, postPitch: pp, midRails, toeboard,
  } = paramsM;
  const radius = rd / 2;

  /** @type {import('../geometry.js').SolidSpec[]} */
  const solids = [];
  // 笠木
  solids.push(horizontalRailSolid(L, radius, rh));
  // 中桟（k 昇順）
  for (let k = 1; k <= midRails; k++) {
    solids.push(horizontalRailSolid(L, radius, (rh * k) / (midRails + 1)));
  }
  // 支柱（x 昇順）
  for (const x of postXs(L, pp)) {
    solids.push({
      outer: regularPolygon(radius, RAIL_SEGMENTS),
      depth: rh,
      origin: [x, 0, 0],
    });
  }
  // 幅木（任意）
  if (toeboard) {
    const t = TOEBOARD_THICKNESS;
    solids.push({
      outer: [[0, -t / 2], [L, -t / 2], [L, t / 2], [0, t / 2]],
      depth: TOEBOARD_HEIGHT,
      origin: [0, 0, 0],
    });
  }

  return [
    {
      name: paramsM.name ?? DEFAULT_HANDRAIL_NAME,
      ifcClass: 'railing',
      predefinedType: 'GUARDRAIL',
      color: { ...RAIL_COLOR },
      solids,
    },
  ];
}

// ============================================================================
// パラメータ寸法（プレビュー専用 — IFC 出力には一切関与しない）
// ============================================================================

/** 各寸法の offsetDist [m]（spec §1 の表）。 */
const DIM_DIST = {
  length: 0.3,
  railHeight: 0.3,
  postSpacing: 0.3,
};

/**
 * 主要パラメータの寸法線（DimSpec[]）を返す純関数（spec §1 の表）。**プレビュー専用**で
 * IFC 出力には一切関与しない（ifc-writer は members だけを見る）。
 *
 * 1 パラメータ = 1 寸法・代表 1 箇所。順序: 全長 L → 手すり高さ rh → 支柱実間隔。
 * 支柱実間隔は先頭2本（x_0, x_1）の実測値 = L/(nPost−1)（支柱2本のときは L と同値だが
 * 独立情報として表示する — spec §1）。
 *
 * @param {Object} paramsM 検証済みの手すりパラメータ（m 単位の generator params）
 * @param {import('../geometry.js').MemberSpec[]} members `generateHandrail` の出力
 *   （現状は参照しない。stair.js の署名との整合のため受け取る）
 * @returns {import('../preview-shapes.js').DimSpec[]}
 */
export function handrailDimensionSpecs(paramsM, members) {
  const { length: L, railHeight: rh, postPitch: pp } = paramsM;
  const xs = postXs(L, pp);
  const spacing = xs[1] - xs[0];

  return [
    {
      from: [0, 0, rh],
      to: [L, 0, rh],
      offsetDir: [0, 0, 1],
      offsetDist: DIM_DIST.length,
      labelText: dimLabel(L),
    },
    {
      from: [0, 0, 0],
      to: [0, 0, rh],
      offsetDir: [-1, 0, 0],
      offsetDist: DIM_DIST.railHeight,
      labelText: dimLabel(rh),
    },
    {
      from: [xs[0], 0, rh],
      to: [xs[1], 0, rh],
      offsetDir: [0, -1, 0],
      offsetDist: DIM_DIST.postSpacing,
      labelText: dimLabel(spacing),
    },
  ];
}
