function validateOptions(caller, options, schema, path = "") {
  if (!isObject(options)) {
    const subject = path ? `option "${path.slice(0, -1)}"` : "options";
    throw new TypeError(`${caller}: ${subject} must be an object, got ${show(options)}.`);
  }
  for (const [key, value] of Object.entries(options)) {
    if (!Object.hasOwn(schema, key)) {
      const valid = Object.keys(schema).join(", ");
      throw new TypeError(`${caller}: unknown option "${path}${key}". Valid options: ${valid}.`);
    }
    if (value !== undefined) checkValue(caller, value, schema[key], `${path}${key}`);
  }
}

function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function show(value) {
  return value instanceof RegExp ? String(value) : (JSON.stringify(value) ?? String(value));
}

function checkValue(caller, value, type, path) {
  if (type.fields && isObject(value)) {
    validateOptions(caller, value, type.fields, `${path}.`);
    return;
  }
  if (!type.accepts(value)) {
    throw new TypeError(`${caller}: option "${path}" must be ${type.expected}, got ${show(value)}.`);
  }
}

function isStringList(value) {
  return Array.isArray(value) && value.every(STRING.accepts);
}

const STRING = { expected: "a string", accepts: (value) => typeof value === "string" };

const STRING_LIST = { expected: "an array of strings", accepts: isStringList };

const NON_EMPTY_STRING_LIST = {
  expected: "a non-empty array of strings",
  accepts: (value) => isStringList(value) && value.length > 0,
};

const POSITIVE_INTEGER = { expected: "a positive integer", accepts: (value) => Number.isInteger(value) && value > 0 };

const ANYTHING = { expected: "anything", accepts: () => true };

export { validateOptions, isStringList, STRING, STRING_LIST, NON_EMPTY_STRING_LIST, POSITIVE_INTEGER, ANYTHING };
