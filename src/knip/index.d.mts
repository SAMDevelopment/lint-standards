import type { KnipConfig } from "knip";

declare function createKnipConfig(options?: KnipOptions): KnipConfig;

type KnipOptions = Extract<KnipConfig, object> & {
  testFiles?: string[];
};

export { createKnipConfig };
export type { KnipOptions };
