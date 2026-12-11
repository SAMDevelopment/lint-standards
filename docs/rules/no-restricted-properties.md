# `lint-standards/no-restricted-properties`

ESLint's [`no-restricted-properties`](https://eslint.org/docs/latest/rules/no-restricted-properties) under this package's name, so your own `no-restricted-properties` adds to it instead of replacing it.

`createConfig` uses it for two bans:

- `Deno.env` (`get`, `toObject`, ...) outside `configFiles`.
- Computed date text in test files (below).

## Test dates

Test files may not call `toLocaleDateString`, `toLocaleTimeString` or `toLocaleString`; expected values are written out. A literal date in an expectation needs a fixed time zone and locale in the test setup, otherwise it depends on the machine running the test.
