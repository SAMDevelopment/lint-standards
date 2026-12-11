import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("every install tag in the README is the package version", () => {
  const { version } = JSON.parse(read("package.json"));
  const tags = [...read("README.md").matchAll(/lint-standards#(v[\w.-]+)/g)].map((match) => match[1]);
  assert.notDeepEqual(tags, []);
  assert.deepEqual([...new Set(tags)], [`v${version}`]);
});

function read(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}
