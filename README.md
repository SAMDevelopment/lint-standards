# lint-standards

Shared ESLint, stylelint and knip configuration for TypeScript and React projects. It ships:

- an ESLint plugin (`stepdown`, `no-comments`, `prevent-abbreviations`) and a flat config factory,
- a stylelint config,
- a knip config factory,
- a command that checks `AGENTS.md`, its `CLAUDE.md` link and the files they point to.

There is no build step. Install it as a git dependency pinned to a tag.

## Install

```sh
npm i -D github:SAMDevelopment/lint-standards#v1.5.0
```

Requires ESLint 9 or 10 and TypeScript. Stylelint 16 or later is only needed for the stylelint config. typescript-eslint, eslint-plugin-n, eslint-plugin-testing-library, eslint-plugin-unicorn, yaml-eslint-parser, toml-eslint-parser and knip are installed with it. Pin a tag rather than a branch; upgrading means changing the tag. [CHANGELOG.md](CHANGELOG.md) says what each tag adds.

## Updates

Dependabot's `npm` ecosystem proposes tag bumps for this `github:` dependency, so no other tool is needed. Add `.github/dependabot.yml` with this package excluded from the cooldown:

```yaml
version: 2
updates:
  - package-ecosystem: npm
    directory: /
    schedule:
      interval: weekly
    cooldown:
      default-days: 3
      exclude:
        - "@samdevelopment/lint-standards"
```

The exclusion matters. Dependabot waits three days before proposing a new release by default, and for a git dependency it then picks the highest tag that is old enough, even when that tag is older than the one you pin. Without the exclusion it can propose a downgrade. The other packages keep the three-day wait.

## ESLint

```js
import { createConfig } from "@samdevelopment/lint-standards";

export default [
  ...createConfig({
    configFiles: ["src/lib/server-config.ts", "src/lib/public-config.ts", "vitest.config.ts"],
    testUtilsFiles: ["src/test/test-utils.tsx"],
    testUtilsModule: "@/test/test-utils",
  }),
];
```

Options (all optional):

| Option | Meaning |
| --- | --- |
| `configFiles` | Globs of the config modules that may read `process.env`. |
| `testUtilsFiles` | Globs of the test-utils wrapper, the only files that may import `@testing-library/react` and `@testing-library/user-event`. |
| `testUtilsModule` | Import path of the wrapper, so eslint-plugin-testing-library recognises its exports. |
| `testFiles` | Globs of test files. Default `**/*.{test,spec}.{ts,tsx,mts,cts,js,jsx,mjs,cjs}`. It decides everything that differs in tests, `stepdown`'s test mode included. |
| `inlineExportFiles` | Globs of files that may keep `export` on a declaration, such as Next.js route files: `["src/app/**/{page,layout,route}.{ts,tsx}"]`. The other `stepdown` checks still apply. |
| `stepdown` | Options for the `stepdown` rule (below). |
| `unsafeAny` | Turn on the five unchecked-`any` rules for production TypeScript. `true`, or `{ ignores: [...] }` to leave out files. Off by default. |

Unknown keys and wrong types throw, and the message lists the valid options. `createStylelintConfig` and `createKnipConfig` do the same, and each export ships TypeScript types.

The package has no per-file exemption lists; `configFiles` and `testUtilsFiles` name where env access and testing-library imports belong.

### Overriding rules

ESLint does not merge rule options: a later block that sets a rule replaces them all. The import and property bans therefore run under this package's names, `lint-standards/no-restricted-imports` and `lint-standards/no-restricted-properties`, so your own `no-restricted-imports` and `no-restricted-properties` add to them instead of replacing them. Setting a `lint-standards/` rule yourself, or any other rule in the table below such as `eqeqeq` or `id-length`, still replaces what `createConfig` set for the matched files.

The plugin is also the default export for use without the factory (`plugins: { "lint-standards": plugin }`).

Place `createConfig()` after the TypeScript configs it extends. With unscoped typed linting, for example `[...tseslint.configs.recommendedTypeChecked, { languageOptions: { parserOptions: { projectService: true } } }, ...createConfig()]`, the YAML and TOML blocks switch the type-checked rules off so `eslint .` does not crash on those files. Do not put `tseslint.configs.recommended` after `createConfig()`: it parses YAML and TOML as TypeScript.

### Rules

