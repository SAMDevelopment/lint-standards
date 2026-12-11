# lint-standards

Shared ESLint, stylelint and knip configuration for TypeScript and React projects. It ships:

- an ESLint plugin ([rules](#rules)) and a flat config factory,
- a stylelint config,
- a knip config factory,
- commands that check the agent instruction files, the `lint` script and the pinned tag.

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

## Adopt or upgrade

1. Install or change the tag (above). On an upgrade, read the sections of [CHANGELOG.md](CHANGELOG.md) after your old tag.
2. Write `eslint.config.mjs` in one of the orders below. `createConfig()` comes after the configs it extends.
3. Set the `lint` script:

   ```json
   {
     "scripts": {
       "lint": "eslint . && lint-standards-check-agents && knip"
     }
   }
   ```

4. Run `npx eslint . --fix`, run your formatter, and fix what is left.
5. Run `npx lint-standards-check`.

A plain TypeScript repo, with `@eslint/js` installed:

```js
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import { createConfig } from "@samdevelopment/lint-standards";

export default [
  { ignores: ["dist/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ["**/*.{ts,tsx,mts,cts}"], languageOptions: { parserOptions: { projectService: true } } },
  ...createConfig({ configFiles: ["src/config.ts"] }),
];
```

A Next.js repo, with `eslint-config-next` (some of its plugins do not declare ESLint 10 support yet, so use ESLint 9):

```js
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { createConfig } from "@samdevelopment/lint-standards";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
  ...createConfig({
    configFiles: ["next.config.ts", "src/lib/server-config.ts"],
    inlineExportFiles: ["src/app/**/{page,layout,template,default,route,not-found,global-not-found,sitemap,robots,manifest,icon,apple-icon,opengraph-image,twitter-image}.{ts,tsx}"],
  }),
]);
```

Add `eslint-config-prettier/flat` last if you use Prettier.

### `lint-standards-check`

`npx lint-standards-check` runs the agent instruction checks below and also checks that:

- the `lint` script runs `eslint`, `lint-standards-check-agents` and `knip`, directly, through `npx`, `bunx`, `exec` or `dlx`, or through other scripts (`npm run`, `run-p`, `run-s`). `lint-standards-check` in place of the agents check passes with a warning, because every new release would then fail `lint`,
- the dependency is pinned to the latest `vX.Y.Z` tag. It lists the tags with `git ls-remote`, so it needs git and network access, and fails when it cannot read them.

It is meant for adopting and upgrading. In the `lint` script, a new release would turn every build red until the tag is bumped.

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
| `inlineExportFiles` | Globs of files that may keep `export` on a declaration, such as Next.js route files: `["src/app/**/{page,layout,template,default,route,not-found,global-not-found,sitemap,robots,manifest,icon,apple-icon,opengraph-image,twitter-image}.{ts,tsx}"]`. The other `stepdown` checks still apply. |
| `stepdown` | Options for the [`stepdown`](docs/rules/stepdown.md) rule. |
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
| [`lint-standards/no-restricted-properties`](docs/rules/no-restricted-properties.md) | this package (ESLint's `no-restricted-properties`) | `Deno.env` (`get`, `toObject`, ...) only in `configFiles`. Test files also ban `toLocaleDateString`, `toLocaleTimeString` and `toLocaleString`. |
| [`lint-standards/no-restricted-imports`](docs/rules/no-restricted-imports.md) | this package (ESLint's `no-restricted-imports`) | `@testing-library/react` and `@testing-library/user-event` only in `testUtilsFiles`. |
| `eqeqeq` (`always`, null ignored) | ESLint | `===` and `!==`, except `== null` / `!= null`. |
| [`lint-standards/prevent-abbreviations`](docs/rules/prevent-abbreviations.md) | this package (wraps eslint-plugin-unicorn) | Abbreviations are written in full, apart from an allow list of short forms. |
| `id-length` (`min: 2`) | ESLint | Names of variables, functions, classes and class members have at least two characters. `i`, `_`, `x`, `y` and `T` are allowed. Object property names are exempt. Type names and type parameters are not checked. |
| `testing-library/await-async-events` (`eventModule: userEvent`) | eslint-plugin-testing-library | userEvent interactions are awaited. |
| `testing-library/prefer-user-event` | eslint-plugin-testing-library | userEvent instead of fireEvent. |
| [`lint-standards/stepdown`](docs/rules/stepdown.md) | this package | Main subject first, helpers below it in first-use order, exports at the bottom. Auto-fixable. |
| [`lint-standards/no-comments`](docs/rules/no-comments.md) | this package | No comments. |
| `@typescript-eslint/no-unsafe-argument` | typescript-eslint | Opt-in with `unsafeAny`. No `any` passed where a typed value is expected. |
| `@typescript-eslint/no-unsafe-assignment` | typescript-eslint | Opt-in with `unsafeAny`. No `any` assigned to a typed value. |
| `@typescript-eslint/no-unsafe-call` | typescript-eslint | Opt-in with `unsafeAny`. No calling an `any` value. |
| `@typescript-eslint/no-unsafe-member-access` | typescript-eslint | Opt-in with `unsafeAny`. No reading a member of an `any` value. |
| `@typescript-eslint/no-unsafe-return` | typescript-eslint | Opt-in with `unsafeAny`. No returning an `any` value from a typed function. |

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
