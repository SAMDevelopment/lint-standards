import { describe, it } from "node:test";
import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import * as yamlParser from "yaml-eslint-parser";
import * as tomlParser from "toml-eslint-parser";
import { noComments } from "../src/eslint/rules/no-comments.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
});
const noComment = { messageId: "noComment" };

tester.run("no-comments", noComments, {
  valid: [
    "const a = 1;",
    "// eslint-disable-next-line no-console\nconsole.log(1);",
    "console.log(1); // eslint-disable-line no-console",
    "/* eslint-disable no-console */\nconsole.log(1);\n/* eslint-enable no-console */",
    "// eslint-disable-next-line no-console -- tooling description\nconsole.log(1);",
    "// @ts-expect-error\nconst a: number = 'x';",
    "// @ts-ignore\nconst a: number = 'x';",
    "/* @ts-expect-error */\nconst a: number = 'x';",
    "/*\n * Copyright (c) 2026 Someone\n */\nconst a = 1;",
    "// Copyright 2026 Someone\n// Licensed under the MIT license\nconst a = 1;",
    "#!/usr/bin/env node\n// SPDX-License-Identifier: MIT\nconst a = 1;",
    "// @vitest-environment jsdom\nconst a = 1;",
    "/* @vitest-environment happy-dom */\nconst a = 1;",
    "/** @jest-environment jsdom */\nconst a = 1;",
  ],
  invalid: [
    { code: "// @vitest-environmentish\nconst a = 1;", errors: [noComment] },
    { code: "/** @param x the x */\nconst a = 1;", errors: [noComment] },
    { code: "// hello\nconst a = 1;", errors: [noComment] },
    { code: "const a = 1; // trailing", errors: [noComment] },
    { code: "/* block */\nconst a = 1;", errors: [noComment] },
    { code: "/** Docs for a. */\nconst a = 1;", errors: [noComment] },
    { code: "/**\n * @param x the x\n */\nfunction f(x) {}", errors: [noComment] },
    { code: "// eslint-something-else\nconst a = 1;", errors: [noComment] },
    { code: "// not a directive: @ts-ignore\nconst a = 1;", errors: [noComment] },
    { code: "const a = 1;\n// Copyright 2026 Someone", errors: [noComment] },
    { code: "const a = 1;\n\n// Copyright 2026 Someone\nconst b = 2;", errors: [noComment] },
    { code: "// header\n\nconst a = 1;", errors: [noComment] },
    { code: "// a note\n// Copyright\n\nconst a = 1;\n// eslint-disable-next-line no-console\nconst b = 2; // why", errors: [noComment] },
    {
      code: "const a = <div>{/* note */}</div>;",
      languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
      errors: [noComment],
    },
    { code: "type T = {\n  // field note\n  a: string;\n};", errors: [noComment] },
  ],
});

tester.run("no-comments: YAML", noComments, {
  valid: [
    {
      filename: "ci.yaml",
      languageOptions: { parser: yamlParser },
      code: "# yaml-language-server: $schema=https://json.schemastore.org/github-workflow.json\nname: CI\n",
    },
    {
      filename: "ci.yaml",
      languageOptions: { parser: yamlParser },
      code: "# $schema=https://json.schemastore.org/github-workflow.json\nname: CI\n",
    },
    {
      filename: "ci.yaml",
      languageOptions: { parser: yamlParser },
      code: "jobs:\n  build:\n    steps:\n      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "# prettier-ignore\nname: CI\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "# yamllint disable rule:line-length\nname: CI\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "name: CI # zizmor: ignore[artipacked]\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "# renovate: datasource=node-version depName=node\nname: CI\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "# $schema: https://example.com/schema.json\nname: CI\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "version: 1.0.0 # x-release-please-version\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "# code: language=ansible\nname: CI\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "# checkov:skip=CKV_YAML_1\nname: CI\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "# gitleaks:allow\nname: CI\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "# noqa\nname: CI\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "# cspell:ignore foobar\nname: CI\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "# trivy:ignore:AVD-AWS-0001\nname: CI\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "#:schema https://json.schemastore.org/github-workflow.json\nname: CI\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "# vim: set ts=2\nname: CI\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "# -*- mode: yaml -*-\nname: CI\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: `steps:\n  - "uses": actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4\n`,
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "steps:\n  - uses : actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "steps:\n  - uses: pypa/gh-action-pypi-publish@11bd71901bbe5b1630ceea73d27597364c9af683 # release/v1\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "steps:\n  - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # tag=v4.2.2\n",
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "steps:\n  - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2+build.1\n",
    },
  ],
  invalid: [
    {
      filename: "ci.yaml",
      languageOptions: { parser: yamlParser },
      code: "# note\nname: CI\n",
      errors: [noComment],
    },
    {
      filename: "ci.yaml",
      languageOptions: { parser: yamlParser },
      code: "name: CI # v4.2.2\n",
      errors: [noComment],
    },
    {
      filename: "ci.yaml",
      languageOptions: { parser: yamlParser },
      code: "# yaml-language-server without a directive\nname: CI\n",
      errors: [noComment],
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "# vim: I prefer this value because it is fast\nname: CI\n",
      errors: [noComment],
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "# yaml-language-server: we should fix this\nname: CI\n",
      errors: [noComment],
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "# $schema = old value, remove later\nname: CI\n",
      errors: [noComment],
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "# -*- section heading -*-\nname: CI\n",
      errors: [noComment],
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "# The license server port\nport: 1\n",
      errors: [noComment],
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "steps:\n  - uses: actions/checkout@main # v4\n",
      errors: [noComment],
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "steps:\n  - uses: actions/checkout@v4 # v4.2.2\n",
      errors: [noComment],
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: "steps:\n  - reuses: name@host # 1\n",
      errors: [noComment],
    },
    {
      filename: "ci.yml",
      languageOptions: { parser: yamlParser },
      code: 'steps:\n  - name: "uses: a@b" # 1\n',
      errors: [noComment],
    },
  ],
});

tester.run("no-comments: TOML", noComments, {
  valid: [
    {
      filename: "pyproject.toml",
      languageOptions: { parser: tomlParser },
      code: "#:schema https://json.schemastore.org/pyproject.json\n[project]\nname = 'x'\n",
    },
    {
      filename: "pyproject.toml",
      languageOptions: { parser: tomlParser },
      code: "#:tombi schema.strict = false\nname = 'x'\n",
    },
    {
      filename: "pyproject.toml",
      languageOptions: { parser: tomlParser },
      code: "# vim: ft=toml\nname = 'x'\n",
    },
  ],
  invalid: [
    {
      filename: "pyproject.toml",
      languageOptions: { parser: tomlParser },
      code: "# note\n[project]\nname = 'x'\n",
      errors: [noComment],
    },
    {
      filename: "pyproject.toml",
      languageOptions: { parser: tomlParser },
      code: "[project]\nname = 'x' # v1.2.3\n",
      errors: [noComment],
    },
    {
      filename: "pyproject.toml",
      languageOptions: { parser: tomlParser },
      code: "# :schema is nice\nname = 'x'\n",
      errors: [noComment],
    },
    {
      filename: "pyproject.toml",
      languageOptions: { parser: tomlParser },
      code: "# toml-schema hello there\nname = 'x'\n",
      errors: [noComment],
    },
  ],
});
