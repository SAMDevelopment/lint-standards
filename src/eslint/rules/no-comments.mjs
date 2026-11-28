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
        const header = licenseHeader(sourceCode, comments);
        const structured = structuredLanguage(context.filename);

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

  const text = group.map((comment) => comment.value).join("\n");
  return new Set(LICENSE_HEADER.test(text) ? group : []);
}

function adjacent(sourceCode, previous, comment) {
  const between = sourceCode.text.slice(previous.range[1], comment.range[0]);
  return (between.match(/\n/g) ?? []).length <= 1;
}

function startsFile(sourceCode, comment) {
  const before = sourceCode.text.slice(0, comment.range[0]);
  return before.replace(/^#!.*\n/, "").trim() === "";
}

const LICENSE_HEADER = /copyright|licen[sc]e|SPDX-License-Identifier/i;

function structuredLanguage(filename) {
  if (/\.ya?ml$/i.test(filename)) return "yaml";
  if (/\.toml$/i.test(filename)) return "toml";
  return undefined;
}

const TOOLING_DIRECTIVE =
  /^\s*(eslint-disable(-next-line|-line)?|eslint-enable|@ts-expect-error|@ts-ignore)(\s|$)/;

const ENVIRONMENT_PRAGMA = /^\s*\*?\s*@(vitest|jest)-environment(\s|$)/;

function structuredAllowed(sourceCode, comment, language) {
  if (EDITOR_SCHEMA.test(comment.value)) return true;
  return language === "yaml" && pinnedActionVersion(sourceCode, comment);
}

const EDITOR_SCHEMA = /^\s*(yaml-language-server\s*:|:schema\s|toml-schema\s|\$schema\s*=|vim?:|-\*-)/i;

function pinnedActionVersion(sourceCode, comment) {
  if (!VERSION_LABEL.test(comment.value)) return false;
  const line = sourceCode.lines[comment.loc.start.line - 1] ?? "";
  return PINNED_ACTION.test(line.slice(0, comment.loc.start.column));
}

const VERSION_LABEL = /^\s*v?\d+(\.\d+)*(-[0-9A-Za-z.-]+)?\s*$/;

const PINNED_ACTION = /uses:\s*[^\s#]+@[^\s#]+\s*$/;

export { noComments };
