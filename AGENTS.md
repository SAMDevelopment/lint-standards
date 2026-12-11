# lint-standards

Shared lint package (ESLint plugin and config, stylelint config, knip config and agent-instruction check) that other repos install as a git dependency pinned to a tag. See README.md for usage and the rule list.

- Keep the rule set small and documented in README.md. Do not add rules without tests.
- Plain ESM, no build. `npm test` runs everything.
- Every rule has tests (RuleTester or stylelint.lint). Test with ESLint 9 and 10.
- The source follows the standards it enforces: no comments, stepdown order.
- Release by tagging `vX.Y.Z`. Consumers pin the tag; never move a tag.
- No secrets in this repo.

## Adding or changing a rule

1. The rule: `src/eslint/rules/`, registered in `src/eslint/plugin.mjs`.
2. The config block that turns it on: `src/eslint/config.mjs`.
3. The test: `test/`.
4. The README rule table row, and `docs/rules/<name>.md` for a rule of this package.
5. The `Unreleased` entry in `CHANGELOG.md`: new errors, `--fix`, new options.
