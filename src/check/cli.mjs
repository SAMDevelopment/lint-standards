#!/usr/bin/env node
import { checkProject } from "./index.mjs";

const errors = checkProject(process.cwd());
if (errors.length > 0) {
  for (const error of errors) console.error(`lint-standards-check: ${error}`);
  process.exitCode = 1;
}
