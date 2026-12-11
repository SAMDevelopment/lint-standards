import { rootCalleeName } from "./load-time.mjs";

function findSubject(model) {
  if (model.isTestFile) {
    return model.items.find(
      (item) =>
        item.kind === "anchor" &&
        item.node.type === "ExpressionStatement" &&
        TEST_ROOTS.has(rootCalleeName(item.node.expression)),
    );
  }
  const fileSubject = findFileSubject(model);
  if (fileSubject) return fileSubject;
  for (const item of model.items) {
    if (item.isInlineExport) return item;
    if (item.kind === "bottomExport") {
      const subject = exportedSubject(model, item);
      if (subject) return subject;
    }
  }
  return model.items.find((item) => item.kind === "anchor" && item.node.type === "ExpressionStatement");
}

const TEST_ROOTS = new Set(["describe", "it", "test", "suite"]);

function findFileSubject(model) {
  const target = normalizeFileName(model.filename);
  if (!target) return undefined;
  const { entries, valueExports } = exportEntries(model);
  const match = entries.find(
    (entry) => !entry.isType && normalizeName(entry.name) === target,
  );
  if (match) return match.item;
  if (valueExports) return undefined;
  const typeMatch = entries.find(
    (entry) => entry.isType && normalizeName(entry.name) === target,
  );
  return typeMatch?.item;
}

function normalizeFileName(filename) {
  if (!filename || filename.startsWith("<")) return undefined;
  const base = filename.split(/[\\/]/).at(-1) ?? "";
  return normalizeName(base.replace(/\.[^.]*$/, "")) || undefined;
}

function normalizeName(name) {
  return typeof name === "string" ? name.replace(/[^A-Za-z0-9]/g, "").toLowerCase() : "";
}

function exportEntries(model) {
  const entries = [];
  let hasValueExport = false;

  for (const item of model.items) {
    const statement = item.node;
    if (statement.type === "TSExportAssignment") {
      hasValueExport = true;
      continue;
    }
    if (statement.type === "ExportAllDeclaration") {
      hasValueExport ||= statement.exportKind !== "type";
      continue;
    }
    if (statement.type === "ExportDefaultDeclaration") {
      hasValueExport = true;
      entries.push(...entriesForItem(model, item));
      continue;
    }
    if (statement.type === "ExportNamedDeclaration") {
      if (statement.source) hasValueExport ||= statementExportsValue(statement);
      else if (statement.declaration) hasValueExport ||= item.kind !== "type";
      else hasValueExport ||= statementExportsValue(statement);
      entries.push(...entriesForItem(model, item));
      continue;
    }
    entries.push(...entriesForItem(model, item));
  }

  return { entries, valueExports: hasValueExport || entries.some((entry) => !entry.isType) };
}

function entriesForItem(model, item) {
  const statement = item.node;
  if (statement.type === "ExportDefaultDeclaration") {
    const name =
      statement.declaration.type === "Identifier" ? statement.declaration.name : statement.declaration.id?.name;
    return name ? [{ item: itemForName(model, name) ?? item, name, isType: false }] : [];
  }
  if (statement.type !== "ExportNamedDeclaration" || statement.source) return [];
  if (statement.declaration) return namedEntries(item, item.names);
  return statement.specifiers.flatMap((specifier) => {
    const target = itemForName(model, specifier.local.name);
    if (!target) return [];
    const isType = statement.exportKind === "type" || specifier.exportKind === "type" || target.kind === "type";
    const name =
      specifier.exported.name === "default"
        ? specifier.local.name
        : (specifier.exported.name ?? specifier.exported.value);
    return [{ item: target, name, isType }];
  });
}

function itemForName(model, name) {
  const matches = model.items.filter((item) => item.names.includes(name));
  return matches.find((item) => item.kind !== "type") ?? matches[0];
}

function namedEntries(item, names) {
  return names.map((name) => ({ item, name, isType: item.kind === "type" }));
}

function statementExportsValue(statement) {
  if (statement.exportKind === "type") return false;
  if (statement.specifiers.length === 0) return true;
  return statement.specifiers.some((specifier) => specifier.exportKind !== "type");
}

function exportedSubject(model, exportItem) {
  const statement = exportItem.node;
  const names = [];
  if (statement.type === "ExportDefaultDeclaration") names.push(statement.declaration.name);
  if (statement.type === "ExportNamedDeclaration" && !statement.source) {
    names.push(...statement.specifiers.map((specifier) => specifier.local.name));
  }
  const candidates = names
    .map((name) => model.items.find((item) => item.names.includes(name)))
    .filter(Boolean);
  return candidates.find((item) => item.kind === "decl") ?? candidates[0];
}

export { findSubject };
