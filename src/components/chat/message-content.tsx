import type { ReactNode } from "react";
import { ChatCodeBlock } from "@/components/chat/code-block";
import { MathExpression } from "@/components/chat/math-expression";

const LANGUAGE_KEYWORDS: Record<string, string[]> = {
  js: ["async", "await", "break", "case", "catch", "class", "const", "continue", "else", "export", "extends", "false", "for", "from", "function", "if", "import", "let", "new", "null", "return", "switch", "throw", "true", "try", "typeof", "undefined", "var", "while"],
  ts: ["as", "async", "await", "boolean", "break", "case", "catch", "class", "const", "continue", "else", "export", "extends", "false", "for", "from", "function", "if", "implements", "import", "interface", "let", "new", "null", "number", "private", "protected", "public", "readonly", "return", "string", "switch", "throw", "true", "try", "type", "undefined", "var", "while"],
  py: ["and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del", "elif", "else", "except", "False", "finally", "for", "from", "global", "if", "import", "in", "is", "lambda", "None", "not", "or", "pass", "raise", "return", "True", "try", "while", "with", "yield"],
  json: ["false", "null", "true"],
  css: ["important", "inherit", "initial", "none", "unset"],
  sql: ["and", "as", "asc", "begin", "by", "case", "create", "delete", "desc", "else", "end", "from", "group", "having", "insert", "into", "join", "key", "left", "limit", "not", "null", "on", "or", "order", "primary", "references", "right", "select", "set", "table", "then", "update", "values", "when", "where"],
};

function highlightedCode(code: string, language: string): ReactNode[] {
  const rawLanguage = language.toLowerCase();
  const normalized = rawLanguage === "javascript" ? "js" : rawLanguage === "typescript" ? "ts" : rawLanguage === "python" ? "py" : rawLanguage;
  const keywords = LANGUAGE_KEYWORDS[normalized];
  if (!keywords) return [code];
  const keywordPattern = keywords.join("|");
  const comments = normalized === "py" ? "#[^\\n]*"
    : normalized === "sql" ? "--[^\\n]*|\\/\\*[^]*?\\*\\/"
      : normalized === "json" ? "(?!x)x"
        : "\\/\\*[^]*?\\*\\/|\\/\\/[^\\n]*";
  const pattern = new RegExp(`(${comments}|"(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\\x60(?:\\\\.|[^\\x60\\\\])*\\x60|\\b\\d+(?:\\.\\d+)?\\b|\\b(?:${keywordPattern})\\b)`, normalized === "sql" ? "gi" : "g");
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const match of code.matchAll(pattern)) {
    const token = match[0];
    const start = match.index ?? 0;
    if (start > cursor) nodes.push(code.slice(cursor, start));
    const comment = token.startsWith("//") || token.startsWith("/*") || token.startsWith("#") || token.startsWith("--");
    const string = /^["'`]/.test(token);
    const number = /^\d/.test(token);
    const className = comment ? "text-ink-muted italic" : string ? "text-accent" : number ? "text-danger" : "font-medium text-accent";
    nodes.push(<span key={`${start}-${token}`} className={className}>{token}</span>);
    cursor = start + token.length;
  }
  if (cursor < code.length) nodes.push(code.slice(cursor));
  return nodes;
}

function inline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]|\$\$[\s\S]+?\$\$|(?<!\\)\$[^$\n]+\$|`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]\n]+\]\((?:https?:\/\/|mailto:)[^\s)]+\))/g;
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    const value = match[0];
    const index = match.index ?? 0;
    if (index > cursor) nodes.push(text.slice(cursor, index));
    const key = `${index}-${value}`;
    if (value.startsWith("\\(")) nodes.push(<MathExpression key={key} expression={value.slice(2, -2)} />);
    else if (value.startsWith("\\[")) nodes.push(<MathExpression key={key} expression={value.slice(2, -2)} />);
    else if (value.startsWith("$$")) nodes.push(<MathExpression key={key} expression={value.slice(2, -2)} display />);
    else if (value.startsWith("$")) nodes.push(<MathExpression key={key} expression={value.slice(1, -1)} />);
    else if (value.startsWith("`")) nodes.push(<code key={key} className="rounded bg-raised px-1.5 py-0.5 font-mono text-[0.9em]">{value.slice(1, -1)}</code>);
    else if (value.startsWith("**")) nodes.push(<strong key={key} className="font-semibold">{value.slice(2, -2)}</strong>);
    else if (value.startsWith("*")) nodes.push(<em key={key}>{value.slice(1, -1)}</em>);
    else {
      const link = /^\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)$/.exec(value);
      if (link) nodes.push(<a key={key} href={link[2]} target="_blank" rel="noreferrer" className="text-accent underline decoration-current/40 underline-offset-2">{link[1]}</a>);
    }
    cursor = index + value.length;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

