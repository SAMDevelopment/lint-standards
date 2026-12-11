const stepdown = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Main subject first, helpers in first-use order below it, exports at the bottom (stepdown order).",
    },
    fixable: "code",
    messages: {
      helperAbove:
        "Declare `{{name}}` below the main subject. A value goes above it only when it is needed at load time.",
      typeAbove:
        "Declare `{{name}}` below the main subject. Only one small type describing the subject (props or signature) may sit directly above it.",
      outOfOrder:
        "Declare `{{name}}` above `{{previous}}`: helpers follow the main subject in first-use order, and styled components come after the other helpers.",
      inlineExport: "Export `{{name}}` from the bottom of the file instead of inline.",
      exportNotAtBottom: "Move this export to the bottom of the file.",
      mockPlacement: "Hoisted mocks go directly after the imports.",
    },
    schema: [
      {
        type: "object",
        properties: {
          testFilePattern: { type: "string" },
          maxSubjectTypeLines: { type: "integer", minimum: 1 },
          inlineExports: { enum: ["forbid", "allow"] },
        },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const options = {
      isTestFile: isTestFile(context),
      maxSubjectTypeLines: context.options[0]?.maxSubjectTypeLines ?? DEFAULT_MAX_SUBJECT_TYPE_LINES,
      inlineExports: context.settings["lint-standards"]?.inlineExports ?? context.options[0]?.inlineExports ?? "forbid",
    };
    return {
      "Program:exit"(program) {
        checkProgram(context, program, options);
      },
    };
  },
};

function isTestFile(context) {
  const pattern = context.options[0]?.testFilePattern;
  if (pattern) return new RegExp(pattern).test(context.filename);
  return context.settings["lint-standards"]?.testFile ?? new RegExp(DEFAULT_TEST_FILE_PATTERN).test(context.filename);
}

const DEFAULT_TEST_FILE_PATTERN = "\\.(test|spec)\\.[cm]?[jt]sx?$";

const DEFAULT_MAX_SUBJECT_TYPE_LINES = 10;

function checkProgram(context, program, options) {
  const sourceCode = context.sourceCode;
  const model = buildModel(sourceCode, program, options.isTestFile, options, context.filename);
  const plan = planLayout(model, options);
  const violations = findViolations(model, plan, options);
  if (violations.length === 0) return;

  const fix = plan.safe ? (fixer) => rebuild(fixer, program, model, plan) : undefined;
  violations.forEach((violation, index) =>
    context.report({
      node: violation.item.node,
      messageId: violation.messageId,
      data: violation.data,
      fix: index === 0 ? fix : undefined,
    }),
  );
}

function buildModel(sourceCode, program, isTestFile, options, filename) {
  const items = groupStatements(program.body).map((statements, index) =>
    createItem(sourceCode, statements, index, isTestFile),
  );
  const usesByUser = new Map(items.map((item) => [item, []]));
  const execution = loadTimeAnalysis(sourceCode, program, isTestFile);
  const isDefiniteLoad = (reference) => isDefiniteLoadReference(reference, execution);
  const isPossibleLoad = (reference) => isPossibleLoadReference(reference, execution);

  for (const target of items) {
    for (const variable of target.variables) {
      for (const reference of variable.references) {
        const position = reference.identifier.range[0];
        const user = items.find((item) => position >= item.start && position < item.end);
        if (!user || user === target) continue;
        usesByUser.get(user).push({
          target,
          position,
          definite: isDefiniteLoad(reference),
          possible: isPossibleLoad(reference),
          write: isMutationReference(reference),
        });
      }
    }
  }
  for (const uses of usesByUser.values()) uses.sort((left, right) => left.position - right.position);

  const model = {
    sourceCode,
    items,
    usesByUser,
    isTestFile,
    options,
    filename,
    execution,
    ambient: ambientAccesses(sourceCode, items),
  };
  model.subject = findSubject(model);
  return model;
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

function loadTimeAnalysis(sourceCode, program, isTestFile) {
  const references = sourceCode.scopeManager.scopes.flatMap((scope) => scope.references);
  const identifierReferences = new Map(references.map((reference) => [reference.identifier, reference]));
  const execution = {
    sourceCode,
    references,
    identifierReferences,
    program,
    isTestFile,
    hasTopLevelAwait: hasTopLevelAwait(program),
    deferred: new Set(),
    definite: new Set(),
  };
  findDeferredFunctions(execution);
  findDefiniteFunctions(execution);
  return execution;
}

function hasTopLevelAwait(program) {
  let found = false;
  forEachNode(program, (node) => {
    if (found || node.type !== "AwaitExpression" || enclosingFunction(node)) return;
    found = true;
  });
  return found;
}

function forEachNode(node, callback) {
  if (!node || typeof node.type !== "string") return;
  callback(node);
  for (const key of Object.keys(node)) {
    if (key === "parent") continue;
    const value = node[key];
    if (Array.isArray(value)) value.forEach((child) => forEachNode(child, callback));
    else if (value && typeof value.type === "string") forEachNode(value, callback);
  }
}

function enclosingFunction(node) {
  let current = node.parent;
  while (current) {
    if (FUNCTION_TYPES.has(current.type)) return current;
    current = current.parent;
  }
  return undefined;
}

const FUNCTION_TYPES = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);

