/**
 * members/window.js — 窓（引違い / FIX / 排煙）単体ジェネレータ。
 * パラメータ → 検証結果 / MemberSpec[] の純粋関数群。DOM・three.js・IFC 依存なし。
 * ジオメトリは geometry.js の SolidSpec 中間表現で返す（door.js / gutter.js /
 * stair.js などと同じ形）。
 *
 * 座標系（door.js と同じ流儀）: 開口の幅方向 +X（x∈[0,W]）、壁厚方向 y（枠中心
 * y=0、枠は y∈[−fd/2, +fd/2]）、高さ +Z。ただし窓は床から浮くので **z の基準は
 * 窓台高さ sillHeight**（枠は z∈[sill, sill+H]）。見え側（室内・手前）は +y。
 *
 * **1 member = 1 色** の規約に従い、枠+障子框（鋼色・IfcWindow）とガラス
 * （淡青・半透明の IfcBuildingElementProxy）を別 member に分ける:
 * - member[0]: 四方枠 4 + 障子框リング（引違い 2 / FIX・排煙 1）— ifcClass 'window'
 * - member[1]: ガラス板（框の内寸）— ifcClass 'proxy'、transparency 0.5
 *
 * ソリッドの置き方は common-context の「ソリッドの置き方（実装規約）」に従う:
 * - 鉛直押出し（四方枠の 4 本）: プロファイル XY 平面、origin のみ（+Z 押出し）。
 * - 立て板（障子框リング・ガラス）: 側面プロファイル基底
 *   `zAxis=[0,−1,0], xAxis=[1,0,0], origin=[0, yFront, 0]`。
 * - 排煙（smoke）の障子だけは上端ヒンジで 5° 手前へ倒すので、その基底を
 *   X 軸回りに傾けた `zAxis=[0,−cos5°,−sin5°], xAxis=[1,0,0]`（tiltedSash 参照）。
 *
 * 障子框リングは door.js の kamachiLeaf と同型（外形矩形 + 内側オフセットの穴）
 * だが、框幅・框厚が窓専用の値（W_KAMACHI / SASH_T）で、かつ中央パネルを持たない
 * （ガラスは別 member に積む）ため、door からの import ではなくここに自前実装
 * する。door.js 側は一切変更しない。
 */

import { dimLabel } from '../preview-shapes.js';

// ============================================================================
// 定数（全てメートル。common-context「共通定数」の window.js 節）
// ============================================================================

/** 窓障子の框（かまち）幅 — 框リングの見付け [m]。 */
const W_KAMACHI = 0.04;
/** 障子框の厚み（壁厚方向）[m]。 */
const SASH_T = 0.03;
/** 引違い障子の前後クリアランス [m]（板厚中心 y=±(SASH_T/2+この値)）。 */
const SASH_GAP = 0.002;
/** ガラス厚 [m]。 */
const GLASS_T = 0.01;
/** 引違いの召し合わせ（中央で 2 枚が重なる量）[m]。door.js の MESHIAWASE と同値。 */
const W_MESHIAWASE = 0.03;

/** 排煙窓の開き角 5° の cos（= 0.9961947…）。 */
const SMOKE_COS = Math.cos(Math.PI / 36);
/** 排煙窓の開き角 5° の sin（= 0.0871557…）。 */
const SMOKE_SIN = Math.sin(Math.PI / 36);

/** 鋼部材（枠・障子框）の色。door.js / ladder.js / gutter.js と同値をローカル定義。 */
const STEEL_COLOR = { r: 0.45, g: 0.47, b: 0.5 };
/** ガラスの色（淡青）。 */
const GLASS_COLOR = { r: 0.6, g: 0.75, b: 0.85 };
/** ガラス member の透過度（0=不透明 … 1=完全透明）。 */
const GLASS_TRANSPARENCY = 0.5;

/** 窓 member 名の既定値（文字列リテラル。i18n 解決は行わない）。 */
const DEFAULT_WINDOW_NAME = 'Window';

