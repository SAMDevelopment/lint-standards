import tseslint from "typescript-eslint";
import nodePlugin from "eslint-plugin-n";
import testingLibrary from "eslint-plugin-testing-library";
import * as yamlParser from "yaml-eslint-parser";
import * as tomlParser from "toml-eslint-parser";
import {
  NON_EMPTY_STRING_LIST,
  POSITIVE_INTEGER,
  STRING,
  STRING_LIST,
  validateOptions,
} from "../options.mjs";
import { DEFAULT_TEST_FILES } from "../test-files.mjs";
import { plugin } from "./plugin.mjs";

function createConfig(options = {}) {
  validateOptions("createConfig", options, OPTIONS);
  const {
    configFiles = [],
    testUtilsFiles: testUtilityFiles = [],
    testUtilsModule: testUtilityModule,
    testFiles = DEFAULT_TEST_FILES,
    inlineExportFiles = [],
    stepdown = {},
    unsafeAny = false,
  } = options;

  return [
    typescriptParser(),
    productionTypeAssertions(testFiles),
    ...unsafeAnyRules(unsafeAny, testFiles),
    environmentOnlyInConfig(configFiles),
    testingLibraryImportsOnlyInWrapper(testUtilityFiles),
    strictEquality(),
    namingRules(),
    ...testDateRestrictions(testFiles, configFiles),
    testingLibraryRules(testFiles, testUtilityModule),
    ownRules(stepdown),
    ...stepdownTestMode(testFiles),
    ...inlineExportsAllowed(inlineExportFiles),
    ...configFileComments(),
  ];
}

const STEPDOWN_OPTIONS = {
  testFilePattern: STRING,
  maxSubjectTypeLines: POSITIVE_INTEGER,
  inlineExports: { expected: '"forbid" or "allow"', accepts: (value) => value === "forbid" || value === "allow" },
};

const OPTIONS = {
  configFiles: STRING_LIST,
  testUtilsFiles: STRING_LIST,
  testUtilsModule: STRING,
  testFiles: NON_EMPTY_STRING_LIST,
  inlineExportFiles: STRING_LIST,
  stepdown: { expected: "an object", accepts: () => false, fields: STEPDOWN_OPTIONS },
  unsafeAny: {
    expected: "a boolean or { ignores: [...] }",
    accepts: (value) => typeof value === "boolean",
    fields: { ignores: STRING_LIST },
  },
};

function typescriptParser() {
  return {
    name: "lint-standards/typescript-parser",
    files: TYPESCRIPT_FILES,
    languageOptions: { parser: tseslint.parser },
  };
}

const TYPESCRIPT_FILES = ["**/*.{ts,tsx,mts,cts}"];

function productionTypeAssertions(testFiles) {
  return {
    name: "lint-standards/type-assertions",
    files: TYPESCRIPT_FILES,
    ignores: testFiles,
    plugins: { "@typescript-eslint": tseslint.plugin },
    rules: {
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  };
}

function unsafeAnyRules(unsafeAny, testFiles) {
  if (!unsafeAny) return [];
  return [
    {
      name: "lint-standards/unsafe-any",
      files: TYPESCRIPT_FILES,
      ignores: [...testFiles, ...(unsafeAny.ignores ?? [])],
      plugins: { "@typescript-eslint": tseslint.plugin },
      rules: UNSAFE_ANY_ON,
    },
    {
      name: "lint-standards/unsafe-any-tests-off",
      files: testFiles,
      plugins: { "@typescript-eslint": tseslint.plugin },
      rules: UNSAFE_ANY_OFF,
    },
  ];
}

const UNSAFE_ANY_RULES = [
  "@typescript-eslint/no-unsafe-argument",
  "@typescript-eslint/no-unsafe-assignment",
  "@typescript-eslint/no-unsafe-call",
  "@typescript-eslint/no-unsafe-member-access",
  "@typescript-eslint/no-unsafe-return",
];

const UNSAFE_ANY_ON = Object.fromEntries(UNSAFE_ANY_RULES.map((ruleId) => [ruleId, "error"]));

const UNSAFE_ANY_OFF = Object.fromEntries(UNSAFE_ANY_RULES.map((ruleId) => [ruleId, "off"]));

function environmentOnlyInConfig(configFiles) {
  return {
    name: "lint-standards/env-only-in-config",
    files: SOURCE_FILES,
    ignores: configFiles,
    plugins: { n: nodePlugin, "lint-standards": plugin },
    rules: {
      "n/no-process-env": "error",
      "lint-standards/no-restricted-properties": ["error", ...ENVIRONMENT_RESTRICTIONS],
    },
  };
}

const SOURCE_FILES = ["**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"];

const ENVIRONMENT_RESTRICTIONS = [
  {
    object: "Deno",
    property: "env",
    message: "Read environment variables only in the config modules.",
  },
];

function testingLibraryImportsOnlyInWrapper(testUtilityFiles) {
  return {
    name: "lint-standards/testing-library-wrapper",
    files: SOURCE_FILES,
    ignores: testUtilityFiles,
    plugins: { "lint-standards": plugin },
    rules: {
      "lint-standards/no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@testing-library/react",
              message: "Import from the repo test-utils wrapper instead.",
            },
            {
              name: "@testing-library/user-event",
              message: "Import from the repo test-utils wrapper instead.",
            },
          ],
        },
      ],
    },
  };
}

