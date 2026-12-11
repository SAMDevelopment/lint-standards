# `lint-standards/no-restricted-imports`

ESLint's [`no-restricted-imports`](https://eslint.org/docs/latest/rules/no-restricted-imports) under this package's name, so your own `no-restricted-imports` adds to it instead of replacing it.

`createConfig` uses it to allow `@testing-library/react` and `@testing-library/user-event` only in `testUtilsFiles`.
