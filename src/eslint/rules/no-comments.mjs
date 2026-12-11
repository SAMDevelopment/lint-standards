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
        const header = licenseHeader(sourceCode, comments);

        for (const comment of comments) {
          if (header.has(comment)) continue;
          if (isDirective(comment)) continue;
          if (structured && structuredAllowed(sourceCode, comment, structured)) continue;
          if (!structured && scriptDirective(sourceCode, comment)) continue;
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

function licenseHeader(sourceCode, comments) {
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

  const prose = group.filter((comment) => !isDirective(comment) && !scriptDirective(sourceCode, comment));
  const text = prose.map((comment) => comment.value).join("\n");
  return new Set(licenseOnly(text) ? prose : []);
}

function adjacent(sourceCode, previous, comment) {
  const between = sourceCode.text.slice(previous.range[1], comment.range[0]);
  return (between.match(/\n/g) ?? []).length <= 1;
}

function startsFile(sourceCode, comment) {
  const before = sourceCode.text.slice(0, comment.range[0]);
  return before.replace(/^#!.*\n/, "").trim() === "";
}

function isDirective(comment) {
  return TOOLING_DIRECTIVE.test(comment.value) || ENVIRONMENT_PRAGMA.test(comment.value);
}

const TOOLING_DIRECTIVE =
  /^\s*(eslint-disable(-next-line|-line)?|eslint-enable|@ts-expect-error|@ts-ignore)(\s|$)/;

const ENVIRONMENT_PRAGMA = /^\s*\*?\s*@(vitest|jest)-environment(\s|$)/;

function scriptDirective(sourceCode, comment) {
  if (SCRIPT_DIRECTIVE.test(comment.value)) return true;
  if (comment.type === "Block") return BLOCK_DIRECTIVE.test(comment.value);
  return REFERENCE_DIRECTIVE.test(comment.value) && precedesCode(sourceCode, comment);
}

const SCRIPT_DIRECTIVE =
  /^\s*(?:prettier-ignore|(?:(?:v8|c8) ignore (?:next(?: \d+)?|if|else|start|stop|file)|istanbul ignore (?:next|if|else|file))(?: -- @preserve)?)\s*$/;

const WEBPACK_VALUE = String.raw`(?:"[^"]*"|'[^']*'|\[[^\]]*\]|/(?:\\.|[^/\\])+/[a-z]*|true|false|-?\d+)`;

const WEBPACK_KEY = "webpack(?:ChunkName|Prefetch|Preload|FetchPriority|Mode|Include|Exclude|Exports|Ignore)";

const WEBPACK_OPTION = `${WEBPACK_KEY}:\\s*${WEBPACK_VALUE}`;

const BLOCK_DIRECTIVE = new RegExp(`^\\s*(?:@vite-ignore|[@#]__PURE__|${WEBPACK_OPTION}(?:\\s*,\\s*${WEBPACK_OPTION})*)\\s*$`);

const REFERENCE_DIRECTIVE =
  /^\/\s*<reference\s+(?:path|types|lib|no-default-lib)=(?:"[^"]*"|'[^']*')(?:\s+(?:resolution-mode|preserve)=(?:"[^"]*"|'[^']*'))*\s*\/>\s*$/;

function precedesCode(sourceCode, comment) {
  const firstToken = sourceCode.getFirstToken(sourceCode.ast, { includeComments: false });
  return !firstToken || comment.range[0] < firstToken.range[0];
}

function licenseOnly(text) {
  const lines = text.split("\n").map((line) => line.replace(/^!?\s*\*?\s*/, "").trim());
  return lines.every(
    (line) => line === "" || LICENSE_LINES.some((pattern) => pattern.test(line)),
  );
}

const LICENSE_LINES = [
  /^spdx-(?:filecopyrighttext|license-identifier)\s*:\s*\S.*$/i,
  /^copyright\s+(?:(?:\(c\)|©)\s*)?\d{4}(?:\s*[-,]\s*\d{4})*(?:[\s,.].*)?$/i,
  /^[Cc]opyright\s+(?:\(c\)|©)(?:\s*[A-Z][\w&.,'’-]*)*(?:\s*<[^\s<>@]+@[^\s<>@]+>)?$/,
  /^[Cc]opyright\s+[A-Z][\w&.,'’-]*(?:\s+[A-Z][\w&.,'’-]*)*(?:\s*<[^\s<>@]+@[^\s<>@]+>)?$/,
  /^@(?:license|preserve)\b.*$/,
  /^(?:the\s+)?(?:mit|apache|gnu|gpl|lgpl|agpl|mozilla public|mpl|bsd|isc|unlicense)\b[^\n]*licen[sc]e\b(?:\s*\([^)]*\))?(?:\s*,?\s*(?:(?:version|v)\s*)?\d[\w.]*)?\s*$/i,
  /\blicensed under\b[^\n]*\b(?:mit|apache|gnu|gpl|lgpl|agpl|mozilla|mpl|bsd|isc|unlicense)\b[^\n]*$/i,
  /^licensed to the apache\b[^\n]*$/i,
  /^all rights reserved\.?$/i,
];

function structuredAllowed(sourceCode, comment, language) {
  if (TOOL_COMMENT.test(comment.value)) return true;
  if (SCHEMA_DIRECTIVE.test(comment.value)) return true;
  if (ANCHORED_DIRECTIVE.test(comment.value)) return true;
  if (vimModeline(comment.value) || emacsModeline(comment.value)) return true;
  return language === "yaml" && pinnedActionVersion(sourceCode, comment);
}

const TOOL_COMMENT = new RegExp(
  `^\\s*(?:${[
    "prettier-ignore(?:-start|-end)?",
    "yamllint\\s+(?:disable|enable)(?:-line|-file)?(?:\\s+rule:\\S+)*",
    "zizmor:\\s*ignore(?:\\[[^\\]]*\\])?",
    "renovate:\\s*(?:[A-Za-z][\\w-]*=\\S+\\s*)+",
    "x-release-please-version",
    "code:\\s*language=\\S+(?:\\s+[A-Za-z][\\w-]*=\\S+)*",
    "checkov:skip=[\\w-]+(?::.*)?",
    "gitleaks:allow",
    "noqa(?::\\s*[A-Z]+\\d+(?:[,\\s]+[A-Z]+\\d+)*)?",
    "cspell:\\s*(?:(?:ignore|ignoreRegExp|words|flagWords|dictionaries|dictionaryDefinitions)\\b.*|(?:disable|enable|locale)\\s*)",
    "trivy:ignore:\\S+",
  ].join("|")})\\s*$`,
  "i",
);

const SCHEMA_DIRECTIVE = /^\s*(?:yaml-language-server:\s*\$schema=\S+|\$schema[:=]\s*\S+|toml-schema\s+\S+)\s*$/i;

const ANCHORED_DIRECTIVE =
  /^(?::schema\s+\S+\s*$|:tombi\s+[\w.-]+\s*=\s*\S+(?:\s*,\s*[\w.-]+\s*=\s*\S+)*\s*$)/i;

function vimModeline(value) {
  const match = /^\s*vim?:\s*(.*?)\s*$/i.exec(value);
  if (!match) return false;
  const body = match[1]
    .replace(/^set\s+/i, "")
    .replace(/:\s*$/, "")
    .trim();
  const tokens = body.split(/[\s:]+/).filter(Boolean);
  if (tokens.length === 0) return false;
  for (const token of tokens) {
    const option = /^([A-Za-z][A-Za-z0-9_-]*)(?:=([^\s:]+))?$/.exec(token);
    if (!option) return false;
    if (option[2] === undefined && !VIM_FLAGS.has(option[1].toLowerCase())) return false;
  }
  return true;
}

const VIM_FLAGS = new Set([
  "ai",
  "autoindent",
  "et",
  "expandtab",
  "list",
  "noai",
  "noautoindent",
  "noet",
  "noexpandtab",
  "nofixendofline",
  "nolist",
  "nonumber",
  "norelativenumber",
  "nospell",
  "nowrap",
  "number",
  "paste",
  "relativenumber",
  "spell",
  "wrap",
]);

function emacsModeline(value) {
  const match = /^\s*-\*-\s*(.*?)\s*-\*-\s*$/.exec(value);
  if (!match) return false;
  const body = match[1].trim();
  if (/^[A-Za-z][\w+-]*$/.test(body)) return true;
  return body.split(";").every((part) => {
    const entry = /^\s*([\w-]+)\s*:\s*(?:\S+|"[^"]*")\s*$/.exec(part);
    return entry !== null && EMACS_VARIABLES.has(entry[1].toLowerCase());
  });
}

const EMACS_VARIABLES = new Set([
  "buffer-read-only",
  "coding",
  "compile-command",
  "end",
  "eval",
  "fill-column",
  "indent-tabs-mode",
  "mode",
  "sentence-end-double-space",
  "tab-width",
]);

function pinnedActionVersion(sourceCode, comment) {
  if (!VERSION_LABEL.test(comment.value)) return false;
  const line = sourceCode.lines[comment.loc.start.line - 1] ?? "";
  return PINNED_ACTION.test(line.slice(0, comment.loc.start.column));
}

const VERSION_NUMBER = /v?\d+(?:\.\d+)*(?:[-+][0-9A-Za-z.-]+)*/;

const VERSION_LABEL = new RegExp(
  `^\\s*(?:(?:codeql-bundle-)?${VERSION_NUMBER.source}|(?:release|tag)[=/]${VERSION_NUMBER.source})\\s*$`,
);

const PINNED_ACTION =
  /^\s*(?:-\s+)?(?:\{\s*|,\s*)?(?:"uses"|'uses'|uses)\s*:\s*(?:"[^"\s#]+@(?:[0-9a-f]{40}|sha256:[0-9a-f]{64})"|'[^'\s#]+@(?:[0-9a-f]{40}|sha256:[0-9a-f]{64})'|[^\s#]+@(?:[0-9a-f]{40}|sha256:[0-9a-f]{64}))\s*$/i;

export { noComments };