function findDeferredFunctions(execution) {
  const deferred = execution.deferred;
  const candidates = [];
  forEachNode(execution.program, (node) => {
    if (!FUNCTION_TYPES.has(node.type)) return;
    const variable = ownerVariable(node, execution);
    if (!variable) return;
    candidates.push({ node, variable });
    deferred.add(node);
  });
  seedDeferredTestCallbacks(execution, deferred);

  let changed = true;
  while (changed) {
    changed = false;
    for (const { node, variable } of candidates) {
      if (!deferred.has(node)) continue;
      if (variable.references.every((reference) => isDeferredReference(reference, deferred))) continue;
      deferred.delete(node);
      changed = true;
    }
  }
}

function ownerVariable(node, execution) {
  if (node.type === "FunctionDeclaration") {
    return node.id ? declaredVariable(execution.sourceCode, node, node.id.name) : undefined;
  }
  const parent = node.parent;
  if (parent?.type === "VariableDeclarator" && parent.init === node && parent.id.type === "Identifier") {
    return declaredVariable(execution.sourceCode, parent.parent, parent.id.name);
  }
  return containerVariable(node, execution);
}

function declaredVariable(sourceCode, node, name) {
  return sourceCode.getDeclaredVariables(node).find((variable) => variable.name === name);
}

function containerVariable(node, execution) {
  const parent = node.parent;
  if (parent?.type === "MethodDefinition" && parent.value === node) {
    return declarationVariable(parent.parent?.parent, execution);
  }
  if (parent?.type === "Property" && parent.value === node && parent.parent?.type === "ObjectExpression") {
    return declarationVariable(parent.parent, execution);
  }
  return undefined;
}

function declarationVariable(node, execution) {
  if (!node) return undefined;
  if (node.type === "ClassDeclaration" && node.id) {
    return declaredVariable(execution.sourceCode, node, node.id.name);
  }
  if (node.type !== "ClassExpression" && node.type !== "ObjectExpression") return undefined;
  const parent = node.parent;
  if (parent?.type === "VariableDeclarator" && parent.init === node && parent.id.type === "Identifier") {
    return declaredVariable(execution.sourceCode, parent.parent, parent.id.name);
  }
  return undefined;
}

function seedDeferredTestCallbacks(execution, deferred) {
  if (!execution.isTestFile || execution.hasTopLevelAwait) return;
  forEachNode(execution.program, (node) => {
    if (node.type !== "CallExpression" || !DEFERRED_TEST_ROOTS.has(rootCalleeName(node.callee))) return;
    for (const argument of node.arguments) {
      if (FUNCTION_TYPES.has(argument.type)) deferred.add(argument);
    }
  });
}

const DEFERRED_TEST_ROOTS = new Set([
  "after",
  "afterAll",
  "afterEach",
  "before",
  "beforeAll",
  "beforeEach",
  "it",
  "setup",
  "teardown",
  "test",
]);

function rootCalleeName(node) {
  let current = node;
  while (current) {
    if (current.type === "Identifier") return current.name;
    if (current.type === "CallExpression") current = current.callee;
    else if (current.type === "MemberExpression") current = current.object;
    else return undefined;
  }
  return undefined;
}

