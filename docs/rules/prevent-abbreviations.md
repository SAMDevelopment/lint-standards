# `lint-standards/prevent-abbreviations`

Abbreviations are written in full. This rule wraps eslint-plugin-unicorn's `prevent-abbreviations`.

## Allowed short forms

These short forms stay as written. Most because a framework or package API spells them that way: an identifier the API declares counts; a docs-only parameter name or callback convention does not.

| Form | Spelled by |
| --- | --- |
| `props`, `Props` | React `Component.props`, `ComponentProps`, `PropsWithChildren`, `PropsWithoutRef` |
| `ref`, `Ref` | React `Ref<T>`, `RefObject`, `forwardRef` |
| `params`, `Params` | Next.js page `params`, `generateStaticParams`, `dynamicParams`; `URLSearchParams` |
| `env`, `Env` | `process.env`, `import.meta.env`, `Deno.env`, CSS `env()` |
| `args`, `Args` | Node `util.parseArgs({ args })` |
| `dir`, `Dir` | Node `fs.Dir`, `path.parse().dir`; Next.js `next({ dir })` |
| `ext` | Node `path.parse().ext` |
| `src`, `Src` | DOM `HTMLImageElement.src`, `HTMLScriptElement.src` |
| `utils`, `Utils` | Vitest `Assertion.utils`; this package's `testUtilsFiles` and `testUtilsModule` |
| `fn`, `Fn` | Vitest `vi.fn` |
| `dev`, `Dev` | Next.js `next({ dev })` |
| `var` | CSS `var()`; this package's `tokenFunctions` |
| `ctx`, `Ctx`, `deps`, `Deps` | The owner's choice |
| `i` | The owner's choice (loop index) |

Only the casing variants in the table are allow-listed; `dep` and `Ctxs` are not. Plurals (`Refs`, `dirs`, `vars`) and singulars the API does not spell (`Param`, `Arg`) stay reported, and so do `req`, `res`, `e` and `err`.

An allowed form works as a whole name and as a camelCase, PascalCase or snake-case part of a longer name (`Params`, `params`, `buildEnvFiles`, `button_Props`); plurals and other variants the API does not spell are still reported. Another abbreviation in the same name is reported while its fix keeps the allowed part as written (`prevRef` becomes `previousRef`, `prevParams` becomes `previousParams`, `prevDeps` becomes `previousDeps`). Object property names, enum members, parameter properties, file names, and ambient or global declarations are not checked.
