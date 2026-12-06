/**
 * members/foldedroof.js — 折板屋根（88 型折板。山高 88mm の重ね式折板屋根）単体
 * ジェネレータ。パラメータ → 検証結果 / MemberSpec[] の純粋関数群。
 * DOM・three.js・IFC 依存なし。
 *
 * ジオメトリは geometry.js の SolidSpec 中間表現で返す（gutter.js / door.js /
 * roofbox.js と同じ形）。プロファイル自体は folded-profile.js の foldedRing
 * （Task 1）に委譲し、このモジュールは「勾配のついた屋根面へどう置くか」
 * （傾斜押出し基底）とパラメータ・検証・寸法線だけを担当する。
 *
 * 座標系（spec §3.3）: 軒先を原点とし、+X が桁行（葺き幅）方向、+Y が水下→水上
 * （流れ）方向の水平投影、+Z が鉛直。プロファイルは XZ 平面上の断面
 * （foldedRing の (x,z)）を勾配面に沿って +Y′ 方向（水上へ向かう斜面内の軸）へ
 * length ぶん押出す。
 *
 * 勾配 s（無次元）は slope（10 進法の「寸/寸」相当。slope=1 → s=0.1）から
 * `s = slope / 10` で導く。斜辺比 c = 1/√(1+s²)（cosθ）、σ = s·c（sinθ）を使うと、
 * 押出し軸（斜面内 +Y′）の世界成分は `zAxis = [0, −c, −σ]`
 * （origin から見て −Y′ 方向へ push するので符号が反転する。SolidSpec の
 * push 方向は「zAxis 方向へ depth 進んだ側が始点」の規約 — roofbox.js の
 * 立て板基底と同じ考え方）、origin は水上側の軒（y=L の位置）を
 * `[0, L·c, L·σ]` に置く。s=0（slope=0）のとき c=1・σ=0 になり、
 * 分岐なしでちょうど水平押出し `zAxis=[0,−1,0]`・`origin=[0,L,0]` に退化する
 * （1/√(1+0²) が浮動小数でも厳密に 1 になるため toEqual で一致する）。
 */

import { foldedRing } from './folded-profile.js';
import { dimLabel } from '../preview-shapes.js';

// ============================================================================
// 定数（common-context「共通定数」の foldedroof.js 節）
// ============================================================================

/** 折板（亜鉛メッキ鋼板）の色。door.js の SLAT_COLOR と同値。 */
export const GALVA_COLOR = { r: 0.62, g: 0.64, b: 0.66 };
/**
 * 部材名の既定値（文字列リテラル。i18n 解決は行わない）。
 * 他部材の DEFAULT_*_NAME と同じ扱い。
 */
export const DEFAULT_FOLDEDROOF_NAME = 'FoldedRoof';

// ============================================================================
// パラメータスキーマ
// ============================================================================

/**
 * 折板屋根パラメータのスキーマ（spec §3.1 の表そのまま。表示順）。
 * app 層はこの配列からフォームを生成し、有限性・範囲の機械チェックを行う。
 * 型は registry.js の共通 ParamSpec（gutter.js / door.js / roofbox.js と
 * スキーマ型を共有する）。
 *
 * `slope` だけ unit/scale を持たない（無次元の勾配値をそのまま内部値として
 * 扱う。roofbox.js の pitch と同じ扱い）。
 * @type {import('./registry.js').ParamSpec[]}
 */
export const FOLDEDROOF_PARAMS = [
  {
    key: 'ridgeHeight',
    type: 'number',
    default: 88,
    min: 40,
    max: 300,
    step: 1,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'param.foldedroof.ridgeHeight',
  },
  {
    key: 'pitch',
    type: 'number',
    default: 200,
    min: 100,
    max: 600,
    step: 10,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'param.foldedroof.pitch',
  },
  {
    key: 'crestWidth',
    type: 'number',
    default: 35,
    min: 10,
    max: 200,
    step: 5,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'param.foldedroof.crestWidth',
  },
  {
    key: 'valleyWidth',
    type: 'number',
    default: 35,
    min: 10,
    max: 200,
    step: 5,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'param.foldedroof.valleyWidth',
  },
  {
    key: 'thickness',
    type: 'number',
    default: 0.8,
    min: 0.4,
    max: 1.6,
    step: 0.1,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'param.foldedroof.thickness',
  },
  {
    key: 'length',
    type: 'number',
    default: 4000,
    min: 500,
    max: 15000,
    step: 100,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'param.foldedroof.length',
  },
  {
    key: 'width',
    type: 'number',
    default: 3600,
    min: 300,
    max: 15000,
    step: 100,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'param.foldedroof.width',
  },
  {
    key: 'slope',
    type: 'number',
    default: 0.5,
    min: 0,
    max: 5,
    step: 0.1,
    labelKey: 'param.foldedroof.slope',
  },
];

