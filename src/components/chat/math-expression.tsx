import type { ReactNode } from "react";

const SYMBOLS: Record<string, { value: string; kind: "mi" | "mo" }> = {
  alpha: { value: "α", kind: "mi" }, beta: { value: "β", kind: "mi" }, gamma: { value: "γ", kind: "mi" },
  delta: { value: "δ", kind: "mi" }, theta: { value: "θ", kind: "mi" }, lambda: { value: "λ", kind: "mi" },
  mu: { value: "μ", kind: "mi" }, pi: { value: "π", kind: "mi" }, sigma: { value: "σ", kind: "mi" },
  phi: { value: "φ", kind: "mi" }, omega: { value: "ω", kind: "mi" }, Delta: { value: "Δ", kind: "mi" },
  Sigma: { value: "Σ", kind: "mi" }, Omega: { value: "Ω", kind: "mi" },
  cdot: { value: "·", kind: "mo" }, times: { value: "×", kind: "mo" }, div: { value: "÷", kind: "mo" },
  le: { value: "≤", kind: "mo" }, leq: { value: "≤", kind: "mo" }, ge: { value: "≥", kind: "mo" },
  geq: { value: "≥", kind: "mo" }, neq: { value: "≠", kind: "mo" }, approx: { value: "≈", kind: "mo" },
  pm: { value: "±", kind: "mo" }, infty: { value: "∞", kind: "mi" }, sum: { value: "∑", kind: "mo" },
  int: { value: "∫", kind: "mo" }, to: { value: "→", kind: "mo" }, rightarrow: { value: "→", kind: "mo" },
};

function parseTex(source: string): ReactNode[] {
  let cursor = 0;
  let key = 0;
  const nextKey = () => `tex-${key++}`;
  const skipSpaces = () => { while (/\s/.test(source[cursor] ?? "")) cursor++; };

  function sequence(stopAtBrace = false): ReactNode[] {
    const nodes: ReactNode[] = [];
    while (cursor < source.length) {
      skipSpaces();
      if (cursor >= source.length) break;
      if (source[cursor] === "}") {
        if (stopAtBrace) cursor++;
        break;
      }
      const base = atom();
      let subscript: ReactNode | undefined;
      let superscript: ReactNode | undefined;
      while (source[cursor] === "_" || source[cursor] === "^") {
        const marker = source[cursor++];
        const script = argument();
        if (marker === "_") subscript = <mrow key={nextKey()}>{script}</mrow>;
        else superscript = <mrow key={nextKey()}>{script}</mrow>;
      }
      nodes.push(subscript && superscript
        ? <msubsup key={nextKey()}><mrow>{base}</mrow>{subscript}{superscript}</msubsup>
        : subscript ? <msub key={nextKey()}><mrow>{base}</mrow>{subscript}</msub>
          : superscript ? <msup key={nextKey()}><mrow>{base}</mrow>{superscript}</msup> : base);
    }
    return nodes;
  }

  function argument(): ReactNode[] {
    skipSpaces();
    if (source[cursor] === "{") {
      cursor++;
      return sequence(true);
    }
    return cursor < source.length ? [atom()] : [];
  }

  function plainArgument(): string {
    skipSpaces();
    if (source[cursor] !== "{") return source[cursor++] ?? "";
    cursor++;
    const start = cursor;
    let depth = 1;
    while (cursor < source.length && depth > 0) {
      if (source[cursor] === "{") depth++;
      else if (source[cursor] === "}") depth--;
      if (depth > 0) cursor++;
    }
    const value = source.slice(start, cursor);
    if (source[cursor] === "}") cursor++;
    return value;
  }

  function atom(): ReactNode {
    const char = source[cursor++];
    if (char === "{") return <mrow key={nextKey()}>{sequence(true)}</mrow>;
    if (char === "\\") {
      const commandMatch = /^[a-zA-Z]+/.exec(source.slice(cursor));
      const command = commandMatch?.[0] ?? source[cursor] ?? "\\";
      cursor += commandMatch ? command.length : 1;
      if (command === "frac") {
        const numerator = argument();
        const denominator = argument();
        return <mfrac key={nextKey()}><mrow>{numerator}</mrow><mrow>{denominator}</mrow></mfrac>;
      }
      if (command === "sqrt") return <msqrt key={nextKey()}><mrow>{argument()}</mrow></msqrt>;
      if (command === "text" || command === "mathrm") {
        return <mtext key={nextKey()}>{plainArgument()}</mtext>;
      }
      if (command === "," || command === ";" || command === ":") return <mspace key={nextKey()} width={command === "," ? "0.2em" : "0.35em"} />;
      if (command === "quad") return <mspace key={nextKey()} width="1em" />;
      if (command === "left" || command === "right") return <mo key={nextKey()}>{source[cursor++] ?? ""}</mo>;
      const symbol = SYMBOLS[command];
      if (symbol) {
        return symbol.kind === "mi"
          ? <mi key={nextKey()}>{symbol.value}</mi>
          : <mo key={nextKey()}>{symbol.value}</mo>;
      }
      return <mi key={nextKey()}>{command}</mi>;
    }
    if (/\d/.test(char)) {
      const digits = char + (/^[\d.,]*/.exec(source.slice(cursor))?.[0] ?? "");
      cursor += digits.length - 1;
      return <mn key={nextKey()}>{digits}</mn>;
    }
    if (/[a-zA-Z]/.test(char)) {
      const identifier = char + (/^[a-zA-Z]*/.exec(source.slice(cursor))?.[0] ?? "");
      cursor += identifier.length - 1;
      return <mi key={nextKey()}>{identifier}</mi>;
    }
    return <mo key={nextKey()}>{char}</mo>;
  }

  return sequence();
}

export function MathExpression({ expression, display = false }: { expression: string; display?: boolean }) {
  const math = <math xmlns="http://www.w3.org/1998/Math/MathML" display={display ? "block" : "inline"} role="math" aria-label={expression} className={display ? "mx-auto max-w-full overflow-x-auto text-center text-[17px]" : "mx-0.5 align-middle text-[1.05em]"}><mrow>{parseTex(expression)}</mrow></math>;
  return display ? <div className="my-4 overflow-x-auto text-ink">{math}</div> : math;
}
