// Checks a value against the JSON Schemas in .aivv/schemas. It knows the keywords those schemas use.
import fs from "node:fs";

const loaded = new Map();

export function loadSchema(name) {
  if (!loaded.has(name)) {
    loaded.set(name, JSON.parse(fs.readFileSync(new URL(`../.aivv/schemas/${name}`, import.meta.url), "utf8")));
  }
  return loaded.get(name);
}

// Days must exist in the calendar. Leap seconds are refused.
export function isStrictRfc3339DateTime(value) {
  const [, day] = /^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3])(?::[0-5]\d){2}(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i.exec(value) ?? [];
  const date = new Date(`${day}T00:00:00Z`);
  // Date moves February 30 into March.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
}

const FORMATS = {
  "date-time": [isStrictRfc3339DateTime, "a date-time such as 2026-11-07T12:00:00Z"],
  uri: [(value) => URL.canParse(value), "a full URL"]
};

const typeOf = (value) => (value === null ? "null" : Array.isArray(value) ? "array" : Number.isInteger(value) ? "integer" : typeof value);
const isType = (value, type) => typeOf(value) === type || (type === "number" && typeof value === "number");
const named = (type) => (type === "null" ? type : `${/^[aio]/.test(type) ? "an" : "a"} ${type}`);

function show(value) {
  const text = String(JSON.stringify(value));
  return text.length > 80 ? `${text.slice(0, 77)}...` : text;
}

// Returns { at, need, value } for every rule that value breaks. A rule's $comment, where it has one, says what it needs.
function check(schema, value, at, root) {
  if (schema.$ref) {
    const [file, pointer = ""] = schema.$ref.split("#");
    const base = file ? loadSchema(file) : root;
    return check(pointer.split("/").slice(1).reduce((part, key) => part[key], base), value, at, base);
  }
  const problems = [];
  const fail = (need) => problems.push({ at, need: schema.$comment ?? need, value });
  const under = (rule, item = value, place = at) => check(rule, item, place, root);
  const fits = (rule, item) => under(rule, item).length === 0;

  const types = [schema.type ?? []].flat();
  if (types.length > 0 && !types.some((type) => isType(value, type))) {
    fail(`must be ${types.map(named).join(" or ")}`);
    return problems;
  }
  if (schema.enum && !schema.enum.includes(value)) fail(`must be one of ${schema.enum.map((item) => JSON.stringify(item)).join(", ")}`);
  if (Object.hasOwn(schema, "const") && schema.const !== value) fail(`must be ${JSON.stringify(schema.const)}`);

  // Comparing with a limit that the schema does not set is always false.
  if (typeof value === "string") {
    // Spaces around a text do not make it say more.
    if (value.trim().length < schema.minLength) fail(schema.minLength === 1 ? "must not be blank" : `needs at least ${schema.minLength} characters`);
    if (value.length > schema.maxLength) fail(`may have at most ${schema.maxLength} characters`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) fail(`must match ${schema.pattern}`);
    if (schema.format && !FORMATS[schema.format][0](value)) fail(`must be ${FORMATS[schema.format][1]}`);
  } else if (typeof value === "number") {
    if (value < schema.minimum) fail(`must be at least ${schema.minimum}`);
    if (value > schema.maximum) fail(`must be at most ${schema.maximum}`);
  } else if (Array.isArray(value)) {
    if (value.length < schema.minItems) fail(`needs at least ${schema.minItems} item${schema.minItems === 1 ? "" : "s"}`);
    if (value.length > schema.maxItems) fail(`may have at most ${schema.maxItems} item${schema.maxItems === 1 ? "" : "s"}`);
    if (schema.uniqueItems && new Set(value.map((item) => JSON.stringify(item))).size < value.length) fail("must not repeat an item");
    if (schema.contains && !value.some((item) => fits(schema.contains, item))) fail("lacks a required item");
    if (schema.items) problems.push(...value.flatMap((item, index) => under(schema.items, item, `${at}[${index}]`)));
  } else if (value !== null && typeof value === "object") {
    for (const key of schema.required ?? []) {
      if (value[key] === undefined) problems.push({ at: `${at}.${key}`, need: "is required" });
    }
    for (const [key, item] of Object.entries(value)) {
      if (item === undefined) continue;
      const rules = Object.entries(schema.patternProperties ?? {}).filter(([name]) => new RegExp(name).test(key)).map(([, rule]) => rule);
      if (Object.hasOwn(schema.properties ?? {}, key)) rules.push(schema.properties[key]);
      if (rules.length === 0) rules.push(schema.additionalProperties ?? true);
      for (const rule of rules) {
        if (rule === false) problems.push({ at: `${at}.${key}`, need: "is not a known field" });
        else if (rule !== true) problems.push(...under(rule, item, `${at}.${key}`));
      }
    }
  }

  for (const rule of schema.allOf ?? []) problems.push(...under(rule));
  if (schema.if && fits(schema.if)) problems.push(...under(schema.then));
  if (schema.not && fits(schema.not)) fail("has fields that are not allowed together");
  const misses = (schema.anyOf ?? schema.oneOf ?? []).map((rule) => under(rule));
  const fitting = misses.filter((miss) => miss.length === 0).length;
  if (misses.length > 0 && fitting === 0) {
    // The form that got past this value itself shows best what to correct.
    const nearest = schema.$comment ? undefined : misses.find((miss) => miss.some((problem) => problem.at !== at));
    if (nearest) problems.push(...nearest);
    else fail(misses.map(([first]) => first.need).join(" or "));
  }
  if (schema.oneOf && fitting > 1) fail("fits more than one of the allowed forms");
  return problems;
}

// Names every way value breaks schema, such as { at: "$.findings[0].line", text: 'must be an integer, got "12-14"' }.
// root is the whole schema when schema is only a part of it.
export function schemaProblems(schema, value, root = schema) {
  return check(schema, value, "$", root).map((problem) => (
    { at: problem.at, text: Object.hasOwn(problem, "value") ? `${problem.need}, got ${show(problem.value)}` : problem.need }));
}
