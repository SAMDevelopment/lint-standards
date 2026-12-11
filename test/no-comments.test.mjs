import { describe, it, test } from "node:test";
import assert from "node:assert/strict";
import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import * as yamlParser from "yaml-eslint-parser";
import * as tomlParser from "toml-eslint-parser";
import { noComments } from "../src/eslint/rules/no-comments.mjs";
import { ids, lint } from "./support/lint.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
});
const noComment = { messageId: "noComment" };
const SHA = "11bd71901bbe5b1630ceea73d27597364c9af683";
const yaml = (code, filename = "ci.yml") => ({ filename, languageOptions: { parser: yamlParser }, code });
const toml = (code, filename = "pyproject.toml") => ({ filename, languageOptions: { parser: tomlParser }, code });
const invalidYaml = (code, filename = "ci.yml") => ({ ...yaml(code, filename), errors: [noComment] });
const invalidToml = (code, filename = "pyproject.toml") => ({ ...toml(code, filename), errors: [noComment] });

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
    { code: "// a note\n// Copyright\n\nconst a = 1;\n// eslint-disable-next-line no-console\nconst b = 2; // why", errors: [noComment, noComment, noComment] },
    {
      code: "const a = <div>{/* note */}</div>;",
      languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
      errors: [noComment],
    },
    { code: "type T = {\n  // field note\n  a: string;\n};", errors: [noComment] },
  ],
});

tester.run("no-comments: tool directives", noComments, {
  valid: [
    "// prettier-ignore\nconst a = [1];",
    "/* prettier-ignore */\nconst a = [1];",
    '/// <reference types="vite/client" />\nconst a = 1;',
    "/// <reference path='./env.d.ts' />\n/// <reference lib=\"dom\" />\nconst a = 1;",
    '/// <reference types="node" resolution-mode="import" preserve="true" />\nconst a = 1;',
    "/// <reference no-default-lib=\"true\" />\nconst a = 1;",
    "/* v8 ignore next */\nconst a = 1;",
    "/* v8 ignore next 3 */\nconst a = 1;",
    "/* v8 ignore start */\nconst a = 1;\n/* v8 ignore stop */",
    "/* v8 ignore else -- @preserve */\nif (a) b();",
    "/* v8 ignore file */\nconst a = 1;",
    "/* istanbul ignore next */\nconst a = 1;",
    "/* istanbul ignore if */\nif (a) b();",
    "// istanbul ignore file\nconst a = 1;",
    "const a = import(/* @vite-ignore */ name);",
    'const a = import(/* webpackChunkName: "chart" */ "./chart");',
    "const a = /* @__PURE__ */ make();",
    "const a = /* #__PURE__ */ make();",
    "/* c8 ignore next */\nconst a = 1;",
    "/* c8 ignore start */\nconst a = 1;\n/* c8 ignore stop */",
    'const a = import(/* webpackChunkName: "chart", webpackPrefetch: true */ "./chart");',
    'const a = import(/* webpackMode: "lazy", webpackInclude: /\\.json$/, webpackExports: ["a", "b"] */ name);',
  ],
  invalid: [
    "// prettier-ignore because it is a table\nconst a = [1];",
    "// <reference types=\"node\" />\nconst a = 1;",
    '/* <reference types="node" /> */\nconst a = 1;',
    '/// <reference types="node" /> for the globals\nconst a = 1;',
    'const a = 1;\n/// <reference types="node" />',
    "/* v8 ignore this branch */\nconst a = 1;",
    "/* v8 ignore */\nconst a = 1;",
    "/* v8 ignore next -- cannot happen */\nconst a = 1;",
    "/* istanbul ignore next: flaky */\nconst a = 1;",
    "const a = import(name); // @vite-ignore",
    'const a = import("./chart"); // webpackChunkName: "chart"',
    "const a = import(/* webpackChunkName: chart */ name);",
    "const a = /* @__PURE__ because */ make();",
    "/* c8 ignore this branch */\nconst a = 1;",
    'const a = import(/* webpackChunkName: "chart", loads the chart */ "./chart");',
    'const a = import(/* webpackColour: "red" */ "./chart");',
    "// @ts-nocheck\nconst a = 1;",
  ].map((code) => ({ code, errors: [noComment] })),
});

