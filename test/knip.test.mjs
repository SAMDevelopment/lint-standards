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

test("the factory passes entry points and exceptions through", () => {
  assert.deepEqual(createKnipConfig({ entry: ["src/index.js"], ignore: ["coverage/**"] }), {
    entry: ["src/index.js"],
    ignore: ["coverage/**"],
    ignoreBinaries: ["knip"],
  });
});

test("the factory lists knip once among the ignored binaries", () => {
  assert.deepEqual(createKnipConfig({ ignoreBinaries: ["tsx", "knip"] }).ignoreBinaries, ["knip", "tsx"]);
  assert.deepEqual(createKnipConfig().ignoreBinaries, ["knip"]);
});

test("a consumer without its own knip dependency runs the shared config through its own node_modules/.bin", () => {
  const directory = createConsumerProject();
  const run = runKnip(directory);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(parseReport(run.stdout), []);
});

test("a consumer reports project issues but never knip itself, then passes once they are removed", () => {
  const directory = createConsumerProject({ unused: true });
  const first = runKnip(directory);
  assert.notEqual(first.status, 0);
  const issues = JSON.parse(first.stdout).issues;
  assert.ok(!issueNames(issues, "binaries").includes("knip"));
  assert.ok(!issueNames(issues, "files").includes("src/ignored.js"));
  removeUnusedCode(directory);
  const second = runKnip(directory);
  assert.equal(second.status, 0, second.stderr);
  assert.deepEqual(parseReport(second.stdout), []);
});

function createConsumerProject({ unused = false } = {}) {
  const directory = mkdtempSync(join(tmpdir(), "lint-standards-knip-"));
  mkdirSync(join(directory, "src"), { recursive: true });
  mkdirSync(join(directory, "node_modules", "@samdevelopment"), { recursive: true });
  mkdirSync(join(directory, "node_modules", ".bin"), { recursive: true });
  symlinkSync(packageRoot, join(directory, "node_modules", "@samdevelopment", "lint-standards"));
  symlinkSync(knipBinary, join(directory, "node_modules", ".bin", "knip"));
  writeConsumerManifest(directory, unused);
  if (unused) {
    mkdirSync(join(directory, "node_modules", "left-pad"), { recursive: true });
    writeFileSync(
      join(directory, "node_modules", "left-pad", "package.json"),
      '{"name":"left-pad","version":"1.3.0","main":"index.js"}\n',
    );
    writeFileSync(join(directory, "node_modules", "left-pad", "index.js"), "module.exports = 1;\n");
  }
  writeFileSync(join(directory, "src", "index.js"), 'import { used } from "./used.js";\n\nconsole.log(used);\n');
  writeFileSync(
    join(directory, "src", "used.js"),
    unused
      ? "export function used() {\n  return 1;\n}\n\nexport function unusedExport() {\n  return 2;\n}\n"
      : "export function used() {\n  return 1;\n}\n",
  );
  writeFileSync(join(directory, "src", "ignored.js"), "export const ignored = 1;\n");
  if (unused) writeFileSync(join(directory, "src", "orphan.js"), "export const orphan = 1;\n");
  writeFileSync(
    join(directory, "knip.config.js"),
    'import { createKnipConfig } from "@samdevelopment/lint-standards/knip";\n\nexport default createKnipConfig({ entry: ["src/index.js"], ignore: ["src/ignored.js"] });\n',
  );
  return directory;
}

const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));

const knipBinary = join(packageRoot, "node_modules", "knip", "bin", "knip.js");

function writeConsumerManifest(directory, unused) {
  const dependencies = { "@samdevelopment/lint-standards": "1.3.0" };
  if (unused) dependencies["left-pad"] = "1.3.0";
  writeFileSync(
    join(directory, "package.json"),
    `${JSON.stringify(
      {
        name: "knip-consumer",
        private: true,
        type: "module",
        scripts: { knip: "knip" },
        dependencies,
      },
      null,
      2,
    )}\n`,
  );
}

function runKnip(directory) {
  return spawnSync(join(directory, "node_modules", ".bin", "knip"), ["--reporter", "json", "--no-progress"], {
    cwd: directory,
    encoding: "utf8",
  });
}

function parseReport(output) {
  return output.trim() ? JSON.parse(output).issues : [];
}

function issueNames(issues, type) {
  return issues.flatMap((entry) => entry[type].map((issue) => issue.name));
}

function removeUnusedCode(directory) {
  writeFileSync(join(directory, "src", "used.js"), "export function used() {\n  return 1;\n}\n");
  rmSync(join(directory, "src", "orphan.js"));
  rmSync(join(directory, "node_modules", "left-pad"), { recursive: true });
  writeConsumerManifest(directory, false);
}