function isDeferredReference(reference, deferred) {
  if (isTypeOnlyReference(reference)) return true;
  if (isDeclarationName(reference.identifier)) return true;
  let node = reference.identifier;
  while (node.parent) {
    const parent = node.parent;
    if (parent.type === "ExportNamedDeclaration") {
      if (parent.specifiers.includes(node)) return true;
    } else if (parent.type === "ExportDefaultDeclaration") {
      if (parent.declaration === node && node.type === "Identifier") return true;
    } else if (
      FUNCTION_TYPES.has(parent.type) ||
      parent.type === "ClassDeclaration" ||
      parent.type === "ClassExpression"
    ) {
      if (deferred.has(parent)) return true;
    }
    node = parent;
  }
  return false;
}

function isTypeOnlyReference(reference) {
  if (reference.isTypeReference) return true;
  let node = reference.identifier;
  while (node.parent && node.parent.type !== "Program") {
    if (node.parent.type === "TSTypeQuery" || node.parent.type === "TSTypeAnnotation") return true;
    node = node.parent;
  }
  return false;
}

function isDeclarationName(node) {
  const parent = node.parent;
  if (!parent) return false;
  if (parent.type === "VariableDeclarator") return parent.id === node;
  if (parent.type === "FunctionDeclaration" || parent.type === "FunctionExpression") return parent.id === node;
  if (parent.type === "ClassDeclaration" || parent.type === "ClassExpression") return parent.id === node;
  return parent.type === "TSEnumDeclaration" && parent.id === node;
}

function findDefiniteFunctions(execution) {
  let changed = true;
  while (changed) {
    changed = false;
    forEachNode(execution.program, (node) => {
      if (!isDefiniteLoadNode(node, execution)) return;
      if (node.type === "CallExpression") changed = addDefiniteCall(node, execution) || changed;
      else if (node.type === "NewExpression") changed = addDefiniteNew(node, execution) || changed;
      else if (node.type === "TaggedTemplateExpression") {
        changed = addDefiniteCallables(node.tag, execution) || changed;
      } else if (node.type === "MemberExpression") {
        changed = addDefiniteGetterRead(node, execution) || changed;
      } else if (node.type === "TemplateLiteral") {
        changed = addDefiniteStringConversions(node, execution) || changed;
      } else if (node.type === "ClassDeclaration" || node.type === "ClassExpression") {
        changed = addDefiniteNode(node, execution) || changed;
      }
    });
  }
}

function isDefiniteLoadNode(node, execution) {
  let current = node.parent;
  while (current) {
    if (FUNCTION_TYPES.has(current.type)) {
      if (!execution.definite.has(current)) return false;
    } else if (current.type === "ClassDeclaration" || current.type === "ClassExpression") {
      if (!execution.definite.has(current)) return false;
    } else if (current.type === "PropertyDefinition" && !current.static) {
      const owner = enclosingClass(current);
      if (!owner || !execution.definite.has(owner)) return false;
    }
    current = current.parent;
  }
  return true;
}

function enclosingClass(node) {
  let current = node.parent;
  while (current) {
    if (current.type === "ClassDeclaration" || current.type === "ClassExpression") return current;
    current = current.parent;
  }
  return undefined;
}

function addDefiniteCall(call, execution) {
  let changed = addDefiniteCallables(call.callee, execution);
  changed = addDefiniteCallArguments(call, execution) || changed;
  changed = addDefiniteConstruction(call, execution) || changed;
  return changed;
}

function addDefiniteCallables(node, execution) {
  let changed = false;
  for (const callable of resolveCallables(node, execution)) changed = addDefiniteNode(callable, execution) || changed;
  return changed;
}

function resolveCallables(node, execution, seen = new Set()) {
  if (!node || typeof node.type !== "string" || seen.has(node)) return [];
  if (FUNCTION_TYPES.has(node.type) || node.type === "ClassDeclaration" || node.type === "ClassExpression") {
    return [node];
  }
  if (node.type === "Identifier") {
    const reference = execution.identifierReferences.get(node);
    return resolveVariableCallables(reference?.resolved, execution, seen);
  }
  if (node.type === "SequenceExpression") return resolveCallables(node.expressions.at(-1), execution, seen);
  if (node.type === "ConditionalExpression") {
    return [
      ...resolveCallables(node.consequent, execution, seen),
      ...resolveCallables(node.alternate, execution, seen),
    ];
  }
  if (node.type === "LogicalExpression") {
    return [...resolveCallables(node.left, execution, seen), ...resolveCallables(node.right, execution, seen)];
  }
  if (node.type === "AssignmentExpression") return resolveCallables(node.right, execution, seen);
  if (node.type === "ParenthesizedExpression" || node.type === "ChainExpression") {
    return resolveCallables(node.expression, execution, seen);
  }
  if (node.type === "CallExpression") return resolveReturnedCallables(node, execution, seen);
  if (node.type === "NewExpression") return resolveCallables(node.callee, execution, seen);
  if (node.type === "MemberExpression") return resolveMemberFunctions(node, execution);
  return [];
}

