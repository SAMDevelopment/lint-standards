import { test } from "node:test";
import assert from "node:assert/strict";
import { Linter } from "eslint";
import { loadTimeAnalysis } from "../src/eslint/rules/stepdown/load-time.mjs";

test("a read in module code runs at load", () => {
  assert.deepEqual(reads("const value = 1;\nconsole.log(value);\n"), [{ definite: true, possible: true }]);
});

test("a read in a function that is only exported runs later", () => {
  assert.deepEqual(reads("const value = 1;\nexport function get() {\n  return value;\n}\n"), [
    { definite: false, possible: false },
  ]);
});

test("a read in a function called at load runs at load", () => {
  assert.deepEqual(reads("const value = 1;\nfunction get() {\n  return value;\n}\nget();\n"), [
    { definite: true, possible: true },
  ]);
});

test("a read in a callback handed to unknown code may run at load", () => {
  assert.deepEqual(reads("const value = 1;\nregister(() => value);\n"), [{ definite: false, possible: true }]);
});

test("test callbacks run later unless the file awaits at the top level", () => {
  const code = "const value = 1;\ntest('x', () => value);\n";
  assert.deepEqual(reads(code, { isTestFile: true }), [{ definite: false, possible: false }]);
  assert.deepEqual(reads(`await ready;\n${code}`, { isTestFile: true }), [{ definite: true, possible: true }]);
});

test("a describe body runs at load", () => {
  assert.deepEqual(reads("const value = 1;\ndescribe('x', () => {\n  use(value);\n});\n", { isTestFile: true }), [
    { definite: true, possible: true },
  ]);
});

function reads(code, { isTestFile = false } = {}) {
  const found = [];
  const probe = {
    create: (context) => ({
      "Program:exit"(program) {
        const analysis = loadTimeAnalysis(context.sourceCode, program, isTestFile);
        const moduleScope = context.sourceCode.scopeManager.globalScope.childScopes[0];
        for (const reference of moduleScope.set.get("value").references) {
          if (reference.isWrite()) continue;
          found.push({ definite: analysis.isDefiniteLoad(reference), possible: analysis.isPossibleLoad(reference) });
        }
      },
    }),
  };
  const messages = new Linter().verify(code, {
    plugins: { local: { rules: { probe } } },
    rules: { "local/probe": "error" },
  });
  assert.deepEqual(messages, []);
  return found;
}
