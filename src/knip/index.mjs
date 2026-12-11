import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { ANYTHING, STRING, STRING_LIST, isStringList, validateOptions } from "../options.mjs";
import { DEFAULT_TEST_FILES } from "../test-files.mjs";

function createKnipConfig(options = {}) {
  validateOptions("createKnipConfig", options, knipOptions());
  const {
    testFiles = DEFAULT_TEST_FILES,
    entry = [],
    ignore = [],
    ignoreBinaries = [],
    ignoreDependencies = [],
    ...rest
  } = options;

  return {
    entry: unique([...testFiles, ...[entry].flat()]),
    ignore: [ignore].flat(),
    ignoreBinaries: unique(["knip", ...ignoreBinaries]),
    ignoreDependencies: unique([suppliedPackages(), ...ignoreDependencies]),
    ...rest,
  };
}

function knipOptions() {
  const merged = {
    testFiles: STRING_LIST,
    entry: PATTERNS,
    ignore: PATTERNS,
    ignoreBinaries: NAMES,
    ignoreDependencies: NAMES,
  };
  return { ...merged, ...Object.fromEntries(knipKeys().map((key) => [key, ANYTHING])), ...merged };
}

const PATTERNS = {
  expected: "a string or an array of strings",
  accepts: (value) => STRING.accepts(value) || isStringList(value),
};

const NAMES = {
  expected: "an array of strings or regular expressions",
  accepts: (value) => Array.isArray(value) && value.every((name) => STRING.accepts(name) || name instanceof RegExp),
};

function knipKeys() {
  const knipEntry = createRequire(import.meta.url).resolve("knip");
  const schema = readJson(join(dirname(knipEntry), "..", "schema.json"));
  const sections = [schema, ...schema.allOf.map((part) => resolveReference(schema, part))];
  return sections.flatMap((section) => Object.keys(section.properties ?? {}));
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function resolveReference(schema, part) {
  if (!part.$ref) return part;
  return schema.definitions[part.$ref.replace("#/definitions/", "")];
}

function unique(values) {
  return [...new Set(values)];
}

function suppliedPackages() {
  const { dependencies } = readJson(new URL("../../package.json", import.meta.url));
  return new RegExp(`^(?:${Object.keys(dependencies).join("|")})$`);
}

export { createKnipConfig };
