import { isInlineExport, statementEnd } from "./model.mjs";

function rebuild(fixer, program, model, plan, options) {
  const { sourceCode } = model;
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

export { rebuild };
