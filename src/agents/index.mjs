import { spawnSync } from "node:child_process";
import { lstatSync, readdirSync, readFileSync, readlinkSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

function checkAgentInstructions(projectDirectory = process.cwd()) {
  const errors = [];
  const agentsPath = join(projectDirectory, "AGENTS.md");
  const claudePath = join(projectDirectory, "CLAUDE.md");
  checkRequiredFiles(errors, agentsPath, claudePath);
  checkClaudeLink(errors, agentsPath, claudePath);
  if (!pathInfo(agentsPath)?.isFile()) return errors;
  checkSelfImport(errors, agentsPath);
  for (const filePath of pointerFiles(projectDirectory, agentsPath)) {
    checkPointers({ errors, projectDirectory, filePath });
  }
  return errors;
}

function checkRequiredFiles(errors, agentsPath, claudePath) {
  if (!pathInfo(agentsPath)) errors.push("AGENTS.md is missing.");
  if (!pathInfo(claudePath)) errors.push("CLAUDE.md is missing.");
}

function pathInfo(path) {
  try {
    return statSync(path);
  } catch {
    try {
      return lstatSync(path);
    } catch {
      return undefined;
    }
  }
}

function checkClaudeLink(errors, agentsPath, claudePath) {
  if (!pathInfo(claudePath)) return;
  if (!lstatSync(claudePath).isSymbolicLink()) {
    errors.push("CLAUDE.md must be a symbolic link to AGENTS.md.");
    return;
  }
  const target = resolve(dirname(claudePath), readlinkSync(claudePath));
  if (target !== resolve(agentsPath)) errors.push("CLAUDE.md must point to AGENTS.md.");
}

function checkSelfImport(errors, agentsPath) {
  const reported = new Set();
  for (const target of importsIn(readFileSync(agentsPath, "utf8"))) {
    if (!isSelfImport(target)) continue;
    const name = target.replace(/^\.\//, "");
    if (reported.has(name)) continue;
    reported.add(name);
    errors.push(`AGENTS.md imports itself with @${name}.`);
  }
}

function importsIn(text) {
  return [...text.matchAll(IMPORT_PATTERN)]
    .map((match) => match[1].replace(/[.,;:!?]+$/, ""))
    .filter((target) => !isAbsolute(target));
}

const IMPORT_PATTERN = /(?<![\w.])@((?:\.{1,2}\/)?[\w@./-]*\.md)\b/g;

function isSelfImport(target) {
  return SELF_TARGETS.includes(target.replace(/^\.\//, ""));
}

const SELF_TARGETS = ["AGENTS.md", "CLAUDE.md"];

function pointerFiles(projectDirectory, agentsPath) {
  return [agentsPath, ...filesUnder(join(projectDirectory, "docs", "agents"))];
}

function filesUnder(directory) {
  if (!pathInfo(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return filesUnder(path);
    if (entry.isFile() && entry.name.endsWith(".md")) return [path];
    return [];
  });
}

function checkPointers(context) {
  const text = stripCodeBlocks(readFileSync(context.filePath, "utf8"));
  const prose = text.replace(INLINE_CODE_PATTERN, "");
  for (const target of markdownLinks(prose)) checkPointer(context, target, LINK_POINTER);
  const withoutLinks = prose.replace(LINK_PATTERN, "").replace(REFERENCE_LINK_PATTERN, "");
  for (const target of importsIn(withoutLinks)) checkPointer(context, target, IMPORT_POINTER);
  for (const target of documentationMentions(text)) checkPointer(context, target, MENTION_POINTER);
}

function stripCodeBlocks(text) {
  return text.replace(FENCED_CODE_PATTERN, "").replace(INDENTED_CODE_PATTERN, "");
}

const FENCED_CODE_PATTERN = /^( {0,3})(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1\2[^\n]*(?:\n|$)/gm;

const INDENTED_CODE_PATTERN = /^(?: {4}|\t)[^\n]*(?:\n|$)/gm;

const INLINE_CODE_PATTERN = /`([^`\n]*)`/g;

function markdownLinks(text) {
  return [
    ...[...text.matchAll(LINK_PATTERN)].map((match) => match[1]),
    ...[...text.matchAll(REFERENCE_LINK_PATTERN)].map((match) => match[1]),
  ];
}

const LINK_PATTERN = /!?\[[^\]]*\]\(\s*([^)\s]+)(?:\s+["'][^"']*["'])?\s*\)/g;

const REFERENCE_LINK_PATTERN = /^\s*\[[^\]]+\]:\s*(\S+)/gm;

function checkPointer(context, target, kind) {
  if (skipTarget(target)) return;
  const pathTarget = cleanTarget(target);
  if (pathTarget === "") return;
  const candidates = kind.candidates(context, pathTarget);
  const found = candidates.some(
    (candidate) => pathInfo(candidate) || isGitIgnored(context.projectDirectory, candidate),
  );
  if (found) return;
  context.errors.push(
    `${relative(context.projectDirectory, context.filePath)}: ${kind.name} "${target}" does not point to an existing file.`,
  );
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

function isGitIgnored(projectDirectory, path) {
  const repositoryPath = relative(projectDirectory, path);
  if (repositoryPath.startsWith("..") || isAbsolute(repositoryPath)) return false;
  const gitCheck = spawnSync("git", ["check-ignore", "--quiet", "--", repositoryPath], { cwd: projectDirectory });
  if (gitCheck.status === 0) return true;
  if (gitCheck.status === 1) return false;
  return isListedInIgnoreFile(projectDirectory, repositoryPath);
}

function isListedInIgnoreFile(projectDirectory, repositoryPath) {
  const ignoreFile = join(projectDirectory, ".gitignore");
  if (!pathInfo(ignoreFile)?.isFile()) return false;
  return readFileSync(ignoreFile, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#") && !line.startsWith("!"))
    .some((pattern) => ignorePatternMatches(pattern, repositoryPath));
}

function ignorePatternMatches(pattern, repositoryPath) {
  const cleanedPattern = pattern.replace(/^\/+|\/+$/g, "");
  if (cleanedPattern === "") return false;
  const escapedPattern = cleanedPattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`(?:^|/)${escapedPattern}(?:/|$)`).test(repositoryPath);
}

const LINK_POINTER = { name: "link", candidates: linkCandidates };

function linkCandidates(context, target) {
  return [resolve(dirname(context.filePath), target)];
}

const IMPORT_POINTER = { name: "import", candidates: importCandidates };

function importCandidates(context, target) {
  return [...new Set([resolve(dirname(context.filePath), target), resolve(context.projectDirectory, target)])];
}

function documentationMentions(text) {
  return [...text.matchAll(INLINE_CODE_PATTERN)]
    .map((match) => match[1].trim())
    .filter((target) => DOCS_MENTION_PATTERN.test(target));
}

const DOCS_MENTION_PATTERN = /^\.?\/?docs\/[\w./-]+\.md$/;

const MENTION_POINTER = { name: "mention", candidates: mentionCandidates };

function mentionCandidates(context, target) {
  return [resolve(context.projectDirectory, target)];
}

export { checkAgentInstructions };
