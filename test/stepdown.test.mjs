import { describe, it, test } from "node:test";
import assert from "node:assert/strict";
import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { stepdown } from "../src/eslint/rules/stepdown/index.mjs";
import { ids, lint, loads } from "./support/lint.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
});
const testFile = { filename: "src/thing.test.ts" };
const lines = (...parts) => parts.join("\n") + "\n";

tester.run("stepdown: modules", stepdown, {
  valid: [
    lines("import a from 'a';", "", "function main() {", "  return helper();", "}", "", "function helper() {", "  return a;", "}", "", "export { main };"),
    lines(
      "function main() {", "  return first() + second();", "}", "",
      "function first() {", "  return nested();", "}", "",
      "function nested() {", "  return 1;", "}", "",
      "function second() {", "  return 2;", "}", "",
      "export { main };",
    ),
    lines("function main() {", "  return LIMIT;", "}", "", "const LIMIT = 3;", "", "export { main };"),
    lines("type Props = { name: string };", "", "function Hello({ name }: Props) {", "  return name;", "}", "", "export { Hello };"),
    lines("function Hello({ name }: Props) {", "  return name;", "}", "", "type Props = { name: string };", "", "export { Hello };"),
    lines("'use client';", "", "import a from 'a';", "", "function main() {", "  return a;", "}", "", "export default main;"),
    lines("export * from './a';", "export { b } from './b';"),
    lines("export default function () {", "  return 1;", "}"),
    lines("function main(): number;", "function main(value?: number) {", "  return helper(value);", "}", "", "function helper(value?: number) {", "  return value;", "}", "", "export { main };"),
    lines("class Service {", "  run() {", "    return helper();", "  }", "}", "", "function helper() {}", "", "export { Service };"),
    {
      code: lines("export function main() {", "  return helper();", "}", "", "function helper() {}"),
      options: [{ inlineExports: "allow" }],
    },
  ],
  invalid: [
    {
      code: lines("function helper() {", "  return 1;", "}", "", "function main() {", "  return helper();", "}", "", "export { main };"),
      output: lines("function main() {", "  return helper();", "}", "", "function helper() {", "  return 1;", "}", "", "export { main };"),
      errors: [{ messageId: "helperAbove" }],
    },
    {
      code: lines("const LIMIT = 3;", "", "function main() {", "  return LIMIT;", "}", "", "export { main };"),
      output: lines("function main() {", "  return LIMIT;", "}", "", "const LIMIT = 3;", "", "export { main };"),
      errors: [{ messageId: "helperAbove" }],
    },
    {
      code: lines(
        "import a from 'a';", "",
        "function main() {", "  return first() + second();", "}", "",
        "function second() {", "  return 2;", "}", "",
        "function first() {", "  return a;", "}", "",
        "export { main };",
      ),
      output: lines(
        "import a from 'a';", "",
        "function main() {", "  return first() + second();", "}", "",
        "function first() {", "  return a;", "}", "",
        "function second() {", "  return 2;", "}", "",
        "export { main };",
      ),
      errors: [{ messageId: "outOfOrder" }],
    },
    {
      code: lines(
        "function main() {", "  return first() + second();", "}", "",
        "function second() {", "  return 2;", "}", "",
        "function nested() {", "  return 1;", "}", "",
        "function first() {", "  return nested();", "}", "",
        "export { main };",
      ),
      output: lines(
        "function main() {", "  return first() + second();", "}", "",
        "function first() {", "  return nested();", "}", "",
        "function nested() {", "  return 1;", "}", "",
        "function second() {", "  return 2;", "}", "",
        "export { main };",
      ),
      errors: [{ messageId: "outOfOrder" }, { messageId: "outOfOrder" }],
    },
    {
      code: lines(
        "type Options = {", "  a: string;", "  b: string;", "  c: string;", "  d: string;", "  e: string;", "  f: string;", "  g: string;", "  h: string;", "  i: string;", "};", "",
        "function main(options: Options) {", "  return options;", "}", "",
        "export { main };",
      ),
      output: lines(
        "function main(options: Options) {", "  return options;", "}", "",
        "type Options = {", "  a: string;", "  b: string;", "  c: string;", "  d: string;", "  e: string;", "  f: string;", "  g: string;", "  h: string;", "  i: string;", "};", "",
        "export { main };",
      ),
      errors: [{ messageId: "typeAbove" }],
    },
    {
      code: lines(
        "type Other = { a: string };", "type Props = { name: string };", "",
        "function Hello({ name }: Props) {", "  return name + helper();", "}", "",
        "function helper(): Other {", "  return { a: '' };", "}", "",
        "export { Hello };",
      ),
      output: lines(
        "type Props = { name: string };", "",
        "function Hello({ name }: Props) {", "  return name + helper();", "}", "",
        "function helper(): Other {", "  return { a: '' };", "}", "",
        "type Other = { a: string };", "",
        "export { Hello };",
      ),
      errors: [{ messageId: "typeAbove" }],
    },
    {
      code: lines(
        "function main() {", "  return 1;", "}", "",
        "export { main };", "",
        "function other() {", "  return 2;", "}",
      ),
      output: lines(
        "function main() {", "  return 1;", "}", "",
        "function other() {", "  return 2;", "}", "",
        "export { main };",
      ),
      errors: [{ messageId: "exportNotAtBottom" }],
    },
    {
      code: lines("export function main() {", "  return helper();", "}", "", "function helper() {", "  return 1;", "}"),
      output: lines("function main() {", "  return helper();", "}", "", "function helper() {", "  return 1;", "}", "", "export { main };"),
      errors: [{ messageId: "inlineExport" }],
    },
    {
      code: lines("export default function Page() {", "  return 1;", "}"),
      output: lines("function Page() {", "  return 1;", "}", "", "export default Page;"),
      errors: [{ messageId: "inlineExport" }],
    },
    {
      code: lines(
        "export type Props = { a: string };", "",
        "export const main = (props: Props) => helper(props);", "",
        "function helper(props: Props) {", "  return props;", "}",
      ),
      output: lines(
        "type Props = { a: string };", "",
        "const main = (props: Props) => helper(props);", "",
        "function helper(props: Props) {", "  return props;", "}", "",
        "export type { Props };",
        "export { main };",
      ),
      errors: [{ messageId: "inlineExport" }, { messageId: "inlineExport" }],
    },
  ],
});

