function loadTimeAnalysis(sourceCode, program, isTestFile) {
  const references = sourceCode.scopeManager.scopes.flatMap((scope) => scope.references);
  const identifierReferences = new Map(references.map((reference) => [reference.identifier, reference]));
  const execution = {
    sourceCode,
    identifierReferences,
    program,
    isTestFile,
    hasTopLevelAwait: hasTopLevelAwait(program),
    deferred: new Set(),
    definite: new Set(),
  };
  findDeferredFunctions(execution);
  findDefiniteFunctions(execution);
  return {
    isDefiniteLoad: (reference) => isDefiniteLoadReference(reference, execution),
    isPossibleLoad: (reference) => isPossibleLoadReference(reference, execution),
    resolvesToCallable: (node) => resolveCallables(node, execution).length > 0,
  };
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

export { loadTimeAnalysis, isTypeOnlyReference, rootCalleeName, isCustomElementDefine };