function resolveVariableCallables(variable, execution, seen) {
  if (!variable || seen.has(variable)) return [];
  seen.add(variable);
  const found = [];
  for (const definition of variable.defs) {
    const node = definition.node;
    if (node.type === "VariableDeclarator" && node.init) found.push(...resolveCallables(node.init, execution, seen));
    else if (node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") found.push(node);
  }
  for (const reference of variable.references) {
    const parent = reference.identifier.parent;
    if (parent?.type === "AssignmentExpression" && parent.left === reference.identifier) {
      found.push(...resolveCallables(parent.right, execution, seen));
    }
  }
  return found;
}

function resolveReturnedCallables(call, execution, seen) {
  const found = [];
  for (const callable of resolveCallables(call.callee, execution, seen)) {
    if (!FUNCTION_TYPES.has(callable.type) || !callable.body) continue;
    if (callable.body.type !== "BlockStatement") {
      found.push(...resolveCallables(callable.body, execution, seen));
      continue;
    }
    forEachNode(callable.body, (node) => {
      if (node.type === "ReturnStatement" && node.argument) {
        found.push(...resolveCallables(node.argument, execution, seen));
      }
    });
  }
  return found;
}

function resolveMemberFunctions(member, execution) {
  if (member.computed || member.property.type !== "Identifier") return [];
  const name = member.property.name;
  const found = [];
  for (const owner of resolveOwners(member.object, execution)) {
    if (owner.type === "ObjectExpression") {
      for (const property of owner.properties) {
        if (property.type !== "Property" || propertyKeyName(property) !== name) continue;
        if (FUNCTION_TYPES.has(property.value.type)) found.push(property.value);
      }
    } else if (owner.type === "ClassDeclaration" || owner.type === "ClassExpression") {
      for (const element of owner.body.body) {
        if (propertyKeyName(element) !== name) continue;
        if (element.type === "MethodDefinition" && element.value) found.push(element.value);
        if (element.type === "PropertyDefinition" && element.value && FUNCTION_TYPES.has(element.value.type)) {
          found.push(element.value);
        }
      }
    }
  }
  return found;
}

function resolveOwners(node, execution, seen = new Set()) {
  if (!node || typeof node.type !== "string" || seen.has(node)) return [];
  if (node.type === "ObjectExpression" || node.type === "ClassDeclaration" || node.type === "ClassExpression") {
    return [node];
  }
  if (node.type === "Identifier") {
    const reference = execution.identifierReferences.get(node);
    return resolveVariableOwners(reference?.resolved, execution, seen);
  }
  if (node.type === "NewExpression") return resolveOwners(node.callee, execution, seen);
  if (node.type === "SequenceExpression") return resolveOwners(node.expressions.at(-1), execution, seen);
  if (node.type === "ConditionalExpression") {
    return [...resolveOwners(node.consequent, execution, seen), ...resolveOwners(node.alternate, execution, seen)];
  }
  if (node.type === "LogicalExpression") {
    return [...resolveOwners(node.left, execution, seen), ...resolveOwners(node.right, execution, seen)];
  }
  if (node.type === "AssignmentExpression") return resolveOwners(node.right, execution, seen);
  if (node.type === "ParenthesizedExpression" || node.type === "ChainExpression") {
    return resolveOwners(node.expression, execution, seen);
  }
  return [];
}

function resolveVariableOwners(variable, execution, seen) {
  if (!variable || seen.has(variable)) return [];
  seen.add(variable);
  const found = [];
  for (const definition of variable.defs) {
    const node = definition.node;
    if (node.type === "VariableDeclarator" && node.init) found.push(...resolveOwners(node.init, execution, seen));
    else if (node.type === "ClassDeclaration") found.push(node);
  }
  for (const reference of variable.references) {
    const parent = reference.identifier.parent;
    if (parent?.type === "AssignmentExpression" && parent.left === reference.identifier) {
      found.push(...resolveOwners(parent.right, execution, seen));
    }
  }
  return found;
}

function propertyKeyName(node) {
  const key = node.key;
  if (!key) return undefined;
  if (key.type === "Identifier") return key.name;
  if (key.type === "Literal") return String(key.value);
  return undefined;
}

function addDefiniteNode(node, execution) {
  if (!node || execution.definite.has(node)) return false;
  execution.definite.add(node);
  return true;
}

function addDefiniteCallArguments(call, execution) {
  const root = rootCalleeName(call.callee);
  if (execution.isTestFile) {
    if (root === "describe" || root === "suite" || root === "vi" || root === "jest") {
      return addDirectFunctionArguments(call.arguments, execution);
    }
    if (execution.hasTopLevelAwait && DEFERRED_TEST_ROOTS.has(root)) {
      return addDirectFunctionArguments(call.arguments, execution);
    }
  }
  if (isSynchronousCallbackCall(call.callee)) return addDirectFunctionArguments(call.arguments, execution);
  if (root === "String") {
    return addDefiniteStringConversions({ expressions: call.arguments }, execution);
  }
  return false;
}

function addDirectFunctionArguments(arguments_, execution) {
  let changed = false;
  for (const argument of arguments_) {
    for (const callable of resolveCallables(argument, execution)) {
      changed = addDefiniteNode(callable, execution) || changed;
    }
  }
  return changed;
}

function isSynchronousCallbackCall(callee) {
  return (
    callee.type === "MemberExpression" &&
    !callee.computed &&
    callee.property.type === "Identifier" &&
    SYNC_CALLBACK_METHODS.has(callee.property.name)
  );
}

const SYNC_CALLBACK_METHODS = new Set([
  "every",
  "filter",
  "find",
  "findIndex",
  "findLast",
  "findLastIndex",
  "flatMap",
  "forEach",
  "map",
  "reduce",
  "reduceRight",
  "some",
  "sort",
]);

function addDefiniteStringConversions(node, execution) {
  let changed = false;
  for (const expression of node.expressions) {
    for (const owner of resolveOwners(expression, execution)) {
      changed = addDefiniteMethod(owner, "toString", execution) || changed;
      changed = addDefiniteMethod(owner, "valueOf", execution) || changed;
    }
  }
  return changed;
}

function addDefiniteMethod(owner, name, execution) {
  let changed = false;
  if (owner.type === "ObjectExpression") {
    for (const property of owner.properties) {
      if (property.type !== "Property" || propertyKeyName(property) !== name) continue;
      if (FUNCTION_TYPES.has(property.value.type)) changed = addDefiniteNode(property.value, execution) || changed;
    }
  } else if (owner.type === "ClassDeclaration" || owner.type === "ClassExpression") {
    for (const element of owner.body.body) {
      if (element.type !== "MethodDefinition" || propertyKeyName(element) !== name) continue;
      changed = addDefiniteNode(element.value, execution) || changed;
    }
  }
  return changed;
}

function addDefiniteConstruction(call, execution) {
  if (!isCustomElementDefine(call.callee)) return false;
  let changed = addDefiniteCallables(call.arguments[1], execution);
  for (const callable of resolveCallables(call.arguments[1], execution)) {
    if (callable.type !== "ClassDeclaration" && callable.type !== "ClassExpression") continue;
    for (const element of callable.body.body) {
      if (element.type === "MethodDefinition" && element.kind === "constructor") {
        changed = addDefiniteNode(element.value, execution) || changed;
      }
    }
  }
  return changed;
}

function isCustomElementDefine(callee) {
  return (
    callee.type === "MemberExpression" &&
    !callee.computed &&
    callee.object.type === "Identifier" &&
    callee.object.name === "customElements" &&
    callee.property.type === "Identifier" &&
    callee.property.name === "define"
  );
}

function addDefiniteNew(node, execution) {
  let changed = addDefiniteCallables(node.callee, execution);
  for (const callable of resolveCallables(node.callee, execution)) {
    if (callable.type !== "ClassDeclaration" && callable.type !== "ClassExpression") continue;
    for (const element of callable.body.body) {
      if (element.type === "MethodDefinition" && element.kind === "constructor") {
        changed = addDefiniteNode(element.value, execution) || changed;
      }
    }
  }
  if (rootCalleeName(node.callee) === "Promise") changed = addDirectFunctionArguments(node.arguments, execution) || changed;
  return changed;
}

function addDefiniteGetterRead(member, execution) {
  if (member.computed || member.property.type !== "Identifier") return false;
  if (member.parent?.type === "AssignmentExpression" && member.parent.left === member) return false;
  if (member.parent?.type === "CallExpression" && member.parent.callee === member) return false;
  const name = member.property.name;
  let changed = false;
  for (const owner of resolveOwners(member.object, execution)) {
    if (owner.type === "ObjectExpression") {
      for (const property of owner.properties) {
        if (property.type !== "Property" || property.kind !== "get" || propertyKeyName(property) !== name) continue;
        if (FUNCTION_TYPES.has(property.value.type)) changed = addDefiniteNode(property.value, execution) || changed;
      }
    } else if (owner.type === "ClassDeclaration" || owner.type === "ClassExpression") {
      for (const element of owner.body.body) {
        if (element.type !== "MethodDefinition" || element.kind !== "get" || propertyKeyName(element) !== name) continue;
        changed = addDefiniteNode(element.value, execution) || changed;
      }
    }
  }
  return changed;
}

function isDefiniteLoadReference(reference, execution) {
  if (isTypeOnlyReference(reference)) return false;
  return isDefiniteLoadNode(reference.identifier, execution);
}

function isPossibleLoadReference(reference, execution) {
  if (isTypeOnlyReference(reference)) return false;
  let current = reference.identifier.parent;
  while (current) {
    if (
      FUNCTION_TYPES.has(current.type) ||
      current.type === "ClassDeclaration" ||
      current.type === "ClassExpression"
    ) {
      if (execution.deferred.has(current)) return false;
    }
    current = current.parent;
  }
  return true;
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

function planLayout(model, options) {
  const { items, subject } = model;
  const plan = { safe: false, order: items, pinned: new Set(), smallType: undefined, tail: [] };
  if (!subject) return plan;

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
  plan.safe = isSafeOrder(model, plan.order);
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
    if (isCallable(target, model)) {
      pending.push(...model.usesByUser.get(target).filter((use) => use[field]).map((use) => use.target));
    }
  }
  return [...found].filter((item) => item !== user && isTemporalDeadZoneSensitive(item));
}

function isCallable(item, model) {
  const declaration = item.declaration;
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
    (declarator) => declarator.init && resolveCallables(declarator.init, model.execution).length > 0,
  );
}