// ============================================================================
// バリデーション
// ============================================================================

/**
 * 折板屋根固有の整合性を検証する（spec §3）。数値の有限性・範囲は
 * FOLDEDROOF_PARAMS からの機械チェック（app 層）が担当するので、ここでは
 * 波形状（クレスト幅+バレー幅 が ピッチを超えないか）だけを見る。
 *
 * `crestWidth + valleyWidth > pitch` は台形の斜辺（左右の傾斜部）の水平長が
 * 負になる — foldedRing の peakStart/peakEnd や谷終了位置の順序が崩れて
 * 断面が自己交差する。等しい（斜辺長 0 の矩形波）はジオメトリとして成立する
 * ので ok。
 *
 * @param {Object} params m 単位の generator params（FOLDEDROOF_PARAMS の全キー）
 * @returns {{ok: boolean, errors: string[], warnings: string[]}}
 */
export function validateFoldedroofParams(params) {
  const { crestWidth: a, valleyWidth: b, pitch: P } = params;
  const errors = [];
  if (a + b > P) errors.push('error.foldedroof.ribShape');
  return { ok: errors.length === 0, errors, warnings: [] };
}

// ============================================================================
// ジオメトリ生成
// ============================================================================

/**
 * 折板屋根パラメータから MemberSpec 群を生成する（spec §3.3）。
 *
 * 波の個数 n は `Math.max(1, Math.round((W−b)/P))`（葺き幅 W に対しできる
 * だけ P ピッチに近い枚数を並べる。最低 1 波は保証）。
 * foldedRing({n, P, a, b, H, t}) が返す閉ループ CCW プロファイル
 * （xz 平面、ridgeHeight=H、thickness=t）を、勾配のついた斜面へ乗せる
 * 傾斜押出し基底で置く:
 *
 * `s = slope/10`, `c = 1/√(1+s²)`（cosθ）, `σ = s·c`（sinθ）を使い
 * `origin = [0, L·c, L·σ]`, `zAxis = [0, −c, −σ]`, `xAxis = [1, 0, 0]`、
 * `depth = L`（length）。プロファイル (px,pz) が世界 (x, ?) に、押出しが
 * zAxis 方向へ L 進む — 結果として原点側（軒先、y=0）から水上側
 * （origin、y=L·c・z=L·σ）まで斜面の実長 L に沿ってプロファイルが並ぶ。
 *
 * s=0（slope=0）のとき c=1・σ=0 になるため、上の式は分岐なしで厳密に
 * 水平押出し（`zAxis=[0,−1,0]`, `origin=[0,L,0]`）に退化する。
 *
 * @param {Object} paramsM 検証済みの折板屋根パラメータ（FOLDEDROOF_PARAMS の全キー
 *   + 任意の name）
 * @param {number} paramsM.ridgeHeight 山高 H [m]
 * @param {number} paramsM.pitch       波ピッチ P [m]
 * @param {number} paramsM.crestWidth  山（クレスト）幅 a [m]
 * @param {number} paramsM.valleyWidth 谷（バレー）幅 b [m]
 * @param {number} paramsM.thickness   板厚 t [m]
 * @param {number} paramsM.length      流れ方向の実長 L（斜面に沿った長さ）[m]
 * @param {number} paramsM.width       葺き幅 W（水平投影の桁行幅）[m]
 * @param {number} paramsM.slope       勾配（`s = slope/10`）
 * @param {string} [paramsM.name] 部材名。省略時は 'FoldedRoof'（文字列リテラルで、
 *   i18n 解決は行わない）
 * @returns {import('../geometry.js').MemberSpec[]} 1 要素
 */
