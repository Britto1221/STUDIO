/**
 * geometry.js — SolidSpec 中間表現の生成・検証・座標変換ヘルパ。
 * プレビュー（three.js）と IFC 書き出しが共通で消費する押出しソリッドの
 * 型定義と純粋関数群。DOM・three.js・IFC 依存なし。
 */

import { signedArea } from './contours.js';

/** SolidSpec — 押出しソリッド1個。プレビューと IFC が共に消費する。
 * プロファイルはローカル XY 平面、ローカル +Z へ depth 押出し。
 * placement でローカル系を部材座標系（=世界系）へ写す。
 * @typedef {Object} SolidSpec
 * @property {Array<[number,number]>} outer   外周（閉じない。3点以上）
 * @property {Array<Array<[number,number]>>} [holes]  穴
 * @property {number} depth                   押出し量 [m] > 0
 * @property {[number,number,number]} [origin]  既定 [0,0,0]
 * @property {[number,number,number]} [zAxis]   ローカルZ=押出し方向。既定 [0,0,1]
 * @property {[number,number,number]} [xAxis]   ローカルX=プロファイルX。既定 [1,0,0]
 */

/** MemberSpec — IFC 要素1個。
 * @typedef {Object} MemberSpec
 * @property {string} name
 * @property {'stair'|'railing'|'proxy'|'door'|'window'} ifcClass  論理クラス名
 * @property {string} [predefinedType]  例 'STRAIGHT_RUN_STAIR'。省略時はクラス既定
 * @property {{r:number,g:number,b:number}} [color]  0-1
 * @property {number} [transparency]  0=不透明 … 1=完全透明。既定 0
 * @property {{overallHeight?: number, overallWidth?: number, operationType?: string}} [doorAttrs]
 *   ifcClass 'door' 専用。IfcDoor の OverallHeight/OverallWidth [m]・OperationType
 * @property {{overallHeight?: number, overallWidth?: number, partitioningType?: string}} [windowAttrs]
 *   ifcClass 'window' 専用。IfcWindow の OverallHeight/OverallWidth [m]・PartitioningType
 * @property {SolidSpec[]} solids
 * @property {Object} [psets]
 */

/** origin/zAxis/xAxis の単位長・直交チェックの許容誤差。 */
const AXIS_TOLERANCE = 1e-9;