function isTable(lines: string[], index: number) {
  return lines[index]?.includes("|") && /^\s*\|?\s*:?-{3,}/.test(lines[index + 1] ?? "");
}

export function MessageContent({ content, streaming = false }: { content: string; streaming?: boolean }) {
  const lines = content.split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) { index++; continue; }
    if (line.startsWith("```") || line.startsWith("~~~")) {
      const marker = line.slice(0, 3);
      const language = line.slice(3).trim();
      const start = index + 1;
      index++;
      while (index < lines.length && !lines[index].startsWith(marker)) index++;
      const code = lines.slice(start, index).join("\n");
      blocks.push(
        <ChatCodeBlock key={`code-${start}`} language={language || undefined} code={code}>
          {highlightedCode(code, language)}
        </ChatCodeBlock>,
      );
      if (index < lines.length) index++;
      continue;
    }
    const displayMath = /^\s*(\$\$|\\\[)\s*$/.exec(line);
    const oneLineMath = /^\s*\$\$([\s\S]+)\$\$\s*$/.exec(line);
    const oneLineBracketMath = /^\s*\\\[([\s\S]+)\\\]\s*$/.exec(line);
    if (oneLineMath) {
      blocks.push(<MathExpression key={`math-${index}`} expression={oneLineMath[1]} display />);
      index++;
      continue;
    }
    if (oneLineBracketMath) {
      blocks.push(<MathExpression key={`math-${index}`} expression={oneLineBracketMath[1]} display />);
      index++;
      continue;
    }
    if (displayMath) {
      const close = displayMath[1] === "$$" ? "$$" : "\\]";
      const expression: string[] = [];
      index++;
      while (index < lines.length && lines[index].trim() !== close) expression.push(lines[index++]);
      if (index < lines.length) index++;
      blocks.push(<MathExpression key={`math-${index}`} expression={expression.join(" ")} display />);
      continue;
    }
    if (isTable(lines, index)) {
      const cells = (row: string) => row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
      const headers = cells(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index].includes("|")) rows.push(cells(lines[index++]));
      blocks.push(<div key={`table-${index}`} className="my-3 max-w-full overflow-x-auto rounded-xl border border-line"><table className="w-full border-collapse text-left text-sm"><thead><tr className="border-b border-line bg-raised">{headers.map((cell, i) => <th key={i} className="px-3 py-2 font-medium">{inline(cell)}</th>)}</tr></thead><tbody>{rows.map((row, ri) => <tr key={ri} className="border-b border-line last:border-0">{headers.map((_, ci) => <td key={ci} className="px-3 py-2 align-top">{inline(row[ci] ?? "")}</td>)}</tr>)}</tbody></table></div>);
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      const Tag = `h${heading[1].length + 1}` as "h2" | "h3" | "h4";
      blocks.push(<Tag key={`heading-${index}`} className="mb-2 mt-5 font-display text-lg font-medium first:mt-0">{inline(heading[2])}</Tag>);
      index++;
      continue;
    }
    if (/^\s*>/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) quote.push(lines[index++].replace(/^\s*>\s?/, ""));
      blocks.push(<blockquote key={`quote-${index}`} className="my-3 border-l-2 border-line-strong pl-4 text-ink-muted">{inline(quote.join(" "))}</blockquote>);
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const items: string[] = [];
      const re = ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/;
      while (index < lines.length && re.test(lines[index])) items.push(lines[index++].replace(re, ""));
      const List = ordered ? "ol" : "ul";
      blocks.push(<List key={`list-${index}`} className={`my-3 space-y-1 pl-6 ${ordered ? "list-decimal" : "list-disc"}`}>{items.map((item, i) => <li key={i} className="pl-1">{inline(item)}</li>)}</List>);
      continue;
    }
    const paragraph: string[] = [];
    while (index < lines.length && lines[index].trim() && !lines[index].startsWith("```") && !lines[index].startsWith("~~~") && !/^(#{1,3})\s+/.test(lines[index]) && !/^\s*>/.test(lines[index]) && !/^\s*[-*+]\s+/.test(lines[index]) && !/^\s*\d+[.)]\s+/.test(lines[index]) && !isTable(lines, index)) paragraph.push(lines[index++]);
    if (paragraph.length) blocks.push(<p key={`p-${index}`} className="my-2 first:mt-0 last:mb-0">{inline(paragraph.join(" "))}</p>);
  }
  return <div className="break-words text-[15px] leading-7 text-ink [overflow-wrap:anywhere]">{blocks}{streaming ? <span className="ml-0.5 inline-block h-4 w-1 animate-pulse rounded-sm bg-accent align-middle" aria-label="Response streaming" /> : null}</div>;
}