tester.run("stepdown: React order", stepdown, {
  valid: [
    lines(
      "type Props = { label: string };", "",
      "function Card({ label }: Props) {", "  return <Wrapper>{format(label)}</Wrapper>;", "}", "",
      "function format(label: string) {", "  return label;", "}", "",
      "const Wrapper = styled.div`", "  color: red;", "`;", "",
      "export { Card };",
    ),
    lines(
      "function Card() {", "  return <Wrapper />;", "}", "",
      "const Base = styled.div`", "  color: red;", "`;", "",
      "const Wrapper = styled(Base)`", "  color: blue;", "`;", "",
      "export { Card };",
    ),
  ],
  invalid: [
    {
      code: lines(
        "function Card() {", "  return <Wrapper>{format()}</Wrapper>;", "}", "",
        "const Wrapper = styled.div`", "  color: red;", "`;", "",
        "function format() {", "  return 1;", "}", "",
        "export { Card };",
      ),
      output: lines(
        "function Card() {", "  return <Wrapper>{format()}</Wrapper>;", "}", "",
        "function format() {", "  return 1;", "}", "",
        "const Wrapper = styled.div`", "  color: red;", "`;", "",
        "export { Card };",
      ),
      errors: [{ messageId: "outOfOrder" }],
    },
  ],
});

tester.run("stepdown: load-time values", stepdown, {
  valid: [
    lines("const DEFAULTS = { a: 1 };", "", "const result = build(DEFAULTS);", "", "function build(value) {", "  return value;", "}", "", "export { result };"),
    lines(
      "function main() {", "  return a() + b();", "}", "",
      "function a() {", "  return A;", "}", "",
      "const A = 1;", "",
      "function b() {", "  return B;", "}", "",
      "const B = A + 1;", "",
      "export { main };",
    ),
  ],
  invalid: [
    {
      code: lines(
        "function main() {", "  return a() + b();", "}", "",
        "const A = 1;", "",
        "const B = A + 1;", "",
        "function a() {", "  return A;", "}", "",
        "function b() {", "  return B;", "}", "",
        "export { main };",
      ),
      output: lines(
        "function main() {", "  return a() + b();", "}", "",
        "function a() {", "  return A;", "}", "",
        "const A = 1;", "",
        "function b() {", "  return B;", "}", "",
        "const B = A + 1;", "",
        "export { main };",
      ),
      errors: [{ messageId: "outOfOrder" }],
    },
    {
      code: lines("const base = 2;", "const doubled = base * 2;", "", "function run() {", "  return doubled;", "}", "", "export { run };"),
      output: lines("function run() {", "  return doubled;", "}", "", "const base = 2;", "", "const doubled = base * 2;", "", "export { run };"),
      errors: [{ messageId: "helperAbove" }, { messageId: "helperAbove" }],
    },
  ],
});

