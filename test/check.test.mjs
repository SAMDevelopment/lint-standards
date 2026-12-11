import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("a project with the full lint script on the latest tag passes", () => {
  const run = check(project({ lint: "eslint . && lint-standards-check-agents && knip" }));
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stderr, "");
});

test("the lint script may delegate to other scripts", () => {
  const directory = project({
    lint: "npm run lint:code && pnpm unused && npx lint-standards-check-agents",
    "lint:code": "NODE_OPTIONS=--max-old-space-size=4096 eslint .",
    unused: "knip --no-config-hints",
  });
  assert.deepEqual(errors(directory), []);
});

for (const command of [
  "pnpm exec eslint .",
  "pnpm --silent exec eslint .",
  "pnpm eslint .",
  "pnpm dlx eslint@9 .",
  "yarn eslint .",
  "yarn run eslint .",
  "yarn dlx eslint .",
  "npm exec -- eslint .",
  "npx --no-install eslint .",
  "npx -p eslint@9 eslint .",
  "bunx eslint .",
  "bun x eslint .",
  "./node_modules/.bin/eslint .",
  "npm run --silent code",
  "run-p code",
  "run-s --silent cod*",
  "npm-run-all --parallel 'lint:*'",
]) {
  test(`eslint is recognised through: ${command}`, () => {
    const lint = `${command} && lint-standards-check-agents && knip`;
    assert.deepEqual(errors(project({ lint, code: "eslint .", "lint:code": "eslint ." })), []);
  });
}

test("a runner's own words are not the command it runs", () => {
  const lint = "pnpm exec echo eslint && npx --package eslint echo && run-p other:* && lint-standards-check-agents && knip";
  assert.deepEqual(errors(project({ lint, "lint:code": "eslint ." })), ['The "lint" script does not run eslint.']);
});

test("the full check in the lint script passes with a warning", () => {
  const run = check(project({ lint: "eslint . && lint-standards-check && knip" }));
  assert.equal(run.status, 0, run.stderr);
  assert.equal(
    run.stderr,
    'lint-standards-check: warning: The "lint" script runs lint-standards-check, so each new release fails it until the tag is bumped. Run lint-standards-check-agents there.\n',
  );
});

test("a missing or broken package.json is reported", () => {
  const directory = project(FULL);
  writeFileSync(join(directory, "package.json"), "{");
  assert.deepEqual(errors(directory), ["package.json is missing or is not valid JSON."]);
  rmSync(join(directory, "package.json"));
  assert.deepEqual(errors(directory), ["package.json is missing or is not valid JSON."]);
});

test("each tool the lint script leaves out is reported", () => {
  assert.deepEqual(errors(project({ lint: "echo eslint knip" })), [
    'The "lint" script does not run eslint.',
    'The "lint" script does not run lint-standards-check-agents.',
    'The "lint" script does not run knip.',
  ]);
  assert.deepEqual(errors(project({})), ['package.json has no "lint" script.']);
});

test("a script that calls itself is read once", () => {
  assert.deepEqual(errors(project({ lint: "npm run lint && eslint . && knip && lint-standards-check-agents" })), []);
});

test("a pin behind the latest tag is reported", () => {
  assert.deepEqual(errors(project(FULL, "github:SAMDevelopment/lint-standards#v1.9.0")), [
    "The lint-standards pin is v1.9.0, and the latest tag is v1.10.0.",
  ]);
});

test("a dependency that is not pinned to a tag is reported", () => {
  assert.deepEqual(errors(project(FULL, "github:SAMDevelopment/lint-standards")), [
    'The lint-standards pin is not a vX.Y.Z tag: "github:SAMDevelopment/lint-standards".',
  ]);
  assert.deepEqual(errors(project(FULL, null)), ["package.json does not depend on @samdevelopment/lint-standards."]);
});

test("tags that cannot be read fail the check", () => {
  const [error] = errors(project(FULL), join(workspace, "missing"));
  assert.match(error, /^Could not read the tags of https:\/\/github\.com\/SAMDevelopment\/lint-standards\.git: /);
});

test("the agent instruction files are checked too", () => {
  const directory = project(FULL);
  rmSync(join(directory, "CLAUDE.md"));
  assert.deepEqual(errors(directory), ["CLAUDE.md is missing."]);
});

after(() => rmSync(workspace, { recursive: true, force: true }));

function check(directory, repository = remote) {
  git(directory, "init", "--quiet");
  git(directory, "config", `url.${repository}.insteadOf`, "https://github.com/SAMDevelopment/lint-standards.git");
  const cli = fileURLToPath(new URL("../src/check/cli.mjs", import.meta.url));
  return spawnSync(process.execPath, [cli], { cwd: directory, encoding: "utf8" });
}

const workspace = mkdtempSync(join(tmpdir(), "lint-standards-check-"));

const remote = tagRepository(["v1.9.0", "v1.10.0", "v2.0.0-rc.1"]);

function tagRepository(tags) {
  const directory = mkdtempSync(join(workspace, "remote-"));
  git(directory, "init", "--quiet");
  git(directory, "-c", "user.name=test", "-c", "user.email=test@example.invalid", "commit", "--quiet", "--allow-empty", "-m", "one");
  for (const tag of tags) git(directory, "tag", tag);
  return directory;
}

function git(directory, ...gitArguments) {
  const run = spawnSync("git", gitArguments, { cwd: directory, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
}

function project(scripts, pin = "github:SAMDevelopment/lint-standards#v1.10.0") {
  const directory = mkdtempSync(join(workspace, "project-"));
  const devDependencies = pin ? { "@samdevelopment/lint-standards": pin } : {};
  writeFileSync(join(directory, "package.json"), JSON.stringify({ name: "consumer", scripts, devDependencies }));
  writeFileSync(join(directory, "AGENTS.md"), "# consumer\n");
  symlinkSync("AGENTS.md", join(directory, "CLAUDE.md"));
  return directory;
}

function errors(directory, repository) {
  const run = check(directory, repository);
  const lines = run.stderr.split("\n").filter(Boolean);
  assert.equal(run.status, lines.length > 0 ? 1 : 0, run.stderr);
  return lines.map((line) => line.replace(/^lint-standards-check: /, ""));
}

const FULL = { lint: "eslint . && lint-standards-check-agents && knip" };
