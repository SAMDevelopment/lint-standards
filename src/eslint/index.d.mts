import type { ESLint, Linter } from "eslint";

declare const plugin: ESLint.Plugin;

declare function createConfig(options?: ConfigOptions): Linter.Config[];

interface ConfigOptions {
  configFiles?: string[];
  testUtilsFiles?: string[];
  testUtilsModule?: string;
  testFiles?: string[];
  inlineExportFiles?: string[];
  stepdown?: StepdownOptions;
  unsafeAny?: boolean | { ignores?: string[] };
}

interface StepdownOptions {
  testFilePattern?: string;
  maxSubjectTypeLines?: number;
  inlineExports?: "forbid" | "allow";
}

export { plugin, createConfig };
export type { ConfigOptions, StepdownOptions };
export default plugin;