function isTemporalDeadZoneSensitive(item) {
  return item.kind === "decl" && ["VariableDeclaration", "ClassDeclaration", "TSEnumDeclaration"].includes(item.declaration.type);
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
  return respectsPossibleDependencies(model, candidate) ? candidate : order;
}

function isStyledComponent(item) {
  const declaration = item.declaration;
  if (item.kind !== "decl" || declaration.type !== "VariableDeclaration" || declaration.declarations.length !== 1) return false;
  const init = declaration.declarations[0].init;
  if (!init) return false;
  const expression = init.type === "TaggedTemplateExpression" ? init.tag : init.type === "CallExpression" ? init : undefined;
  return expression !== undefined && rootCalleeName(expression) === "styled";
}

function respectsPossibleDependencies(model, order) {
  const original = new Map(model.items.map((item, index) => [item, index]));
  const positions = new Map(order.map((item, index) => [item, index]));
  return order.every((item) =>
    possibleDependencies(model, item).every((dependency) => {
      if (!positions.has(dependency)) return true;
      if (original.get(dependency) > original.get(item)) return true;
      return positions.get(dependency) < positions.get(item);
    }),
  );
}

function possibleDependencies(model, user) {
  return collectDependencies(model, user, "possible");
}

function isSafeOrder(model, order) {
  if (order.length !== model.items.length || new Set(order).size !== order.length) return false;
  const first = model.items[0];
  if (first.kind === "directive" && order[0] !== first) return false;
  return respectsPossibleDependencies(model, order) && keepsExecutedOrder(model, order);
}

