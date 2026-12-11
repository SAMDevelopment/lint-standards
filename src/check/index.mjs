import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkAgentInstructions } from "../agents/index.mjs";

function checkProject(projectDirectory = process.cwd()) {
  const manifest = readManifest(join(projectDirectory, "package.json"));
  const agentErrors = checkAgentInstructions(projectDirectory);
  if (!manifest) return [...agentErrors, "package.json is missing or is not valid JSON."];
  return [...agentErrors, ...checkLintScript(manifest.scripts ?? {}), ...checkPin(projectDirectory, manifest)];
}

function readManifest(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}

function checkLintScript(scripts) {
  if (!scripts.lint) return ['package.json has no "lint" script.'];
  const run = commandsRun(scripts, "lint");
  return REQUIRED_COMMANDS.filter(({ accepted }) => !accepted.some((command) => run.has(command))).map(
    ({ accepted }) => `The "lint" script does not run ${accepted[0]}.`,
  );
}

function commandsRun(scripts, name, seen = new Set()) {
  if (seen.has(name)) return new Set();
  seen.add(name);
  const commands = scripts[name].split(COMMAND_SEPARATOR).flatMap((segment) => {
    const words = segment.trim().split(/\s+/).filter((word) => !ASSIGNMENT.test(word));
    const script = calledScript(scripts, words);
    if (script) return [...commandsRun(scripts, script, seen)];
    return [words[0] === "npx" ? words[1] : words[0]];
  });
  return new Set(commands);
}

const COMMAND_SEPARATOR = /&&|\|\||[;|&]/;

const ASSIGNMENT = /^\w+=/;

function calledScript(scripts, [runner, ...rest]) {
  if (!PACKAGE_MANAGERS.has(runner)) return undefined;
  const name = rest[0] === "run" ? rest[1] : rest[0];
  return Object.hasOwn(scripts, name ?? "") ? name : undefined;
}

const PACKAGE_MANAGERS = new Set(["npm", "pnpm", "yarn"]);

const REQUIRED_COMMANDS = [
  { accepted: ["eslint"] },
  { accepted: ["lint-standards-check-agents", "lint-standards-check"] },
  { accepted: ["knip"] },
];

function checkPin(projectDirectory, { dependencies, devDependencies }) {
  const specifier = { ...dependencies, ...devDependencies }[PACKAGE_NAME];
  if (!specifier) return [`package.json does not depend on ${PACKAGE_NAME}.`];
  const pinned = /#(v\d+\.\d+\.\d+)$/.exec(specifier)?.[1];
  if (!pinned) return [`lint-standards is not pinned to a vX.Y.Z tag: "${specifier}".`];
  const { latest, failure } = latestTag(projectDirectory);
  if (failure) return [`could not read the tags of ${REPOSITORY}: ${failure}`];
  return pinned === latest ? [] : [`lint-standards is pinned to ${pinned}, and the latest tag is ${latest}.`];
}

const PACKAGE_NAME = "@samdevelopment/lint-standards";

function latestTag(projectDirectory) {
  const listing = spawnSync("git", ["ls-remote", "--tags", "--refs", REPOSITORY], {
    encoding: "utf8",
    timeout: 30_000,
    cwd: projectDirectory,
  });
  if (listing.status !== 0) return { failure: failureOf(listing) };
  const tags = [...listing.stdout.matchAll(/refs\/tags\/(v\d+\.\d+\.\d+)$/gm)].map((match) => match[1]);
  if (tags.length === 0) return { failure: "it has no vX.Y.Z tag." };
  return { latest: tags.toSorted(compareVersions).at(-1) };
}

const REPOSITORY = "https://github.com/SAMDevelopment/lint-standards.git";

function failureOf(listing) {
  return listing.error?.message ?? listing.stderr.trim().split("\n")[0];
}

function compareVersions(left, right) {
  return left.localeCompare(right, "en", { numeric: true });
}

export { checkProject };
