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

test('what a reviewer writes around the answer does not make it unreadable', () => {
  const evidence = [{ kind: 'internal-repo', ref: 'src/pay.js:4' }];
  const answer = { summary: 'Two problems.', findings: [{ id: 'F001', severity: 'CRITICAL', evidence }, { id: 'F002', severity: 'MINOR', evidence }] };
  const json = JSON.stringify(answer);
  for (const text of [
    `I changed "severity": "HIGH" to "severity": "CRITICAL".\n${json}`,
    `The logger writes {"severity": "ERROR", "message": msg}, so I looked at its callers first.\n${json}`,
    `I begin with {"id": "F001", "severity": "CRITICAL"}.\n${json}`,
    `The worst one:\n${JSON.stringify(answer.findings[0])}\nAll of them:\n${json}`,
    `\`\`\`json\n${JSON.stringify(answer.findings, null, 2)}\n\`\`\`\n${json}`,
    `${json}\nF001 has "severity": "CRITICAL", because nobody notices it.`,
  ]) assert.deepEqual(read(text), answer, text);
});

test('a finding that stands alone next to the answer belongs to it', () => {
  assert.deepEqual(read('The worst one:\n{"id":"F001","severity":"CRITICAL"}\nThe others:\n{"findings":[{"id":"F002","severity":"MINOR"}],"summary":"Two problems."}'),
    { findings: [{ id: 'F002', severity: 'MINOR' }, { id: 'F001', severity: 'CRITICAL' }], summary: 'Two problems.' });
});

test('an answer without a list of findings is passed on, so that the provider hears what is missing', () => {
  assert.deepEqual(read('{"issues":[]} {"id":"F005"}'), { issues: [] });
  assert.deepEqual(read('{"result":{"findings":[]}}'), { result: { findings: [] } });
  assert.deepEqual(read('{}'), {});
  assert.equal(read('One finding for each line:\n{"id":"F001","severity":"MAJOR"}\n{"id":"F002","severity":"MINOR"}').id, 'F001');
});

test('a draft does not pass for the answer when that one is damaged or breaks off', () => {
  const draft = 'A draft: {"findings":[{"id":"F001","severity":"MINOR"}]}\nLooking again, ';
  for (const damaged of [
    '{"findings":[{"id":"F001","severity":"MAJOR"},{"id":"F002","sever',
    '{"findings":[{"id":"F001","severity":"CRITICAL","summary":"The "paid" flag is ignored."}]}',
    '{"findings":[{"id":"F001","severity":"CRITICAL"},]}',
    '{"summary":"The answer: a refund is paid twice when the',
    '{"summary":"One problem.","findings":[',
  ]) {
    assert.throws(() => read(damaged), /No complete JSON object found/, damaged);
    assert.throws(() => read(draft + damaged), /A part of the answer could not be read/, damaged);
  }
  assert.throws(() => read(`${draft}{"review":{"findings":[{"id":"F002","severity":"CRITICAL"}]}}`), /A part of the answer could not be read/);
  // Before the next object begins, only the provider can tell that something is missing.
  assert.throws(() => read(draft, true), /A part of the answer could not be read/);
  assert.equal(read(draft).findings[0].severity, 'MINOR');
  assert.deepEqual(read('{"findings":[]}\n\n', true), { findings: [] });
});