function keepsExecutedOrder(model, order) {
  const original = new Map(model.items.map((item, index) => [item, index]));
  const positions = new Map(order.map((item, index) => [item, index]));
  const executed = model.items.filter(isExecutedItem);
  const reads = new Map(executed.map((item) => [item, executedTargets(model, item)]));
  const writes = new Map(executed.map((item) => [item, executedMutations(model, item)]));
  const ambientReads = new Map(executed.map((item) => [item, ambientReadKeys(model, item)]));
  const ambientWrites = new Map(executed.map((item) => [item, ambientWriteKeys(model, item)]));
  return executed.every((left, leftIndex) =>
    executed.slice(leftIndex + 1).every((right) => {
      const shared =
        sharesWrite(left, right) ||
        sharesWrite(right, left) ||
        sharesAmbientWrite(left, right) ||
        sharesAmbientWrite(right, left);
      if (!shared) return true;
      return original.get(left) < original.get(right) === positions.get(left) < positions.get(right);
    }),
  );

  function sharesWrite(writer, reader) {
    return [...writes.get(writer)].some(
      (target) => isMutableValue(target) && reads.get(reader).has(target),
    );
  }

  function sharesAmbientWrite(writer, reader) {
    return [...ambientWrites.get(writer)].some((key) => ambientReads.get(reader).has(key));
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
    if (isCallable(target, model)) pending.push(...model.usesByUser.get(target).filter((use) => use.possible).map((use) => use.target));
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
      if (isCallable(use.target, model) && !seen.has(use.target)) {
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
      if (!use.possible || !isCallable(use.target, model) || seen.has(use.target)) continue;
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
      if (isCallable(use.target, model) && !seen.has(use.target)) {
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

function rebuild(fixer, program, model, plan) {
  const { sourceCode, options } = model;
  const generated = [];
  const texts = new Map(model.items.map((item) => [item, itemText(sourceCode, item, generated, options)]));
  const bottomSources = plan.order.filter((item) => item.kind === "bottomExport").map((item) => ({ position: item.start, text: texts.get(item) }));
  const bottomBlock = [...bottomSources, ...generated]
    .sort((left, right) => left.position - right.position)
    .map((entry) => entry.text);

  const body = plan.order.filter((item) => item.kind !== "bottomExport");
  const parts = [];
  body.forEach((item, index) => {
    const previous = body[index - 1];
    const separator = index === 0 ? "" : previous.kind === "import" && item.kind === "import" ? "\n" : "\n\n";
    parts.push(separator + texts.get(item));
  });
  bottomBlock.forEach((text, index) => parts.push((index === 0 && body.length > 0 ? "\n\n" : "\n") + text));

  const first = model.items[0];
  const firstStart = first.statements[0].range[0];
  const lastEnd = Math.max(program.body.at(-1).range[1], model.items.at(-1).end);
  return fixer.replaceTextRange([firstStart, lastEnd], parts.join(""));
}

function itemText(sourceCode, item, generated, options) {
  const texts = item.statements.map((statement, index) => {
    const start = index === 0 ? item.start : statement.range[0];
    const end = statementEnd(sourceCode, statement);
    if (!convertsToBottomExport(item, statement, options)) {
      return sourceCode.text.slice(start, end);
    }
    const declaration = statement.declaration;
    const comments = sourceCode.text.slice(start, statement.range[0]);
    return comments + sourceCode.text.slice(declaration.range[0], end);
  });
  if (convertsToBottomExport(item, item.node, options)) generated.push(bottomExportFor(item));
  return texts.join("\n");
}

function convertsToBottomExport(item, statement, options) {
  return (
    options.inlineExports === "forbid" &&
    item.isInlineExport &&
    item.kind !== "anchor" &&
    item.declaration.type !== "TSModuleDeclaration" &&
    isInlineExport(statement) &&
    Boolean(statement.declaration)
  );
}

function bottomExportFor(item) {
  const exported = item.node;
  const names = item.names.join(", ");
  if (exported.type === "ExportDefaultDeclaration") return { position: item.start, text: `export default ${item.names[0]};` };
  const prefix = item.kind === "type" ? "export type" : "export";
  return { position: item.start, text: `${prefix} { ${names} };` };
}

export { stepdown };
