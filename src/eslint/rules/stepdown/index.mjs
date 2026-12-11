import { rebuild } from "./fix.mjs";
import { buildModel } from "./model.mjs";
import { planLayout } from "./plan.mjs";
import { findViolations } from "./violations.mjs";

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
        "Declare `{{name}}` below the main subject. A value goes above it only when it is needed at load time.{{refusal}}",
      typeAbove:
        "Declare `{{name}}` below the main subject. Only one small type describing the subject (props or signature) may sit directly above it.{{refusal}}",
      outOfOrder:
        "Declare `{{name}}` above `{{previous}}`: helpers follow the main subject in first-use order, and styled components come after the other helpers.{{refusal}}",
      inlineExport: "Export `{{name}}` from the bottom of the file instead of inline.{{refusal}}",
      exportNotAtBottom: "Move this export to the bottom of the file.{{refusal}}",
      mockPlacement: "Hoisted mocks go directly after the imports.{{refusal}}",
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
  const model = buildModel(sourceCode, program, { isTestFile: options.isTestFile, filename: context.filename });
  const plan = planLayout(model, options);
  const violations = findViolations(model, plan, options);
  if (violations.length === 0) return;

  const fix = plan.safe ? (fixer) => rebuild(fixer, program, model, plan, options) : undefined;
  const refusal = plan.refusal ? ` Not fixed automatically: ${plan.refusal}` : "";
  violations.forEach((violation, index) =>
    context.report({
      node: violation.item.node,
      messageId: violation.messageId,
      data: { ...violation.data, refusal },
      fix: index === 0 ? fix : undefined,
    }),
  );
}

export { stepdown };
