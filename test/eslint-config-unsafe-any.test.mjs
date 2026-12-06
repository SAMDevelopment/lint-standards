import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { ESLint } from "eslint";
import { createConfig } from "../src/eslint/index.mjs";

test("the unsafe-any block is named and enables exactly the five rules", () => {
  const block = createConfig({ unsafeAny: true }).find((entry) => entry.name === "lint-standards/unsafe-any");
  assert.deepEqual(block.rules, Object.fromEntries(UNSAFE_ANY_RULES.map((ruleId) => [ruleId, "error"])));
});

test("without the option no unsafe value is reported", async () => {
  const report = await lintProject({ "src/a.ts": UNSAFE_CODE }, {});
  assert.deepEqual(unsafeIds(report, "src/a.ts"), []);
});

test("the option reports unsafe arguments, assignments, calls, member access and returns", async () => {
  const report = await lintProject({ "src/a.ts": UNSAFE_CODE }, { unsafeAny: true });
  assert.deepEqual(unsafeIds(report, "src/a.ts"), UNSAFE_ANY_RULES);
});

test("test files stay exempt from the unsafe-any rules", async () => {
  const report = await lintProject({ "src/a.ts": UNSAFE_CODE, "src/a.test.ts": UNSAFE_CODE }, { unsafeAny: true });
  assert.deepEqual(unsafeIds(report, "src/a.ts"), UNSAFE_ANY_RULES);
  assert.deepEqual(unsafeIds(report, "src/a.test.ts"), []);
});

test("custom ignores leave out production files outside the TypeScript project", async () => {
  const files = { "src/a.ts": UNSAFE_CODE, "src/generated/a.ts": UNSAFE_CODE };
  const report = await lintProject(files, { unsafeAny: { ignores: ["src/generated/**"] } });
  assert.deepEqual(unsafeIds(report, "src/a.ts"), UNSAFE_ANY_RULES);
  assert.deepEqual(unsafeIds(report, "src/generated/a.ts"), []);
});

const UNSAFE_ANY_RULES = [
  "@typescript-eslint/no-unsafe-argument",
  "@typescript-eslint/no-unsafe-assignment",
  "@typescript-eslint/no-unsafe-call",
  "@typescript-eslint/no-unsafe-member-access",
  "@typescript-eslint/no-unsafe-return",
];

async function lintProject(files, configOptions) {
  const directory = await mkdtemp(join(tmpdir(), "lint-standards-unsafe-any-"));
  try {
    await writeFile(join(directory, "tsconfig.json"), TSCONFIG);
    for (const [filePath, code] of Object.entries(files)) {
      const target = join(directory, filePath);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, code);
    }
    const eslint = new ESLint({
      cwd: directory,
      overrideConfigFile: true,
      overrideConfig: [
        { languageOptions: { parserOptions: { project: "./tsconfig.json", tsconfigRootDir: directory } } },
        ...createConfig(configOptions),
      ],
    });
    const results = await eslint.lintFiles(["**/*.ts"]);
    return Object.fromEntries(
      results.map((result) => [relative(directory, result.filePath), result.messages.map((message) => message.ruleId)]),
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const TSCONFIG = `{
  "compilerOptions": {
    "strict": true,
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "noEmit": true
  },
  "include": ["src/**/*.ts"]
}
`;

const UNSAFE_CODE = `declare const unsafeValue: any;
declare function takesString(value: string): void;

export function useUnsafe(): string {
  takesString(unsafeValue);
  const assigned: string = unsafeValue;
  unsafeValue();
  unsafeValue.member;
  return unsafeValue;
}
`;

function unsafeIds(report, filePath) {
  return report[filePath].filter((ruleId) => UNSAFE_ANY_RULES.includes(ruleId));
}
