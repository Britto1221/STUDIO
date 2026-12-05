// Extract literal metadata only: upstream builders are never executed or bundled.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import ts from "typescript";

const directory = process.argv[2];
if (!directory) throw new Error("Pass the pinned Monuments of India checkout directory.");
const revision = execFileSync("git", ["-C", directory, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
if (revision !== "367d134e375ae20100b2e9b9c0726a014dfe02b4") throw new Error("Catalogue checkout is not the audited revision.");
const parse = (path) => ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const findArray = (source, name) => {
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (declaration.name.getText(source) === name && declaration.initializer && ts.isArrayLiteralExpression(declaration.initializer)) return declaration.initializer.elements;
    }
  }
  return [];
};
const literalFields = (node, fields) => Object.fromEntries(node.properties.flatMap((property) => {
  if (!ts.isPropertyAssignment(property)) return [];
  const name = property.name.getText().replace(/^['"]|['"]$/g, "");
  return fields.includes(name) && ts.isStringLiteral(property.initializer) ? [[name, property.initializer.text]] : [];
}));
const source = parse(join(directory, "js", "data.js"));
const records = findArray(source, "MONUMENTS").map((node) => {
  if (!ts.isObjectLiteralExpression(node)) throw new Error("Unexpected catalogue entry.");
  const record = literalFields(node, ["id", "name", "state", "place", "type", "built", "style", "material"]);
  if (!record.id || !record.name) throw new Error("Catalogue entry lacks an id or name.");
  const builder = parse(join(directory, "js", "monuments", `${record.id}.js`));
  const parts = ["PARTS", "PART_NAMES", "NAMES"].flatMap((name) => findArray(builder, name))
    .flatMap((part) => ts.isObjectLiteralExpression(part) ? [literalFields(part, ["kind", "name"])] : [])
    .filter((part) => part.kind && part.name);
  return { ...record, parts };
});
if (new Set(records.map(({ id }) => id)).size !== records.length) throw new Error("Duplicate monument id.");
writeFileSync("src/lib/architecture/data/monuments-of-india.json", `${JSON.stringify(records, null, 2)}\n`);
console.log(`Extracted ${records.length} catalogue records; ${records.filter(({ parts }) => parts.length).length} have explicit part lists.`);
