import type { Config } from "stylelint";

declare function createStylelintConfig(options?: StylelintOptions): Config;

interface StylelintOptions {
  allowedFontValues?: string[];
  allowedColorValues?: string[];
  tokenFunctions?: string[];
}

declare const defaultConfig: Config;

export { createStylelintConfig };
export type { StylelintOptions };
export default defaultConfig;
