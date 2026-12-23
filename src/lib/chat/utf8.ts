/** A fatal decoder rejects malformed bytes. Already double-encoded text is valid
 * UTF-8, so flag common broken sequences instead of guessing the intended text. */
export function decodeUtf8(bytes: Uint8Array) {
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function damagedText(text: string) {
  return /[\uD800-\uDFFF\uFFFD]|\u00C3[\u0080-\u00BF]|\u00E2\u20AC[\u0153\u2122\u201C\u201D]/u.test(text);
}
