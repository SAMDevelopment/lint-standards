import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

test("every export is typed and accepts its documented options", () => {
  assert.equal(typeCheck(VALID), "");
});

test("the types reject unknown options and wrong types", () => {
  const errors = typeCheck(INVALID).match(/consumer\.mts\((\d+),/g);
  assert.deepEqual(errors, [4, 5, 6, 7, 8].map((line) => `consumer.mts(${line},`));
});

function typeCheck(source) {
  const directory = mkdtempSync(join(tmpdir(), "lint-standards-types-"));
  try {
    mkdirSync(join(directory, "node_modules", "@samdevelopment"), { recursive: true });
    symlinkSync(packageRoot, join(directory, "node_modules", "@samdevelopment", "lint-standards"));
    symlinkSync(join(packageRoot, "node_modules", "eslint"), join(directory, "node_modules", "eslint"));
    writeFileSync(join(directory, "consumer.mts"), source);
    const options = ["--noEmit", "--strict", "--module", "nodenext", "--target", "es2022", "--skipLibCheck"];
    return spawnSync(process.execPath, [compiler, ...options, "consumer.mts"], { cwd: directory, encoding: "utf8" })
      .stdout;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));

const compiler = join(packageRoot, "node_modules", "typescript", "bin", "tsc");

const VALID = `import type { Linter } from "eslint";
import plugin, { createConfig, plugin as named } from "@samdevelopment/lint-standards";
import { createConfig as fromSubpath } from "@samdevelopment/lint-standards/eslint";
import { createKnipConfig } from "@samdevelopment/lint-standards/knip";
import stylelintDefault, { createStylelintConfig } from "@samdevelopment/lint-standards/stylelint";

const blocks: Linter.Config[] = createConfig({
  configFiles: ["a.ts"],
  testUtilsFiles: ["b.tsx"],
  testUtilsModule: "@/test",
  testFiles: ["**/*.test.ts"],
  inlineExportFiles: ["app/**"],
  stepdown: { testFilePattern: "x", maxSubjectTypeLines: 3, inlineExports: "allow" },
  unsafeAny: { ignores: ["scripts/**"] },
});
fromSubpath({ unsafeAny: true });
createKnipConfig({ testFiles: ["a"], entry: "b", ignoreDependencies: [/c/], project: ["d"] });
const styled = { ...createStylelintConfig({ tokenFunctions: ["var"] }), customSyntax: "postcss-styled-syntax" };
export { blocks, plugin, named, styled, stylelintDefault };
`;

const INVALID = `import { createConfig } from "@samdevelopment/lint-standards";
import { createStylelintConfig } from "@samdevelopment/lint-standards/stylelint";
import { createKnipConfig } from "@samdevelopment/lint-standards/knip";
createConfig({ testFile: [] });
createConfig({ configFiles: "a" });
createConfig({ stepdown: { inlineExports: "yes" } });
createStylelintConfig({ tokens: [] });
createKnipConfig({ entries: [] });
`;
