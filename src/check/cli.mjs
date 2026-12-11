#!/usr/bin/env node
import { checkProject } from "./index.mjs";

const { errors, warnings } = checkProject(process.cwd());
for (const warning of warnings) console.error(`lint-standards-check: warning: ${warning}`);
for (const error of errors) console.error(`lint-standards-check: ${error}`);
if (errors.length > 0) process.exitCode = 1;
