import { spawnSync } from "node:child_process";
import { ESLint } from "eslint";
import { createConfig } from "../../src/eslint/index.mjs";

async function lint(filePath, code, { configOptions = {}, before = [], after = [], fix = false } = {}) {
  const eslint = new ESLint({
    cwd: process.cwd(),
    overrideConfigFile: true,
    overrideConfig: [...before, ...createConfig(configOptions), ...after],
    fix,
  });
  const [result] = await eslint.lintText(code, { filePath });
  return result;
}

function ids(result) {
  return result.messages.map((message) => message.ruleId ?? "PARSE");
}

function loads(code) {
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" });
  return run.status === 0 ? "ok" : /\w*Error: .*/.exec(run.stderr)?.[0];
}

export { ids, lint, loads };