tester.run("stepdown: test files", stepdown, {
  valid: [
    {
      ...testFile,
      code: lines(
        "import { vi } from 'vitest';", "import { thing } from './thing';", "",
        "vi.mock('./dep');", "",
        "describe('thing', () => {", "  it('works', () => {", "    expect(build()).toBe(thing);", "  });", "});", "",
        "function build() {", "  return FIXTURE;", "}", "",
        "const FIXTURE = 1;",
      ),
    },
    {
      ...testFile,
      code: lines(
        "import { vi } from 'vitest';", "",
        "const mocks = vi.hoisted(() => ({ a: 1 }));", "",
        "vi.mock('./dep', () => mocks);", "",
        "describe('thing', () => {", "  it('works', () => {});", "});",
      ),
    },
    {
      ...testFile,
      code: lines(
        "const CASES = [1, 2];", "",
        "describe('thing', () => {", "  it.each(CASES)('works %s', () => {});", "});",
      ),
    },
    {
      ...testFile,
      code: lines(
        "const FIXTURE = { a: 1 };", "",
        "describe('thing', () => {", "  const copy = FIXTURE;", "  it('works', () => {", "    expect(copy).toBe(FIXTURE);", "  });", "});",
      ),
    },
  ],
  invalid: [
    {
      ...testFile,
      code: lines(
        "function build() {", "  return 1;", "}", "",
        "describe('thing', () => {", "  it('works', () => {", "    expect(build()).toBe(1);", "  });", "});",
      ),
      output: lines(
        "describe('thing', () => {", "  it('works', () => {", "    expect(build()).toBe(1);", "  });", "});", "",
        "function build() {", "  return 1;", "}",
      ),
      errors: [{ messageId: "helperAbove" }],
    },
    {
      ...testFile,
      code: lines(
        "import { vi } from 'vitest';", "",
        "const value = 1;", "",
        "vi.mock('./dep');", "",
        "describe('thing', () => {", "  it('works', () => {", "    expect(value).toBe(1);", "  });", "});",
      ),
      output: lines(
        "import { vi } from 'vitest';", "",
        "vi.mock('./dep');", "",
        "describe('thing', () => {", "  it('works', () => {", "    expect(value).toBe(1);", "  });", "});", "",
        "const value = 1;",
      ),
      errors: [{ messageId: "helperAbove" }, { messageId: "mockPlacement" }],
    },
    {
      ...testFile,
      code: lines(
        "vi.mock('./dep');", "",
        "import { vi } from 'vitest';", "",
        "describe('thing', () => {", "  it('works', () => {});", "});",
      ),
      output: lines(
        "import { vi } from 'vitest';", "",
        "vi.mock('./dep');", "",
        "describe('thing', () => {", "  it('works', () => {});", "});",
      ),
      errors: [{ messageId: "mockPlacement" }],
    },
  ],
});