tester.run("no-comments: license headers", noComments, {
  valid: [
    "// SPDX-FileCopyrightText: 2026 Someone\n// SPDX-License-Identifier: MIT\nconst a = 1;",
    "// Copyright 2026 Someone\n// @vitest-environment jsdom\nconst a = 1;",
    "/*\n * Copyright 2026 Someone\n */\n/// <reference types=\"node\" />\nconst a = 1;",
    "// Copyright 2024 Ada de Boer\nconst a = 1;",
    "// Copyright (c) 2024 the Foo authors. All rights reserved.\nconst a = 1;",
    "// Copyright © 2019-2024, 2026 acme\nconst a = 1;",
    "// Copyright 2024 Acme <dev@example.com>\nconst a = 1;",
    "// Copyright Acme <dev@example.com>\nconst a = 1;",
    "/*! @license MIT */\nconst a = 1;",
    "/*! @preserve Copyright 2024 Acme */\nconst a = 1;",
    "/**\n * @license\n * Copyright 2024 someone\n * SPDX-License-Identifier: MIT\n */\nconst a = 1;",
  ],
  invalid: [
    { code: "// TODO: check the license before shipping\nconst a = 1;", errors: [noComment] },
    { code: "// we copyright nothing here, but this explains the next line\nconst a = 1;", errors: [noComment] },
    { code: "// Copyright 2026 Someone\n// This module parses dates.\nconst a = 1;", errors: [noComment, noComment] },
    {
      code: "/*\n * Permission is hereby granted, free of charge, to any person obtaining a copy\n * of this software and associated documentation files, to deal in the Software.\n */\nconst a = 1;",
      errors: [noComment],
    },
  ],
});

tester.run("no-comments: YAML", noComments, {
  valid: [
    yaml("# yaml-language-server: $schema=https://json.schemastore.org/github-workflow.json\nname: CI\n", "ci.yaml"),
    yaml("# yaml-language-server: $schema=./schema.json\nname: CI\n"),
    yaml("# yaml-language-server: $schema=file:///opt/schema.json\nname: CI\n"),
    yaml("# $schema=https://json.schemastore.org/github-workflow.json\nname: CI\n", "ci.yaml"),
    yaml("# $schema=../schema.json\nname: CI\n"),
    yaml("# $schema: https://example.com/schema.json\nname: CI\n"),
    yaml("#:schema https://json.schemastore.org/github-workflow.json\nname: CI\n"),
    yaml("#:schema ./schema.json\nname: CI\n"),
    yaml("jobs:\n  build:\n    steps:\n      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2\n"),
    yaml("# prettier-ignore\nname: CI\n"),
    yaml("# yamllint disable rule:line-length\nname: CI\n"),
    yaml("name: CI # zizmor: ignore[artipacked]\n"),
    yaml("# renovate: datasource=node-version depName=node\nname: CI\n"),
    yaml("version: 1.0.0 # x-release-please-version\n"),
    yaml("# code: language=ansible\nname: CI\n"),
    yaml("# checkov:skip=CKV_YAML_1\nname: CI\n"),
    yaml("# gitleaks:allow\nname: CI\n"),
    yaml("# noqa\nname: CI\n"),
    yaml("# cspell:ignore foobar\nname: CI\n"),
    yaml("# trivy:ignore:AVD-AWS-0001\nname: CI\n"),
    yaml("# vim: set ts=2\nname: CI\n"),
    yaml("# vim: ts=2 sw=2 et\nname: CI\n"),
    yaml("# vim:ts=2:sw=2:et\nname: CI\n"),
    yaml("# vim: sw=2 ft=yaml\nname: CI\n"),
    yaml("# -*- mode: yaml -*-\nname: CI\n"),
    yaml(`steps:\n  - "uses": actions/checkout@${SHA} # v4\n`),
    yaml(`steps:\n  - uses : actions/checkout@${SHA} # v4\n`),
    yaml(`steps:\n  - uses: "actions/checkout@${SHA}" # v4\n`),
    yaml(`steps:\n  - uses: 'actions/checkout@${SHA}' # v4\n`),
    yaml(`steps:\n  - 'uses': actions/checkout@${SHA} # v4\n`),
    yaml(`steps:\n  - uses: pypa/gh-action-pypi-publish@${SHA} # release/v1\n`),
    yaml(`steps:\n  - uses: actions/checkout@${SHA} # tag=v4.2.2\n`),
    yaml(`steps:\n  - uses: actions/checkout@${SHA} # v4.2.2+build.1\n`),
    yaml(`steps:\n  - uses: actions/checkout@${SHA} # v4.2.2-rc.1+build.1\n`),
    yaml(`steps:\n  - uses: github/codeql-action@${SHA} # codeql-bundle-v2.1.0\n`),
    yaml("# SPDX-FileCopyrightText: 2026 Acme\n# SPDX-License-Identifier: MIT\nname: CI\n"),
    yaml("# This file is licensed under the MIT license.\nname: CI\n"),
    yaml("# The MIT License (MIT)\nname: CI\n"),
    yaml("# BSD 3-Clause License\nname: CI\n"),
    yaml("# Licensed to the Apache Software Foundation\nname: CI\n"),
  ],
  invalid: [
    invalidYaml("# note\nname: CI\n", "ci.yaml"),
    invalidYaml("name: CI # v4.2.2\n", "ci.yaml"),
    invalidYaml("# yaml-language-server without a directive\nname: CI\n", "ci.yaml"),
    invalidYaml("# vim: I prefer this value because it is fast\nname: CI\n"),
    invalidYaml("# yaml-language-server: we should fix this\nname: CI\n"),
    invalidYaml("# $schema = old value, remove later\nname: CI\n"),
    invalidYaml("# -*- section heading -*-\nname: CI\n"),
    invalidYaml("# The license server port\nport: 1\n"),
    invalidYaml("steps:\n  - uses: actions/checkout@main # v4\n"),
    invalidYaml("steps:\n  - uses: actions/checkout@v4 # v4.2.2\n"),
    invalidYaml("steps:\n  - reuses: name@host # 1\n"),
    invalidYaml('steps:\n  - name: "uses: a@b" # 1\n'),
    invalidYaml("# vim: set the timeout higher later\nname: CI\n"),
    invalidYaml("# vim: syntax=is odd here, fix later\nname: CI\n"),
    invalidYaml("# -*- heading: fix this later -*-\nname: CI\n"),
    invalidYaml("# -*- mode: yaml -*- but also fix this\nname: CI\n"),
    invalidYaml("#:schema https://example.com/a.json because we should fix this\nname: CI\n"),
    invalidYaml("#:tombi is a nice tool\nname: CI\n"),
    invalidYaml("# zizmor: ignored because it is noisy\nname: CI\n"),
    invalidYaml("# noqa is a thing we should remove\nname: CI\n"),
    invalidYaml("# cspell: we do not like it\nname: CI\n"),
    invalidYaml("# yamllint disable is something we should remove\nname: CI\n"),
    invalidYaml("# Copyright notices are shown in the footer\nport: 1\n"),
    invalidYaml(`steps:\n  - re-uses: a/b@${SHA} # 1\n`),
    invalidYaml(`steps:\n  - x-uses: a/b@${SHA} # v1\n`),
    invalidYaml(`steps:\n  - my uses : a/b@${SHA} # v1\n`),
  ],
});

