import { isCustomElementDefine } from "./load-time.mjs";
import { definiteDependencies, describeItem } from "./model.mjs";

function findViolations(model, plan, options) {
  const { items, subject } = model;
  const violations = [];
  const add = (item, messageId, data = {}) => violations.push({ item, messageId, data: { name: describeItem(item), ...data } });

  for (const item of items) {
    if (item.kind === "preamble" && misplacedPreamble(items, item)) add(item, "mockPlacement");
    if (item.isInlineExport && item.kind !== "anchor" && item.declaration.type !== "TSModuleDeclaration") {
      if (options.inlineExports === "forbid") add(item, "inlineExport");
    }
    if (item.kind === "bottomExport" && items.slice(item.index + 1).some((later) => later.kind !== "bottomExport")) {
      add(item, "exportNotAtBottom");
    }
  }
  if (!subject) return violations;

  for (const item of items) {
    if (!isCustomElementDefineItem(item)) continue;
    for (const dependency of definiteDependencies(model, item)) {
      if (dependency.index > item.index) {
        add(dependency, "outOfOrder", { previous: describeItem(item) });
      }
    }
  }

  for (const item of items.slice(0, subject.index)) {
    if (!["decl", "type"].includes(item.kind) || plan.pinned.has(item) || item === plan.smallType) continue;
    add(item, item.kind === "type" ? "typeAbove" : "helperAbove");
  }

  const actual = items.slice(subject.index + 1).filter((item) => plan.tail.includes(item));
  const position = (item) => plan.tail.indexOf(item);
  for (let index = 1; index < actual.length; index += 1) {
    if (position(actual[index]) < position(actual[index - 1])) {
      add(actual[index], "outOfOrder", { previous: describeItem(actual[index - 1]) });
    }
  }
  return violations;
}

function misplacedPreamble(items, preamble) {
  return items.some(
    (other) =>
      (other.index < preamble.index && !["directive", "import", "preamble"].includes(other.kind)) ||
      (other.index > preamble.index && other.kind === "import"),
  );
}

function isCustomElementDefineItem(item) {
  return (
    item.node.type === "ExpressionStatement" &&
    item.node.expression.type === "CallExpression" &&
    isCustomElementDefine(item.node.expression.callee)
  );
}

export { findViolations };