tester.run("stepdown: file-name subject", stepdown, {
  valid: [
    {
      filename: "src/my-thing.ts",
      code: lines(
        "function MyThing() {", "  return 1;", "}", "",
        "function helper() {}", "",
        "export { MyThing, helper };",
      ),
    },
    {
      filename: "src/service.ts",
      code: lines("function main() {", "  return helper();", "}", "", "function helper() {}", "", "export { main };"),
    },
    {
      filename: "src/Options.ts",
      code: lines("type Options = { label: string };", "", "function helper() {", "  return 1;", "}", "", "export type { Options };"),
    },
  ],
  invalid: [
    {
      filename: "src/order.ts",
      code: lines("export function helper() {}", "", "export function order() {}"),
      output: lines("function order() {}", "", "function helper() {}", "", "export { helper };", "export { order };"),
      errors: [{ messageId: "inlineExport" }, { messageId: "helperAbove" }, { messageId: "inlineExport" }],
    },
    {
      filename: "src/order.ts",
      code: lines(
        "function helper() {", "  return 1;", "}", "",
        "function order() {", "  return helper();", "}", "",
        "export { helper, order };",
      ),
      output: lines(
        "function order() {", "  return helper();", "}", "",
        "function helper() {", "  return 1;", "}", "",
        "export { helper, order };",
      ),
      errors: [{ messageId: "helperAbove" }],
    },
    {
      filename: "src/my-thing.ts",
      code: lines(
        "function helper() {}", "",
        "function MyThing() {", "  return helper();", "}", "",
        "export { helper, MyThing };",
      ),
      output: lines(
        "function MyThing() {", "  return helper();", "}", "",
        "function helper() {}", "",
        "export { helper, MyThing };",
      ),
      errors: [{ messageId: "helperAbove" }],
    },
    {
      filename: "src/Options.ts",
      code: lines(
        "function helper() {", "  return 1;", "}", "",
        "type Options = { label: string };", "",
        "export type { Options };",
      ),
      output: lines(
        "type Options = { label: string };", "",
        "function helper() {", "  return 1;", "}", "",
        "export type { Options };",
      ),
      errors: [{ messageId: "helperAbove" }],
    },
  ],
});

tester.run("stepdown: parameters are not exports", stepdown, {
  valid: [],
  invalid: [
    {
      code: lines("export function main(request: string) {", "  return request;", "}"),
      output: lines("function main(request: string) {", "  return request;", "}", "", "export { main };"),
      errors: [{ messageId: "inlineExport" }],
    },
  ],
});

for (const [name, code] of [
  [
    "inline callback",
    lines(
      "function helper() {", "  return LIMIT;", "}", "",
      "const LIMIT = 3;", "",
      "const order = [1, 2].map((value) => value * LIMIT);", "",
      "export { helper, order };",
    ),
  ],
  [
    "object method",
    lines(
      "function helper() {", "  return LIMIT;", "}", "",
      "const LIMIT = 3;", "",
      "const api = { run() { return LIMIT; } };", "",
      "const order = api.run();", "",
      "export { helper, order };",
    ),
  ],
  [
    "wrapped function",
    lines(
      "function helper() {", "  return LIMIT;", "}", "",
      "const LIMIT = 3;", "",
      "const wrap = (callback) => callback;", "",
      "const compute = wrap(() => LIMIT);", "",
      "const order = compute();", "",
      "export { helper, order };",
    ),
  ],
]) {
  test(`stepdown fixes keep the module loadable: ${name}`, async () => {
    assert.equal(loads(code), "ok");
    const { output } = await lint("src/order.mjs", code, { fix: true });
    assert.equal(loads(output ?? code), "ok");
  });
}

for (const [name, filePath, code] of [
  [
    "exported as default",
    "src/Order.ts",
    lines(
      "function helper() {", "  return 1;", "}", "",
      "function Order() {", "  return helper();", "}", "",
      "export { helper, Order as default };",
    ),
  ],
  [
    "type declared before the value of the same name",
    "src/order.ts",
    lines(
      "function helper() {", "  return 1;", "}", "",
      "type Order = ReturnType<typeof helper>;", "",
      "const Order = { parse: () => helper() };", "",
      "export { helper, Order };",
    ),
  ],
  [
    "inline type re-export is not a value",
    "src/options.ts",
    lines(
      "type Helper = { label: string };", "",
      "type Options = { helper: Helper };", "",
      "export type { Helper, Options };",
      "export { type Remote } from './remote';",
    ),
  ],
]) {
  test(`file-named export is the subject: ${name}`, async () => {
    assert.ok(ids(await lint(filePath, code)).includes("lint-standards/stepdown"), name);
  });
}



const F1_HEAD = "function helper() {\n  return LIMIT;\n}\n\nconst LIMIT = 3;\n\n";
const F1_TAIL = "\nexport { helper, order };\n";

