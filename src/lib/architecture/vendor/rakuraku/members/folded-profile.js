/**
 * members/folded-profile.js — trapezoid-wave 折り畳み金属屋根プロファイルのリング
 * ジェネレータ。パラメータ → [[x,z],...] 閉ループ CCW の純粋関数。
 * DOM・three.js・IFC 依存なし。
 */

/**
 * trapezoid-wave プロファイルの閉じたリング頂点列を生成する。
 * spec §2 の頂点列そのもの：
 * - 下面（z: 谷 0, 山 H−t）を x 左→右（x = 0 から x = b+n*P まで）
 * - 右端で z 上げ（+t）
 * - 上面（z: 谷 t, 山 H）を x 右→左（x = b+n*P から x = 0 まで）
 * - 閉じる（最初の点に戻る）
 *
 * 各波 i（i = 0..n-1）の構造：
 * - 谷：x = i*P から x = i*P + b（z=0 下面、z=t 上面）
 * - 左傾斜：x = i*P + b から x = i*P + (P+b-a)/2（z = 0 → H-t）
 * - 山：x = i*P + (P+b-a)/2 から x = i*P + (P+b+a)/2（z = H-t 下面、z = H 上面）
 * - 右傾斜：x = i*P + (P+b+a)/2 から x = (i+1)*P（z = H-t → 0）
 * 最後に n 番目の谷の開始部（x = n*P + b で止まる）
 *
 * @param {Object} params
 * @param {number} params.n 波の個数
 * @param {number} params.P 波のピッチ [m]
 * @param {number} params.a 梯形の山(クレスト)の幅 [m]
 * @param {number} params.b 梯形の谷(バレー)の幅 [m]
 * @param {number} params.H 波の高さ（谷から山まで）[m]
 * @param {number} params.t 板厚 [m]
 * @returns {number[][]} [[x,z],...] 閉ループ、頂点数 2·(2+4n)、CCW
 */
export function foldedRing({ n, P, a, b, H, t }) {
  const ring = [];

  // 下面（z=0 の谷、z=H−t の山）を x=0 から x=b+n*P まで左→右に描く
  // i 番目の波：谷 i (valley start + end) + 山 i (peak start + end)
  // 最後の谷 n のみ山がない（次の波が無いため）
  for (let i = 0; i <= n; i++) {
    const xBase = i * P;

    // 谷の開始と終了
    ring.push([xBase, 0]);
    ring.push([xBase + b, 0]);

    // 山（i < n の場合のみ）
    if (i < n) {
      const peakStart = xBase + (P + b - a) / 2;
      const peakEnd = xBase + (P + b + a) / 2;
      ring.push([peakStart, H - t]);
      ring.push([peakEnd, H - t]);
    }
  }

  // 上面（z=t の谷、z=H の山）を x 降順（右→左）で描く
  for (let i = n; i >= 0; i--) {
    const xBase = i * P;

    // 谷の終了と開始（逆順）
    ring.push([xBase + b, t]);
    ring.push([xBase, t]);

    // 山（i > 0 の場合：前の波の山を描く）
    if (i > 0) {
      const prevPeakEnd = (i - 1) * P + (P + b + a) / 2;
      const prevPeakStart = (i - 1) * P + (P + b - a) / 2;
      ring.push([prevPeakEnd, H]);
      ring.push([prevPeakStart, H]);
    }
  }

  return ring;
}
