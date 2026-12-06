import { test } from "node:test";
import assert from "node:assert/strict";
import tseslint from "typescript-eslint";
import { lintProject } from "./support/lint.mjs";

test("without the option no unsafe value is reported", async () => {
  const report = await lintProject({ "src/a.ts": UNSAFE_CODE });
  assert.deepEqual(unsafeIds(report, "src/a.ts"), []);
});

test("the option reports unsafe arguments, assignments, calls, member access and returns", async () => {
  const report = await lintProject({ "src/a.ts": UNSAFE_CODE }, { configOptions: { unsafeAny: true } });
  assert.deepEqual(unsafeIds(report, "src/a.ts"), UNSAFE_ANY_RULES);
});

test("test files stay exempt from the unsafe-any rules", async () => {
  const report = await lintProject(
    { "src/a.ts": UNSAFE_CODE, "src/a.test.ts": UNSAFE_CODE },
    { configOptions: { unsafeAny: true } },
  );
  assert.deepEqual(unsafeIds(report, "src/a.ts"), UNSAFE_ANY_RULES);
  assert.deepEqual(unsafeIds(report, "src/a.test.ts"), []);
});

test("test files stay exempt when a type-checked preset already enables the rules", async () => {
  const before = [...tseslint.configs.recommendedTypeChecked];
  const report = await lintProject(
    { "src/a.ts": UNSAFE_CODE, "src/a.test.ts": UNSAFE_CODE },
    { configOptions: { unsafeAny: true }, before },
  );
  assert.deepEqual(unsafeIds(report, "src/a.ts"), UNSAFE_ANY_RULES);
  assert.deepEqual(unsafeIds(report, "src/a.test.ts"), []);
});

test("files outside the TypeScript project can be ignored", async () => {
  const files = { "src/a.ts": UNSAFE_CODE, "scripts/b.ts": UNSAFE_CODE };
  await assert.rejects(lintProject(files, { configOptions: { unsafeAny: true } }), /requires type information/);
  const report = await lintProject(files, { configOptions: { unsafeAny: { ignores: ["scripts/**"] } } });
  assert.deepEqual(unsafeIds(report, "src/a.ts"), UNSAFE_ANY_RULES);
  assert.deepEqual(unsafeIds(report, "scripts/b.ts"), []);
});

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

const UNSAFE_ANY_RULES = [
  "@typescript-eslint/no-unsafe-argument",
  "@typescript-eslint/no-unsafe-assignment",
  "@typescript-eslint/no-unsafe-call",
  "@typescript-eslint/no-unsafe-member-access",
  "@typescript-eslint/no-unsafe-return",
];
