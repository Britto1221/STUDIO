/**
 * preview-shapes.js — SolidSpec[] を「そのまま押出しメッシュにできる形」へ揃える、
 * および寸法線（DimSpec → 描画プリミティブ）を計算する純粋モジュール。
 *
 * three.js に触れる placement 行列化・THREE.Shape 化・Sprite/Texture 生成は
 * preview.js の担当で、このファイルは SolidSpec の既定値補完・検証・巻き方向正規化
 * （geometry.js の normalizeSolid）や、寸法線の座標計算（純粋な算術）を通すだけの
 * 薄い変換に留める。DOM にも three.js にも依存しない。
 *
 * @typedef {Object} ShapeSpec
 * @property {Array<[number, number]>} outer          - 外周ポリゴン（CCW）
 * @property {Array<Array<[number, number]>>} holes   - 外周に属する穴（CW）
 */

import { normalizeSolid } from './geometry.js';

/**
 * SolidSpec[] を「そのまま押出しメッシュにできる形」へ揃える。既定値の補完
 * （origin/zAxis/xAxis/holes）と巻き方向の正規化は normalizeSolid に任せるので、
 * ここは 1 SolidSpec = 1 押出しメッシュの対応を保証するだけの薄い変換になる。
 *
 * IFC 側の buildMemberSolids と同じ normalizeSolid を通す（＝見た目と出力が同じ
 * 正規化結果を見る）のが要点。THREE.Shape 化と placement の行列化は three に
 * 触れる preview.js の担当なので、このモジュールは three 非依存のままにする。
 *
 * @param {import('./geometry.js').SolidSpec[]} solids
 * @returns {import('./geometry.js').SolidSpec[]} 入力と同じ順。不正な SolidSpec は
 *   normalizeSolid が TypeError を投げる（黙って落とさない）
 */
export function solidsToShapeSpecs(solids) {
  return solids.map((solid) => normalizeSolid(solid));
}

/**
 * 寸法線の共通中間表現（v1.2 §1）。「測定線（実点）＋どちらへどれだけ離すか」だけを
 * 持ち、描画用の座標は resolveDimension が導く。外形寸法（dimensionLines）も
 * パラメータ寸法（members/*.js の dimensions()）も同じ型で表す。
 *
 * @typedef {Object} DimSpec
 * @property {[number,number,number]} from      測定線の始点（実点・m）
 * @property {[number,number,number]} to        測定線の終点（実点・m）
 * @property {[number,number,number]} offsetDir 寸法線を測定線から離す方向（単位ベクトル）
 * @property {number} offsetDist                離す距離 [m]
 * @property {string} labelText                 表示値（mm 文字列）
 * @property {[[number,number,number],[number,number,number]]} [witnessFrom]
 *   測定値の根拠になった実点2つ（例: 外形寸法なら実際に外形を決めている頂点）。
 *   指定すると resolveDimension が witnessLines（実点→寸法線端点の引き出し線）を返す。
 *   省略時は witnessLines: [] になる。
 */

/**
 * 内部値 [m] → ラベル文字列 [mm]。整数なら整数表記、端数があれば小数1桁
 * （spec §1 の DimSpec.labelText: '187.5'）。0.1 刻みへ丸めてから判定するので、
 * 0.1×1000 = 100.00000000000001 のような double 誤差は '100' に落ちる。
 *
 * members/*.js（stair.js・handrail.js…）のパラメータ寸法が共通で使う書式ヘルパ。
 * 外形寸法（`envelopeSpec` 内、常に整数丸め）とは書式が異なるので使い分けること。
 *
 * @param {number} meters
 * @returns {string}
 */
export function dimLabel(meters) {
  const mm = Math.round(meters * 1000 * 10) / 10;
  return Number.isInteger(mm) ? String(mm) : mm.toFixed(1);
}

/** 寸法線の端点ティックの半長 [m]（全長 0.15m の半分）。spec §1。 */
const TICK_HALF_LENGTH = 0.075;

/**
 * ラベルを寸法線からさらに外へ押し出す距離 [m]（spec §1: labelPos = 中点 +
 * offsetDir×0.12）。v1.1 の外形寸法（offset 0.4 × 0.3 = 0.12）と同じ見た目になる。
 */
const LABEL_PUSH = 0.12;

/** span がこれ未満の軸は縮退とみなし、寸法線を出さない（bounds が平坦な場合）。 */
const DEGENERATE_SPAN_EPS = 1e-9;

/** a + b×s（3 要素ベクトル）。 */
function addScaled(a, b, s) {
  return a.map((v, i) => v + b[i] * s);
}

