# `lint-standards/no-comments`

Bans every comment. Allowed: `eslint-disable`, `eslint-disable-line`, `eslint-disable-next-line`, `eslint-enable`, `@ts-expect-error`, `@ts-ignore` comments, test environment pragmas (`// @vitest-environment jsdom`, `@jest-environment`), tool directives (below), and a license header at the very top of the file. Every line of the header must be a copyright line, an SPDX line, "All rights reserved", an `@license` or `@preserve` line, or a line naming a recognised license such as MIT, Apache, BSD or GNU; the full text of a license is not recognised. A copyright line with a year may continue with any text; without a year it names a capitalised holder, optionally with an `<email>`. Directives next to the header do not spoil it. There is no JSDoc exemption. Text after an eslint directive (`-- reason`) is not policed; prose that merely starts like another directive is a comment.

In JavaScript and TypeScript these tool directives are allowed, in the form the tool reads and with nothing added:

| Directive | Form |
| --- | --- |
| Prettier | `// prettier-ignore` or `/* prettier-ignore */` |
| TypeScript | `/// <reference types="..." />` (also `path`, `lib`, `no-default-lib`), above the code |
| V8 and c8 coverage | `/* v8 ignore next */` or `/* c8 ignore next */`, `next 3`, `if`, `else`, `start`, `stop`, `file`, optionally ending `-- @preserve` |
| Istanbul | `/* istanbul ignore next */`, `if`, `else`, `file`, optionally ending `-- @preserve` |
| Vite | `/* @vite-ignore */` |
| webpack | `/* webpackChunkName: "name" */`, and magic comments combined with commas (`webpackPrefetch`, `webpackPreload`, `webpackFetchPriority`, `webpackMode`, `webpackInclude`, `webpackExclude`, `webpackExports`, `webpackIgnore`) |
| Bundlers | `/* @__PURE__ */` or `/* #__PURE__ */` |

`@ts-nocheck` is reported.

YAML and TOML files are checked too. They also allow comments that tools read, in their real directive form. Editor schema lines: `# yaml-language-server: $schema=<path-or-url>`, `#:schema <path-or-url>`, `# $schema=<path-or-url>`, `# toml-schema <path-or-url>`. Editor modelines: `# vim: key=value ...`, `# vim: set key=value ...`, colon-separated `# vim:key=value:key=value`, and `# -*- mode: yaml -*-` with known Emacs variables. Tool directives: `# prettier-ignore`, `# yamllint disable rule:...` / `enable rule:...`, `# zizmor: ignore[...]`, `# renovate: datasource=...`, `# x-release-please-version`, `# code: language=...`, `#:tombi key = value`, `# checkov:skip=...`, `# gitleaks:allow`, `# noqa` / `# noqa: E501`, `# cspell:ignore ...` and the other cspell directives, `# trivy:ignore:...`. A version label is allowed only beside a pinned GitHub Action, where the action ref is a commit SHA or a `sha256:` digest (`- uses: actions/checkout@<sha> # v4.2.2`, also `# release/v1`, `# tag=v4.2.2`, pre-release and build suffixes such as `# v4.2.2-rc.1+build.1`, and `# codeql-bundle-v2.1.0`). Every other comment in a YAML or TOML file is reported, and a license header there follows the same line rules. `.env` files and SQL are not checked.
