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

function isTypeOnlyReference(reference) {
  if (reference.isTypeReference) return true;
  let node = reference.identifier;
  while (node.parent && node.parent.type !== "Program") {
    if (node.parent.type === "TSTypeQuery" || node.parent.type === "TSTypeAnnotation") return true;
    node = node.parent;
  }
  return false;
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

export { rootCalleeName, isTypeOnlyReference, isCustomElementDefine };