/**
 * 端点 `p` を中心に、方向 `dir`（単位ベクトル）へ ±TICK_HALF_LENGTH 伸ばした
 * ティック線分。v1.2 では offsetDir 方向（＝測定線から離した向き）に走る
 * ——測定線が斜めでもティックの向きが一意に決まるため。
 * @param {number[]} p
 * @param {number[]} dir
 * @returns {[number[], number[]]}
 */
function tickAt(p, dir) {
  return [addScaled(p, dir, -TICK_HALF_LENGTH), addScaled(p, dir, TICK_HALF_LENGTH)];
}

/**
 * DimSpec 1 本を描画プリミティブへ落とす純関数（spec §1）。three.js には触れず、
 * 座標とラベル文字列だけを返す — IFC 出力には一切関与しない（プレビュー専用）。
 *
 * ```
 * lineFrom = from + offsetDir×offsetDist
 * lineTo   = to   + offsetDir×offsetDist
 * ticks    = lineFrom / lineTo 中心・offsetDir 方向・全長 0.15 の短線 2 本
 * labelPos = (lineFrom+lineTo)/2 + offsetDir×0.12
 * ```
 *
 * offsetDir は結果にもそのまま複製して積む — 呼び出し側（preview.js の動的
 * screen-space レイアウト、および layoutLabels2D への逃がし方向計算）が
 * 「ラベルをどちらへ押し出すか」を知るのに、元の spec を持ち歩かせないため。
 *
 * witnessFrom が指定されていれば、その実点2つから寸法線の対応する端点
 * （lineFrom/lineTo）へ向かう引き出し線 witnessLines を追加で返す。省略時は
 * witnessLines: []（描くものが無い）。
 *
 * @param {DimSpec} spec
 * @returns {{lineFrom:number[], lineTo:number[],
 *   ticks: Array<[number[], number[]]>, labelPos:number[], labelText:string,
 *   offsetDir:number[], witnessLines: Array<[number[], number[]]>}}
 */
export function resolveDimension(spec) {
  const { from, to, offsetDir, offsetDist, labelText, witnessFrom } = spec;
  const lineFrom = addScaled(from, offsetDir, offsetDist);
  const lineTo = addScaled(to, offsetDir, offsetDist);
  const mid = lineFrom.map((v, i) => (v + lineTo[i]) / 2);
  return {
    lineFrom,
    lineTo,
    ticks: [tickAt(lineFrom, offsetDir), tickAt(lineTo, offsetDir)],
    labelPos: addScaled(mid, offsetDir, LABEL_PUSH),
    labelText,
    offsetDir,
    witnessLines: witnessFrom
      ? [
          [witnessFrom[0], lineFrom],
          [witnessFrom[1], lineTo],
        ]
      : [],
  };
}

/** ラベル矩形を衝突判定するときに四辺へ足す余白 [px]。 */
const LABEL_LAYOUT_PAD_PX = 2;

/** 1 ラベルを押し出す 1 刻みの距離 = そのラベルの箱の高さ × この係数。 */
const LABEL_LAYOUT_STEP_FACTOR = 0.5;

/** 押し出しを打ち切る上限距離 = そのラベルの箱の高さ × この係数。超えても衝突が残れば hidden。 */
const LABEL_LAYOUT_CAP_FACTOR = 4;

/**
 * (dirX, dirY) を単位ベクトルへ正規化する。ゼロベクトルなら既定の「画面下向き」
 * (0, -1) にフォールバックする（spec §B: 「dirX===0&&dirY===0 なら (0,-1)」）。
 * @param {number} dirX
 * @param {number} dirY
 * @returns {[number, number]}
 */
function normalizeScreenDir(dirX, dirY) {
  if (dirX === 0 && dirY === 0) return [0, -1];
  const len = Math.hypot(dirX, dirY);
  return [dirX / len, dirY / len];
}

/**
 * ラベル矩形（中心 cx,cy・幅 w・高さ h）を、四辺に LABEL_LAYOUT_PAD_PX を足した
 * 衝突判定用の半径表現に変換する。
 * @param {number} cx
 * @param {number} cy
 * @param {number} w
 * @param {number} h
 * @returns {{cx:number, cy:number, halfW:number, halfH:number}}
 */
function paddedRect(cx, cy, w, h) {
  return { cx, cy, halfW: w / 2 + LABEL_LAYOUT_PAD_PX, halfH: h / 2 + LABEL_LAYOUT_PAD_PX };
}

