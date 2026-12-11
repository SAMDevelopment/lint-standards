import { builtinRules } from "eslint/use-at-your-own-risk";
import unicornPlugin from "eslint-plugin-unicorn";
import { noComments } from "./rules/no-comments.mjs";
import { stepdown } from "./rules/stepdown/index.mjs";

const preventAbbreviations = {
  ...unicornPlugin.rules["prevent-abbreviations"],
  create(context) {
    const guarded = Object.create(context, {
      report: {
        value: (descriptor) => {
          if (skipsAbbreviationReport(descriptor.node, context.filename)) return;
          context.report(descriptor);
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
    "no-restricted-imports": builtinRules.get("no-restricted-imports"),
    "no-restricted-properties": builtinRules.get("no-restricted-properties"),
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

export { plugin };
