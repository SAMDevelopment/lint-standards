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
  allowList: {
    args: true,
    Args: true,
    ctx: true,
    dev: true,
    Dev: true,
    dir: true,
    Dir: true,
    env: true,
    Env: true,
    ext: true,
    Ext: true,
    fn: true,
    Fn: true,
    i: true,
    params: true,
    Params: true,
    props: true,
    Props: true,
    ref: true,
    Ref: true,
    src: true,
    Src: true,
    utils: true,
    Utils: true,
    var: true,
    Var: true,
  },
};

const valid = (code, extra = {}) => ({ code, options: [options], ...extra });
const invalid = (code, output) => ({ code, output, options: [options], errors: [{ messageId: "replace" }] });
const suggestion = (code, suggestions) => ({ code, options: [options], errors: [{ messageId: "suggestion", suggestions }] });

tester.run("prevent-abbreviations", plugin.rules["prevent-abbreviations"], {
  valid: [
    valid("const ctx = 1;\nconst i = 1;\nconst props = 1;\nconst ref = 1;\n"),
    valid("type Props = { label: string };\n"),
    valid("type Ref = { current: string };\n"),
    valid("type Var = string;\n"),
    valid("const Params = 1;\nconst Env = 1;\nconst Args = 1;\nconst Dir = 1;\nconst Ext = 1;\n"),
    valid("const Src = 1;\nconst Utils = 1;\nconst Fn = 1;\nconst Dev = 1;\n"),
    valid("const params = 1;\nconst env = 1;\nconst args = 1;\nconst dir = 1;\nconst ext = 1;\n"),
    valid("const src = 1;\nconst utils = 1;\nconst fn = 1;\nconst dev = 1;\n"),
    valid("type ButtonProps = { label: string };\nconst inputRef = 1;\n"),
    valid("const generateStaticParams = 1;\nconst dynamicParams = 1;\nconst searchParams = 1;\n"),
    valid("const buildEnvFiles = 1;\nconst parseArgs = 1;\nconst imageDir = 1;\n"),
    valid("const fileExt = 1;\nconst imageSrc = 1;\nconst testUtilsFiles = 1;\n"),
    valid("const viFn = 1;\nconst startNextDevServer = 1;\nconst cssVarName = 1;\n"),
    valid(
      "const button_Props = 1;\nconst button_Ref = 1;\nconst snake_params = 1;\nconst snake_Env = 1;\nconst snake_dir = 1;\n",
    ),
    valid(
      "const snake_ext = 1;\nconst snake_src = 1;\nconst snake_utils = 1;\nconst snake_fn = 1;\nconst snake_dev = 1;\nconst snake_var = 1;\n",
    ),
    valid("class Store {\n  constructor(private db: Database) {}\n}\n"),
    valid("enum Mode {\n  Dev = 1,\n}\n"),
    valid("declare const db: number;\n"),
    valid("declare function getEnv(): string;\n"),
    valid("declare class Env {}\n"),
    valid("interface ImportMetaEnv {\n  readonly URL: string;\n}\n", { filename: "src/vite-env.d.mts" }),
    valid("interface ImportMetaEnv {\n  readonly URL: string;\n}\n", { filename: "src/vite-env.d.cts" }),
  ],
  invalid: [
    invalid("const deps = [];\n", "const dependencies = [];\n"),
    invalid("const Ctx = 1;\n", "const Context = 1;\n"),
    invalid("const AuthCtx = 1;\n", "const AuthContext = 1;\n"),
    invalid("const req = 1;\n", "const request = 1;\n"),
    invalid("const err = 1;\n", "const error = 1;\n"),
    invalid("const reqParams = 1;\n", "const requestParams = 1;\n"),
    invalid("const prevProps = 1;\n", "const previousProps = 1;\n"),
    invalid("const prevRef = 1;\n", "const previousRef = 1;\n"),
    invalid("const prevParams = 1;\n", "const previousParams = 1;\n"),
    invalid("const prevEnv = 1;\n", "const previousEnv = 1;\n"),
    invalid("const prevDir = 1;\n", "const previousDir = 1;\n"),
    invalid("const tempDir = 1;\n", "const temporaryDir = 1;\n"),
    invalid("const inputRefs = 1;\n", "const inputReferences = 1;\n"),
    invalid("const Refs = 1;\n", "const References = 1;\n"),
    invalid("const dirs = 1;\n", "const directories = 1;\n"),
    invalid("const vars = 1;\n", "const variables = 1;\n"),
    invalid("const Param = 1;\n", "const Parameter = 1;\n"),
    invalid("const Arg = 1;\n", "const Argument = 1;\n"),
    suggestion("const res = 1;\n", 3),
    suggestion("const e = 1;\n", 2),
  ],
});
