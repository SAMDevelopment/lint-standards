import { rootCalleeName } from "./ast.mjs";
import { collectDependencies, definiteDependencies } from "./model.mjs";

function planLayout(model, options) {
  const { items, subject } = model;
  const plan = { safe: false, refusal: undefined, order: items, pinned: new Set(), smallType: undefined, tail: [] };
  if (!subject) return { ...plan, refusal: "the file has no main subject." };

  const anchors = items.filter((item) => item.kind === "anchor" && item !== subject);
  plan.pinned = pinnedAbove(model, [subject, ...anchors]);
  plan.smallType = subjectType(model, options);

  const stays = new Set([subject, plan.smallType, ...plan.pinned]);
  const head = items.filter(
    (item) => ["directive", "import", "preamble"].includes(item.kind) || stays.has(item) || (item.kind === "anchor" && item.index < subject.index),
  );
  const fixedHead = head.filter((item) => item !== plan.smallType && item !== subject);
  const headOrder = [
    ...fixedHead.filter((item) => item.kind === "directive"),
    ...fixedHead.filter((item) => item.kind === "import"),
    ...fixedHead.filter((item) => item.kind === "preamble"),
    ...fixedHead.filter((item) => !["directive", "import", "preamble"].includes(item.kind)),
  ];
  const placed = new Set([...headOrder, subject, plan.smallType]);
  const bottom = items.filter((item) => item.kind === "bottomExport");

  plan.tail = tailOrder(model, placed, bottom, [subject, plan.smallType, ...headOrder]);
  plan.order = [...headOrder, ...(plan.smallType ? [plan.smallType] : []), subject, ...plan.tail, ...bottom];
  plan.refusal = refusalFor(model, plan.order);
  plan.safe = plan.refusal === undefined;
  return plan;
}

function pinnedAbove(model, sources) {
  const pinned = new Set();
  const pending = sources.flatMap((source) => definiteDependencies(model, source));
  while (pending.length > 0) {
    const item = pending.pop();
    if (pinned.has(item) || sources.includes(item)) continue;
    pinned.add(item);
    pending.push(...definiteDependencies(model, item));
  }
  return pinned;
}

function subjectType(model, options) {
  const { items, subject, usesByUser } = model;
  if (subject.kind === "type") return undefined;
  const usedBySubject = new Set(usesByUser.get(subject).map((use) => use.target));
  const candidates = items.filter(
    (item) =>
      item.kind === "type" &&
      item.index < subject.index &&
      item.lines <= options.maxSubjectTypeLines &&
      usedBySubject.has(item),
  );
  return candidates.at(-1);
}

function tailOrder(model, placed, bottom, roots) {
  const { items, usesByUser, subject } = model;
  const order = [];
  const seen = new Set(placed);

  const emit = (item) => {
    if (seen.has(item)) return;
    seen.add(item);
    for (const dependency of definiteDependencies(model, item)) emit(dependency);
    order.push(item);
    visit(item);
  };
  const visit = (item) => {
    for (const use of usesByUser.get(item)) {
      if (use.target.kind === "decl" || use.target.kind === "type") emit(use.target);
    }
  };

  const tailAnchors = items.filter((item) => item.kind === "anchor" && item.index > subject.index && !seen.has(item));
  for (const anchor of tailAnchors) {
    for (const dependency of definiteDependencies(model, anchor)) emit(dependency);
    if (seen.has(anchor)) continue;
    seen.add(anchor);
    order.push(anchor);
  }
  [...roots.filter(Boolean), ...tailAnchors, ...bottom].forEach(visit);
  items.filter((item) => item.kind === "decl" || item.kind === "type").forEach(emit);

  return stylesLast(model, order);
}

function stylesLast(model, order) {
  const styled = order.filter(isStyledComponent);
  if (styled.length === 0) return order;
  const candidate = [...order.filter((item) => !styled.includes(item)), ...styled];
  return brokenDependency(model, candidate) ? order : candidate;
}

function isStyledComponent(item) {
  const declaration = item.declaration;
  if (item.kind !== "decl" || declaration.type !== "VariableDeclaration" || declaration.declarations.length !== 1) return false;
  const init = declaration.declarations[0].init;
  if (!init) return false;
  const expression = init.type === "TaggedTemplateExpression" ? init.tag : init.type === "CallExpression" ? init : undefined;
  return expression !== undefined && rootCalleeName(expression) === "styled";
}

function brokenDependency(model, order) {
  const original = new Map(model.items.map((item, index) => [item, index]));
  const positions = new Map(order.map((item, index) => [item, index]));
  for (const item of order) {
    const dependency = possibleDependencies(model, item).find(
      (candidate) =>
        positions.has(candidate) &&
        original.get(candidate) < original.get(item) &&
        positions.get(candidate) > positions.get(item),
    );
    if (dependency) return { item, dependency };
  }
  return undefined;
}

function possibleDependencies(model, user) {
  return collectDependencies(model, user, "possible");
}

