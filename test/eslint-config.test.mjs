import { test } from "node:test";
import assert from "node:assert/strict";
import tseslint from "typescript-eslint";
import unicornPlugin from "eslint-plugin-unicorn";
import { ids, lint } from "./support/lint.mjs";

test("type assertions are banned in production but allowed in tests", async () => {
  const production = "const first = value as string;\nconst second = value!;\nconst third = [1] as const;\n";
  assert.deepEqual(await rules("src/a.ts", production), [
    "@typescript-eslint/consistent-type-assertions",
    "@typescript-eslint/no-non-null-assertion",
  ]);
  assert.deepEqual(await rules("src/a.test.ts", production), []);
  assert.deepEqual(await rules("src/a.ts", "const third = [1] as const;\n"), []);
});

test("environment is read only in the configured config files", async () => {
  const code = "export const url = process.env.URL;\n";
  assert.deepEqual(await rules("src/a.ts", code), ["n/no-process-env"]);
  assert.deepEqual(await rules("src/config/server.ts", code), []);
  assert.deepEqual(await rules("vitest.config.ts", code), []);
  assert.deepEqual(await rules("src/a.test.ts", "process.env.URL = 'x';\n"), ["n/no-process-env"]);
});

test("Deno.env is read only in the configured config files", async () => {
  const code = "export const first = Deno.env.get('A');\nexport const second = Deno.env.toObject();\n";
  assert.deepEqual(await rules("src/a.ts", code), ["lint-standards/no-restricted-properties", "lint-standards/no-restricted-properties"]);
  assert.deepEqual(await rules("src/config/server.ts", code), []);
  assert.deepEqual(await rules("src/a.test.ts", "const value = Deno.env.get('A');\n"), ["lint-standards/no-restricted-properties"]);
  assert.deepEqual(await rules("src/a.test.ts", "const value = Deno.env.get('A');\n", {}), ["lint-standards/no-restricted-properties"]);
});

test("a config file that is also a test file may read Deno.env", async () => {
  const configFiles = { configFiles: ["test/env.test.ts"] };
  assert.deepEqual(await rules("test/env.test.ts", "const value = Deno.env.get('A');\n", configFiles), []);
});

test("a config file that is also a test file still bans computed dates", async () => {
  const configFiles = { configFiles: ["test/env.test.ts"] };
  assert.deepEqual(
    await rules("test/env.test.ts", "const value = new Date().toLocaleDateString();\n", configFiles),
    ["lint-standards/no-restricted-properties"],
  );
});

test("testing library is imported only through the wrapper", async () => {
  const code = "import { render } from '@testing-library/react';\nimport userEvent from '@testing-library/user-event';\nexport { render, userEvent };\n";
  assert.deepEqual(await rules("src/a.test.tsx", code), ["lint-standards/no-restricted-imports", "lint-standards/no-restricted-imports"]);
  assert.deepEqual(await rules("src/test/test-utils.tsx", code), []);
});

test("user-event interactions are awaited and preferred over fireEvent", async () => {
  const unawaited = "import { userEvent } from './test/test-utils';\nit('x', async () => {\n  const user = userEvent.setup();\n  user.click(button);\n});\n";
  assert.deepEqual(await rules("src/a.test.tsx", unawaited), ["testing-library/await-async-events"]);
  const fire = "import { fireEvent } from '@testing-library/react';\nit('x', () => {\n  fireEvent.click(button);\n});\n";
  assert.ok((await rules("src/a.test.tsx", fire)).includes("testing-library/prefer-user-event"));
});

test("equality uses strict comparison except for null checks", async () => {
  const loose = "const first = left == right;\nconst second = left != right;\n";
  assert.deepEqual(await rules("src/a.ts", loose), ["eqeqeq", "eqeqeq"]);
  assert.deepEqual(await rules("src/a.test.ts", loose), ["eqeqeq", "eqeqeq"]);
  assert.deepEqual(await rules("src/a.js", loose), ["eqeqeq", "eqeqeq"]);
  const looseUndefined = "const first = left == undefined;\n";
  assert.deepEqual(await rules("src/a.ts", looseUndefined), ["eqeqeq"]);
  const strict = "const first = left == null;\nconst second = left != null;\nconst third = left === right;\nconst fourth = left !== right;\n";
  assert.deepEqual(await rules("src/a.ts", strict), []);
});

test("abbreviations are written out in full", async () => {
  assert.deepEqual(await allRules("src/a.ts", "const req = 1;\n"), ["lint-standards/prevent-abbreviations"]);
});

test("the abbreviation allow list keeps ctx, Ctx, deps, Deps, i, props and ref", async () => {
  for (const name of ["ctx", "Ctx", "deps", "Deps", "i", "props", "ref"]) {
    assert.deepEqual(await allRules("src/a.ts", `const ${name} = 1;\n`), [], name);
  }
});

