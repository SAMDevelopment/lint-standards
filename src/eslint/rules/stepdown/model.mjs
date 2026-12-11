import { isTypeOnlyReference, rootCalleeName } from "./ast.mjs";
import { loadTimeAnalysis } from "./load-time.mjs";
import { findSubject } from "./subject.mjs";

function buildModel(sourceCode, program, { isTestFile, filename }) {
  const loadTime = loadTimeAnalysis(sourceCode, program, isTestFile);
  const items = groupStatements(program.body).map((statements, index) => {
    const item = createItem(sourceCode, statements, index, isTestFile);
    return { ...item, callable: isCallable(item.declaration, loadTime) };
  });
  const model = {
    sourceCode,
    items,
    usesByUser: usesBetween(items, loadTime),
    isTestFile,
    filename,
    ambient: ambientAccesses(sourceCode, items),
  };
  return { ...model, subject: findSubject(model) };
}

function groupStatements(body) {
  const groups = [];
  let overloads = [];
  for (const statement of body) {
    const declaration = unwrap(statement);
    if (declaration.type === "TSDeclareFunction" && declaration.id) {
      overloads.push(statement);
      continue;
    }
    const sameFunction =
      overloads.length > 0 &&
      declaration.type === "FunctionDeclaration" &&
      unwrap(overloads[0]).id.name === declaration.id?.name;
    if (sameFunction) {
      groups.push([...overloads, statement]);
    } else {
      overloads.forEach((overload) => groups.push([overload]));
      groups.push([statement]);
    }
    overloads = [];
  }
  overloads.forEach((overload) => groups.push([overload]));
  return groups;
}

function unwrap(statement) {
  const isWrapper =
    (statement.type === "ExportNamedDeclaration" || statement.type === "ExportDefaultDeclaration") &&
    statement.declaration;
  return isWrapper ? statement.declaration : statement;
}

function createItem(sourceCode, statements, index, isTestFile) {
  const node = statements.at(-1);
  const declaration = unwrap(node);
  const kind = classify(node, declaration, isTestFile);
  const scopeManager = sourceCode.scopeManager;
  const variables = ["decl", "type"].includes(kind)
    ? [...new Set(statements.flatMap((statement) => scopeManager.getDeclaredVariables(unwrap(statement))))].filter(
        isModuleVariable,
      )
    : [];
  const first = statements[0];
  const comments = index === 0 ? [] : sourceCode.getCommentsBefore(first).filter((comment) => isOwnLineComment(sourceCode, comment));

  return {
    index,
    node,
    statements,
    declaration,
    kind,
    variables,
    names: [...new Set(variables.map((variable) => variable.name))],
    start: comments.length > 0 ? comments[0].range[0] : first.range[0],
    end: statementEnd(sourceCode, node),
    lines: node.loc.end.line - first.loc.start.line + 1,
    isInlineExport: isInlineExport(node),
  };
}

function classify(statement, declaration, isTestFile) {
  if (statement.type === "ExpressionStatement" && typeof statement.directive === "string") return "directive";
  if (statement.type === "ImportDeclaration" || statement.type === "TSImportEqualsDeclaration") return "import";
  if (isBottomExport(statement)) return "bottomExport";
  if (isTestFile && isPreamble(statement)) return "preamble";
  if (declaration.type === "TSTypeAliasDeclaration" || declaration.type === "TSInterfaceDeclaration") {
    return isNamedDeclaration(declaration) ? "type" : "anchor";
  }
  const isValueDeclaration = [
    "FunctionDeclaration",
    "TSDeclareFunction",
    "ClassDeclaration",
    "VariableDeclaration",
    "TSEnumDeclaration",
    "TSModuleDeclaration",
  ].includes(declaration.type);
  return isValueDeclaration && isNamedDeclaration(declaration) ? "decl" : "anchor";
}

function isBottomExport(statement) {
  if (statement.type === "ExportAllDeclaration" || statement.type === "TSExportAssignment") return true;
  if (statement.type === "ExportNamedDeclaration") return !statement.declaration;
  return statement.type === "ExportDefaultDeclaration" && statement.declaration.type === "Identifier";
}

function isPreamble(statement) {
  if (statement.type === "ExpressionStatement") return isPreambleCall(statement.expression);
  if (statement.type !== "VariableDeclaration") return false;
  return statement.declarations.every(
    (declarator) => declarator.init && isPreambleCall(stripAwait(declarator.init)),
  );
}

function isPreambleCall(node) {
  return (
    node.type === "CallExpression" &&
    node.callee.type === "MemberExpression" &&
    node.callee.object.type === "Identifier" &&
    PREAMBLE_ROOTS.has(node.callee.object.name) &&
    node.callee.property.type === "Identifier" &&
    PREAMBLE_METHODS.has(node.callee.property.name)
  );
}

const PREAMBLE_ROOTS = new Set(["vi", "jest"]);

const PREAMBLE_METHODS = new Set(["mock", "unmock", "hoisted"]);

function stripAwait(node) {
  return node.type === "AwaitExpression" ? node.argument : node;
}

function isNamedDeclaration(declaration) {
  return declaration.type === "VariableDeclaration" || Boolean(declaration.id);
}

function isModuleVariable(variable) {
  return variable.scope.type === "module" || variable.scope.type === "global";
}

function isOwnLineComment(sourceCode, comment) {
  const lineStart = sourceCode.text.lastIndexOf("\n", comment.range[0] - 1) + 1;
  return sourceCode.text.slice(lineStart, comment.range[0]).trim() === "";
}