/** 2 つの軸並行矩形（paddedRect の戻り値）が重なっているか。 */
function rectsIntersect(a, b) {
  return Math.abs(a.cx - b.cx) < a.halfW + b.halfW && Math.abs(a.cy - b.cy) < a.halfH + b.halfH;
}

/**
 * 画面座標（px）上でラベルの矩形同士が重ならないよう、動かせるラベルだけを
 * 逃がし方向へ押し出す純関数（v2: 静的な world 座標ずらしから、動的な screen-space
 * レイアウトへの置き換え）。three.js には触れず、px 単位の入出力だけを扱う —
 * 実際の画面投影・スムージング・リーダー線描画は preview.js の担当。
 *
 * アルゴリズム（spec §B）:
 *  - movable=false の項目は配列順に先着させ、常に {dx:0, dy:0, hidden:false}。
 *    これらの矩形が「既に確定した矩形」の初期集合になる。
 *  - movable=true の項目は配列順に処理する。(dirX,dirY) を正規化した方向へ、
 *    箱の高さ×0.5 刻みで押し出しながら、既に確定した矩形（先着の非可動 ＋
 *    それまでに処理して visible になった可動ラベル）のどれとも重ならなくなる
 *    位置を探す。総変位が箱の高さ×4 を超えてもなお重なるなら hidden=true とし、
 *    その時点の変位（cap 到達分）を dx/dy に入れる。hidden の矩形は「確定集合」
 *    に加えない（他のラベルの押し出し判定に影響させない）。
 *
 * @param {Array<{x:number, y:number, w:number, h:number, dirX:number, dirY:number,
 *   movable:boolean}>} items 画面座標系（px）でのラベル中心・箱サイズ・逃がし方向
 * @returns {Array<{dx:number, dy:number, hidden:boolean}>} items と同じ順・同じ
 *   要素数。dx/dy は items[i] の中心からの画面 px オフセット
 */
export function layoutLabels2D(items) {
  const results = new Array(items.length);
  const placed = [];

  items.forEach((item, i) => {
    if (item.movable) return;
    results[i] = { dx: 0, dy: 0, hidden: false };
    placed.push(paddedRect(item.x, item.y, item.w, item.h));
  });

  items.forEach((item, i) => {
    if (!item.movable) return;

    const [ux, uy] = normalizeScreenDir(item.dirX, item.dirY);
    const step = item.h * LABEL_LAYOUT_STEP_FACTOR;
    const cap = item.h * LABEL_LAYOUT_CAP_FACTOR;

    let t = 0;
    let rect = paddedRect(item.x, item.y, item.w, item.h);
    let colliding = placed.some((p) => rectsIntersect(rect, p));

    while (colliding && t < cap) {
      t = Math.min(t + step, cap);
      rect = paddedRect(item.x + ux * t, item.y + uy * t, item.w, item.h);
      colliding = placed.some((p) => rectsIntersect(rect, p));
    }

    // t===0 のとき ux/uy が負だと -0 になり得るので、+0 で正の 0 に丸め直す
    // （toEqual などの深い等価比較で 0 と -0 が別物扱いされる事故を避ける）。
    results[i] = { dx: ux * t + 0, dy: uy * t + 0, hidden: colliding };
    if (!colliding) placed.push(rect);
  });

  return results;
}

/**
 * DimSpec の測定線ベクトル（to − from）が最も長く伸びている軸の index（0=X,1=Y,2=Z）。
 * @param {DimSpec} spec
 * @returns {number}
 */
function dominantAxis(spec) {
  const delta = spec.to.map((v, i) => Math.abs(v - spec.from[i]));
  let best = 0;
  for (let i = 1; i < delta.length; i++) {
    if (delta[i] > delta[best]) best = i;
  }
  return best;
}

/**
 * 外形寸法（envelopeSpecs）のうち、同じ支配軸を測っている部材寸法（memberSpecs）と
 * 値がほぼ一致するものを「冗長」として除いた配列を返す純関数。
 *
 * 冗長判定（spec §C）: 外形 env と部材 member が同じ支配軸を測っていて、
 * `|Number(env.labelText) − Number(member.labelText)| ≤ max(5, 0.01×Number(env.labelText))`
 * を満たす部材が 1 つでもあれば env を落とす（例: 妻側の側溝 L=2000 と外形 X=2000
 * → 落とす／柵の親柱スパン合計 4000 と外形 X=4049 → 49 > max(5,40.49) なので残す）。
 *
 * @param {DimSpec[]} memberSpecs
 * @param {DimSpec[]} envelopeSpecs
 * @returns {DimSpec[]} envelopeSpecs のうち表示すべきものだけを元の順で
 */