for (const [name, code] of [
  ["inline callback calling a declared function", `${F1_HEAD}const order = [1, 2].map(() => helper());\n${F1_TAIL}`],
  ["object method calling a declared function", `${F1_HEAD}const api = { run() { return helper(); } };\n\nconst order = api.run();\n${F1_TAIL}`],
  ["wrapped function calling a declared function", `${F1_HEAD}const wrap = (callback) => callback;\n\nconst compute = wrap(() => helper());\n\nconst order = compute();\n${F1_TAIL}`],
  ["function declared inside a callback", `${F1_HEAD}const order = [1].map(() => {\n  function inner() {\n    return LIMIT;\n  }\n  return inner();\n});\n${F1_TAIL}`],
  ["function declared inside an immediately called function", `${F1_HEAD}const order = (() => {\n  function inner() {\n    return LIMIT;\n  }\n  return inner();\n})();\n${F1_TAIL}`],
  ["assignment to a method", `${F1_HEAD}const api = {};\napi.run = () => helper();\n\nconst order = api.run();\n${F1_TAIL}`],
  ["implicit toString", F1_HEAD + "const api = { toString() { return String(helper()); } };\n\nconst order = `${api}`;\n" + F1_TAIL],
  ["callback that assigns a module variable", "let limit;\n\nfunction helper() {\n  limit = 3;\n  return limit;\n}\n\nconst first = [1].map(() => helper());\n\nconst order = first.length;\n\nexport { helper, order };\n"],
  ["nested callback calling a declared function", `${F1_HEAD}const order = [[1]].map((row) => row.map(() => helper()));\n${F1_TAIL}`],
  ["object passed to a load-time function", `${F1_HEAD}function consume(value) {\n  return value.run();\n}\n\nconst order = consume({ run() { return helper(); } });\n${F1_TAIL}`],
  ["class method called at load", `${F1_HEAD}class Api {\n  run() {\n    return helper();\n  }\n}\n\nconst order = new Api().run();\n${F1_TAIL}`],
]) {
  test(`stepdown fix keeps the module loadable: ${name}`, async () => {
    assert.equal(loads(code), "ok");
    const { output } = await lint("src/order.mjs", code, { fix: true });
    assert.equal(loads(output ?? code), "ok");
  });
}

test("stepdown fix keeps load-time side effects in order", async () => {
  const code = "const list = [];\n\nfunction add() {\n  list.push(1);\n}\n\nconst first = add();\n\nconst order = list[0].toFixed();\n\nexport { add, first, order };\n";
  assert.equal(loads(code), "ok");
  const { output } = await lint("src/order.mjs", code, { fix: true });
  assert.equal(loads(output ?? code), "ok");
});

const LIMIT_IN_TEST = "import test from 'node:test';\n\nconst LIMIT = 3;\n\n";

for (const [name, code] of [
  ["inline callback", `${LIMIT_IN_TEST}const rows = [1].map((value) => value * LIMIT);\n\ntest("a", () => {});\n\nfor (const row of rows) test("b" + row, () => {});\n`],
  ["object method", `${LIMIT_IN_TEST}const api = { run() { return LIMIT; } };\n\ntest("a" + api.run(), () => {});\n`],
]) {
  test(`stepdown fix keeps a test file loadable: ${name}`, async () => {
    assert.equal(loads(code), "ok");
    const { output } = await lint("src/zz.test.mjs", code, { fix: true });
    assert.equal(loads(output ?? code), "ok");
  });
}

for (const [name, filePath, code] of [
  ["file-named arrow functions", "src/order.mjs", "const helper = () => 1;\n\nconst order = () => helper();\n\nexport { helper, order };\n"],
  ["constant above an arrow component", "src/card.tsx", "const LABEL = 'a';\n\nconst Card = () => LABEL;\n\nexport { Card };\n"],
  ["inline export of an arrow function", "src/other.mjs", "export const main = () => helper();\n\nconst helper = () => 1;\n"],
  ["inline export of an arrow component with a styled part", "src/card.tsx", "export const Card = () => <Wrapper>a</Wrapper>;\n\nconst Wrapper = styled.div``;\n"],
  ["unrelated arrow function that already sits above its constant", "src/order.mjs", "function helper() {\n  return 1;\n}\n\nfunction order() {\n  return helper();\n}\n\nexport { helper, order };\n\nconst tool = () => LIMIT;\n\nconst LIMIT = 3;\n"],
  ["arrow component using a later arrow helper", "src/card.tsx", "const Card = () => <Wrapper>{load()}</Wrapper>;\n\nconst Wrapper = styled.div``;\n\nconst load = () => LIMIT;\n\nconst LIMIT = 3;\n\nexport { Card };\n"],
]) {
  test(`a safe file is fixed: ${name}`, async () => {
    const result = await lint(filePath, code, { fix: true });
    assert.ok(result.output !== undefined);
    assert.ok(!ids(result).includes("lint-standards/stepdown"));
  });
}

