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

test("fails when AGENTS.md is missing", () => {
  const directory = createAgentProject({ claude: "link" });
  assert.deepEqual(checkAgentInstructions(directory), ["AGENTS.md is missing."]);
});

test("fails when CLAUDE.md is missing", () => {
  const directory = createAgentProject({ agents: "# Instructions\n", claude: "missing" });
  assert.deepEqual(checkAgentInstructions(directory), ["CLAUDE.md is missing."]);
});

test("fails when CLAUDE.md is not a link", () => {
  const directory = createAgentProject({ agents: "# Instructions\n", claude: "file" });
  assert.deepEqual(checkAgentInstructions(directory), ["CLAUDE.md must be a symbolic link to AGENTS.md."]);
});

test("fails when CLAUDE.md links to another file", () => {
  const directory = createAgentProject({ agents: "# Instructions\n", claude: "other.md" });
  assert.deepEqual(checkAgentInstructions(directory), ["CLAUDE.md must point to AGENTS.md."]);
});

test("fails when AGENTS.md imports itself through AGENTS.md", () => {
  const directory = createAgentProject({ agents: "# Instructions\n\n@AGENTS.md\n" });
  assert.deepEqual(checkAgentInstructions(directory), ["AGENTS.md imports itself with @AGENTS.md."]);
});

test("names the CLAUDE.md link when AGENTS.md imports itself through it", () => {
  const directory = createAgentProject({ agents: "# Instructions\n\n@CLAUDE.md\n" });
  assert.deepEqual(checkAgentInstructions(directory), ["AGENTS.md imports itself with @CLAUDE.md."]);
});

test("reports a repeated self-import once", () => {
  const directory = createAgentProject({ agents: "# Instructions\n\n@AGENTS.md\n\n@AGENTS.md\n" });
  assert.deepEqual(checkAgentInstructions(directory), ["AGENTS.md imports itself with @AGENTS.md."]);
});

test("fails when an import is missing", () => {
  const directory = createAgentProject({ agents: "# Instructions\n\nUse @docs/agents/missing.md.\n" });
  assert.ok(checkAgentInstructions(directory).some((error) => error.includes("missing.md")));
});

test("fails when a Markdown pointer in docs/agents is broken", () => {
  const directory = createAgentProject({
    agents: "# Instructions\n",
    documents: { "docs/agents/guide.md": "See [the missing page](../missing.md).\n" },
  });
  assert.ok(
    checkAgentInstructions(directory).some(
      (error) => error.includes("docs/agents/guide.md") && error.includes("../missing.md"),
    ),
  );
});

test("fails when a backtick docs pointer is broken", () => {
  const directory = createAgentProject({ agents: "# Instructions\n\nRead `docs/agents/missing.md`.\n" });
  assert.ok(checkAgentInstructions(directory).some((error) => error.includes("docs/agents/missing.md")));
});

test("does not report scoped package names in prose", () => {
  const directory = createAgentProject({
    agents: "# Instructions\n\nInstall @scope/pkg and @types/node.\n",
  });
  assert.deepEqual(checkAgentInstructions(directory), []);
});

test("does not report links inside tilde fences", () => {
  const directory = createAgentProject({
    agents: "# Instructions\n\n~~~\n[missing](missing.md)\n~~~\n",
  });
  assert.deepEqual(checkAgentInstructions(directory), []);
});

test("does not report links inside indented code blocks", () => {
  const directory = createAgentProject({
    agents: "# Instructions\n\n    [missing](missing.md)\n",
  });
  assert.deepEqual(checkAgentInstructions(directory), []);
});

test("does not report a Git-ignored pointer target", () => {
  const directory = createAgentProject({
    agents: "# Instructions\n\nSee [generated](docs/generated/secret.md) and @docs/generated/other.md.\n",
    gitIgnore: "docs/generated/\n",
  });
  assert.deepEqual(checkAgentInstructions(directory), []);
});

test("does not report a Git-ignored target outside a Git repository", () => {
  const directory = createAgentProject({
    agents: "# Instructions\n\nSee [generated](docs/generated/secret.md) and @docs/generated/other.md.\n",
    gitIgnore: "docs/generated/\n",
    gitRepository: false,
  });
  assert.deepEqual(checkAgentInstructions(directory), []);
});

test("still reports a missing target outside a Git repository when it is not ignored", () => {
  const directory = createAgentProject({
    agents: "# Instructions\n\nRead @docs/missing.md.\n",
    gitIgnore: "coverage/\n",
    gitRepository: false,
  });
  assert.ok(checkAgentInstructions(directory).some((error) => error.includes("docs/missing.md")));
});

test("only checks Markdown files under docs/agents", () => {
  const directory = createAgentProject({
    agents: "# Instructions\n",
    documents: { "docs/agents/notes.txt": "See [the missing page](../missing.md).\n" },
  });
  assert.deepEqual(checkAgentInstructions(directory), []);
});

test("does not check absolute-path imports", () => {
  const directory = createAgentProject({ agents: "# Instructions\n\nUse @/missing/file.md.\n" });
  assert.deepEqual(checkAgentInstructions(directory), []);
});

test("the command exits non-zero with a useful message", () => {
  const directory = createAgentProject({ agents: "# Instructions\n", claude: "missing" });
  const run = spawnSync(process.execPath, [commandPath], { cwd: directory, encoding: "utf8" });
  assert.equal(run.status, 1);
  assert.ok(run.stderr.includes("CLAUDE.md"));
});

function createAgentProject({
  agents,
  claude = "link",
  documents = {},
  gitIgnore,
  gitRepository = true,
} = {}) {
  const directory = mkdtempSync(join(tmpdir(), "lint-standards-agents-"));
  if (agents !== undefined) writeFileSync(join(directory, "AGENTS.md"), agents);
  if (claude === "link") symlinkSync("AGENTS.md", join(directory, "CLAUDE.md"));
  if (claude === "file") writeFileSync(join(directory, "CLAUDE.md"), agents ?? "");
  if (claude === "other.md") {
    writeFileSync(join(directory, "other.md"), "# Other\n");
    symlinkSync("other.md", join(directory, "CLAUDE.md"));
  }
  for (const [relativePath, content] of Object.entries(documents)) {
    mkdirSync(dirname(join(directory, relativePath)), { recursive: true });
    writeFileSync(join(directory, relativePath), content);
  }
  if (gitIgnore) {
    writeFileSync(join(directory, ".gitignore"), gitIgnore);
    if (gitRepository) spawnSync("git", ["init", "--quiet"], { cwd: directory });
  }
  return directory;
}

const commandPath = join(dirname(dirname(fileURLToPath(import.meta.url))), "src", "agents", "cli.mjs");
