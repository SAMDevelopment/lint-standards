import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createKnipConfig } from "../src/knip/index.mjs";

test("the factory lists knip by default among the ignored binaries", () => {
  assert.deepEqual(createKnipConfig().ignoreBinaries, ["knip"]);
});

test("the factory merges extra ignored binaries without duplicates", () => {
  assert.deepEqual(createKnipConfig({ ignoreBinaries: ["tsx", "knip"] }).ignoreBinaries, ["knip", "tsx"]);
});

test("the factory passes entry points and exceptions through", () => {
  assert.deepEqual(createKnipConfig({ entry: ["src/index.js"], ignore: ["coverage/**"] }), {
    entry: ["src/index.js"],
    ignore: ["coverage/**"],
    ignoreBinaries: ["knip"],
  });
});

test("a consumer without its own knip dependency reports unused code, a file and a package", () => {
  const directory = createConsumerProject(unusedConsumer);
  const run = runKnip(directory);
  assert.notEqual(run.status, 0);
  const names = reportedNames(parseReport(run.stdout));
  for (const name of ["unusedExport", "src/orphan.js", "left-pad"]) {
    assert.ok(names.includes(name), `${name} is reported`);
  }
  assert.ok(!names.includes("knip"));
  assert.ok(!names.includes("src/ignored.js"));
});

test("a consumer without its own knip dependency passes when it has no unused code", () => {
  const directory = createConsumerProject(cleanConsumer);
  const run = runKnip(directory);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(parseReport(run.stdout), []);
});

function createConsumerProject({ files, manifest }) {
  const directory = mkdtempSync(join(tmpdir(), "lint-standards-knip-"));
  for (const path of ["node_modules/@samdevelopment", "node_modules/.bin"]) {
    mkdirSync(join(directory, path), { recursive: true });
  }
  symlinkSync(packageRoot, join(directory, "node_modules", "@samdevelopment", "lint-standards"));
  symlinkSync(knipBinary, join(directory, "node_modules", ".bin", "knip"));
  writeProjectFiles(directory, files, manifest);
  return directory;
}

const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));

const knipBinary = join(packageRoot, "node_modules", "knip", "bin", "knip.js");

function writeProjectFiles(directory, files, manifest) {
  for (const [relativePath, content] of Object.entries(files)) {
    mkdirSync(dirname(join(directory, relativePath)), { recursive: true });
    writeFileSync(join(directory, relativePath), content);
  }
  writeFileSync(join(directory, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

const consumerManifest = {
  name: "knip-consumer",
  private: true,
  type: "module",
  scripts: { knip: "knip" },
  dependencies: { "@samdevelopment/lint-standards": "1.3.0" },
};

const consumerConfig =
  'import { createKnipConfig } from "@samdevelopment/lint-standards/knip";\n\nexport default createKnipConfig({ entry: ["src/index.js"], ignore: ["src/ignored.js"] });\n';

const consumerFiles = {
  "src/index.js": 'import { used } from "./used.js";\n\nconsole.log(used);\n',
  "src/ignored.js": "export const ignored = 1;\n",
  "knip.config.js": consumerConfig,
};

const unusedConsumer = {
  files: {
    ...consumerFiles,
    "src/used.js":
      "export function used() {\n  return 1;\n}\n\nexport function unusedExport() {\n  return 2;\n}\n",
    "src/orphan.js": "export const orphan = 1;\n",
    "node_modules/left-pad/package.json": '{"name":"left-pad","version":"1.3.0","main":"index.js"}\n',
    "node_modules/left-pad/index.js": "module.exports = 1;\n",
  },
  manifest: {
    ...consumerManifest,
    dependencies: { ...consumerManifest.dependencies, "left-pad": "1.3.0" },
  },
};

function runKnip(directory) {
  return spawnSync(join(directory, "node_modules", ".bin", "knip"), ["--reporter", "json", "--no-progress"], {
    cwd: directory,
    encoding: "utf8",
  });
}

function reportedNames(issues) {
  return issues.flatMap((entry) =>
    Object.entries(entry)
      .filter(([type]) => type !== "file")
      .flatMap(([, reported]) => reported.map((issue) => issue.name)),
  );
}

function parseReport(output) {
  return output.trim() ? JSON.parse(output).issues : [];
}

const cleanConsumer = {
  files: {
    ...consumerFiles,
    "src/used.js": "export function used() {\n  return 1;\n}\n",
  },
  manifest: consumerManifest,
};
