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
  for (const target of importsIn(pointerText(agentsPath))) {
    if (!isSelfImport(target)) continue;
    const name = withoutDotSlash(target);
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

function pointerText(filePath) {
  return withoutInlineCode(agentText(filePath));
}

function withoutInlineCode(text) {
  return text.replace(INLINE_CODE_PATTERN, "");
}

const INLINE_CODE_PATTERN = /`([^`\n]*)`/g;

function agentText(filePath) {
  return stripCodeBlocks(readFileSync(filePath, "utf8"));
}

function stripCodeBlocks(text) {
  const lines = text.split(/\r?\n/);
  const kept = [];
  let inList = false;
  let index = 0;
  while (index < lines.length) {
    const fence = openingFence(lines[index]);
    if (fence) {
      const closing = closingFence(lines, index + 1, fence);
      if (closing !== -1) {
        index = blankOutRange(kept, index, closing);
        continue;
      }
    }
    if (canStartIndentedCode(lines, index, inList)) {
      index = blankOutRange(kept, index, endOfIndentedCode(lines, index));
      continue;
    }
    inList = nextListState(lines[index], inList);
    kept.push(lines[index]);
    index += 1;
  }
  return kept.join("\n");
}

function openingFence(line) {
  const match = FENCE_PATTERN.exec(line);
  if (!match) return undefined;
  if (match[2].startsWith("`") && match[3].includes("`")) return undefined;
  return { character: match[2][0], length: match[2].length };
}

const FENCE_PATTERN = /^( {0,3})(`{3,}|~{3,})(.*)$/;

function closingFence(lines, startIndex, fence) {
  for (let index = startIndex; index < lines.length; index += 1) {
    const match = CLOSING_FENCE_PATTERN.exec(lines[index]);
    if (match && match[2][0] === fence.character && match[2].length >= fence.length) return index;
  }
  return -1;
}

const CLOSING_FENCE_PATTERN = /^( {0,3})(`+|~+)[ \t]*$/;

function blankOutRange(kept, startIndex, endIndex) {
  for (let index = startIndex; index <= endIndex; index += 1) kept.push("");
  return endIndex + 1;
}

function canStartIndentedCode(lines, index, inList) {
  return INDENTED_CODE_LINE_PATTERN.test(lines[index]) && !inList && previousLineIsBlank(lines, index);
}

const INDENTED_CODE_LINE_PATTERN = /^(?: {4}|\t)/;

function previousLineIsBlank(lines, index) {
  return index === 0 || isBlank(lines[index - 1]);
}

function isBlank(line) {
  return line.trim() === "";
}

function endOfIndentedCode(lines, startIndex) {
  let index = startIndex;
  while (index < lines.length && (INDENTED_CODE_LINE_PATTERN.test(lines[index]) || isBlank(lines[index]))) {
    index += 1;
  }
  return index - 1;
}

function nextListState(line, inList) {
  if (isBlank(line)) return inList;
  if (LIST_ITEM_PATTERN.test(line)) return true;
  if (/^\s/.test(line)) return inList;
  return false;
}

const LIST_ITEM_PATTERN = /^ {0,3}(?:[-*+]|\d{1,9}[.)])\s+/;

function isSelfImport(target) {
  return SELF_TARGETS.includes(withoutDotSlash(target));
}

const SELF_TARGETS = ["AGENTS.md", "CLAUDE.md"];

function withoutDotSlash(target) {
  return target.replace(/^\.\//, "");
}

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
  const text = agentText(context.filePath);
  const prose = withoutInlineCode(text);
  for (const target of markdownLinks(prose)) checkPointer(context, target, LINK_POINTER);
  const withoutLinks = prose.replace(LINK_PATTERN, "").replace(REFERENCE_LINK_PATTERN, "");
  for (const target of importsIn(withoutLinks)) checkPointer(context, target, IMPORT_POINTER);
  for (const target of documentationMentions(text)) checkPointer(context, target, MENTION_POINTER);
}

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
  return gitCheck.status === 0;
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
