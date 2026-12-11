import { test } from "node:test";
import assert from "node:assert/strict";
import { createConfig } from "../src/eslint/index.mjs";
import { createKnipConfig } from "../src/knip/index.mjs";
import { createStylelintConfig } from "../src/stylelint/index.mjs";

test("createConfig rejects an unknown option and lists the valid ones", () => {
  assert.throws(() => createConfig({ testFile: ["a"] }), {
    name: "TypeError",
    message:
      'createConfig: unknown option "testFile". Valid options: configFiles, testUtilsFiles, testUtilsModule, testFiles, inlineExportFiles, stepdown, unsafeAny.',
  });
});

test("createConfig rejects options of the wrong type", () => {
  for (const [options, message] of [
    [null, "createConfig: options must be an object, got null."],
    [{ configFiles: "src/config.ts" }, 'createConfig: option "configFiles" must be an array of strings, got "src/config.ts".'],
    [{ testUtilsFiles: [1] }, 'createConfig: option "testUtilsFiles" must be an array of strings, got [1].'],
    [{ testUtilsModule: ["a"] }, 'createConfig: option "testUtilsModule" must be a string, got ["a"].'],
    [{ testFiles: [] }, 'createConfig: option "testFiles" must be a non-empty array of strings, got [].'],
    [{ inlineExportFiles: true }, 'createConfig: option "inlineExportFiles" must be an array of strings, got true.'],
    [{ stepdown: "allow" }, 'createConfig: option "stepdown" must be an object, got "allow".'],
    [{ unsafeAny: "yes" }, 'createConfig: option "unsafeAny" must be a boolean or { ignores: [...] }, got "yes".'],
    [{ unsafeAny: null }, 'createConfig: option "unsafeAny" must be a boolean or { ignores: [...] }, got null.'],
  ]) {
    assert.throws(() => createConfig(options), { name: "TypeError", message });
  }
});

test("createConfig checks the stepdown and unsafeAny objects", () => {
  for (const [options, message] of [
    [
      { stepdown: { inlineExport: "allow" } },
      'createConfig: unknown option "stepdown.inlineExport". Valid options: testFilePattern, maxSubjectTypeLines, inlineExports.',
    ],
    [{ stepdown: { inlineExports: "yes" } }, 'createConfig: option "stepdown.inlineExports" must be "forbid" or "allow", got "yes".'],
    [{ stepdown: { maxSubjectTypeLines: 0 } }, 'createConfig: option "stepdown.maxSubjectTypeLines" must be a positive integer, got 0.'],
    [{ stepdown: { testFilePattern: /x/ } }, 'createConfig: option "stepdown.testFilePattern" must be a string, got /x/.'],
    [{ unsafeAny: { ignore: [] } }, 'createConfig: unknown option "unsafeAny.ignore". Valid options: ignores.'],
    [{ unsafeAny: { ignores: "a" } }, 'createConfig: option "unsafeAny.ignores" must be an array of strings, got "a".'],
  ]) {
    assert.throws(() => createConfig(options), { name: "TypeError", message });
  }
});

test("createConfig treats an undefined option as left out", () => {
  assert.doesNotThrow(() => createConfig({ configFiles: undefined, stepdown: { inlineExports: undefined } }));
});

test("createStylelintConfig rejects unknown options and wrong types", () => {
  assert.throws(() => createStylelintConfig({ tokens: [] }), {
    message:
      'createStylelintConfig: unknown option "tokens". Valid options: allowedFontValues, allowedColorValues, tokenFunctions.',
  });
  assert.throws(() => createStylelintConfig({ allowedFontValues: "inherit" }), {
    message: 'createStylelintConfig: option "allowedFontValues" must be an array of strings, got "inherit".',
  });
  assert.throws(() => createStylelintConfig({ tokenFunctions: [] }), {
    message: 'createStylelintConfig: option "tokenFunctions" must be a non-empty array of strings, got [].',
  });
});

test("createKnipConfig rejects keys that neither it nor knip knows", () => {
  assert.throws(
    () => createKnipConfig({ entries: ["a"] }),
    /^TypeError: createKnipConfig: unknown option "entries"\. Valid options: testFiles, .*\bentry\b.*\bignoreDependencies\b/,
  );
  assert.doesNotThrow(() => createKnipConfig({ project: ["src/**"], vitest: true, workspaces: {}, rules: {} }));
  assert.doesNotThrow(() => createKnipConfig({ compilers: { css: (text) => text }, asyncCompilers: {} }));
});

test("createKnipConfig rejects wrong types for the options it merges", () => {
  for (const [options, message] of [
    [{ entry: 1 }, 'createKnipConfig: option "entry" must be a string or an array of strings, got 1.'],
    [{ ignore: {} }, 'createKnipConfig: option "ignore" must be a string or an array of strings, got {}.'],
    [{ ignoreBinaries: "tsx" }, 'createKnipConfig: option "ignoreBinaries" must be an array of strings or regular expressions, got "tsx".'],
    [{ testFiles: "a" }, 'createKnipConfig: option "testFiles" must be an array of strings, got "a".'],
  ]) {
    assert.throws(() => createKnipConfig(options), { name: "TypeError", message });
  }
});