test("abbreviation checks skip object property names", async () => {
  assert.deepEqual(await allRules("src/a.ts", "const value = { deps: 2 };\nconst key = value.deps;\n"), []);
});

test("abbreviation checks skip file names", async () => {
  assert.deepEqual(await allRules("src/deps.ts", "const value = 1;\n"), []);
});

test("an identifier shorter than two characters is reported", async () => {
  assert.deepEqual(await allRules("src/a.ts", "const a = 1;\n"), ["id-length"]);
});

test("an identifier with two or more characters is allowed", async () => {
  assert.deepEqual(await allRules("src/a.ts", "const value = 1;\n"), []);
});

test("the short-name allow list is permitted", async () => {
  for (const name of ["i", "_", "x", "y", "T"]) {
    assert.deepEqual(await allRules("src/a.ts", `const ${name} = 1;\n`), [], name);
  }
});

test("object property names are exempt from id-length", async () => {
  assert.deepEqual(await allRules("src/a.ts", "const value = { a: 1 };\nconst key = value.a;\n"), []);
});

test("test files compute no date text", async () => {
  const code =
    "const first = new Date().toLocaleDateString();\nconst second = new Date().toLocaleTimeString();\nconst third = new Date().toLocaleString();\n";
  assert.deepEqual(await rules("src/a.test.ts", code), [
    "lint-standards/no-restricted-properties",
    "lint-standards/no-restricted-properties",
    "lint-standards/no-restricted-properties",
  ]);
  assert.deepEqual(await rules("src/a.ts", code), []);
  assert.deepEqual(await rules("src/a.test.ts", code, {}), [
    "lint-standards/no-restricted-properties",
    "lint-standards/no-restricted-properties",
    "lint-standards/no-restricted-properties",
  ]);
});

test("typed linting does not crash on YAML and TOML files", async () => {
  const before = [
    ...tseslint.configs.recommendedTypeChecked,
    { languageOptions: { parserOptions: { projectService: true } } },
  ];
  for (const [filePath, code] of [
    ["mise.toml", "[tools]\nnode = '22'\n"],
    ["ci.yml", "name: CI\n"],
  ]) {
    assert.deepEqual(await rules(filePath, code, options, before), [], filePath);
  }
});

test("an unscoped rule that needs parser services does not crash on YAML and TOML files", async () => {
  const before = [
    ...tseslint.configs.recommendedTypeChecked,
    {
      languageOptions: { parserOptions: { projectService: true } },
      rules: { "@typescript-eslint/consistent-type-imports": "error" },
    },
  ];
  for (const [filePath, code] of [
    ["mise.toml", "[tools]\nnode = '22'\n"],
    ["ci.yml", "name: CI\n"],
  ]) {
    assert.deepEqual(await rules(filePath, code, options, before), [], filePath);
  }
});

test("a consumer may register eslint-plugin-unicorn itself", async () => {
  const after = [{ files: ["**/*.ts"], plugins: { unicorn: unicornPlugin }, rules: { "unicorn/no-null": "error" } }];
  assert.deepEqual(ids(await lint("src/zz.ts", "const value = null;\n", { after })), ["unicorn/no-null"]);
});

test("the abbreviation fix keeps a parameter property and its uses in step", async () => {
  const code =
    "class Store {\n  constructor(private db: Database) {}\n\n  load() {\n    return this.db;\n  }\n}\n\nexport { Store };\n";
  const { output = code } = await lint("src/store.ts", code, { fix: true });
  assert.equal(/private (\w+)/.exec(output)[1], /this\.(\w+)/.exec(output)[1]);
});

test("the abbreviation fix keeps a parameter property with a default value and its uses in step", async () => {
  const code =
    "class Store {\n  constructor(private db: Database = open()) {}\n\n  load() {\n    return this.db;\n  }\n}\n\nexport { Store };\n";
  const { output = code } = await lint("src/store.ts", code, { fix: true });
  assert.equal(/private (\w+)/.exec(output)[1], /this\.(\w+)/.exec(output)[1]);
});

test("an enum member keeps the name its uses have", async () => {
  const code = "enum Mode {\n  Dev = 1,\n}\n\nconst value = Mode.Dev;\n\nexport { value };\n";
  const { output = code } = await lint("src/zz.ts", code, { fix: true });
  assert.equal(/(\w+) = 1/.exec(output)[1], /Mode\.(\w+)/.exec(output)[1]);
});

test("an ambient interface that augments a global type keeps its name", async () => {
  const code = "interface ImportMetaEnv {\n  readonly VITE_URL: string;\n}\n";
  const { output = code } = await lint("src/vite-env.d.ts", code, { fix: true });
  assert.ok(output.includes("interface ImportMetaEnv "));
});

