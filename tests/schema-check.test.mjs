import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { schemaProblems } from '../plugin/tools/schema-check.mjs';

// For every keyword the checker knows: a schema, a value that fits and a value that does not.
const examples = {
  type: [{ type: ['integer', 'null'] }, null, '3'],
  enum: [{ enum: ['a', null] }, null, 'b'],
  const: [{ const: 2 }, 2, 3],
  minLength: [{ minLength: 2 }, 'ab', ' a '],
  maxLength: [{ maxLength: 2 }, 'ab', 'abc'],
  pattern: [{ pattern: '^F[0-9]+$' }, 'F1', 'G1'],
  format: [{ format: 'date-time' }, '2028-02-29T12:00:00+02:00', '2026-02-29T12:00:00Z'],
  minimum: [{ minimum: 1 }, 1, 0],
  maximum: [{ maximum: 1 }, 1, 2],
  minItems: [{ minItems: 1 }, [1], []],
  maxItems: [{ maxItems: 1 }, [1], [1, 2]],
  uniqueItems: [{ uniqueItems: true }, ['a', 'b'], ['a', 'a']],
  items: [{ items: { type: 'string' } }, ['a'], ['a', 1]],
  contains: [{ contains: { const: 'a' } }, ['b', 'a'], ['b']],
  required: [{ required: ['a'] }, { a: null }, { b: 1 }],
  properties: [{ properties: { a: { type: 'string' } } }, { a: 'x', b: 1 }, { a: 1 }],
  patternProperties: [{ patternProperties: { '^a': { type: 'string' } } }, { ab: 'x', b: 1 }, { ab: 1 }],
  additionalProperties: [{ properties: { a: {} }, additionalProperties: { type: 'string' } }, { a: 1, b: 'x' }, { b: 1 }],
  allOf: [{ allOf: [{ minimum: 1 }, { maximum: 3 }] }, 2, 4],
  anyOf: [{ anyOf: [{ type: 'string' }, { minimum: 3 }] }, 3, 2],
  oneOf: [{ oneOf: [{ required: ['a'] }, { required: ['b'] }] }, { a: 1 }, { a: 1, b: 1 }],
  not: [{ not: { required: ['a'] } }, {}, { a: 1 }],
  if: [{ if: { required: ['a'] }, then: { required: ['b'] } }, {}, { a: 1 }],
  then: [{ if: { required: ['a'] }, then: { required: ['b'] } }, { a: 1, b: 1 }, { a: 1 }],
  $ref: [{ definitions: { text: { type: 'string' } }, $ref: '#/definitions/text' }, 'x', 1],
};
const notRules = ['$schema', '$id', '$comment', 'title', 'description', 'default', 'deprecated', 'definitions'];

test('every keyword is checked', () => {
  for (const [keyword, [schema, good, bad]] of Object.entries(examples)) {
    assert.deepEqual(schemaProblems(schema, good), [], keyword);
    assert.notDeepEqual(schemaProblems(schema, bad), [], keyword);
  }
  assert.deepEqual(schemaProblems({ format: 'uri' }, 'https://example.com/issues/1'), []);
  assert.notDeepEqual(schemaProblems({ format: 'uri' }, 'example.com'), []);
  assert.notDeepEqual(schemaProblems({ properties: { a: {} }, additionalProperties: false }, { b: 1 }), []);
  assert.notDeepEqual(schemaProblems({ $ref: 'closure-gate.json' }, {}), [], 'a rule in another schema file');
});

// A schema that says something nobody checks promises more than the tools do.
test('the shipped schemas use only keywords, formats and references that are checked', () => {
  const plugin = fileURLToPath(new URL('../plugin/', import.meta.url));
  const schemas = readdirSync(plugin, { recursive: true }).filter(name => name.endsWith('.json'))
    .map(name => [name, JSON.parse(readFileSync(plugin + name, 'utf8'))])
    .filter(([, value]) => value.$schema?.includes('json-schema.org'));
  assert.ok(schemas.length > 10);
  for (const [name, root] of schemas) {
    const visit = schema => {
      if (typeof schema === 'boolean') return;
      for (const [keyword, value] of Object.entries(schema)) {
        const at = `${keyword} in ${name}`;
        assert.ok(Object.hasOwn(examples, keyword) || notRules.includes(keyword), at);
        if (keyword === 'format') assert.ok(['date-time', 'uri'].includes(value), `${at}: ${value}`);
        if (keyword === '$ref') assert.doesNotThrow(() => schemaProblems({ $ref: value }, {}, root), `${at}: ${value}`);
        if (['properties', 'patternProperties', 'definitions'].includes(keyword)) Object.values(value).forEach(visit);
        else if (['allOf', 'anyOf', 'oneOf'].includes(keyword)) value.forEach(visit);
        else if (['items', 'contains', 'additionalProperties', 'not', 'if', 'then'].includes(keyword)) visit(value);
      }
    };
    visit(root);
  }
});

test('one run names every problem, where it is, what is expected and what was found', () => {
  const schema = { type: 'object', required: ['id', 'note'], additionalProperties: false, properties: {
    id: { type: 'string', pattern: '^F[0-9]+$', $comment: 'must be F and a number, such as F1' },
    note: { type: 'string', minLength: 1 },
    lines: { type: 'array', items: { type: 'integer' } },
    end: { anyOf: [{ type: 'string', format: 'date-time' }, { type: 'null' }] },
    cause: { anyOf: [{ type: 'null' }, { type: 'object', required: ['why'] }] },
  } };
  const value = { id: 'finding 1', lines: [3, '12-14'], end: 'today', cause: {}, extra: 1 };
  assert.deepEqual(schemaProblems(schema, value).map(({ at, text }) => `${at}: ${text}`), [
    '$.note: is required',
    '$.id: must be F and a number, such as F1, got "finding 1"',
    '$.lines[1]: must be an integer, got "12-14"',
    '$.end: must be a date-time such as 2026-11-07T12:00:00Z or must be null, got "today"',
    '$.cause.why: is required',
    '$.extra: is not a known field',
  ]);
  assert.deepEqual(schemaProblems({ minLength: 1 }, ' '), [{ at: '$', text: 'must not be blank, got " "' }]);
  assert.deepEqual(schemaProblems({ type: 'object' }, 'x'.repeat(200)),
    [{ at: '$', text: `must be an object, got "${'x'.repeat(76)}...` }]);
});
