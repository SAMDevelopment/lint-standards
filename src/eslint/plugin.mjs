import unicornPlugin from "eslint-plugin-unicorn";
import { noComments } from "./rules/no-comments.mjs";
import { stepdown } from "./rules/stepdown.mjs";

const preventAbbreviations = {
  ...unicornPlugin.rules["prevent-abbreviations"],
  create(context) {
    const guarded = Object.create(context, {
      report: {
        value: (descriptor) => {
          if (skipsAbbreviationReport(descriptor.node, context.filename)) return;
          const adjusted = adjustAbbreviationReport(descriptor);
          if (adjusted) context.report(adjusted);
        },
        configurable: true,
        writable: true,
      },
    });
    return unicornPlugin.rules["prevent-abbreviations"].create(guarded);
  },
};

const plugin = {
  meta: { name: "lint-standards" },
  rules: {
    "no-comments": noComments,
    "prevent-abbreviations": preventAbbreviations,
    stepdown,
  },
};

function skipsAbbreviationReport(node, filename) {
  if (!node) return false;
  if (/\.d\.(?:ts|mts|cts)$/i.test(filename)) return true;
  if (isParameterPropertyName(node) || isEnumMemberName(node)) return true;
  return hasAmbientAncestor(node);
}

function isParameterPropertyName(node) {
  const parent = node.parent?.type === "AssignmentPattern" ? node.parent : node;
  return parent.parent?.type === "TSParameterProperty";
}

function isEnumMemberName(node) {
  return node.type === "TSEnumMember" || node.parent?.type === "TSEnumMember";
}

function hasAmbientAncestor(node) {
  let current = node.parent;
  while (current) {
    if (current.declare === true) return true;
    if (current.type === "TSModuleDeclaration" && (current.declare || current.global)) return true;
    current = current.parent;
  }
  return false;
}

function adjustAbbreviationReport(descriptor) {
  const name = descriptor.data?.discouragedName;
  if (typeof name !== "string") return descriptor;
  const words = splitNameWords(name);
  if (words.length < 2) return descriptor;
  const allowedWords = words.filter((word) => ALLOWED_NAME_PARTS.has(word));
  if (allowedWords.length === 0) return descriptor;
  if (descriptor.messageId === "replace") {
    const replacement = descriptor.data.replacement;
    if (replacement === expectedAllowedReplacement(words)) return undefined;
    const rewritten = rewriteReplacement(replacement, allowedWords);
    return {
      ...descriptor,
      data: { ...descriptor.data, replacement: rewritten },
      fix: descriptor.fix ? (fixer) => descriptor.fix(rewritingFixer(fixer, replacement, rewritten)) : undefined,
    };
  }
  return descriptor;
}

function splitNameWords(name) {
  return name.split(/(?=\P{Lowercase_Letter})|(?<=\P{Letter})/u).filter(Boolean);
}

const ALLOWED_NAME_PARTS = new Map([
  ["Props", "Properties"],
  ["Ref", "Reference"],
]);

function expectedAllowedReplacement(words) {
  return words.map((word) => ALLOWED_NAME_PARTS.get(word) ?? word).join("");
}

function rewriteReplacement(replacement, allowedWords) {
  let rewritten = replacement;
  if (allowedWords.includes("Props")) rewritten = rewritten.replaceAll("Properties", "Props");
  if (allowedWords.includes("Ref")) {
    rewritten = rewritten.replace(/References?/g, (match) => (match === "References" ? match : "Ref"));
  }
  return rewritten;
}

function rewritingFixer(fixer, replacement, rewritten) {
  if (replacement === rewritten) return fixer;
  const methods = new Set([
    "insertTextAfter",
    "insertTextAfterRange",
    "insertTextBefore",
    "insertTextBeforeRange",
    "replaceText",
    "replaceTextRange",
  ]);
  return new Proxy(fixer, {
    get(target, property) {
      const value = target[property];
      if (typeof value !== "function" || !methods.has(property)) return value;
      return (...parameters) => {
        const last = parameters.length - 1;
        if (typeof parameters[last] === "string") {
          parameters[last] = parameters[last].replaceAll(replacement, rewritten);
        }
        return value.apply(target, parameters);
      };
    },
  });
}

export { plugin };