/**
 * 障子框リングのフォールバック閾値 [m]。框 2 本を引いた内寸がこれ未満だと
 * リングの穴が潰れるので、穴なしのフラット板 1 枚に落としてガラスを省く
 * （door.js の MIN_KAMACHI_INNER と同じ趣旨の防御。WINDOW_PARAMS の
 * min/max 範囲内では発生しない）。
 */
const MIN_SASH_INNER = 0.01;

/** kind → IfcWindowTypePartitioningEnum（common-context の windowAttrs 節）。 */
const PARTITIONING_TYPES = {
  'double-sliding': 'DOUBLE_PANEL_HORIZONTAL',
  fixed: 'SINGLE_PANEL',
  smoke: 'SINGLE_PANEL',
};

// ============================================================================
// パラメータスキーマ
// ============================================================================

/**
 * 窓パラメータのスキーマ（表示順）。app 層はこの配列からフォームを生成し、
 * 有限性・範囲の機械チェックを行う。型は registry.js の共通 ParamSpec。
 *
 * labelKey は `member.window.param.<key>`（door.js の `member.door.param.<key>`
 * と対になる規約 — i18n 登録は Task 6 で行う）。
 *
 * 6 項目すべて全 kind で意味を持つので showIf は付けない（障子の有無・枚数は
 * kind が決めるが、枠と開口寸法は 3 種とも共通）。
 *
 * default / min / max / step / scale は設計書 §3 のスキーマ表そのまま
 * （docs/superpowers/specs/2026-09-03-rakuraku-ifc-m3-design.md の「3. window（窓）」）。
 * @type {import('./registry.js').ParamSpec[]}
 */
export const WINDOW_PARAMS = [
  {
    key: 'kind',
    type: 'select',
    default: 'double-sliding',
    options: ['double-sliding', 'fixed', 'smoke'],
    labelKey: 'member.window.param.kind',
  },
  {
    key: 'width',
    type: 'number',
    default: 1600,
    min: 300,
    max: 4000,
    step: 50,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'member.window.param.width',
  },
  {
    key: 'height',
    type: 'number',
    default: 1100,
    min: 300,
    max: 2500,
    step: 50,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'member.window.param.height',
  },
  {
    key: 'sillHeight',
    type: 'number',
    default: 800,
    min: 0,
    max: 2000,
    step: 50,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'member.window.param.sillHeight',
  },
  {
    key: 'frameWidth',
    type: 'number',
    default: 25,
    min: 15,
    max: 50,
    step: 5,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'member.window.param.frameWidth',
  },
  {
    key: 'frameDepth',
    type: 'number',
    default: 70,
    min: 40,
    max: 200,
    step: 10,
    scale: 0.001,
    unit: 'mm',
    labelKey: 'member.window.param.frameDepth',
  },
];

// ============================================================================
// バリデーション
// ============================================================================

/**
 * 窓固有の整合性を検証する。数値の有限性・範囲は WINDOW_PARAMS からの機械チェック
 * （app 層）が担当し、窓は「戸厚 ≥ 枠見込み」のような部材間の食い違いを持たない
 * （框厚 SASH_T=30mm は固定で、枠見込みの最小値 50mm を超えない）ので、errors も
 * warnings も常に空。返り値の形は validateDoorParams と同一（MemberDef.validate 契約）。
 * 配列は毎回新規。
 *
 * @param {Object} params m 単位の generator params（WINDOW_PARAMS の全キー）
 * @returns {{ok: boolean, errors: string[], warnings: string[]}} 常に ok
 */
export function validateWindowParams(params) {
  return { ok: true, errors: [], warnings: [] };
}

// ============================================================================
// ジオメトリ ヘルパ
// ============================================================================