tester.run("no-comments: TOML", noComments, {
  valid: [
    toml("#:schema https://json.schemastore.org/pyproject.json\n[project]\nname = 'x'\n"),
    toml("#:schema ./schema.json\nname = 'x'\n"),
    toml("# toml-schema ./a.json\nname = 'x'\n"),
    toml("#:tombi schema.strict = false\nname = 'x'\n"),
    toml("# vim: ft=toml\nname = 'x'\n"),
  ],
  invalid: [
    invalidToml("# note\n[project]\nname = 'x'\n"),
    invalidToml("[project]\nname = 'x' # v1.2.3\n"),
    invalidToml("# :schema is nice\nname = 'x'\n"),
    invalidToml("# toml-schema hello there\nname = 'x'\n"),
  ],
});

for (const code of [
  "# vim: set ts=2 sw=2 et:\nname: CI\n",
  "# vim: ai\nname: CI\n",
  "# -*- yaml -*-\nname: CI\n",
  "# MIT License\nname: CI\n",
  "# Apache License, Version 2.0\nname: CI\n",
  "# Copyright Acme Inc.\n# All rights reserved.\nname: CI\n",
]) {
  test(`an editor line or license header stays allowed: ${JSON.stringify(code)}`, async () => {
    assert.deepEqual(ids(await lint("ci.yml", code)), []);
  });
}

for (const code of [
  "# zizmor: ignore this whole file please\nname: CI\n",
  "# renovate: datasource=docker is broken, fix later\nname: CI\n",
  "# noqa: this, is, prose\nname: CI\n",
  "# -*- mode: fix this later -*-\nname: CI\n",
  "# Licensed under protest, fix later\nname: CI\n",
]) {
  test(`prose shaped like a directive is reported: ${JSON.stringify(code)}`, async () => {
    assert.deepEqual(ids(await lint("ci.yml", code)), ["lint-standards/no-comments"]);
  });
}

for (const [filePath, code] of [
  ["ci.yml", "# Copyright (c) 2024 Acme\nname: CI\n"],
  ["ci.yml", "# Copyright 2024 Acme\nname: CI\n"],
  ["ci.yml", "# Copyright © 2024 Acme Inc.\nname: CI\n"],
  ["a.toml", "# Copyright 2024 Acme\nname = 1\n"],
]) {
  test(`a capitalised copyright line stays allowed: ${filePath} ${JSON.stringify(code)}`, async () => {
    assert.deepEqual(ids(await lint(filePath, code)), []);
  });
}

for (const code of [
  "# MIT License\n# TODO fix this hack later\nname: CI\n",
  "# fix this later\n# All rights reserved.\nname: CI\n",
  "# MIT License is what we use, fix later\nname: CI\n",
]) {
  test(`prose inside a license comment group is reported: ${JSON.stringify(code)}`, async () => {
    assert.ok(ids(await lint("ci.yml", code)).includes("lint-standards/no-comments"));
  });
}