const N4_TYPES = "type Helper = { label: string };\n\ntype Options = { helper: Helper };\n\n";

for (const [name, code] of [
  ["re-exported import", `import { helper } from "./helper";\n\n${N4_TYPES}export { helper };\nexport type { Helper, Options };\n`],
  ["namespace", `namespace Tools {\n  export const one = 1;\n}\n\n${N4_TYPES}export { Tools };\nexport type { Helper, Options };\n`],
  ["inline namespace", `export namespace Tools {\n  export const one = 1;\n}\n\n${N4_TYPES}export type { Helper, Options };\n`],
]) {
  test(`a matching type is not the subject when the file exports a value: ${name}`, async () => {
    assert.ok(!ids(await lint("src/options.ts", code)).includes("lint-standards/stepdown"));
  });
}

test("an anonymous default export is a value: the matching type does not become the subject", async () => {
  const code = `${N4_TYPES}export type { Helper, Options };\nexport default () => 1;\n`;
  const result = await lint("src/options.ts", code);
  const reported = result.messages.filter((message) => message.message.startsWith("Declare `Helper`"));
  assert.deepEqual(reported, []);
});

const HELPER_BEFORE_LIMIT = "function helper() {\n  return LIMIT;\n}\n\nconst LIMIT = 3;\n\n";
const HELPER_EXPORT = "\nexport { helper, order };\n";

for (const [name, code] of [
  ["closure returned by an immediately called function", `${HELPER_BEFORE_LIMIT}const run = (() => () => helper())();\n\nconst order = run();\n${HELPER_EXPORT}`],
  ["function value in a sequence expression", `${HELPER_BEFORE_LIMIT}const run = (0, () => helper());\n\nconst order = run();\n${HELPER_EXPORT}`],
  ["function assigned to a let later", `${HELPER_BEFORE_LIMIT}let run;\nrun = () => helper();\n\nconst order = run();\n${HELPER_EXPORT}`],
  ["tagged template", `${HELPER_BEFORE_LIMIT}const tag = (() => () => helper())();\n\nconst order = tag\`x\`;\n${HELPER_EXPORT}`],
  ["instance of an anonymous class", `${HELPER_BEFORE_LIMIT}const api = new (class {\n  run() {\n    return helper();\n  }\n})();\n\nconst order = api.run();\n${HELPER_EXPORT}`],
]) {
  test(`stepdown fix keeps the module loadable: ${name}`, async () => {
    assert.equal(loads(code), "ok");
    const { output } = await lint("src/order.mjs", code, { fix: true });
    assert.equal(loads(output ?? code), "ok");
  });
}

const TEST_LIMIT_HEAD = "import test from 'node:test';\n\nconst LIMIT = 3;\n\n";

for (const [name, code] of [
  ["closure returned by an immediately called function", `${TEST_LIMIT_HEAD}const label = (() => () => String(LIMIT))();\n\ntest('a' + label(), () => {});\n`],
  ["tagged template title", `${TEST_LIMIT_HEAD}const tag = (() => () => String(LIMIT))();\n\ntest(tag\`x\`, () => {});\n`],
  ["instance of an anonymous class", `${TEST_LIMIT_HEAD}const api = new (class {\n  run() {\n    return LIMIT;\n  }\n})();\n\ntest('a' + api.run(), () => {});\n`],
]) {
  test(`stepdown fix keeps a test file loadable: ${name}`, async () => {
    assert.equal(loads(code), "ok");
    const { output } = await lint("src/zz.test.mjs", code, { fix: true });
    assert.equal(loads(output ?? code), "ok");
  });
}

test("stepdown fix keeps a test file with top-level await passing", async () => {
  const code = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n\nconst limit = await new Promise((resolve) => setTimeout(() => resolve(3), 50));\n\ntest('reads the limit', () => {\n  assert.equal(limit, 3);\n});\n";
  assert.equal(loads(code), "ok");
  const { output } = await lint("src/zz.test.mjs", code, { fix: true });
  assert.equal(loads(output ?? code), "ok");
});