test("the export named after the file is the main subject", async () => {
  const code = "function helper() {\n  return 1;\n}\n\nfunction order() {\n  return helper();\n}\n\nexport { helper, order };\n";
  assert.deepEqual(await allRules("src/order.ts", code), ["lint-standards/stepdown"]);
});

test("comments are banned in YAML and TOML files except for tool directives", async () => {
  assert.deepEqual(await allRules("ci.yaml", "# note\nname: CI\n"), ["lint-standards/no-comments"]);
  assert.deepEqual(
    await allRules("ci.yaml", "# yaml-language-server: $schema=https://json.schemastore.org/github-workflow.json\nname: CI\n"),
    [],
  );
  const action =
    "jobs:\n  build:\n    steps:\n      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2\n";
  assert.deepEqual(await allRules("ci.yaml", action), []);
  assert.deepEqual(await allRules("ci.yaml", "name: CI # v4.2.2\n"), ["lint-standards/no-comments"]);
  assert.deepEqual(await allRules("pyproject.toml", "# note\n[project]\nname = 'x'\n"), ["lint-standards/no-comments"]);
  assert.deepEqual(
    await allRules("pyproject.toml", "#:schema https://json.schemastore.org/pyproject.json\n[project]\nname = 'x'\n"),
    [],
  );
});

test("Props and Ref are allowed as a whole name and inside a longer name", async () => {
  for (const name of [
    "Props",
    "Ref",
    "ButtonProps",
    "InputProps",
    "inputRef",
    "buttonRef",
    "button_Props",
    "button_Ref",
  ]) {
    assert.deepEqual(await allRules("src/a.ts", `type ${name} = 1;\n`), [], name);
  }
});

test("the API-spelled short forms are allowed", async () => {
  for (const name of [
    "Params",
    "Env",
    "Args",
    "Dir",
    "Src",
    "Utils",
    "Fn",
    "Dev",
    "params",
    "env",
    "args",
    "dir",
    "ext",
    "src",
    "utils",
    "fn",
    "dev",
    "generateStaticParams",
    "buildEnvFiles",
    "parseArgs",
    "imageDir",
    "imageSrc",
    "testUtilsFiles",
    "viFn",
    "startNextDevServer",
  ]) {
    assert.deepEqual(await allRules("src/a.ts", `type ${name} = 1;\n`), [], name);
  }
});

test("another abbreviation in a name with an allowed form is reported and the fix keeps it", async () => {
  for (const [name, replacement] of [
    ["prevRef", "previousRef"],
    ["prevProps", "previousProps"],
    ["prevParams", "previousParams"],
    ["prevEnv", "previousEnv"],
    ["prevDeps", "previousDeps"],
    ["reqCtx", "requestCtx"],
    ["tempDir", "temporaryDir"],
  ]) {
    const code = `const ${name} = 1;\n`;
    const report = await lint("src/a.ts", code);
    assert.deepEqual(ids(report).filter((ruleId) => ruleId === "lint-standards/prevent-abbreviations").length, 1, name);
    const result = await lint("src/a.ts", code, { fix: true });
    assert.ok(result.output.includes(`const ${replacement} = 1;`), result.output);
  }
});

test("Ctx and deps are allowed as whole names and inside longer names", async () => {
  for (const name of ["Ctx", "deps", "Deps", "AuthCtx", "authCtx", "userDeps", "button_Ctx", "button_deps"]) {
    assert.deepEqual(await allRules("src/a.ts", `const ${name} = 1;\n`), [], name);
  }
});

test("the plural Refs stays reported", async () => {
  assert.ok((await allRules("src/a.ts", "const inputRefs = 1;\n")).includes("lint-standards/prevent-abbreviations"));
});

for (const [filePath, code, kept] of [
  ["src/vite-env.d.mts", "interface ImportMetaEnv {\n  readonly URL: string;\n}\n", "interface ImportMetaEnv "],
  ["src/vite-env.d.cts", "interface ImportMetaEnv {\n  readonly URL: string;\n}\n", "interface ImportMetaEnv "],
  ["src/zz.ts", "declare const db: number;\n\nconst value = db;\n\nexport { value };\n", "declare const db:"],
  ["src/zz.ts", "declare function getEnv(): string;\n\nconst value = getEnv();\n\nexport { value };\n", "declare function getEnv("],
  ["src/zz.ts", "declare class Env {}\n\nconst value = Env;\n\nexport { value };\n", "declare class Env "],
]) {
  test(`an ambient declaration keeps its name: ${filePath} ${kept}`, async () => {
    const { output = code } = await lint(filePath, code, { fix: true });
    assert.ok(output.includes(kept), output);
  });
}