export function generateFoldedroof(paramsM) {
  const {
    ridgeHeight: H, pitch: P, crestWidth: a, valleyWidth: b, thickness: t,
    length: L, width: W, slope,
  } = paramsM;
  const name = paramsM.name ?? DEFAULT_FOLDEDROOF_NAME;

  const n = Math.max(1, Math.round((W - b) / P));
  const ring = foldedRing({ n, P, a, b, H, t });

  const s = slope / 10;
  const c = 1 / Math.sqrt(1 + s * s);
  const sigma = s * c;

  return [
    {
      name,
      ifcClass: 'covering',
      color: { ...GALVA_COLOR },
      solids: [
        {
          outer: ring,
          depth: L,
          origin: [0, L * c, L * sigma],
          // 「-sigma + 0」は s=0 のとき -0 ではなく +0 になる（IEEE754: 符号違いの
          // 加算は +0 に丸まる）。toEqual は -0 と +0 を区別するので、これで
          // 分岐なしのまま slope=0 の期待値 zAxis=[0,-1,0] に厳密一致する。
          zAxis: [0, -c, -sigma + 0],
          xAxis: [1, 0, 0],
        },
      ],
    },
  ];
}

// ============================================================================
// 寸法線
// ============================================================================

/**
 * 1 本の寸法線（door.js / roofbox.js の dimSpec ヘルパと同型）。
 * @param {number[]} from
 * @param {number[]} to
 * @param {number[]} offsetDir 単位ベクトル（下流で正規化しない）
 * @param {number} offsetDist
 * @param {number} value ラベルにする測定量 [m]
 * @returns {import('../preview-shapes.js').DimSpec}
 */
function dimSpec(from, to, offsetDir, offsetDist, value) {
  return { from, to, offsetDir, offsetDist, labelText: dimLabel(value) };
}

/**
 * 折板屋根の主要パラメータの寸法線（DimSpec[3]）を返す純関数。**プレビュー専用**で
 * IFC 出力には一切関与しない（ifc-writer は members だけを見る）。
 *
 * ラベル値は実ジオメトリの実寸（葺き幅 aw=リング幅 b+n·P、流れ長 L、山高 H）。
 * - aw: 軒先の桁行方向。`[0,0,0]→[aw,0,0]`（offsetDir [0,−1,0], dist 0.3）。
 * - L: 桁行 x=0 の断面で軒先から水上まで、傾斜押出しの origin と同じ座標
 *   `[0,0,0]→[0,L·c,L·σ]`（offsetDir [−1,0,0], dist 0.3）。
 * - H: 軒先の山高。`[aw,0,0]→[aw,0,H]`（offsetDir [1,0,0], dist 0.3）。
 *
 * aw は members[0].solids[0].outer の実寸（Math.max(x)）ではなく、n の
 * 導出と同じ式 `b+n·P` で計算する（丸め誤差の影響を受けない厳密式）。
 *
 * @param {Object} paramsM 検証済みの折板屋根パラメータ（m 単位の generator params）
 * @param {import('../geometry.js').MemberSpec[]} members `generateFoldedroof` の出力
 *   （現状は参照しない。他部材の署名との整合のため受け取る）
 * @returns {import('../preview-shapes.js').DimSpec[]} 3 要素
 */
export function foldedroofDimensionSpecs(paramsM, members) {
  const {
    pitch: P, valleyWidth: b, length: L, ridgeHeight: H, width: W, slope,
  } = paramsM;
  const n = Math.max(1, Math.round((W - b) / P));
  const aw = b + n * P;

  const s = slope / 10;
  const c = 1 / Math.sqrt(1 + s * s);
  const sigma = s * c;

  return [
    dimSpec([0, 0, 0], [aw, 0, 0], [0, -1, 0], 0.3, aw),
    dimSpec([0, 0, 0], [0, L * c, L * sigma], [-1, 0, 0], 0.3, L),
    dimSpec([aw, 0, 0], [aw, 0, H], [1, 0, 0], 0.3, H),
  ];
}