for (const [name, filePath, code] of [
  ["exported object whose method reads it", "src/rule.mjs", "const LIMIT = 3;\n\nconst rule = {\n  create(context) {\n    return LIMIT + context;\n  },\n};\n\nexport { rule };\n"],
  ["component wrapped in a call", "src/card.mjs", "import { memo } from 'react';\n\nconst LABEL = 'a';\n\nconst Card = memo(() => LABEL);\n\nexport { Card };\n"],
  ["callback passed to setTimeout", "src/order.mjs", "const LIMIT = 3;\n\nfunction order() {\n  return LIMIT;\n}\n\nsetTimeout(() => order(), 0);\n\nexport { order };\n"],
]) {
  test(`a constant above the subject that is not read at load is reported: ${name}`, async () => {
    assert.ok(ids(await lint(filePath, code)).includes("lint-standards/stepdown"));
  });
}

for (const [name, code] of [
  ["an exported initializer passes a function to map", "const LIMIT = 3;\n\nexport const order = [1].map(helper);\n\nfunction helper() {\n  return LIMIT;\n}\n"],
  ["an exported initializer passes a function to a call", "const LIMIT = 3;\n\nexport const order = run(helper);\n\nfunction run(callback) {\n  return callback();\n}\n\nfunction helper() {\n  return LIMIT;\n}\n"],
  ["a default export passes a function to map", "const LIMIT = 3;\n\nfunction helper() {\n  return LIMIT;\n}\n\nexport default [1].map(helper);\n"],
  ["an exported initializer passes an inline function", "const LIMIT = 3;\n\nexport const order = [1].map(() => helper());\n\nfunction helper() {\n  return LIMIT;\n}\n"],
  ["a default export passes an inline function", "const LIMIT = 3;\n\nexport default run(() => helper());\n\nfunction run(callback) {\n  return callback();\n}\n\nfunction helper() {\n  return LIMIT;\n}\n"],
]) {
  test(`stepdown fix keeps the module loadable: ${name}`, async () => {
    assert.equal(loads(code), "ok");
    const { output } = await lint("src/order.mjs", code, { fix: true });
    assert.equal(loads(output ?? code), "ok");
  });
}

for (const [name, filePath, code] of [
  ["an exported class reads a constant above it", "src/store.mjs", "const LIMIT = 3;\n\nclass Store {\n  read() {\n    return LIMIT;\n  }\n}\n\nexport { Store };\n"],
  ["an exported class has helpers out of first-use order", "src/store.mjs", "class Store {\n  first() {\n    return first();\n  }\n\n  second() {\n    return LIMIT;\n  }\n}\n\nconst LIMIT = 3;\n\nfunction first() {\n  return 1;\n}\n\nexport { Store };\n"],
  ["an exported object has helpers out of first-use order", "src/rule.mjs", "const rule = {\n  create() {\n    return [first(), LIMIT];\n  },\n};\n\nconst LIMIT = 3;\n\nfunction first() {\n  return 1;\n}\n\nexport { rule };\n"],
  ["a function stored in an array has helpers out of order", "src/order.mjs", "function order() {\n  return [first(), LIMIT];\n}\n\nconst LIMIT = 3;\n\nfunction first() {\n  return 1;\n}\n\nconst STEPS = [order];\n\nexport { order, STEPS };\n"],
]) {
  test(`stepdown fixes a file whose functions only run after load: ${name}`, async () => {
    const { output, messages } = await lint(filePath, code, { fix: true });
    assert.deepEqual(messages.filter((message) => message.ruleId === "lint-standards/stepdown"), []);
    assert.equal(loads(output ?? code), "ok");
  });
}

test("stepdown accepts a constant between a custom element class and its define call", async () => {
  const code = "class Card {\n  constructor() {\n    this.limit = LIMIT;\n  }\n}\n\nconst LIMIT = 3;\n\ncustomElements.define('x-card', Card);\n\nexport { Card };\n";
  assert.deepEqual(ids(await lint("src/card.mjs", code)), []);
});

test("stepdown reports a constant below the define call that constructs the class", async () => {
  const code = "class Card {\n  constructor() {\n    this.limit = LIMIT;\n  }\n}\n\ncustomElements.define('x-card', Card);\n\nconst LIMIT = 3;\n\nexport { Card };\n";
  assert.ok(ids(await lint("src/card.mjs", code)).includes("lint-standards/stepdown"));
});