/** 矩形プロファイル（CCW）。毎回新しい配列を返す。 */
function rect(x0, y0, x1, y1) {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

/**
 * 四方枠（左右の縦枠 + 上枠 + 下枠=窓台）の 4 ソリッド。全 kind 共通。
 *
 * 縦枠は開口高いっぱい（z∈[sill, sill+H]）で見付け fw、上枠・下枠はその間
 * （x∈[fw, W−fw]）に高さ fw で載る。4 本とも壁厚方向は y∈[−fd/2, +fd/2] で、
 * すべて鉛直押出し（identity 基底 + origin のみ）。
 *
 * door.js の threeSideFrame との違いは下枠（窓台）が増えることと、z の起点が
 * 0 ではなく sill であること。したがって内法高は H−fw ではなく H−2·fw。
 *
 * @param {number} W    開口幅（枠外形）[m]
 * @param {number} H    開口高（枠外形）[m]
 * @param {number} sill 窓台高さ（枠下端の z）[m]
 * @param {number} fw   枠見付け [m]
 * @param {number} fd   枠見込み（壁厚方向）[m]
 * @returns {import('../geometry.js').SolidSpec[]} [左縦枠, 右縦枠, 上枠, 下枠]
 */
export function fourSideFrame(W, H, sill, fw, fd) {
  const y0 = -fd / 2;
  const y1 = fd / 2;
  return [
    { outer: rect(0, y0, fw, y1), depth: H, origin: [0, 0, sill] },
    { outer: rect(W - fw, y0, W, y1), depth: H, origin: [0, 0, sill] },
    { outer: rect(fw, y0, W - fw, y1), depth: fw, origin: [0, 0, sill + H - fw] },
    { outer: rect(fw, y0, W - fw, y1), depth: fw, origin: [0, 0, sill] },
  ];
}

/**
 * 障子 1 枚のプロファイル（框リングの外形・穴）をプロファイル座標で作る。
 * 立て障子と傾けた障子（排煙）で共通に使うため、軸名は (a, b) にしてある
 * （立て障子では (x, z)、排煙ではヒンジ基準の (x, ヒンジからの下向き距離)）。
 *
 * 穴 = 外形を内側へ W_KAMACHI オフセットした矩形で、これがそのままガラスの外形
 * にもなる。配列は呼ぶたびに新規（共有すると transformSolid が壊れる）。
 *
 * @param {number} a0 プロファイル第1軸の下限
 * @param {number} b0 プロファイル第2軸の下限
 * @param {number} a1 プロファイル第1軸の上限
 * @param {number} b1 プロファイル第2軸の上限
 * @returns {{outer: () => Array<[number,number]>, inner: () => Array<[number,number]>,
 *   tooSmall: boolean}} tooSmall なら框の内寸が潰れている（穴とガラスを作れない）
 */
function sashProfiles(a0, b0, a1, b1) {
  return {
    outer: () => rect(a0, b0, a1, b1),
    inner: () => rect(a0 + W_KAMACHI, b0 + W_KAMACHI, a1 - W_KAMACHI, b1 - W_KAMACHI),
    tooSmall:
      a1 - a0 - 2 * W_KAMACHI < MIN_SASH_INNER || b1 - b0 - 2 * W_KAMACHI < MIN_SASH_INNER,
  };
}

/**
 * 立て障子 1 枚（框リング + ガラス）。引違い・FIX で使う。
 *
 * どちらも「立て板」なので側面プロファイル基底で置く:
 * `zAxis=[0,−1,0], xAxis=[1,0,0], origin=[0, yFront, 0]` — プロファイル (px,pz) が
 * 世界 (x,z) に落ち、押出しは −y 方向へ depth 進む（y∈[yFront−depth, yFront]）。
 * 框とガラスは板厚中心 yCenter を共有するので、ガラスは框の中に納まる。
 *
 * @param {Object} sash
 * @param {number} sash.x0      障子左端の x [m]
 * @param {number} sash.x1      障子右端の x [m]
 * @param {number} sash.z0      障子下端の z [m]
 * @param {number} sash.z1      障子上端の z [m]
 * @param {number} sash.yCenter 框の板厚中心の y [m]
 * @returns {{sash: import('../geometry.js').SolidSpec,
 *   glass: import('../geometry.js').SolidSpec|null}} 内寸が潰れていれば glass=null
 */
function verticalSash({ x0, x1, z0, z1, yCenter }) {
  const profiles = sashProfiles(x0, z0, x1, z1);
  /** 立て板の基底（プロファイル (px,pz) → 世界 (x,z)、−y へ押出し）。 */
  const plate = (outer, holes, depth, yFront) => {
    const solid = { outer, depth, origin: [0, yFront, 0], zAxis: [0, -1, 0], xAxis: [1, 0, 0] };
    if (holes) solid.holes = holes;
    return solid;
  };

  if (profiles.tooSmall) {
    return { sash: plate(profiles.outer(), null, SASH_T, yCenter + SASH_T / 2), glass: null };
  }
  return {
    sash: plate(profiles.outer(), [profiles.inner()], SASH_T, yCenter + SASH_T / 2),
    glass: plate(profiles.inner(), null, GLASS_T, yCenter + GLASS_T / 2),
  };
}

/**
 * 排煙窓の障子 1 枚（框リング + ガラス）。上端を蝶番にして見え側（+y）へ 5° 倒す。
 *
 * 立て障子の基底 `zAxis=[0,−1,0], xAxis=[1,0,0]` を X 軸回りに 5° 回した基底で置く:
 * ```
 * zAxis = [0, −cos5°, −sin5°]   （押出し方向 = 板厚方向）
 * xAxis = [1, 0, 0]             （プロファイル px = 幅方向、傾けても水平のまま）
 * ```
 * このとき **localY = zAxis × xAxis = [0, −sin5°, +cos5°]**（外積で検算済み:
 * (z_y·x_z − z_z·x_y, z_z·x_x − z_x·x_z, z_x·x_y − z_y·x_x)
 * = (0, −sin5°, cos5°)）。applyPlacement / normalizeSolid はローカル Y を
 * zAxis×xAxis として導くので、この 2 軸（単位長・直交）を渡すだけで右手系になる。
 * localY は「蝶番から下へ倒れていく向き」の逆、つまり上向き成分 cos5° と手前へ
 * せり出す成分 −sin5° を持つので、プロファイルの第2軸 py はヒンジ基準で
 * **[−h, 0]**（負側が障子の下端）にとる。
 *
 * origin は板の +y 面（外面）がヒンジ線を通るように、ヒンジ点
 * (0, 0, hingeZ) から板厚半分だけ法線方向へずらした点:
 * `[0, (t/2)·cos5°, hingeZ + (t/2)·sin5°]`（t は框厚 / ガラス厚）。
 *
 * @param {Object} sash
 * @param {number} sash.x0     障子左端の x [m]
 * @param {number} sash.x1     障子右端の x [m]
 * @param {number} sash.h      障子の見付け高さ [m]（ヒンジから下端まで）
 * @param {number} sash.hingeZ 蝶番（框上端）の z [m]
 * @returns {{sash: import('../geometry.js').SolidSpec,
 *   glass: import('../geometry.js').SolidSpec|null}} 内寸が潰れていれば glass=null
 */
function tiltedSash({ x0, x1, h, hingeZ }) {
  const profiles = sashProfiles(x0, -h, x1, 0);
  /** 5° 傾けた立て板の基底。t は板厚（押出し量）。 */
  const plate = (outer, holes, t) => {
    const solid = {
      outer,
      depth: t,
      origin: [0, (t / 2) * SMOKE_COS, hingeZ + (t / 2) * SMOKE_SIN],
      zAxis: [0, -SMOKE_COS, -SMOKE_SIN],
      xAxis: [1, 0, 0],
    };
    if (holes) solid.holes = holes;
    return solid;
  };

  if (profiles.tooSmall) {
    return { sash: plate(profiles.outer(), null, SASH_T), glass: null };
  }
  return {
    sash: plate(profiles.outer(), [profiles.inner()], SASH_T),
    glass: plate(profiles.inner(), null, GLASS_T),
  };
}

// ============================================================================
// ジオメトリ生成
// ============================================================================

/**
 * 派生寸法。四方枠なので内法は幅・高さとも枠 2 本分を引く。
 * @param {Object} p m 単位の generator params
 * @returns {{W: number, H: number, sill: number, fw: number, fd: number,
 *   zTop: number, zIn0: number, zIn1: number, w0: number, h0: number}}
 *   zTop=開口上端、zIn0/zIn1=内寸の下端/上端、w0/h0=内法幅/内法高
 */
function derive(p) {
  const { width: W, height: H, sillHeight: sill, frameWidth: fw, frameDepth: fd } = p;
  const zTop = sill + H;
  return {
    W, H, sill, fw, fd, zTop,
    zIn0: sill + fw,
    zIn1: zTop - fw,
    w0: W - 2 * fw,
    h0: H - 2 * fw,
  };
}

/**
 * 窓パラメータから MemberSpec 群を生成する。member は常に 2 個:
 *
 * - member[0]（'Window'、ifcClass 'window'、STEEL_COLOR）:
 *   四方枠 4 本 + 障子框リング（引違い 2 / FIX・排煙 1）。windowAttrs 付き。
 * - member[1]（'Window glass'、ifcClass 'proxy'、GLASS_COLOR、transparency 0.5）:
 *   框の内寸に納まるガラス板（引違い 2 / FIX・排煙 1）。
 *
 * kind ごとの障子:
 * - double-sliding: 幅 (w0+W_MESHIAWASE)/2 の障子 2 枚を y=±(SASH_T/2+SASH_GAP)
 *   に前後配置。中央で W_MESHIAWASE 重なる。solids[4]=左（+y 手前）、[5]=右。
 * - fixed: 内寸いっぱいの框 1 枚（板厚中心 y=0）。
 * - smoke: fixed と同じ大きさの框 1 枚を上端ヒンジで見え側（+y）へ 5° 倒す（tiltedSash）。
 *
 * @param {Object} paramsM 検証済みの窓パラメータ（WINDOW_PARAMS の全キー + 任意の name）
 * @param {string} paramsM.kind 'double-sliding' | 'fixed' | 'smoke'
 * @param {number} paramsM.width      開口幅 W [m]
 * @param {number} paramsM.height     開口高 H [m]
 * @param {number} paramsM.sillHeight 窓台高さ（枠下端）[m]
 * @param {number} paramsM.frameWidth 枠見付け fw [m]
 * @param {number} paramsM.frameDepth 枠見込み fd [m]
 * @param {string} [paramsM.name] 部材名。省略時は 'Window'（ガラス側は `${name} glass`）
 * @returns {import('../geometry.js').MemberSpec[]} 2 要素
 * @throws {Error} WINDOW_PARAMS.kind.options に無い kind（防御。3 種は全て実装済み）
 */
export function generateWindow(paramsM) {
  const { kind } = paramsM;
  const { W, H, sill, fw, fd, zIn0, zIn1, w0, h0 } = derive(paramsM);
  const windowName = paramsM.name ?? DEFAULT_WINDOW_NAME;

  /** 障子框リング（member[0] の枠 4 本の後ろへ積む）。 */
  const sashSolids = [];
  /** ガラス板（member[1]）。 */
  const glassSolids = [];
  /** verticalSash / tiltedSash の返り値を 2 つの配列へ振り分ける。 */
  const addSash = ({ sash, glass }) => {
    sashSolids.push(sash);
    if (glass) glassSolids.push(glass);
  };

  if (kind === 'double-sliding') {
    // 引違い。2 枚が前後に分かれ、中央で W_MESHIAWASE 重なるぶん 1 枚の幅が
    // 内法の半分より広い。手前（+y）が左障子、奥（−y）が右障子。
    const sashW = (w0 + W_MESHIAWASE) / 2;
    const ycFront = SASH_T / 2 + SASH_GAP;
    addSash(verticalSash({ x0: fw, x1: fw + sashW, z0: zIn0, z1: zIn1, yCenter: ycFront }));
    addSash(
      verticalSash({ x0: W - fw - sashW, x1: W - fw, z0: zIn0, z1: zIn1, yCenter: -ycFront })
    );
  } else if (kind === 'fixed') {
    // はめ殺し。内寸いっぱいの框 1 枚、板厚中心は枠の中心（y=0）。
    addSash(verticalSash({ x0: fw, x1: W - fw, z0: zIn0, z1: zIn1, yCenter: 0 }));
  } else if (kind === 'smoke') {
    // 排煙。fixed と同じ框 1 枚を、内寸上端（z=zIn1）を蝶番にして 5° 開いた姿勢で置く。
    // 見付け高さは内法高 h0（= zIn1 − zIn0）。
    addSash(tiltedSash({ x0: fw, x1: W - fw, h: h0, hingeZ: zIn1 }));
  } else {
    throw new Error('window kind not implemented: ' + kind);
  }

  return [
    {
      name: windowName,
      ifcClass: 'window',
      color: { ...STEEL_COLOR },
      solids: [...fourSideFrame(W, H, sill, fw, fd), ...sashSolids],
      windowAttrs: {
        overallHeight: H,
        overallWidth: W,
        partitioningType: PARTITIONING_TYPES[kind],
      },
    },
    {
      name: `${windowName} glass`,
      ifcClass: 'proxy',
      color: { ...GLASS_COLOR },
      transparency: GLASS_TRANSPARENCY,
      solids: glassSolids,
    },
  ];
}

// ============================================================================
// パラメータ寸法（プレビュー専用 — IFC 出力には一切関与しない）
// ============================================================================

/** 各寸法の offsetDist [m]（door / stair と同じ 2 段: 0.3 / 0.55）。 */
const DIM_DIST = {
  width: 0.3,
  height: 0.3,
  sillHeight: 0.55,
};

/** 窓台高さを「寸法線を出す価値がある」とみなす下限 [m]（浮動小数のゼロ判定）。 */
const SILL_EPSILON = 1e-9;

/**
 * DimSpec 1 本を組み立てる（door.js / stair.js の同名ヘルパと同じ形）。ラベルは
 * 測定量から作るので、from/to が実ジオメトリの座標（double 誤差込み）でも
 * ラベルはパラメータの値どおりになる。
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
 * 主要パラメータの寸法線（DimSpec[]）を返す純関数。**プレビュー専用**で IFC 出力
 * には一切関与しない（ifc-writer は members だけを見る）。
 *
 * 1 パラメータ = 1 寸法・代表 1 箇所。順序は W → H → sillHeight で、
 * 出る本数は sillHeight>0 なら 3、床置き（sill=0）なら 2。
 *
 * - W: 開口上端（z=sill+H）に置き、上へ 0.3 逃がす。
 * - H: 左の縦枠の位置（x=0）で枠下端から上端まで測り、左へ 0.3 逃がす。
 * - sillHeight: 床（z=0）から枠下端まで。H と同じ向き（左）へさらに外（0.55）。
 *   sill が実質 0 のときは長さ 0 の寸法になるので出さない。
 *
 * @param {Object} paramsM 検証済みの窓パラメータ（m 単位の generator params）
 * @param {import('../geometry.js').MemberSpec[]} members `generateWindow` の出力
 *   （現状は参照しない。他部材の署名との整合のため受け取る）
 * @returns {import('../preview-shapes.js').DimSpec[]} 2〜3 要素
 */
export function windowDimensionSpecs(paramsM, members) {
  const { W, H, sill, zTop } = derive(paramsM);

  /** @type {import('../preview-shapes.js').DimSpec[]} */
  const specs = [
    dimSpec([0, 0, zTop], [W, 0, zTop], [0, 0, 1], DIM_DIST.width, W),
    dimSpec([0, 0, sill], [0, 0, zTop], [-1, 0, 0], DIM_DIST.height, H),
  ];

  if (sill > SILL_EPSILON) {
    specs.push(dimSpec([0, 0, 0], [0, 0, sill], [-1, 0, 0], DIM_DIST.sillHeight, sill));
  }
  return specs;
}