function strictEquality() {
  return {
    name: "lint-standards/strict-equality",
    files: SOURCE_FILES,
    rules: {
      eqeqeq: ["error", "always", { null: "ignore" }],
    },
  };
}

function namingRules() {
  return {
    name: "lint-standards/naming",
    files: SOURCE_FILES,
    plugins: { "lint-standards": plugin },
    rules: {
      "lint-standards/prevent-abbreviations": ["error", ABBREVIATION_OPTIONS],
      "id-length": ["error", { min: 2, exceptions: ["i", "_", "x", "y", "T"], properties: "never" }],
    },
  };
}

const ABBREVIATION_OPTIONS = {
  checkFilenames: false,
  checkProperties: false,
  replacements: { deps: { dependencies: true } },
  allowList: {
    args: true,
    Args: true,
    ctx: true,
    Ctx: true,
    deps: true,
    Deps: true,
    dev: true,
    Dev: true,
    dir: true,
    Dir: true,
    env: true,
    Env: true,
    ext: true,
    fn: true,
    Fn: true,
    i: true,
    params: true,
    Params: true,
    props: true,
    Props: true,
    ref: true,
    Ref: true,
    src: true,
    Src: true,
    utils: true,
    Utils: true,
    var: true,
  },
};

function testDateRestrictions(testFiles, configFiles) {
  return [
    {
      name: "lint-standards/test-dates",
      files: testFiles,
      plugins: { "lint-standards": plugin },
      rules: {
        "lint-standards/no-restricted-properties": ["error", ...DATE_RESTRICTIONS],
      },
    },
    {
      name: "lint-standards/test-environment",
      files: testFiles,
      ignores: configFiles,
      plugins: { "lint-standards": plugin },
      rules: {
        "lint-standards/no-restricted-properties": ["error", ...ENVIRONMENT_RESTRICTIONS, ...DATE_RESTRICTIONS],
      },
    },
  ];
}

const DATE_RESTRICTIONS = ["toLocaleDateString", "toLocaleTimeString", "toLocaleString"].map((property) => ({
  property,
  message: "Write the expected date or value out instead of formatting it in the test.",
}));

function testingLibraryRules(testFiles, testUtilityModule) {
  return {
    name: "lint-standards/testing-library",
    files: testFiles,
    plugins: { "testing-library": testingLibrary },
    settings: testUtilityModule ? { "testing-library/utils-module": testUtilityModule } : {},
    rules: {
      "testing-library/await-async-events": ["error", { eventModule: "userEvent" }],
      "testing-library/prefer-user-event": "error",
    },
  };
}

function ownRules(stepdown) {
  return {
    name: "lint-standards/own-rules",
    files: SOURCE_FILES,
    plugins: { "lint-standards": plugin },
    rules: {
      "lint-standards/no-comments": "error",
      "lint-standards/stepdown": ["error", stepdown],
    },
  };
}

function stepdownTestMode(testFiles) {
  return [
    {
      name: "lint-standards/stepdown-modules",
      files: SOURCE_FILES,
      settings: { "lint-standards": { testFile: false } },
    },
    {
      name: "lint-standards/stepdown-tests",
      files: testFiles,
      settings: { "lint-standards": { testFile: true } },
    },
  ];
}

function inlineExportsAllowed(inlineExportFiles) {
  if (inlineExportFiles.length === 0) return [];
  return [
    {
      name: "lint-standards/stepdown-inline-exports",
      files: inlineExportFiles,
      settings: { "lint-standards": { inlineExports: "allow" } },
    },
  ];
}

function configFileComments() {
  return [
    {
      name: "lint-standards/no-comments-yaml",
      files: YAML_FILES,
      languageOptions: { parser: yamlParser },
      plugins: { "lint-standards": plugin },
      rules: { ...TYPE_CHECKED_OFF, "lint-standards/no-comments": "error" },
    },
    {
      name: "lint-standards/no-comments-toml",
      files: TOML_FILES,
      languageOptions: { parser: tomlParser },
      plugins: { "lint-standards": plugin },
      rules: { ...TYPE_CHECKED_OFF, "lint-standards/no-comments": "error" },
    },
  ];
}

const YAML_FILES = ["**/*.{yaml,yml}"];

const TYPE_CHECKED_OFF = Object.fromEntries(
  Object.keys(tseslint.plugin.rules).map((name) => [`@typescript-eslint/${name}`, "off"]),
);

const TOML_FILES = ["**/*.toml"];

export { createConfig, ABBREVIATION_OPTIONS };
