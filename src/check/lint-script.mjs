function commandsRun(scripts, name, seen = new Set()) {
  if (seen.has(name)) return new Set();
  seen.add(name);
  const commands = scripts[name].split(COMMAND_SEPARATOR).flatMap((segment) => {
    const words = segment
      .trim()
      .split(/\s+/)
      .map((word) => word.replace(QUOTES, ""))
      .filter((word) => !ASSIGNMENT.test(word));
    const { command, called = [] } = invocation(scripts, words);
    return [...(command ? [command] : []), ...called.flatMap((script) => [...commandsRun(scripts, script, seen)])];
  });
  return new Set(commands);
}

const COMMAND_SEPARATOR = /&&|\|\||[;|&]/;

const QUOTES = /^["']|["']$/g;

const ASSIGNMENT = /^\w+=/;

function invocation(scripts, [first, ...rest]) {
  if (SCRIPT_RUNNERS.has(first)) return { called: scriptsMatching(scripts, withoutFlags(rest)) };
  if (BINARY_RUNNERS.has(first)) return binary(rest);
  if (!PACKAGE_MANAGERS.has(first)) return binary([first]);
  const [action, ...following] = skipFlags(rest);
  if (EXECUTE_ACTIONS.has(action)) return binary(following);
  const [name, ...others] = action === "run" ? skipFlags(following) : [action, ...following];
  return Object.hasOwn(scripts, name ?? "") ? { called: [name] } : binary([name, ...others]);
}

const SCRIPT_RUNNERS = new Set(["run-p", "run-s", "npm-run-all"]);

function scriptsMatching(scripts, patterns) {
  return patterns.flatMap((pattern) => {
    const expression = new RegExp(`^${pattern.split("*").map(escapePattern).join("[^:]*")}$`);
    return Object.keys(scripts).filter((name) => expression.test(name));
  });
}

function escapePattern(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function withoutFlags(words) {
  return words.filter((word) => !word.startsWith("-"));
}

const BINARY_RUNNERS = new Set(["npx", "bunx"]);

function binary(words) {
  const [command] = skipFlags(words);
  return { command: command?.split("/").at(-1).replace(VERSION_SUFFIX, "") };
}

function skipFlags(words) {
  let index = 0;
  while (words[index]?.startsWith("-")) index += FLAGS_WITH_VALUE.has(words[index]) ? 2 : 1;
  return words.slice(index);
}

const FLAGS_WITH_VALUE = new Set(["-p", "--package", "-F", "--filter", "-C", "--dir"]);

const VERSION_SUFFIX = /(?<=.)@.*$/;

const PACKAGE_MANAGERS = new Set(["npm", "pnpm", "yarn", "bun"]);

const EXECUTE_ACTIONS = new Set(["exec", "dlx", "x"]);

export { commandsRun };
