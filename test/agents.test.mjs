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
import { checkAgentInstructions } from "../src/agents/index.mjs";

test("a project with valid instruction files and pointers passes", () => {
  const directory = createAgentProject({
    agents:
      "# Instructions\n\nSee [the guide](docs/agents/guide.md) and the [agents folder](docs/agents/).\nUse @docs/agents/shared.md and read `docs/agents/guide.md`.\nThe source file src/index.ts and README.md are mentioned without a link.\nAn [external site](https://example.com) and [a section](#instructions) are skipped.\n",
    documents: {
      "docs/agents/guide.md": "See [shared](shared.md).\n",
      "docs/agents/shared.md": "# Shared\n",
    },
  });
  assert.deepEqual(checkAgentInstructions(directory), []);
});

test("fails when a required file is missing", () => {
  const noAgents = createAgentProject({ claude: "missing" });
  assert.ok(errorsFor(noAgents).some((error) => error.includes("AGENTS.md")));
  const noClaude = createAgentProject({ agents: "# Instructions\n", claude: "missing" });
  assert.ok(errorsFor(noClaude).some((error) => error.includes("CLAUDE.md")));
});

test("fails when CLAUDE.md is not a link", () => {
  const directory = createAgentProject({ agents: "# Instructions\n", claude: "file" });
  assert.ok(errorsFor(directory).some((error) => error.includes("CLAUDE.md must be a symbolic link")));
});

test("fails when CLAUDE.md links to another file", () => {
  const directory = createAgentProject({ agents: "# Instructions\n", claude: "other.md" });
  assert.ok(errorsFor(directory).some((error) => error.includes("CLAUDE.md must point to AGENTS.md")));
});

test("fails when AGENTS.md imports itself", () => {
  const directory = createAgentProject({ agents: "# Instructions\n\n@AGENTS.md\n" });
  assert.ok(errorsFor(directory).some((error) => error.includes("imports itself")));
});

test("fails when an import is missing", () => {
  const directory = createAgentProject({ agents: "# Instructions\n\nUse @docs/agents/missing.md.\n" });
  assert.ok(errorsFor(directory).some((error) => error.includes("missing.md")));
});

test("fails when a Markdown pointer in docs/agents is broken", () => {
  const directory = createAgentProject({
    agents: "# Instructions\n",
    documents: { "docs/agents/guide.md": "See [the missing page](../missing.md).\n" },
  });
  assert.ok(
    errorsFor(directory).some((error) => error.includes("docs/agents/guide.md") && error.includes("../missing.md")),
  );
});

test("fails when a backtick docs pointer is broken", () => {
  const directory = createAgentProject({ agents: "# Instructions\n\nRead `docs/agents/missing.md`.\n" });
  assert.ok(errorsFor(directory).some((error) => error.includes("docs/agents/missing.md")));
});

test("does not report a Git-ignored pointer target", () => {
  const directory = createAgentProject({
    agents: "# Instructions\n\nSee [generated](docs/generated/secret.md) and @docs/generated/other.md.\n",
    gitIgnore: "docs/generated/\n",
  });
  assert.deepEqual(checkAgentInstructions(directory), []);
});

test("the command exits non-zero with a useful message", () => {
  const directory = createAgentProject({ agents: "# Instructions\n", claude: "missing" });
  const run = spawnSync(process.execPath, [commandPath], { cwd: directory, encoding: "utf8" });
  assert.equal(run.status, 1);
  assert.ok(run.stderr.includes("CLAUDE.md"));
});

function createAgentProject({ agents, claude = "link", documents = {}, gitIgnore } = {}) {
  const directory = mkdtempSync(join(tmpdir(), "lint-standards-agents-"));
  if (agents !== undefined) writeFileSync(join(directory, "AGENTS.md"), agents);
  if (claude === "link") symlinkSync("AGENTS.md", join(directory, "CLAUDE.md"));
  if (claude === "file") writeFileSync(join(directory, "CLAUDE.md"), agents ?? "");
  if (claude === "other" || claude === "other.md") {
    writeFileSync(join(directory, "other.md"), "# Other\n");
    symlinkSync("other.md", join(directory, "CLAUDE.md"));
  }
  for (const [relativePath, content] of Object.entries(documents)) {
    mkdirSync(dirname(join(directory, relativePath)), { recursive: true });
    writeFileSync(join(directory, relativePath), content);
  }
  if (gitIgnore) {
    writeFileSync(join(directory, ".gitignore"), gitIgnore);
    spawnSync("git", ["init", "--quiet"], { cwd: directory });
  }
  return directory;
}

function errorsFor(directory) {
  return checkAgentInstructions(directory);
}

const commandPath = join(dirname(dirname(fileURLToPath(import.meta.url))), "src", "agents", "cli.mjs");