test("stepdown keeps a constant above the subject when a callback passed by name reads it at load", async () => {
  const code = "const LIMIT = 3;\n\nconst order = [1].map(helper);\n\nfunction helper() {\n  return LIMIT;\n}\n\nexport { order };\n";
  const result = await lint("src/order.mjs", code);
  assert.ok(!result.messages.some((message) => message.message.startsWith("Declare `LIMIT` below")), JSON.stringify(result.messages));
});

for (const [name, filePath, code] of [
  [
    "a let initialized to null",
    "src/run.mjs",
    "function unused() {}\n\nlet port = null;\n\nport = 1;\n\nconst shown = port.toFixed();\n\nconsole.log(shown, unused);\n",
  ],
  [
    "a write to a global",
    "src/run.mjs",
    "function unused() {}\n\nglobalThis.flag = 1;\n\nconst port = globalThis.flag.toFixed();\n\nconsole.log(port, unused);\n",
  ],
  [
    "a write inside an initializer",
    "src/order.mjs",
    "let count = null;\n\nconst first = (count = 1);\n\nconst order = count.toFixed();\n\nexport { count, first, order };\n",
  ],
]) {
  test(`stepdown fix keeps a write before its load-time read: ${name}`, async () => {
    assert.equal(loads(code), "ok");
    const { output } = await lint(filePath, code, { fix: true });
    assert.equal(loads(output ?? code), "ok");
  });
}

test("stepdown fix keeps a trailing comment with its declaration", async () => {
  const code =
    "const FIRST = 1; // about FIRST\nconst SECOND = 2; // about SECOND\n\nfunction main() { return SECOND + FIRST; }\nexport { main };\n";
  const { output } = await lint("src/main.mjs", code, {
    fix: true,
    after: [{ rules: { "lint-standards/no-comments": "off" } }],
  });
  assert.ok(output);
  const fixed = output.split("\n");
  assert.ok(fixed.includes("const FIRST = 1; // about FIRST"), output);
  assert.ok(fixed.includes("const SECOND = 2; // about SECOND"), output);
});

for (const [name, code, reason] of [
  [
    "a value that may be read at load",
    "const LIMIT = 3;\n\nfunction order() {\n  return later(() => LIMIT);\n}\n\norder();\n\nexport { order };\n",
    "`order` may use `LIMIT` while the file loads, and the fix would declare `LIMIT` below it.",
  ],
  [
    "a write to a let",
    "function unused() {}\n\nlet port = null;\n\nport = 1;\n\nconst shown = port.toFixed();\n\nconsole.log(shown, unused);\n",
    "the fix would move `shown` above the statement on line 5, and one of them writes `port`, which the other uses.",
  ],
  [
    "a write to a global",
    "function unused() {}\n\nglobalThis.flag = 1;\n\nconst port = globalThis.flag.toFixed();\n\nconsole.log(port, unused);\n",
    "the fix would move `port` above the statement on line 3, and one of them writes `globalThis.flag`, which the other uses.",
  ],
]) {
  test(`a refused stepdown fix says why: ${name}`, async () => {
    const result = await lint("src/order.mjs", code, { fix: true });
    assert.equal(result.output, undefined);
    const messages = result.messages.filter((message) => message.ruleId === "lint-standards/stepdown");
    assert.notDeepEqual(messages, []);
    for (const { message } of messages) {
      assert.ok(message.endsWith(` Not fixed automatically: ${reason}`), message);
    }
  });
}

for (const [name, filename, code] of [
  ["a declaration file with an export assignment", "src/config.d.ts", "export = Config;\ninterface Config {\n  name: string;\n}\n"],
  ["a test file without a describe block", "src/order.test.ts", "export const port = 1;\n"],
]) {
  test(`stepdown says why it has no fix for ${name}`, async () => {
    const result = await lint(filename, code, { fix: true });
    const messages = result.messages.filter((message) => message.ruleId === "lint-standards/stepdown");
    assert.notDeepEqual(messages, []);
    for (const { message } of messages) {
      assert.ok(message.endsWith(" Not fixed automatically: the file has no main subject."), message);
    }
  });
}

test("a stepdown report that is fixed says nothing about refusing", async () => {
  const result = await lint("src/order.mjs", "const LIMIT = 3;\n\nfunction order() {\n  return LIMIT;\n}\n\nexport { order };\n");
  assert.deepEqual(
    result.messages.map((message) => message.message),
    ["Declare `LIMIT` below the main subject. A value goes above it only when it is needed at load time."],
  );
});