function statementEnd(sourceCode, statement) {
  const trailing = sourceCode.getCommentsAfter(statement).filter((comment) => comment.loc.start.line === statement.loc.end.line);
  return trailing.length > 0 ? trailing.at(-1).range[1] : statement.range[1];
}

function isInlineExport(statement) {
  return statement.type === "ExportNamedDeclaration" || statement.type === "ExportDefaultDeclaration"
    ? !isBottomExport(statement)
    : false;
}

function isCallable(declaration, loadTime) {
  if (["FunctionDeclaration", "TSDeclareFunction", "ClassDeclaration"].includes(declaration.type)) return true;
  if (declaration.type !== "VariableDeclaration") return false;
  if (
    declaration.declarations.some(
      (declarator) => declarator.init && ["ArrowFunctionExpression", "FunctionExpression", "ClassExpression"].includes(declarator.init.type),
    )
  ) {
    return true;
  }
  return declaration.declarations.some(
    (declarator) => declarator.init && loadTime.resolvesToCallable(declarator.init),
  );
}

function usesBetween(items, loadTime) {
  const usesByUser = new Map(items.map((item) => [item, []]));
  for (const target of items) {
    for (const variable of target.variables) {
      for (const reference of variable.references) {
        const position = reference.identifier.range[0];
        const user = items.find((item) => position >= item.start && position < item.end);
        if (!user || user === target) continue;
        usesByUser.get(user).push({
          target,
          position,
          definite: loadTime.isDefiniteLoad(reference),
          possible: loadTime.isPossibleLoad(reference),
          write: isMutationReference(reference),
        });
      }
    }
  }
  for (const uses of usesByUser.values()) uses.sort((left, right) => left.position - right.position);
  return usesByUser;
}

function isMutationReference(reference) {
  if (reference.isWrite()) return true;
  const parent = reference.identifier.parent;
  if (parent?.type !== "MemberExpression" || parent.object !== reference.identifier) return false;
  const grandparent = parent.parent;
  if (grandparent?.type === "CallExpression" && grandparent.callee === parent) return true;
  if (grandparent?.type === "AssignmentExpression" && grandparent.left === parent) return true;
  if (grandparent?.type === "UpdateExpression") return true;
  return grandparent?.type === "UnaryExpression" && grandparent.operator === "delete";
}

function ambientAccesses(sourceCode, items) {
  const declared = new Set(items.flatMap((item) => item.variables));
  const reads = new Map(items.map((item) => [item, new Set()]));
  const writes = new Map(items.map((item) => [item, new Set()]));
  const references = sourceCode.scopeManager.scopes.flatMap((scope) => scope.references);
  for (const reference of references) {
    if (!isAmbientReference(reference, declared)) continue;
    const item = itemAt(items, reference.identifier.range[0]);
    if (!item) continue;
    const keys = ambientKeys(reference.identifier);
    keys.forEach((key) => reads.get(item).add(key));
    if (isAmbientWrite(reference)) keys.forEach((key) => writes.get(item).add(key));
  }
  return { reads, writes };
}

function isAmbientReference(reference, declared) {
  if (isTypeOnlyReference(reference)) return false;
  const variable = reference.resolved;
  if (!variable) return true;
  if (declared.has(variable)) return false;
  return variable.scope.type === "global";
}

function itemAt(items, position) {
  return items.find((item) => position >= item.start && position < item.end);
}

function ambientKeys(identifier) {
  const keys = [identifier.name];
  let node = identifier;
  while (node.parent?.type === "MemberExpression" && node.parent.object === node) {
    const property = memberPropertyName(node.parent);
    if (property === undefined) break;
    keys.push(`${keys.at(-1)}.${property}`);
    node = node.parent;
  }
  return keys;
}

function memberPropertyName(member) {
  if (!member.computed && member.property.type === "Identifier") return member.property.name;
  if (member.computed && member.property.type === "Literal") return String(member.property.value);
  return undefined;
}

function isAmbientWrite(reference) {
  if (reference.isWrite()) return true;
  let node = reference.identifier;
  while (node.parent?.type === "MemberExpression" && node.parent.object === node) node = node.parent;
  const parent = node.parent;
  if (parent?.type === "AssignmentExpression" && parent.left === node) return true;
  if (parent?.type === "UpdateExpression") return true;
  return parent?.type === "UnaryExpression" && parent.operator === "delete";
}

function definiteDependencies(model, user) {
  return collectDependencies(model, user, "definite");
}

function collectDependencies(model, user, field) {
  const found = new Set();
  const pending = model.usesByUser.get(user).filter((use) => use[field]).map((use) => use.target);
  while (pending.length > 0) {
    const target = pending.pop();
    if (found.has(target)) continue;
    found.add(target);
    if (target.callable) {
      pending.push(...model.usesByUser.get(target).filter((use) => use[field]).map((use) => use.target));
    }
  }
  return [...found].filter((item) => item !== user && isTemporalDeadZoneSensitive(item));
}

function isTemporalDeadZoneSensitive(item) {
  return item.kind === "decl" && ["VariableDeclaration", "ClassDeclaration", "TSEnumDeclaration"].includes(item.declaration.type);
}

function describeItem(item) {
  if (item.names.length > 0) return item.names.join(", ");
  const statement = item.node;
  if (statement.type === "ExpressionStatement") {
    const name = rootCalleeName(statement.expression);
    return name ? `${name}(...)` : "this statement";
  }
  if (isBottomExportOrDefault(statement)) return "this export";
  return "this statement";
}

function isBottomExportOrDefault(statement) {
  return statement.type.startsWith("Export");
}

export { buildModel, definiteDependencies, collectDependencies, describeItem, isInlineExport, statementEnd };
