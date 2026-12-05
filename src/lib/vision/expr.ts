/**
 * Safe, bounded mathematical expression evaluator for parametric architectural programs.
 * Uses a deterministic recursive-descent parser with strict character, token, AST-depth, and
 * output bounds — never `eval`, `Function`, or dynamic property lookup.
 */

const MAX_EXPR_LENGTH = 160;
const MAX_TOKENS = 64;
const MAX_DEPTH = 12;

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  tau: Math.PI * 2,
  e: Math.E,
};

const FUNCTIONS: Record<string, { min: number; max: number; fn: (...args: number[]) => number }> = {
  abs: { min: 1, max: 1, fn: (x) => Math.abs(x) },
  sqrt: { min: 1, max: 1, fn: (x) => Math.sqrt(x) },
  sin: { min: 1, max: 1, fn: (x) => Math.sin(x) },
  cos: { min: 1, max: 1, fn: (x) => Math.cos(x) },
  tan: { min: 1, max: 1, fn: (x) => Math.tan(x) },
  atan2: { min: 2, max: 2, fn: (y, x) => Math.atan2(y, x) },
  floor: { min: 1, max: 1, fn: (x) => Math.floor(x) },
  ceil: { min: 1, max: 1, fn: (x) => Math.ceil(x) },
  round: { min: 1, max: 1, fn: (x) => Math.round(x) },
  min: { min: 2, max: 6, fn: (...xs) => Math.min(...xs) },
  max: { min: 2, max: 6, fn: (...xs) => Math.max(...xs) },
  hypot: { min: 2, max: 3, fn: (...xs) => Math.hypot(...xs) },
  clamp: { min: 3, max: 3, fn: (x, lo, hi) => (lo <= hi ? Math.min(hi, Math.max(lo, x)) : Number.NaN) },
};

type Token =
  | { type: "num"; value: number }
  | { type: "id"; value: string }
  | { type: "op"; value: "+" | "-" | "*" | "/" | "^" }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "comma" };

export class ExpressionError extends Error {}

function tokenize(source: string): Token[] {
  if (source.length > MAX_EXPR_LENGTH) throw new ExpressionError(`Expression exceeds ${MAX_EXPR_LENGTH} characters.`);
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) { i += 1; continue; }
    if (tokens.length >= MAX_TOKENS) throw new ExpressionError(`Expression exceeds ${MAX_TOKENS} tokens.`);
    if ((ch >= "0" && ch <= "9") || (ch === "." && source[i + 1] >= "0" && source[i + 1] <= "9")) {
      const match = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(source.slice(i));
      if (!match) throw new ExpressionError(`Invalid number near "${source.slice(i, i + 8)}".`);
      const value = Number(match[0]);
      if (!Number.isFinite(value)) throw new ExpressionError("Numeric literal is out of range.");
      tokens.push({ type: "num", value });
      i += match[0].length;
      continue;
    }
    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_") {
      const match = /^[a-zA-Z_][a-zA-Z0-9_]*/.exec(source.slice(i));
      tokens.push({ type: "id", value: match![0] });
      i += match![0].length;
      continue;
    }
    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "^") {
      tokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }
    if (ch === "(") { tokens.push({ type: "lparen" }); i += 1; continue; }
    if (ch === ")") { tokens.push({ type: "rparen" }); i += 1; continue; }
    if (ch === ",") { tokens.push({ type: "comma" }); i += 1; continue; }
    throw new ExpressionError(`Unsupported character "${ch}" in expression.`);
  }
  if (!tokens.length) throw new ExpressionError("Expression is empty.");
  return tokens;
}

/**
 * Evaluate a bounded arithmetic/trigonometric expression against a read-only variable map.
 * Returns a finite number or throws `ExpressionError`.
 */
export function evaluateExpression(source: string, variables: ReadonlyMap<string, number>): number {
  const tokens = tokenize(source.trim());
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];
  const check = (value: number) => {
    if (!Number.isFinite(value)) throw new ExpressionError(`Expression "${source}" produced an invalid number.`);
    return value;
  };

  function parseAddSub(depth: number): number {
    if (depth > MAX_DEPTH) throw new ExpressionError("Expression nesting exceeds limit.");
    let left = parseMulDiv(depth);
    while (true) {
      const tok = peek();
      if (tok?.type !== "op" || (tok.value !== "+" && tok.value !== "-")) break;
      consume();
      const right = parseMulDiv(depth);
      left = check(tok.value === "+" ? left + right : left - right);
    }
    return left;
  }

  function parseMulDiv(depth: number): number {
    let left = parsePower(depth);
    while (true) {
      const tok = peek();
      if (tok?.type !== "op" || (tok.value !== "*" && tok.value !== "/")) break;
      consume();
      const right = parsePower(depth);
      if (tok.value === "/" && Math.abs(right) < 1e-12) throw new ExpressionError(`Division by zero in "${source}".`);
      left = check(tok.value === "*" ? left * right : left / right);
    }
    return left;
  }

  function parsePower(depth: number): number {
    const base = parseUnary(depth);
    const tok = peek();
    if (tok?.type === "op" && tok.value === "^") {
      consume();
      const exp = parsePower(depth + 1);
      return check(Math.pow(base, exp));
    }
    return base;
  }

  function parseUnary(depth: number): number {
    const tok = peek();
    if (tok?.type === "op" && (tok.value === "+" || tok.value === "-")) {
      consume();
      const value = parseUnary(depth + 1);
      return tok.value === "-" ? check(-value) : value;
    }
    return parsePrimary(depth);
  }

  function parsePrimary(depth: number): number {
    if (depth > MAX_DEPTH) throw new ExpressionError("Expression nesting exceeds limit.");
    const tok = consume();
    if (!tok) throw new ExpressionError(`Unexpected end of expression "${source}".`);
    if (tok.type === "num") return tok.value;
    if (tok.type === "lparen") {
      const value = parseAddSub(depth + 1);
      if (consume()?.type !== "rparen") throw new ExpressionError(`Missing closing ")" in "${source}".`);
      return value;
    }
    if (tok.type === "id") {
      if (peek()?.type === "lparen") {
        consume();
        const spec = FUNCTIONS[tok.value];
        if (!spec) throw new ExpressionError(`Unknown function "${tok.value}" in expression.`);
        const args: number[] = [];
        if (peek()?.type !== "rparen") {
          while (true) {
            args.push(parseAddSub(depth + 1));
            if (args.length > spec.max) throw new ExpressionError(`Too many arguments for ${tok.value}.`);
            if (peek()?.type !== "comma") break;
            consume();
          }
        }
        if (consume()?.type !== "rparen") throw new ExpressionError(`Missing closing ")" after ${tok.value}.`);
        if (args.length < spec.min || args.length > spec.max) {
          throw new ExpressionError(`${tok.value} expects ${spec.min === spec.max ? spec.min : `${spec.min}..${spec.max}`} arguments.`);
        }
        return check(spec.fn(...args));
      }
      if (Object.hasOwn(CONSTANTS, tok.value)) return CONSTANTS[tok.value];
      if (variables.has(tok.value)) return check(variables.get(tok.value)!);
      throw new ExpressionError(`Unknown variable "${tok.value}" in expression.`);
    }
    throw new ExpressionError(`Unexpected token in expression "${source}".`);
  }

  const result = parseAddSub(0);
  if (pos !== tokens.length) throw new ExpressionError(`Unexpected trailing input in "${source}".`);
  return result;
}
