import tseslint from "typescript-eslint";
import nodePlugin from "eslint-plugin-n";
import testingLibrary from "eslint-plugin-testing-library";
import unicornPlugin from "eslint-plugin-unicorn";
import * as yamlParser from "yaml-eslint-parser";
import * as tomlParser from "toml-eslint-parser";
import { plugin } from "./plugin.mjs";

function createConfig(options = {}) {
  const {
    configFiles = [],
    testUtilsFiles: testUtilityFiles = [],
    testUtilsModule: testUtilityModule,
    testFiles = DEFAULT_TEST_FILES,
    stepdown = {},
  } = options;

  return [
    typescriptParser(),
    productionTypeAssertions(testFiles),
    environmentOnlyInConfig(configFiles),
    testingLibraryImportsOnlyInWrapper(testUtilityFiles),
    strictEquality(),
    namingRules(),
    ...testDateRestrictions(testFiles, configFiles),
    testingLibraryRules(testFiles, testUtilityModule),
    ownRules(stepdown),
    ...configFileComments(),
  ];
}

const DEFAULT_TEST_FILES = ["**/*.{test,spec}.{ts,tsx,js,jsx,mjs,cjs}"];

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

function environmentOnlyInConfig(configFiles) {
  return {
    name: "lint-standards/env-only-in-config",
    files: SOURCE_FILES,
    ignores: configFiles,
    plugins: { n: nodePlugin },
    rules: {
      "n/no-process-env": "error",
      "no-restricted-properties": ["error", ...ENVIRONMENT_RESTRICTIONS],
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
    rules: {
      "no-restricted-imports": [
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
    plugins: { unicorn: { rules: { "prevent-abbreviations": abbreviationsWithoutParameterProperties } } },
    rules: {
      "unicorn/prevent-abbreviations": [
        "error",
        {
          checkFilenames: false,
          checkProperties: false,
          replacements: { deps: { dependencies: true } },
          allowList: { ctx: true, i: true, props: true, ref: true },
        },
      ],
      "id-length": ["error", { min: 2, exceptions: ["i", "_", "x", "y", "T"], properties: "never" }],
    },
  };
}

const abbreviationsWithoutParameterProperties = {
  ...unicornPlugin.rules["prevent-abbreviations"],
  create(context) {
    const guarded = Object.create(context, {
      report: {
        value: (descriptor) => {
          if (descriptor.node?.parent?.type !== "TSParameterProperty") context.report(descriptor);
        },
        configurable: true,
        writable: true,
      },
    });
    return unicornPlugin.rules["prevent-abbreviations"].create(guarded);
  },
};

function testDateRestrictions(testFiles, configFiles) {
  return [
    {
      name: "lint-standards/test-dates",
      files: testFiles,
      rules: {
        "no-restricted-properties": ["error", ...DATE_RESTRICTIONS],
      },
    },
    {
      name: "lint-standards/test-environment",
      files: testFiles,
      ignores: configFiles,
      rules: {
        "no-restricted-properties": ["error", ...ENVIRONMENT_RESTRICTIONS, ...DATE_RESTRICTIONS],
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

function configFileComments() {
  return [
    {
      name: "lint-standards/no-comments-yaml",
      files: YAML_FILES,
      languageOptions: { parser: yamlParser },
      plugins: { "lint-standards": plugin },
      rules: { ...tseslint.configs.disableTypeChecked.rules, "lint-standards/no-comments": "error" },
    },
    {
      name: "lint-standards/no-comments-toml",
      files: TOML_FILES,
      languageOptions: { parser: tomlParser },
      plugins: { "lint-standards": plugin },
      rules: { ...tseslint.configs.disableTypeChecked.rules, "lint-standards/no-comments": "error" },
    },
  ];
}

const YAML_FILES = ["**/*.{yaml,yml}"];

const TOML_FILES = ["**/*.toml"];

export { createConfig };
