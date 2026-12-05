import { spawnSync } from "node:child_process";
import { lstatSync, readdirSync, readFileSync, readlinkSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

function checkAgentInstructions(projectDirectory = process.cwd()) {
  const errors = [];
  const agentsPath = join(projectDirectory, "AGENTS.md");
  const claudePath = join(projectDirectory, "CLAUDE.md");
  checkRequiredFiles(errors, agentsPath, claudePath);
  checkClaudeLink(errors, agentsPath, claudePath);
  if (!isFile(agentsPath)) return errors;
  checkSelfImport(errors, agentsPath);
  for (const filePath of pointerFiles(projectDirectory, agentsPath)) {
    checkPointers(errors, projectDirectory, filePath);
  }
  return errors;
}

function checkRequiredFiles(errors, agentsPath, claudePath) {
  if (!exists(agentsPath)) errors.push("AGENTS.md is missing.");
  if (!exists(claudePath)) errors.push("CLAUDE.md is missing.");
}

function exists(path) {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

function checkClaudeLink(errors, agentsPath, claudePath) {
  if (!exists(claudePath)) return;
  if (!lstatSync(claudePath).isSymbolicLink()) {
    errors.push("CLAUDE.md must be a symbolic link to AGENTS.md.");
    return;
  }
  const target = resolve(dirname(claudePath), readlinkSync(claudePath));
  if (target !== resolve(agentsPath)) errors.push("CLAUDE.md must point to AGENTS.md.");
}

function isFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function checkSelfImport(errors, agentsPath) {
  for (const target of importsIn(readFileSync(agentsPath, "utf8"))) {
    if (isSelfImport(target)) errors.push("AGENTS.md imports itself with @AGENTS.md.");
  }
}

function importsIn(text) {
  return [...text.matchAll(IMPORT_PATTERN)].map((match) => match[1].replace(/[.,;:!?]+$/, ""));
}

const IMPORT_PATTERN = /(?<![\w.])@((?:\.{1,2}\/)?[\w@./-]+)/g;

function isSelfImport(target) {
  return SELF_TARGETS.includes(target.replace(/^\.\//, ""));
}

const SELF_TARGETS = ["AGENTS.md", "CLAUDE.md"];

function pointerFiles(projectDirectory, agentsPath) {
  return [agentsPath, ...filesUnder(join(projectDirectory, "docs", "agents"))];
}

function filesUnder(directory) {
  if (!exists(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return filesUnder(path);
    if (entry.isFile()) return [path];
    return [];
  });
}

function checkPointers(errors, projectDirectory, filePath) {
  const text = stripFences(readFileSync(filePath, "utf8"));
  const prose = text.replace(INLINE_CODE_PATTERN, "");
  for (const target of markdownLinks(prose)) checkPointer(errors, projectDirectory, filePath, target, "link");
  const withoutLinks = prose.replace(LINK_PATTERN, "").replace(REFERENCE_LINK_PATTERN, "");
  for (const target of importsIn(withoutLinks)) checkPointer(errors, projectDirectory, filePath, target, "import");
  for (const target of documentationMentions(text)) checkPointer(errors, projectDirectory, filePath, target, "mention");
}

function stripFences(text) {
  return text.replace(FENCE_PATTERN, "");
}

const FENCE_PATTERN = /```[\s\S]*?```/g;

const INLINE_CODE_PATTERN = /`([^`\n]*)`/g;

function markdownLinks(text) {
  return [
    ...[...text.matchAll(LINK_PATTERN)].map((match) => match[1]),
    ...[...text.matchAll(REFERENCE_LINK_PATTERN)].map((match) => match[1]),
  ];
}

const LINK_PATTERN = /!?\[[^\]]*\]\(\s*([^)\s]+)(?:\s+["'][^"']*["'])?\s*\)/g;

const REFERENCE_LINK_PATTERN = /^\s*\[[^\]]+\]:\s*(\S+)/gm;

function checkPointer(errors, projectDirectory, filePath, target, kind) {
  if (skipTarget(target)) return;
  const clean = cleanTarget(target);
  if (clean === "") return;
  const candidates = targetCandidates(projectDirectory, filePath, clean, kind);
  const found = candidates.some((candidate) => pathType(candidate) || isGitIgnored(projectDirectory, candidate));
  if (found) return;
  errors.push(`${relative(projectDirectory, filePath)}: ${kind} "${target}" does not point to an existing file.`);
}

function skipTarget(target) {
  return target.startsWith("#") || target.startsWith("//") || PROTOCOL_PATTERN.test(target);
}

const PROTOCOL_PATTERN = /^[a-z][a-z0-9+.-]*:/i;

function cleanTarget(target) {
  const withoutAngle = target.replace(/^<|>$/g, "");
  const withoutFragment = withoutAngle.split("#")[0].split("?")[0];
  try {
    return decodeURIComponent(withoutFragment);
  } catch {
    return withoutFragment;
  }
}

function targetCandidates(projectDirectory, filePath, target, kind) {
  if (isAbsolute(target)) return [target];
  if (kind === "link") return [resolve(dirname(filePath), target)];
  if (kind === "mention") return [resolve(projectDirectory, target)];
  return [...new Set([resolve(dirname(filePath), target), resolve(projectDirectory, target)])];
}

function pathType(path) {
  try {
    const stats = statSync(path);
    if (stats.isFile()) return "file";
    if (stats.isDirectory()) return "directory";
    return undefined;
  } catch {
    return undefined;
  }
}

function isGitIgnored(projectDirectory, path) {
  const local = relative(projectDirectory, path);
  if (local.startsWith("..") || isAbsolute(local)) return false;
  const run = spawnSync("git", ["check-ignore", "--quiet", "--", local], { cwd: projectDirectory });
  return run.status === 0;
}

function documentationMentions(text) {
  return [...text.matchAll(INLINE_CODE_PATTERN)]
    .map((match) => match[1].trim())
    .filter((target) => DOCS_MENTION_PATTERN.test(target));
}

const DOCS_MENTION_PATTERN = /^\.?\/?docs\/[\w./-]+\.md$/;

export { checkAgentInstructions };