export function filterRedundantEnvelopeDims(memberSpecs, envelopeSpecs) {
  return envelopeSpecs.filter((env) => {
    const envAxis = dominantAxis(env);
    const envValue = Number(env.labelText);
    const threshold = Math.max(5, 0.01 * envValue);

    const isRedundant = memberSpecs.some((member) => {
      if (dominantAxis(member) !== envAxis) return false;
      return Math.abs(envValue - Number(member.labelText)) <= threshold;
    });

    return !isRedundant;
  });
}

/**
 * 1 本の外形 DimSpec を組み立てる。span が縮退していれば null を返し、呼び出し側で
 * 配列から除く（spec: 「縮退（span < 1e-9）の軸は省略」）。
 * @param {number[]} from
 * @param {number[]} to
 * @param {number[]} offsetDir
 * @param {number} offsetDist
 * @param {number} span from-to 間の長さ [m]（符号付き。mm ラベルは丸めた絶対値）
 * @param {[number[],number[]]} [witnessFrom] 実点2つ（外形を実際に決めている頂点）
 * @returns {DimSpec|null}
 */
function envelopeSpec(from, to, offsetDir, offsetDist, span, witnessFrom) {
  if (!(Math.abs(span) >= DEGENERATE_SPAN_EPS)) return null;
  const spec = {
    from,
    to,
    offsetDir,
    offsetDist,
    labelText: String(Math.round(Math.abs(span) * 1000)),
  };
  if (witnessFrom) spec.witnessFrom = witnessFrom;
  return spec;
}

/**
 * bounds（`membersBounds` の出力、m）から、モデル全体の外形 L（X スパン）と
 * B（Y スパン）を示す DimSpec を最大 2 本返す純関数（v1.2 §1）。
 *
 * v1.1 では Z（手すり込み高さ）も返していたが、v1.2 で廃止した — 高さは
 * 部材側の総階高寸法（stairDimensionSpecs）が受け持つ。
 *
 * 配置（spec §1、extremes 省略時）:
 *  - L: from=[minX,minY,0], to=[maxX,minY,0], offsetDir=[0,−1,0]（モデルの手前へ）
 *  - B: from=[minX,minY,0], to=[minX,maxY,0], offsetDir=[−1,0,0]（モデルの左へ）
 * どちらも z=0 の水平面（XY 平面）に乗るので、納まり（平面）の確認に読める。
 *
 * extremes（app-logic.js の membersExtremes の出力）を渡すと、L/B の測定線を
 * z=0 の地面ではなく、その値を実際に決めている部材の高さへアンカーする
 * （spec: 「envelope 寸法線を、その値を実際に決めている形状の高さに追従させる」）。
 * これは「はしごの安全柵（高い位置にある部材）が Y スパンを決めているのに、
 * 寸法線が z=0 の何もない地面に浮いて見える」問題への対処:
 *  - L: zL = (extremes.minX[2] + extremes.maxX[2]) / 2 の高さに置く。
 *       witnessFrom = [extremes.minX, extremes.maxX]
 *  - B: zB = (extremes.minY[2] + extremes.maxY[2]) / 2 の高さに置く。
 *       witnessFrom = [extremes.minY, extremes.maxY]
 * offsetDir・from/to の X,Y 成分は extremes の有無によらず不変。
 *
 * @param {{min:number[], max:number[]}} bounds
 * @param {number} [offsetDist=0.4] 各線をモデル外形から押し出す距離 [m]
 * @param {{minX:number[],maxX:number[],minY:number[],maxY:number[]}} [extremes]
 *   app-logic.js の membersExtremes の出力。渡すと L/B を実点の高さへアンカーする
 * @returns {DimSpec[]}
 */
export function dimensionLines(bounds, offsetDist = 0.4, extremes) {
  const [minX, minY] = bounds.min;
  const [maxX, maxY] = bounds.max;

  const zL = extremes ? (extremes.minX[2] + extremes.maxX[2]) / 2 : 0;
  const zB = extremes ? (extremes.minY[2] + extremes.maxY[2]) / 2 : 0;

  const lSpec = envelopeSpec(
    [minX, minY, zL],
    [maxX, minY, zL],
    [0, -1, 0],
    offsetDist,
    maxX - minX,
    extremes ? [extremes.minX, extremes.maxX] : undefined
  );

  const bSpec = envelopeSpec(
    [minX, minY, zB],
    [minX, maxY, zB],
    [-1, 0, 0],
    offsetDist,
    maxY - minY,
    extremes ? [extremes.minY, extremes.maxY] : undefined
  );

  return [lSpec, bSpec].filter((spec) => spec !== null);
}
