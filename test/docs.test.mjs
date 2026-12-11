import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createConfig, plugin } from "../src/eslint/index.mjs";
import { ABBREVIATION_OPTIONS } from "../src/eslint/config.mjs";

test("the README rule table lists exactly the rules createConfig turns on", () => {
  assert.deepEqual(firstColumnCodes("README.md", "| Rule | Source | What it enforces |"), enabledRules());
});

test("the short forms table lists exactly the allow list", () => {
  assert.deepEqual(
    firstColumnCodes("docs/rules/prevent-abbreviations.md", "| Form | Spelled by |"),
    Object.keys(ABBREVIATION_OPTIONS.allowList).sort(),
  );
});

test("every rule of this package has a page, linked from the README", () => {
  const names = Object.keys(plugin.rules).sort();
  assert.deepEqual(readdirSync(new URL("../docs/rules", import.meta.url)).sort(), names.map((name) => `${name}.md`));
  for (const name of names) {
    assert.ok(read("README.md").includes(`(docs/rules/${name}.md)`), name);
  }
});

function firstColumnCodes(path, header) {
  const lines = read(path).split("\n");
  const start = lines.indexOf(header);
  assert.notEqual(start, -1, `${path} has the table "${header}"`);
  const end = lines.findIndex((line, index) => index > start && !line.startsWith("|"));
  return lines
    .slice(start + 2, end)
    .flatMap((line) => codesIn(line.split("|")[1]))
    .sort();
}

function read(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

function codesIn(cell) {
  return [...cell.replace(/\([^()]*\)/g, "").matchAll(/`([^`]+)`/g)].map((match) => match[1]);
}

function enabledRules() {
  const rules = createConfig({ unsafeAny: true, inlineExportFiles: ["a"] }).flatMap((block) =>
    Object.entries(block.rules ?? {}),
  );
  const on = rules.filter(([, setting]) => [setting].flat()[0] !== "off");
  return [...new Set(on.map(([name]) => name))].sort();
}
