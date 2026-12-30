// extractJSONFromOutput turns what a provider printed into the answer: the object with the findings.
import assert from 'node:assert/strict';
import test from 'node:test';
import { extractJSONFromOutput } from '../plugin/tools/dispatch.mjs';

const read = extractJSONFromOutput;

test('the answer is found wherever it stands', () => {
  assert.deepEqual(read('{"findings":[]}'), { findings: [] });
  assert.deepEqual(read('```json\n{"findings":[]}\n```'), { findings: [] });
  assert.deepEqual(read('Here is the result:\n{"findings":[]}\nThat is all.'), { findings: [] });
  // Braces in the prose around it are no answer.
  assert.deepEqual(read('An empty `{}` is returned by `if (x) {`, see {"a": 1.\n{"findings":[]}\nThe end }'), { findings: [] });
  assert.deepEqual(read('My form is {"findings":[{"severity":"CRITICAL|MAJOR|MINOR|POLISH", ...}]}.\n{"findings":[{"id":"F001"}]}'), { findings: [{ id: 'F001' }] });
});

test('a finding can quote any code', () => {
  for (const line of ['if (paid) {', '});', '} catch (e) {', 'print("{")', 'path = "C:\\\\{"', 'Before:\n```js\nrun()\n```\nafter']) {
    const answer = { findings: [{ id: 'F001', severity: 'CRITICAL', excerpt: line }, { id: 'F002', severity: 'MINOR', excerpt: 'y' }] };
    assert.deepEqual(read(JSON.stringify(answer)), answer, line);
    assert.deepEqual(read(`\`\`\`json\n${JSON.stringify(answer, null, 2)}\n\`\`\``), answer, line);
    assert.deepEqual(read(`My review of \`if (x) {\`:\n${JSON.stringify(answer)}\nThat is all }`), answer, line);
    assert.deepEqual(read(`A draft: {"findings":[]}\nThe answer: ${JSON.stringify(answer)}`), answer, line);
  }
});

test('an answer in several objects counts as a whole', () => {
  // For example with one object for each severity.
  assert.deepEqual(read('Minor:\n{"findings":[{"id":"F001"}],"summary":"One.","not_checked":["the database","the page"]}\nCritical:\n```json\n{"findings":[{"id":"F002"}],"summary":"Two.","not_checked":["the page","the server"]}\n```\n{"findings":[]}'),
    { findings: [{ id: 'F001' }, { id: 'F002' }], summary: 'One. Two.', not_checked: ['the database', 'the page', 'the server'] });
  // What a draft and the final answer have in common counts once.
  assert.deepEqual(read('Draft: {"findings":[{"id":"F001"}],"summary":"One."}\nFinal: {"findings":[{"id":"F001"},{"id":"F002"}],"summary":"One."}'),
    { findings: [{ id: 'F001' }, { id: 'F002' }], summary: 'One.' });
});

test('an answer without a list of findings is passed on, so that the provider hears what is missing', () => {
  assert.deepEqual(read('{"issues":[]} {"id":"F005"}'), { issues: [] });
  assert.deepEqual(read('{"result":{"findings":[]}}'), { result: { findings: [] } });
  assert.deepEqual(read('{}'), {});
  assert.equal(read('One finding for each line:\n{"id":"F001","severity":"MAJOR"}\n{"id":"F002","severity":"MINOR"}').id, 'F001');
});

test('what was read does not pass for the whole answer when a finding is missing from it', () => {
  const cutOff = '{"findings":[{"id":"F001","severity":"MAJOR"},{"id":"F002","sever';
  assert.throws(() => read(cutOff), /No complete JSON object found/);
  for (const lost of [cutOff, '{"findings":[{"id":"F001","severity":"CRITICAL","summary":"The "paid" flag is ignored."}]}', '{"id": "F001", "severity": "MAJOR"}']) {
    assert.throws(() => read(`A draft: {"findings":[]}\nThe answer: ${lost}`), /A finding stands outside of the JSON objects that could be read/, lost);
  }
});
