import { describe, it } from "node:test";
import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { plugin } from "../src/eslint/plugin.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: { parser: tseslint.parser },
});

const options = {
  checkFilenames: false,
  checkProperties: false,
  replacements: { deps: { dependencies: true } },
  allowList: { ctx: true, i: true, props: true, ref: true },
};

const invalid = (code, output) => ({ code, output, options: [options], errors: [{ messageId: "replace" }] });

tester.run("prevent-abbreviations", plugin.rules["prevent-abbreviations"], {
  valid: [
    { code: "const ctx = 1;\nconst i = 1;\nconst props = 1;\nconst ref = 1;\n", options: [options] },
    { code: "type ButtonProps = { label: string };\n", options: [options] },
    { code: "const inputRef = 1;\n", options: [options] },
    { code: "const button_Props = 1;\nconst button_Ref = 1;\n", options: [options] },
    { code: "class Store {\n  constructor(private db: Database) {}\n}\n", options: [options] },
    { code: "enum Mode {\n  Dev = 1,\n}\n", options: [options] },
    { code: "declare const db: number;\n", options: [options] },
    { code: "declare function getEnv(): string;\n", options: [options] },
    { code: "declare class Env {}\n", options: [options] },
    {
      filename: "src/vite-env.d.mts",
      code: "interface ImportMetaEnv {\n  readonly URL: string;\n}\n",
      options: [options],
    },
    {
      filename: "src/vite-env.d.cts",
      code: "interface ImportMetaEnv {\n  readonly URL: string;\n}\n",
      options: [options],
    },
  ],
  invalid: [
    invalid("const deps = [];\n", "const dependencies = [];\n"),
    invalid("type Props = { label: string };\n", "type Properties = { label: string };\n"),
    invalid("const Ref = 1;\n", "const Reference = 1;\n"),
    invalid("const AuthCtx = 1;\n", "const AuthContext = 1;\n"),
    invalid("const prevRef = 1;\n", "const previousRef = 1;\n"),
    invalid("const prevProps = 1;\n", "const previousProps = 1;\n"),
    invalid("const inputRefs = 1;\n", "const inputReferences = 1;\n"),
  ],
});