for (const [name, replacement] of [
  ["fileExt", "fileExtension"],
  ["cssVar", "cssVariable"],
]) {
  test(`a capitalised short form no API spells is reported: ${name}`, async () => {
    const code = `const ${name} = 1;\n\nexport { ${name} };\n`;
    assert.deepEqual(ids(await lint("src/zz.ts", code)), ["lint-standards/prevent-abbreviations"]);
    const { output = code } = await lint("src/zz.ts", code, { fix: true });
    assert.ok(output.includes(replacement), output);
  });
}

test("mts and cts test files are test files by default", async () => {
  for (const filePath of ["src/a.test.mts", "src/a.spec.cts"]) {
    assert.deepEqual(await rules(filePath, "const first = value as string;\n"), [], filePath);
    assert.deepEqual(await messageIds(filePath, "describe('x', () => {});\n\nvi.mock('./y');\n"), ["mockPlacement"], filePath);
  }
});

test("stepdown takes its test mode from testFiles", async () => {
  const code = "describe('x', () => {});\n\nvi.mock('./y');\n";
  const custom = { testFiles: ["tests/**/*.ts"] };
  assert.deepEqual(await messageIds("tests/a.ts", code, custom), ["mockPlacement"]);
  assert.deepEqual(await messageIds("src/a.test.ts", code, custom), []);
});

test("a consumer override of stepdown keeps the test mode", async () => {
  const after = [{ files: ["**/*.ts"], rules: { "lint-standards/stepdown": ["error", { inlineExports: "allow" }] } }];
  const result = await lint("tests/a.ts", "describe('x', () => {});\n\nvi.mock('./y');\n", {
    configOptions: { testFiles: ["tests/**/*.ts"] },
    after,
  });
  assert.deepEqual(result.messages.map((message) => message.messageId), ["mockPlacement"]);
});

test("inlineExportFiles may export inline", async () => {
  const code = "export const dynamic = 'force-static';\n";
  const configOptions = { inlineExportFiles: ["app/**/route.ts"] };
  assert.deepEqual(await messageIds("app/a/route.ts", code, configOptions), []);
  assert.deepEqual(await messageIds("app/a/other.ts", code, configOptions), ["inlineExport"]);
  assert.deepEqual(await messageIds("app/a/route.ts", code, {}), ["inlineExport"]);
});

test("inlineExportFiles keeps the other stepdown options and the test mode", async () => {
  const configOptions = { inlineExportFiles: ["**/*.ts"], testFiles: ["tests/**/*.ts"], stepdown: { maxSubjectTypeLines: 1 } };
  assert.deepEqual(await messageIds("tests/a.ts", "describe('x', () => {});\n\nvi.mock('./y');\n", configOptions), ["mockPlacement"]);
  const code = "type Props = {\n  id: 1;\n};\n\nexport function load(props: Props) {\n  return props;\n}\n";
  assert.deepEqual(await messageIds("src/a.ts", code, configOptions), ["typeAbove"]);
});

test("a consumer restricting its own imports keeps the testing library ban", async () => {
  const after = [{ files: ["**/*.ts"], rules: { "no-restricted-imports": ["error", "lodash"] } }];
  const code = "import map from 'lodash';\nimport { render } from '@testing-library/react';\n\nexport { map, render };\n";
  assert.deepEqual(ids(await lint("src/zz.ts", code, { after })), [
    "no-restricted-imports",
    "lint-standards/no-restricted-imports",
  ]);
});

test("a consumer restricting its own properties keeps the environment and date bans", async () => {
  const after = [{ files: ["**/*.ts"], rules: { "no-restricted-properties": ["error", { object: "Math", property: "pow" }] } }];
  const code = "const first = Math.pow(1, 2);\nconst second = Deno.env.get('A');\nconst third = new Date().toLocaleString();\n";
  assert.deepEqual(ids(await lint("src/a.test.ts", code, { after })), [
    "no-restricted-properties",
    "lint-standards/no-restricted-properties",
    "lint-standards/no-restricted-properties",
  ]);
});

async function rules(filePath, code, configOptions = options, before = []) {
  return ids(await lint(filePath, code, { configOptions, before })).filter(
    (ruleId) => !ruleId.startsWith("lint-standards/") || ruleId.startsWith("lint-standards/no-restricted-"),
  );
}

const options = {
  configFiles: ["src/config/**", "**/vitest.config.ts"],
  testUtilsFiles: ["src/test/test-utils.tsx"],
  testUtilsModule: "test/test-utils",
};

async function allRules(filePath, code, configOptions = options) {
  return ids(await lint(filePath, code, { configOptions }));
}

async function messageIds(filePath, code, configOptions = options) {
  const result = await lint(filePath, code, { configOptions });
  return result.messages.map((message) => message.messageId);
}