function refusalFor(model, order) {
  if (!placesEveryStatement(model, order)) return "the fix could not rebuild the file with every statement in place.";
  const broken = brokenDependency(model, order);
  if (broken) {
    const [item, dependency] = [label(broken.item), label(broken.dependency)];
    return `${item} may use ${dependency} while the file loads, and the fix would declare ${dependency} below it.`;
  }
  const swap = swappedRun(model, order);
  if (!swap) return undefined;
  const [earlier, later] = [label(swap.left), label(swap.right)];
  return `the fix would move ${later} above ${earlier}, and one of them writes \`${swap.shared}\`, which the other uses.`;
}

function placesEveryStatement(model, order) {
  if (order.length !== model.items.length || new Set(order).size !== order.length) return false;
  const first = model.items[0];
  return first.kind !== "directive" || order[0] === first;
}

function label(item) {
  if (item.names.length > 0) return `\`${item.names.join(", ")}\``;
  return `the statement on line ${item.node.loc.start.line}`;
}

function swappedRun(model, order) {
  const original = new Map(model.items.map((item, index) => [item, index]));
  const positions = new Map(order.map((item, index) => [item, index]));
  const executed = model.items.filter(isExecutedItem);
  const reads = new Map(executed.map((item) => [item, executedTargets(model, item)]));
  const writes = new Map(executed.map((item) => [item, executedMutations(model, item)]));
  const ambientReads = new Map(executed.map((item) => [item, ambientReadKeys(model, item)]));
  const ambientWrites = new Map(executed.map((item) => [item, ambientWriteKeys(model, item)]));
  for (const [leftIndex, left] of executed.entries()) {
    for (const right of executed.slice(leftIndex + 1)) {
      if (original.get(left) < original.get(right) === positions.get(left) < positions.get(right)) continue;
      const shared =
        sharedWrite(left, right) ??
        sharedWrite(right, left) ??
        sharedAmbientWrite(left, right) ??
        sharedAmbientWrite(right, left);
      if (shared !== undefined) return { left, right, shared };
    }
  }
  return undefined;

  function sharedWrite(writer, reader) {
    const target = [...writes.get(writer)].find((value) => isMutableValue(value) && reads.get(reader).has(value));
    return target?.names.join(", ");
  }

  function sharedAmbientWrite(writer, reader) {
    const keys = [...ambientWrites.get(writer)].filter((key) => ambientReads.get(reader).has(key));
    return keys.toSorted((left, right) => right.length - left.length)[0];
  }
}

function isExecutedItem(item) {
  return ["anchor", "decl", "preamble"].includes(item.kind) && item.declaration.type !== "FunctionDeclaration";
}

function executedTargets(model, item) {
  const found = new Set();
  const pending = model.usesByUser.get(item).filter((use) => use.possible).map((use) => use.target);
  while (pending.length > 0) {
    const target = pending.pop();
    if (found.has(target)) continue;
    found.add(target);
    if (target.callable) pending.push(...model.usesByUser.get(target).filter((use) => use.possible).map((use) => use.target));
  }
  return found;
}

function executedMutations(model, item) {
  const found = new Set();
  const seen = new Set([item]);
  const queue = [item];
  while (queue.length > 0) {
    const current = queue.pop();
    for (const use of model.usesByUser.get(current)) {
      if (current === item && !use.possible) continue;
      if (use.write) found.add(use.target);
      if (use.target.callable && !seen.has(use.target)) {
        seen.add(use.target);
        queue.push(use.target);
      }
    }
  }
  return found;
}

function ambientReadKeys(model, item) {
  const found = new Set();
  const seen = new Set([item]);
  const pending = [item];
  while (pending.length > 0) {
    const current = pending.pop();
    model.ambient.reads.get(current).forEach((key) => found.add(key));
    for (const use of model.usesByUser.get(current)) {
      if (!use.possible || !use.target.callable || seen.has(use.target)) continue;
      seen.add(use.target);
      pending.push(use.target);
    }
  }
  return found;
}

function ambientWriteKeys(model, item) {
  const found = new Set();
  const seen = new Set([item]);
  const queue = [item];
  while (queue.length > 0) {
    const current = queue.pop();
    model.ambient.writes.get(current).forEach((key) => found.add(key));
    for (const use of model.usesByUser.get(current)) {
      if (current === item && !use.possible) continue;
      if (use.target.callable && !seen.has(use.target)) {
        seen.add(use.target);
        queue.push(use.target);
      }
    }
  }
  return found;
}

function isMutableValue(item) {
  if (item.kind !== "decl") return false;
  const declaration = item.declaration;
  if (["ClassDeclaration", "TSEnumDeclaration"].includes(declaration.type)) return true;
  if (declaration.type !== "VariableDeclaration") return false;
  return declaration.kind !== "const" || declaration.declarations.some((declarator) => isMutableInitializer(declarator.init));
}

function isMutableInitializer(init) {
  if (!init) return false;
  return ["ArrayExpression", "CallExpression", "NewExpression", "ObjectExpression", "TaggedTemplateExpression"].includes(
    init.type,
  );
}

export { planLayout };
