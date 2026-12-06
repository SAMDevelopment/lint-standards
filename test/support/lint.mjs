import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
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

async function lintProject(files, { configOptions = {}, before = [] } = {}) {
  const directory = await mkdtemp(join(tmpdir(), "lint-standards-project-"));
  try {
    await writeFile(join(directory, "tsconfig.json"), TSCONFIG);
    for (const [filePath, code] of Object.entries(files)) {
      const target = join(directory, filePath);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, code);
    }
    const eslint = new ESLint({
      cwd: directory,
      overrideConfigFile: true,
      overrideConfig: [
        {
          files: TYPED_FILES,
          languageOptions: { parserOptions: { project: "./tsconfig.json", tsconfigRootDir: directory } },
        },
        ...before,
        ...createConfig(configOptions),
      ],
    });
    const results = await eslint.lintFiles(["**/*.ts"]);
    return Object.fromEntries(
      results.map((result) => [relative(directory, result.filePath), result.messages.map((message) => message.ruleId)]),
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const TSCONFIG = `{
  "compilerOptions": {
    "strict": true,
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "noEmit": true
  },
  "include": ["src/**/*.ts"]
}
`;

const TYPED_FILES = ["src/**/*.ts"];

function loads(code) {
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" });
  return run.status === 0 ? "ok" : /\w*Error: .*/.exec(run.stderr)?.[0];
}

export { ids, lint, lintProject, loads };
