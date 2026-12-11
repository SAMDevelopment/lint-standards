# Changelog

Each release says which new errors a consumer will see, what `eslint --fix` handles and which options are new.

## Unreleased

- New errors:
  - `.test.mts`, `.test.cts`, `.spec.mts` and `.spec.cts` files are now test files by default, so the test-file rules apply to them.
  - `testFiles` now also decides which files `stepdown` treats as tests. With a custom `testFiles`, `stepdown` reports can appear (mock placement, main subject) or disappear.
  - `createConfig`, `createStylelintConfig` and `createKnipConfig` throw on unknown options and wrong types.
  - The import and property bans moved to `lint-standards/no-restricted-imports` and `lint-standards/no-restricted-properties`. Rename any `eslint-disable` directive that names the old rules. A later block of yours that sets `no-restricted-imports` or `no-restricted-properties` no longer switches the bans off, so it can surface errors it was hiding. That includes `"no-restricted-imports": "off"` used to allow testing-library somewhere: add those files to `testUtilsFiles`, or set `lint-standards/no-restricted-imports` to `"off"` for them.
  - `knip`: your test files are now entry points, so code that only they use is no longer reported as unused.
  - `lint-standards/no-comments`: a JavaScript or TypeScript file header is a license header only when every line of it is a copyright, SPDX or license line. A header that merely mentions "license", or the full text of a license, is now reported.
- `--fix`: rewrites the same code as before. When `stepdown` does not reorder a file, for safety or because it has no main subject, its reports now say so and why.
- Newly allowed comments in JavaScript and TypeScript: `prettier-ignore`, `/// <reference ... />`, `v8 ignore`, `c8 ignore`, `istanbul ignore`, `@vite-ignore`, webpack magic comments and `@__PURE__`.
- New options: `inlineExportFiles` (`createConfig`), the `lint-standards-check` command, and `testFiles` (`createKnipConfig`). `testFiles` now also sets `stepdown`'s test mode. Every export has TypeScript types. `knip` is a caret range (`^6.48.0`).

## v1.5.0 (2026-12-06)

- New errors: none.
- `--fix`: `stepdown` no longer moves a read above the `let`, `var` or global write it depends on; it reports without fixing instead. Trailing comments stay on their declaration's line.
- New options: none.

## v1.4.0 (2026-12-06)

- New errors: none unless you opt in.
- `--fix`: nothing new. The new rules have no fix.
- New options: `createConfig({ unsafeAny })` turns on the five `@typescript-eslint/no-unsafe-*` rules for production TypeScript.

## v1.3.0 (2026-12-06)

- New errors: none from ESLint or stylelint. The new `knip` and `lint-standards-check-agents` commands report only once you run them.
- `--fix`: no change.
- New options: `createKnipConfig` (`@samdevelopment/lint-standards/knip`) and the `lint-standards-check-agents` command. `knip` is installed with the package.

## v1.2.0 (2026-12-04)

- New errors:
  - `lint-standards/prevent-abbreviations` and `id-length`.
  - `toLocaleDateString`, `toLocaleTimeString` and `toLocaleString` in test files.
  - Comments in YAML and TOML files, apart from the ones tools read.
  - `lint-standards/stepdown`: the export named after the file is now the main subject, so files that put another export first are reported.
- `--fix`: renames most abbreviations and reorders for the new main subject. `id-length` and the date ban have no fix. The `stepdown` fix is refused more often, when a value may be read while the module loads.
- New options: none.

## v1.1.0 (2026-11-24)

- New errors: `eqeqeq`. `== null` and `!= null` stay allowed.
- `--fix`: only where changing the operator cannot change the result, such as comparing two literals of one type. Fix the rest by hand.
- New options: none.

## v1.0.3 (2026-11-21)

- New errors: `no-restricted-properties` on `Deno.env` outside `configFiles`.
- `--fix`: no change.
- New options: none. `@vitest-environment` and `@jest-environment` comments are now allowed, as are `normal`, `italic` and `oblique` for `font-style`.

## v1.0.2 (2026-11-21)

- New errors: none. Version and README install tag only.
- `--fix`: no change.
- New options: none.

## v1.0.1 (2026-11-21)

- New errors: none. README rewritten for the public repository.
- `--fix`: no change.
- New options: none.

## v1.0.0 (2026-11-21)

- First release: type assertion and non-null bans, `n/no-process-env`, the testing-library import ban and two testing-library rules, `lint-standards/stepdown`, `lint-standards/no-comments` and the stylelint config.
- `--fix`: reorders for `stepdown` and adds missing `await` to `userEvent` calls.
- New options: `createConfig` (`configFiles`, `testUtilsFiles`, `testUtilsModule`, `testFiles`, `stepdown`) and `createStylelintConfig` (`allowedFontValues`, `allowedColorValues`, `tokenFunctions`).
