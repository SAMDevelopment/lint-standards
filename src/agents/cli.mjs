#!/usr/bin/env node
import { checkAgentInstructions } from "./index.mjs";

const errors = checkAgentInstructions(process.cwd());
if (errors.length > 0) {
  for (const error of errors) console.error(`lint-standards-check-agents: ${error}`);
  process.exitCode = 1;
}
