import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createKnipConfig } from "../src/knip/index.mjs";

test("a consumer reports unused exports, files and packages, and passes once they are removed", () => {
  const directory = createConsumerProject();
  const first = runKnip(directory);
  assert.notEqual(first.status, 0);
  const issues = JSON.parse(first.stdout).issues;
  assert.ok(issueNames(issues, "exports").includes("unusedExport"));
  assert.ok(issueNames(issues, "files").includes("src/orphan.js"));
  assert.ok(issueNames(issues, "dependencies").includes("left-pad"));
  assert.ok(!issueNames(issues, "binaries").includes("knip"));
  removeUnusedCode(directory);
  const second = runKnip(directory);
  assert.equal(second.status, 0, second.stderr);
  assert.deepEqual(parseReport(second.stdout), []);
});

test("the shared config always ignores the knip binary and keeps the project exceptions", () => {
  assert.deepEqual(createKnipConfig({ entry: ["src/index.js"], ignore: ["coverage/**"] }), {
    entry: ["src/index.js"],
    ignore: ["coverage/**"],
    ignoreBinaries: ["knip"],
  });
  assert.deepEqual(createKnipConfig({ ignoreBinaries: ["tsx", "knip"] }).ignoreBinaries, ["knip", "tsx"]);
});

function createConsumerProject() {
  const directory = mkdtempSync(join(tmpdir(), "lint-standards-knip-"));
  mkdirSync(join(directory, "src"), { recursive: true });
  mkdirSync(join(directory, "node_modules", "@samdevelopment"), { recursive: true });
  mkdirSync(join(directory, "node_modules", "left-pad"), { recursive: true });
  symlinkSync(packageRoot, join(directory, "node_modules", "@samdevelopment", "lint-standards"));
  writeFileSync(
    join(directory, "package.json"),
    `${JSON.stringify(
      {
        name: "knip-consumer",
        private: true,
        type: "module",
        scripts: { knip: "knip" },
        dependencies: { "@samdevelopment/lint-standards": "1.3.0", "left-pad": "1.3.0" },
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(
    join(directory, "node_modules", "left-pad", "package.json"),
    '{"name":"left-pad","version":"1.3.0","main":"index.js"}\n',
  );
  writeFileSync(join(directory, "node_modules", "left-pad", "index.js"), "module.exports = 1;\n");
  writeFileSync(join(directory, "src", "index.js"), 'import { used } from "./used.js";\n\nconsole.log(used);\n');
  writeFileSync(
    join(directory, "src", "used.js"),
    "export function used() {\n  return 1;\n}\n\nexport function unusedExport() {\n  return 2;\n}\n",
  );
  writeFileSync(join(directory, "src", "orphan.js"), "export const orphan = 1;\n");
  writeFileSync(
    join(directory, "knip.config.js"),
    'import { createKnipConfig } from "@samdevelopment/lint-standards/knip";\n\nexport default createKnipConfig({ entry: ["src/index.js"] });\n',
  );
  return directory;
}

const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));

function runKnip(directory) {
  return spawnSync(process.execPath, [knipBinary, "--reporter", "json", "--no-progress"], {
    cwd: directory,
    encoding: "utf8",
  });
}

const knipBinary = join(packageRoot, "node_modules", "knip", "bin", "knip.js");

function issueNames(issues, type) {
  return issues.flatMap((entry) => entry[type].map((issue) => issue.name));
}

function removeUnusedCode(directory) {
  writeFileSync(join(directory, "src", "used.js"), "export function used() {\n  return 1;\n}\n");
  rmSync(join(directory, "src", "orphan.js"));
  rmSync(join(directory, "node_modules", "left-pad"), { recursive: true });
  writeFileSync(
    join(directory, "package.json"),
    `${JSON.stringify(
      {
        name: "knip-consumer",
        private: true,
        type: "module",
        scripts: { knip: "knip" },
        dependencies: { "@samdevelopment/lint-standards": "1.3.0" },
      },
      null,
      2,
    )}\n`,
  );
}

function parseReport(output) {
  return output.trim() ? JSON.parse(output).issues : [];
}