function vecLength(v) {
  return Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function closeTo(a, b, eps = AXIS_TOLERANCE) {
  return Math.abs(a - b) <= eps;
}

function vecCloseTo(a, b, eps = AXIS_TOLERANCE) {
  return closeTo(a[0], b[0], eps) && closeTo(a[1], b[1], eps) && closeTo(a[2], b[2], eps);
}

/**
 * 正 n 角形の頂点列を返す（円の近似）。CCW、第1頂点は [radius, 0]。
 * @param {number} radius
 * @param {number} [segments=16]
 * @returns {Array<[number, number]>}
 */
export function regularPolygon(radius, segments = 16) {
  const points = [];
  for (let i = 0; i < segments; i++) {
    const angle = (2 * Math.PI * i) / segments;
    points.push([radius * Math.cos(angle), radius * Math.sin(angle)]);
  }
  return points;
}

/**
 * SolidSpec の既定値補完・検証・巻き方向正規化を行い、新しいオブジェクトを返す。
 * 入力オブジェクト・配列は変更しない。
 * - 既定値: origin=[0,0,0]、zAxis=[0,0,1]、xAxis=[1,0,0]、holes=[]
 * - 検証: depth>0、outer は3点以上、zAxis/xAxis は単位ベクトルかつ互いに直交
 *   （許容誤差 AXIS_TOLERANCE=1e-9）。違反時は該当フィールド名を含む TypeError を throw。
 * - 巻き方向: outer は CCW（signedArea>0）、各 hole は CW（signedArea<0）に統一。
 * @param {SolidSpec} solid
 * @returns {SolidSpec} 既定値補完・検証・巻き方向正規化済みの新しい SolidSpec
 */
export function normalizeSolid(solid) {
  const { outer, holes = [], depth } = solid;

  if (!Number.isFinite(depth) || depth <= 0) {
    throw new TypeError(`SolidSpec.depth must be a positive number (got ${depth})`);
  }
  if (!Array.isArray(outer) || outer.length < 3) {
    throw new TypeError(
      `SolidSpec.outer must have at least 3 points (got ${Array.isArray(outer) ? outer.length : outer})`
    );
  }

  const origin = solid.origin ? [...solid.origin] : [0, 0, 0];
  const zAxis = solid.zAxis ? [...solid.zAxis] : [0, 0, 1];
  const xAxis = solid.xAxis ? [...solid.xAxis] : [1, 0, 0];

  const zLen = vecLength(zAxis);
  if (!closeTo(zLen, 1)) {
    throw new TypeError(`SolidSpec.zAxis must be a unit vector (length=${zLen})`);
  }
  const xLen = vecLength(xAxis);
  if (!closeTo(xLen, 1)) {
    throw new TypeError(`SolidSpec.xAxis must be a unit vector (length=${xLen})`);
  }
  const zxDot = dot(zAxis, xAxis);
  if (!closeTo(zxDot, 0)) {
    throw new TypeError(
      `SolidSpec.zAxis and SolidSpec.xAxis must be orthogonal (dot=${zxDot})`
    );
  }

  const normOuter = signedArea(outer) < 0 ? [...outer].reverse() : outer;
  const normHoles = holes.map((hole) => (signedArea(hole) > 0 ? [...hole].reverse() : hole));

  return { outer: normOuter, holes: normHoles, depth, origin, zAxis, xAxis };
}

/**
 * normalizeSolid 済みソリッドの placement が既定値（identity）かどうかを判定する。
 * IFC 書き出し側で共有インスタンス frame.identityAxis を使えるかの判定に用いる。
 * @param {SolidSpec} normalizedSolid
 * @returns {boolean}
 */
export function isIdentityPlacement(normalizedSolid) {
  const { origin, zAxis, xAxis } = normalizedSolid;
  return (
    vecCloseTo(origin, [0, 0, 0]) &&
    vecCloseTo(zAxis, [0, 0, 1]) &&
    vecCloseTo(xAxis, [1, 0, 0])
  );
}

/**
 * 回転後成分の浮動小数ノイズを吸収する許容誤差。Math.sin(Math.PI) 等が厳密な 0 に
 * ならず ~1.22e-16 を残すため、そのままだと IFCDIRECTION に
 * `1.22464679915E-16` のようなノイズが漏れ出る。
 */
const ROTATION_SNAP_TOLERANCE = 1e-12;

/**
 * 回転で計算した1成分をスナップする。|value| がほぼ0ならちょうど0に、
 * ほぼ±1なら単位長を保つようちょうど±1に丸める。それ以外はそのまま返す。
 * @param {number} value
 * @returns {number}
 */
function snapRotatedComponent(value) {
  if (Math.abs(value) < ROTATION_SNAP_TOLERANCE) return 0;
  if (Math.abs(value - 1) < ROTATION_SNAP_TOLERANCE) return 1;
  if (Math.abs(value + 1) < ROTATION_SNAP_TOLERANCE) return -1;
  return value;
}

/**
 * SolidSpec の placement（origin/zAxis/xAxis）に Z 軸回転＋平行移動を適用し、
 * 新しい SolidSpec を返す。プロファイル座標（outer/holes）と depth は不変。
 * 既定値は回転前に補完する（normalizeSolid を内部で使用するため、
 * 省略された zAxis/xAxis/origin も既定値に補完された上で回転される）。
 * Rz(θ)·(x,y,z) = (x·cosθ − y·sinθ, x·sinθ + y·cosθ, z)
 * 回転で新たに計算する2成分（z はそのまま通すため対象外）は
 * snapRotatedComponent でノイズをスナップする。
 * @param {SolidSpec} solid
 * @param {{rotZ?: number, translate?: [number,number,number]}} transform
 * @returns {SolidSpec}
 */
export function transformSolid(solid, { rotZ = 0, translate = [0, 0, 0] }) {
  const normalized = normalizeSolid(solid);
  const cos = Math.cos(rotZ);
  const sin = Math.sin(rotZ);
  const rotateZ = ([x, y, z]) => [
    snapRotatedComponent(x * cos - y * sin),
    snapRotatedComponent(x * sin + y * cos),
    z,
  ];

  const rotatedOrigin = rotateZ(normalized.origin);

  return {
    outer: normalized.outer,
    holes: normalized.holes,
    depth: normalized.depth,
    origin: [
      rotatedOrigin[0] + translate[0],
      rotatedOrigin[1] + translate[1],
      rotatedOrigin[2] + translate[2],
    ],
    zAxis: rotateZ(normalized.zAxis),
    xAxis: rotateZ(normalized.xAxis),
  };
}

/**
 * 符号を反転する。値が 0 のときに −0 を作らないことだけが素の `-value` との違い。
 * −0 は Object.is / toEqual で 0 と区別され、IFC の IFCDIRECTION にも `-0.` として
 * 漏れ出るため、方向ベクトル・座標には持ち込まない（snapRotatedComponent と同じ趣旨）。
 * @param {number} value
 * @returns {number}
 */
function negate(value) {
  return value === 0 ? 0 : -value;
}

/**
 * SolidSpec を世界 Y 軸で鏡映（M: (x,y,z) → (x,−y,z)）した新しい SolidSpec を返す。
 * 入力オブジェクト・配列は変更しない。右回り階段（turnDirection='right'）で使う。
 *
 * M は行列式 −1 の鏡映なので基底をそのまま写すと左手系になる。
 * M(Z×X) = −(M(Z)×M(X)) なので Z'=M(Z), X'=−M(X) と置けば
 * ローカル Y' = Z'×X' = M(Z×X) = M(Y) となり右手系が保たれる:
 *
 * ```
 * origin' = ( ox, −oy,  oz)      ← M(origin)
 * zAxis'  = ( zx, −zy,  zz)      ← M(zAxis)
 * xAxis'  = (−xx,  xy, −xz)      ← −M(xAxis)
 * outer/holes: (px, py) → (−px, py)
 * ```
 *
 * X' を M(X) から符号反転した分はプロファイル X の反転が吸収する
 * （px·M(X) = (−px)·X'）。py は localY が M(Y) なので不変、押出し pz·zAxis も
 * zAxis' = M(Z) なので不変。
 *
 * 既定値は鏡映**前**に補完する（省略された xAxis=[1,0,0] の鏡像は [−1,0,0] で、
 * 省略のままでは鏡映にならないため。transformSolid と同じ理由）。
 * 巻き方向は x 反転で逆転するが、統一は下流の normalizeSolid に任せる（既存方針）。
 * ここでは検証も正規化も行わず生値を返す。
 *
 * @param {SolidSpec} solid
 * @returns {SolidSpec} 鏡映済みの新しい SolidSpec（未正規化）
 */
export function mirrorSolidY(solid) {
  const { outer, holes = [], depth } = solid;
  const origin = solid.origin ?? [0, 0, 0];
  const zAxis = solid.zAxis ?? [0, 0, 1];
  const xAxis = solid.xAxis ?? [1, 0, 0];
  const mirrorProfile = (points) => points.map(([px, py]) => [negate(px), py]);

  return {
    outer: mirrorProfile(outer),
    holes: holes.map(mirrorProfile),
    depth,
    origin: [origin[0], negate(origin[1]), origin[2]],
    zAxis: [zAxis[0], negate(zAxis[1]), zAxis[2]],
    xAxis: [negate(xAxis[0]), xAxis[1], negate(xAxis[2])],
  };
}

/**
 * SolidSpec を世界 X 軸で鏡映（M: (x,y,z) → (−x,y,z)）した新しい SolidSpec を返す。
 * 入力オブジェクト・配列は変更しない。左右反転の建具（吊元の逆勝手）で使う。
 *
 * mirrorSolidY と同じ構図で、鏡映面が YZ 平面に変わっただけ。M は行列式 −1 の
 * 鏡映なので基底をそのまま写すと左手系になる。M(Z×X) = −(M(Z)×M(X)) なので
 * Z'=M(Z), X'=−M(X) と置けばローカル Y' = Z'×X' = M(Z×X) = M(Y) となり
 * 右手系が保たれる:
 *
 * ```
 * origin' = (−ox,  oy,  oz)      ← M(origin)
 * zAxis'  = (−zx,  zy,  zz)      ← M(zAxis)
 * xAxis'  = ( xx, −xy, −xz)      ← −M(xAxis)
 * outer/holes: (px, py) → (−px, py)
 * ```
 *
 * X' を M(X) から符号反転した分はプロファイル X の反転が吸収する
 * （px·M(X) = (−px)·X'）。py は localY が M(Y) なので不変、押出し pz·zAxis も
 * zAxis' = M(Z) なので不変。
 *
 * 既定値は鏡映**前**に補完し、巻き方向の統一は下流の normalizeSolid に任せる
 * （mirrorSolidY と同じ方針）。ここでは検証も正規化も行わず生値を返す。
 *
 * @param {SolidSpec} solid
 * @returns {SolidSpec} 鏡映済みの新しい SolidSpec（未正規化）
 */
export function mirrorSolidX(solid) {
  const { outer, holes = [], depth } = solid;
  const origin = solid.origin ?? [0, 0, 0];
  const zAxis = solid.zAxis ?? [0, 0, 1];
  const xAxis = solid.xAxis ?? [1, 0, 0];
  const mirrorProfile = (points) => points.map(([px, py]) => [negate(px), py]);

  return {
    outer: mirrorProfile(outer),
    holes: holes.map(mirrorProfile),
    depth,
    origin: [negate(origin[0]), origin[1], origin[2]],
    zAxis: [negate(zAxis[0]), zAxis[1], zAxis[2]],
    xAxis: [xAxis[0], negate(xAxis[1]), negate(xAxis[2])],
  };
}

/**
 * normalizeSolid 済みソリッドのローカル座標（プロファイル px,py と押出し軸方向の
 * 距離 pz）を世界座標へ変換する。ローカル Y = zAxis × xAxis（右手系）。
 * world = origin + px·xAxis + py·(zAxis×xAxis) + pz·zAxis
 * @param {SolidSpec} normalizedSolid
 * @param {[number, number, number]} point [px, py, pz]
 * @returns {[number, number, number]}
 */
export function applyPlacement(normalizedSolid, [px, py, pz]) {
  const { origin, zAxis, xAxis } = normalizedSolid;
  const localY = cross(zAxis, xAxis);
  return [
    origin[0] + px * xAxis[0] + py * localY[0] + pz * zAxis[0],
    origin[1] + px * xAxis[1] + py * localY[1] + pz * zAxis[1],
    origin[2] + px * xAxis[2] + py * localY[2] + pz * zAxis[2],
  ];
}

/**
 * SolidSpec の世界座標系での全頂点を列挙する。outer の全頂点 × 押出し方向距離
 * {0, depth} の全隅を applyPlacement した点群（holes は outer の内側にあるため
 * 含めない）。solidBounds と membersExtremes（app-logic.js）が共有する列挙順。
 * @param {SolidSpec} solid
 * @returns {Array<[number,number,number]>}
 */
export function solidWorldVertices(solid) {
  const normalized = normalizeSolid(solid);
  const vertices = [];
  for (const [x, y] of normalized.outer) {
    for (const pz of [0, normalized.depth]) {
      vertices.push(applyPlacement(normalized, [x, y, pz]));
    }
  }
  return vertices;
}

/**
 * SolidSpec の世界座標系での軸並行境界ボックス（AABB）を計算する。
 * outer の全頂点 × 押出し方向距離 {0, depth} の全隅を applyPlacement した
 * 点群の外接箱。holes は outer の内側にあるため計算に含めない。
 * @param {SolidSpec} solid
 * @returns {{min: [number,number,number], max: [number,number,number]}}
 */
export function solidBounds(solid) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];

  for (const world of solidWorldVertices(solid)) {
    for (let i = 0; i < 3; i++) {
      if (world[i] < min[i]) min[i] = world[i];
      if (world[i] > max[i]) max[i] = world[i];
    }
  }

  return { min, max };
}