| Rule | Source | What it enforces |
| --- | --- | --- |
| `@typescript-eslint/consistent-type-assertions` (`assertionStyle: never`) | typescript-eslint | No `as` casts in production code. `as const` is allowed. Tests exempt. |
| `@typescript-eslint/no-non-null-assertion` | typescript-eslint | No non-null `!` in production code. Tests exempt. |
| `n/no-process-env` | eslint-plugin-n | `process.env` only in `configFiles`. Also catches assigning to the env in tests. |
| `lint-standards/no-restricted-properties` | this package (ESLint's `no-restricted-properties`) | `Deno.env` (`get`, `toObject`, ...) only in `configFiles`. Test files also ban `toLocaleDateString`, `toLocaleTimeString` and `toLocaleString`. |
| `lint-standards/no-restricted-imports` | this package (ESLint's `no-restricted-imports`) | `@testing-library/react` and `@testing-library/user-event` only in `testUtilsFiles`. |
| `eqeqeq` (`always`, null ignored) | ESLint | `===` and `!==`, except `== null` / `!= null`. |
| `lint-standards/prevent-abbreviations` | this package (wraps eslint-plugin-unicorn) | Abbreviations are written in full. `ctx`/`Ctx` and `deps`/`Deps` are allowed; these are the owner's choice, not an API spelling. `i`, `props` and `ref` are allowed, as are the API-spelled short forms below. An allowed form works as a whole name and as a camelCase, PascalCase or snake-case part of a longer name (`Params`, `params`, `buildEnvFiles`, `button_Props`); plurals and other variants the API does not spell are still reported. Another abbreviation in the same name is reported while its fix keeps the allowed part as written (`prevRef` becomes `previousRef`, `prevParams` becomes `previousParams`, `prevDeps` becomes `previousDeps`). Object property names, enum members, parameter properties, file names, and ambient or global declarations are not checked. |
| `id-length` (`min: 2`) | ESLint | Names of variables, functions, classes and class members have at least two characters. `i`, `_`, `x`, `y` and `T` are allowed. Object property names are exempt. Type names and type parameters are not checked. |
| `testing-library/await-async-events` (`eventModule: userEvent`) | eslint-plugin-testing-library | userEvent interactions are awaited. |
| `testing-library/prefer-user-event` | eslint-plugin-testing-library | userEvent instead of fireEvent. |
| `lint-standards/stepdown` | this package | Stepdown order, below. Auto-fixable. |
| `lint-standards/no-comments` | this package | No comments. |
| `@typescript-eslint/no-unsafe-argument` | typescript-eslint | Opt-in with `unsafeAny`. No `any` passed where a typed value is expected. |
| `@typescript-eslint/no-unsafe-assignment` | typescript-eslint | Opt-in with `unsafeAny`. No `any` assigned to a typed value. |
| `@typescript-eslint/no-unsafe-call` | typescript-eslint | Opt-in with `unsafeAny`. No calling an `any` value. |
| `@typescript-eslint/no-unsafe-member-access` | typescript-eslint | Opt-in with `unsafeAny`. No reading a member of an `any` value. |
| `@typescript-eslint/no-unsafe-return` | typescript-eslint | Opt-in with `unsafeAny`. No returning an `any` value from a typed function. |

#### Allowed short forms

These short forms stay as written because a framework or package API spells them that way. An identifier the API declares counts; a docs-only parameter name or callback convention does not.

| Form | Spelled by |
| --- | --- |
| `props`, `Props` | React `Component.props`, `ComponentProps`, `PropsWithChildren`, `PropsWithoutRef` |
| `ref`, `Ref` | React `Ref<T>`, `RefObject`, `forwardRef` |
| `params` | Next.js page `params`, `generateStaticParams`, `dynamicParams`; `URLSearchParams` |
| `env` | `process.env`, `import.meta.env`, `Deno.env`, CSS `env()` |
| `args` | Node `util.parseArgs({ args })` |
| `dir` | Node `fs.Dir`, `path.parse().dir`; Next.js `next({ dir })` |
| `src` | DOM `HTMLImageElement.src`, `HTMLScriptElement.src` |
| `utils` | Vitest `Assertion.utils`; this package's `testUtilsFiles` and `testUtilsModule` |
| `fn` | Vitest `vi.fn` |
| `dev` | Next.js `next({ dev })` |

`ctx`/`Ctx` and `deps`/`Deps` are allowed by the owner's choice rather than an API spelling. They follow the same whole-name and part rules. Only these casing variants are allow-listed; `dep` and `Ctxs` are not. Plurals (`Refs`, `dirs`, `vars`) and singulars the API does not spell (`Param`, `Arg`) stay reported, and so do `req`, `res`, `e` and `err`.

#### `lint-standards/stepdown`

- Main subject first. In a module the subject is the export whose name matches the file name (ignoring case and punctuation), whatever the export order. A matching type counts only when the file exports no values. Without a matching export the subject is the first thing exported (the first export statement). In a test file the subject is the first `describe`/`it`/`test`.
- Helpers (functions, values, types) follow in first-use order, each just below the code that uses it (depth first).
- A load-time value goes above its first use only where technically required, meaning it is used while the module loads (module-level code, or a `describe` body in a test). Otherwise it goes below, in first-use order. Functions called at load time pull the values they use above too.
- No big block above the subject, types included. At most one type, at most `maxSubjectTypeLines` lines (default 10), may sit above it, and only if the subject uses it (props or signature).
- Exports at the bottom: `export { a, b }`, `export default X`, `export type { T }`. Inline `export` on a declaration is reported and auto-converted. Anonymous default exports and `export namespace` are left alone. Next.js route segment config exports (`export const dynamic = ...`) may not accept the list form; list those files in `inlineExportFiles`.
- React order falls out of the above plus one extra: props type, component, helpers, styled components (`styled.x\`\``, `styled(X)\`\``), export.
- Test files: hoisted `vi.mock`/`vi.hoisted`/`jest.mock` go directly after the imports; helpers and fixtures go below the first `describe`.

Options: `testFilePattern` (regex string), `maxSubjectTypeLines`, `inlineExports` (`"forbid"` default, or `"allow"`). Under `createConfig`, `testFiles` picks the test files and `testFilePattern` is only needed to disagree with it; without the factory it defaults to `\.(test|spec)\.[cm]?[jt]sx?$`. An explicit `testFilePattern` wins over `testFiles`, while `inlineExportFiles` wins over `inlineExports` for the files it names.

The fix rewrites the whole file layout in one pass and is skipped when it cannot keep load-time dependencies valid. That includes writes to a `let` or `var` binding, or to a global value such as `globalThis.flag`: a read never moves above the write it depends on. Comments on their own line move with the declaration below them; a trailing comment stays on its declaration's line. For safety, a function counts as possibly running while the module loads unless the analysis can show it only runs later: exported functions, describe callbacks, and test callbacks in a file without top-level await are deferred, while anything not understood counts as running at load. A value used by such a function stays above it or the fix is refused. Reporting uses the narrower "definitely runs at load" set (direct calls, immediately called functions, `new`, getters and string conversions read at load), so a helper above the subject is still reported when only a callback that may never run reads it. Run it with a formatter afterwards.

#### `lint-standards/no-comments`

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

#### Test dates

Test files may not call `toLocaleDateString`, `toLocaleTimeString` or `toLocaleString`; expected values are written out. A literal date in an expectation needs a fixed time zone and locale in the test setup, otherwise it depends on the machine running the test.

### Unchecked `any` values

`unsafeAny` turns on the five rules that report `any` values arriving from libraries or parsed replies and used unchecked: `@typescript-eslint/no-unsafe-argument`, `no-unsafe-assignment`, `no-unsafe-call`, `no-unsafe-member-access` and `no-unsafe-return`.

They need type information. The factory does not enable them unless you pass `unsafeAny`, and they apply to production TypeScript only; test files are exempt like the type assertion rules. Turn on type-aware linting before the factory:

```js
export default [
  ...tseslint.configs.recommended,
  { languageOptions: { parserOptions: { projectService: true } } },
  ...createConfig({ unsafeAny: true }),
];
```

`tseslint.configs.recommendedTypeChecked` already turns these five rules on for every file. If you use it, `unsafeAny` still limits them to production code by switching them off in test files; it does not switch them off for `unsafeAny.ignores` files.

`{ ignores: [...] }` is for projects that give type information to only some files. Scope the typed config to those files, then name the files outside it:

```js
export default [
  ...tseslint.configs.recommended,
  { files: ["src/**/*.ts"], languageOptions: { parserOptions: { projectService: true } } },
  ...createConfig({ unsafeAny: { ignores: ["scripts/**"] } }),
];
```

With an unscoped `projectService`, a file outside `tsconfig.json` must be added to it, to `allowDefaultProject`, or to ESLint's global `ignores`; `unsafeAny.ignores` alone does not give it type information.

Type checking these rules costs memory. Measure it before turning them on with `tsc --noEmit --extendedDiagnostics` (the "Memory used" line), and find expensive types with `tsc --generateTrace <dir>`, optionally analysed with `npx @typescript/analyze-trace <dir>`. Fix expensive types first. In a trial, swapping one library for a newer version whose types were cheaper took a project from 2.5 GB to 0.8 GB. A machine with little memory can leave these rules to CI.

## knip

The factory builds a project's config from its own entry points and exceptions. `knip` is installed with this package, so a consuming project does not need to list it as a dependency.

```js
import { createKnipConfig } from "@samdevelopment/lint-standards/knip";

export default createKnipConfig({
  entry: ["src/index.ts"],
  ignore: ["src/generated/**"],
});
```

The factory adds these defaults, and your values extend them:

| Field | Default |
| --- | --- |
| `entry` | The test files, from `testFiles`: the same default globs as `createConfig`. Pass the same `testFiles` to both if you change it. |
| `ignoreBinaries` | `knip`, so a `knip` npm script is not reported as an unlisted binary. |
| `ignoreDependencies` | The packages installed with this one, so importing `typescript-eslint` without listing it is not reported. knip may show a configuration hint for this entry; it does not fail the run. List a package you import yourself in your own `package.json` anyway: knip stays quiet about it, and without hoisting (pnpm) the import fails at runtime. |

`ignore` and every other knip field pass through. A key that neither knip nor the factory knows throws, unless the installed knip's schema cannot be read, in which case unknown keys are accepted.

Name the file `knip.config.js` (knip does not load `.mjs` configs) and run it without adding a dependency:

```sh
npx knip
```

## Agent instruction files

```sh
npx lint-standards-check-agents
```

The command checks that:

- `AGENTS.md` and `CLAUDE.md` both exist.
- `CLAUDE.md` is a symbolic link to `AGENTS.md` (`ln -s AGENTS.md CLAUDE.md`).
- `AGENTS.md` does not import itself with `@AGENTS.md` or `@CLAUDE.md`.
- Markdown links, `@` imports and backtick mentions of `docs/….md` files in `AGENTS.md` and `docs/agents/` point to existing files.

`@` imports are checked only when they point at `.md` files, so `@docs/x.txt` is not checked. Git-ignored targets are skipped inside a Git repository; outside one, targets are checked as if they were not ignored. Folders, source file names and top-level files mentioned without a link are not checked. Only `.md` files under `docs/agents/` are scanned. The command exits non-zero with a message when a check fails.

## In your lint command

Wire both checks into the project's `lint` script so `npm run lint` runs them with the other checks:

```json
{
  "scripts": {
    "lint": "eslint . && lint-standards-check-agents && knip"
  }
}
```

Both commands come from this package's dependencies, so the project does not add `knip` or the agent command to its own `package.json`.

## stylelint

```js
import { createStylelintConfig } from "@samdevelopment/lint-standards/stylelint";

export default createStylelintConfig({
  allowedFontValues: ["inherit", "normal"],
  allowedColorValues: ["inherit", "transparent", "currentColor"],
  tokenFunctions: ["var"],
});
```

Or `{ "extends": ["@samdevelopment/lint-standards/stylelint"] }` for the defaults.

- `margin*`: only `auto` and `0`.
- `padding*`, `gap`, `row-gap`, `column-gap`: no raw `px`. Use tokens (CSS variables).
- `font*`: only token functions (`var(...)`) and the allowed keywords. `font-style` also accepts `normal`, `italic` and `oblique`.
- Colors: `*color` properties accept only token functions and the allowed keywords; hex, named colors and color functions (`rgb`, `hsl`, ...) are banned everywhere.

stylelint only sees plain CSS. For CSS-in-JS (Linaria, styled components) the consuming repo needs a custom syntax such as `postcss-styled-syntax` and must check that interpolated tokens still look like `var(--x)`.

## Limits

Some conventions (reuse, test design, and similar) cannot be checked mechanically and are not covered.

### Not implemented

- `userEvent.setup()` per test: `testing-library/prefer-user-event-setup` exists but only recognises the literal `@testing-library/user-event` import, so it never fires on a test-utils wrapper (which the import ban requires). Left out.
- Raw `rem`/`em` spacing is not banned (only `px`).
- "Small type describing the subject" is approximated: referenced by the subject and within a line limit.

## Development

```sh
npm install
npm test
```

Tests use `node:test`, ESLint's `RuleTester` and `stylelint.lint`. To release: move the `Unreleased` notes in `CHANGELOG.md` under the new version, set that version in `package.json` and in the install tag above, test, commit, then `git tag vX.Y.Z && git push --tags`.
