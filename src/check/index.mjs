import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkAgentInstructions } from "../agents/index.mjs";
import { commandsRun } from "./lint-script.mjs";

function checkProject(projectDirectory = process.cwd()) {
  const manifest = readManifest(join(projectDirectory, "package.json"));
  const agentErrors = checkAgentInstructions(projectDirectory);
  if (!manifest) return { errors: [...agentErrors, "package.json is missing or is not valid JSON."], warnings: [] };
  const lintScript = checkLintScript(manifest.scripts ?? {});
  return {
    errors: [...agentErrors, ...lintScript.errors, ...checkPin(projectDirectory, manifest)],
    warnings: lintScript.warnings,
  };
}

function readManifest(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}

function checkLintScript(scripts) {
  if (!scripts.lint) return { errors: ['package.json has no "lint" script.'], warnings: [] };
  const run = commandsRun(scripts, "lint");
  const errors = REQUIRED_COMMANDS.filter(({ accepted }) => !accepted.some((command) => run.has(command))).map(
    ({ accepted }) => `The "lint" script does not run ${accepted[0]}.`,
  );
  return { errors, warnings: run.has("lint-standards-check") ? [FULL_CHECK_IN_LINT] : [] };
}

const REQUIRED_COMMANDS = [
  { accepted: ["eslint"] },
  { accepted: ["lint-standards-check-agents", "lint-standards-check"] },
  { accepted: ["knip"] },
];

const FULL_CHECK_IN_LINT =
  'The "lint" script runs lint-standards-check, so each new release fails it until the tag is bumped. Run lint-standards-check-agents there.';

function checkPin(projectDirectory, { dependencies, devDependencies }) {
  const specifier = { ...dependencies, ...devDependencies }[PACKAGE_NAME];
  if (!specifier) return [`package.json does not depend on ${PACKAGE_NAME}.`];
  const pinned = /#(v\d+\.\d+\.\d+)$/.exec(specifier)?.[1];
  if (!pinned) return [`The lint-standards pin is not a vX.Y.Z tag: "${specifier}".`];
  const { latest, failure } = latestTag(projectDirectory);
  if (failure) return [`Could not read the tags of ${REPOSITORY}: ${failure}`];
  return pinned === latest ? [] : [`The lint-standards pin is ${pinned}, and the latest tag is ${latest}.`];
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
  if (tags.length === 0) return { failure: "It has no vX.Y.Z tag." };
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
