const noComments = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Ban all comments. Only tooling directives and a license header at the top of the file are allowed.",
    },
    messages: {
      noComment:
        "Remove this comment. Code says what it does through its names and shape; a reason that needs writing down goes in an ADR.",
    },
    schema: [],
  },
  create(context) {
    return {
      "Program:exit"() {
        const sourceCode = context.sourceCode;
        const comments = sourceCode.getAllComments().filter((comment) => comment.type !== "Shebang");
        const structured = structuredLanguage(context.filename);
        const header = licenseHeader(sourceCode, comments, structured);

        for (const comment of comments) {
          if (header.has(comment)) continue;
          if (TOOLING_DIRECTIVE.test(comment.value) || ENVIRONMENT_PRAGMA.test(comment.value)) continue;
          if (structured && structuredAllowed(sourceCode, comment, structured)) continue;
          context.report({ loc: comment.loc, messageId: "noComment" });
        }
      },
    };
  },
};

function structuredLanguage(filename) {
  if (/\.ya?ml$/i.test(filename)) return "yaml";
  if (/\.toml$/i.test(filename)) return "toml";
  return undefined;
}

function licenseHeader(sourceCode, comments, language) {
  const firstToken = sourceCode.getFirstToken(sourceCode.ast, { includeComments: false });
  const limit = firstToken ? firstToken.range[0] : Number.POSITIVE_INFINITY;
  const group = [];

  for (const comment of comments) {
    if (comment.range[0] >= limit) break;
    const previous = group.at(-1);
    if (previous && !adjacent(sourceCode, previous, comment)) break;
    if (!previous && !startsFile(sourceCode, comment)) break;
    group.push(comment);
  }

  const text = group.map((comment) => comment.value).join("\n");
  const pattern = language ? STRUCTURED_LICENSE_HEADER : LICENSE_HEADER;
  return new Set(pattern.test(text) ? group : []);
}

function adjacent(sourceCode, previous, comment) {
  const between = sourceCode.text.slice(previous.range[1], comment.range[0]);
  return (between.match(/\n/g) ?? []).length <= 1;
}

function startsFile(sourceCode, comment) {
  const before = sourceCode.text.slice(0, comment.range[0]);
  return before.replace(/^#!.*\n/, "").trim() === "";
}

const STRUCTURED_LICENSE_HEADER =
  /^(?:\s|\*)*(?:copyright\b|licensed under\b|spdx-license-identifier\b|mit license\b|apache license\b|gnu (?:general public|lesser general public) license\b)/i;

const LICENSE_HEADER = /copyright|licen[sc]e|SPDX-License-Identifier/i;

const TOOLING_DIRECTIVE =
  /^\s*(eslint-disable(-next-line|-line)?|eslint-enable|@ts-expect-error|@ts-ignore)(\s|$)/;

const ENVIRONMENT_PRAGMA = /^\s*\*?\s*@(vitest|jest)-environment(\s|$)/;

function structuredAllowed(sourceCode, comment, language) {
  if (TOOL_COMMENT.test(comment.value)) return true;
  if (SCHEMA_DIRECTIVE.test(comment.value)) return true;
  if (ANCHORED_DIRECTIVE.test(comment.value)) return true;
  if (VIM_MODELINE.test(comment.value) || EMACS_MODELINE.test(comment.value)) return true;
  return language === "yaml" && pinnedActionVersion(sourceCode, comment);
}

const TOOL_COMMENT =
  /^\s*(?:prettier-ignore(?:-start|-end)?|yamllint\s+(?:disable|enable)\b.*|zizmor:\s*ignore(?:\[[^\]]*\])?.*|renovate:\s*datasource=\S+.*|x-release-please-version|code:\s*language=\S+.*|checkov:skip=\S+.*|gitleaks:allow|noqa\b.*|cspell:.*|trivy:ignore:.*)$/i;

const SCHEMA_DIRECTIVE = /^\s*(?:yaml-language-server:\s*\$schema=https?:\/\/\S+|\$schema[:=]\s*https?:\/\/\S+|toml-schema\s+https?:\/\/\S+)\s*$/i;

const ANCHORED_DIRECTIVE = /^(?::schema\s+https?:\/\/\S+|:tombi\s+\S)/i;

const VIM_MODELINE = /^\s*vim?:\s*(?:set\s+\S|(?:ft|filetype|syntax)=)/i;

const EMACS_MODELINE = /^\s*-\*-\s*(?:[\w-]+\s*:\s*[^;]+(?:;\s*[^;]+)*|[\w-]+)\s*-\*-/;

function pinnedActionVersion(sourceCode, comment) {
  if (!VERSION_LABEL.test(comment.value)) return false;
  const line = sourceCode.lines[comment.loc.start.line - 1] ?? "";
  return PINNED_ACTION.test(line.slice(0, comment.loc.start.column));
}

const VERSION_NUMBER = /v?\d+(?:\.\d+)*(?:[-+][0-9A-Za-z.-]+)?/;

const VERSION_LABEL = new RegExp(`^\\s*(?:${VERSION_NUMBER.source}|(?:release|tag)[=/]${VERSION_NUMBER.source})\\s*$`);

const PINNED_ACTION =
  /(?:^|[\s-])(?:"uses"|uses)\s*:\s*[^\s#]+@(?:[0-9a-f]{40}|sha256:[0-9a-f]{64})\s*$/i;

export { noComments };
