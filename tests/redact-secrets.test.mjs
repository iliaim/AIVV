// Secrets must not leave the machine, and code must stay reviewable. Token-shaped samples are
// joined from parts so that secret scanners do not mistake this file for a leak.
import assert from 'node:assert/strict';
import test from 'node:test';
import { redactSecrets } from '../plugin/tools/redact-secrets.mjs';

const join = (...parts) => parts.join('');

const HIDDEN = {
  'Anthropic key': [join('sk-ant-', 'api03-abcdefghijklmnop'), '[REDACTED:anthropic-token]'],
  'OpenAI key': [join('sk-', 'proj-abcdefghijklmnop1234'), '[REDACTED:openai-token]'],
  'GitHub token': [join('ghp_', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'), '[REDACTED:github-token]'],
  'GitHub fine-grained token': [join('github_pat_', '11ABCDEFG0aBcDeFgHiJkL_mNoPqRsTuVwXyZ0123'), '[REDACTED:github-token]'],
  'GitLab token': [join('glpat-', 'a1B2c3D4e5F6g7H8i9J0'), '[REDACTED:gitlab-token]'],
  'npm token': [join('npm_', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'), '[REDACTED:npm-token]'],
  'Slack token': [join('xoxb-', '123456789012-AbCdEfGhIjKl'), '[REDACTED:slack-token]'],
  'Stripe key': [join('sk_', 'live_4eC39HqLyjWDarjtT1zdp7dc'), '[REDACTED:stripe-key]'],
  'Google key': [join('AIza', 'SyD-9tSrke72PouQMnMX-a7eZSW0jkFMBWY'), '[REDACTED:google-key]'],
  'AWS key id': [join('AKIA', 'IOSFODNN7EXAMPLE'), '[REDACTED:aws-key-id]'],
  'JSON web token': [join('eyJhbGciOiJIUzI1NiJ9', '.eyJzdWIiOiIxMjM0NTY3ODkwIn0', '.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9P'), '[REDACTED:json-web-token]'],
  'private key': ['-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA7bq\nabcdef==\n-----END RSA PRIVATE KEY-----\nnext', '[REDACTED:private-key]\nnext'],
  'private key in JSON': [String.raw`"private_key": "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkq\n-----END PRIVATE KEY-----\n",`, String.raw`"private_key": "[REDACTED:private-key]\n",`],
  'private key cut off before its end': ['-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0B\nAQEFAASCBKcwggSjAgEAAoIB', '[REDACTED:private-key]'],
  'database URL': ['postgres://admin:hunter2@db.internal:5432/app', 'postgres://admin:[REDACTED:url-password]@db.internal:5432/app'],
  'query parameter': ['GET https://example.test/generate?key=abc&attempt=1', 'GET https://example.test/generate?key=[REDACTED:url-credential]&attempt=1'],
  'signed URL': ['https://example.test/f?X-Amz-Credential=ABC/20260101&X-Amz-Signature=deadbeef&part=1', 'https://example.test/f?X-Amz-Credential=[REDACTED:url-credential]&X-Amz-Signature=[REDACTED:url-credential]&part=1'],
  'bearer header': ['Authorization: Bearer abc123def456ghi', 'Authorization: Bearer [REDACTED:authorization-header]'],
  'basic header': ['Authorization: Basic dXNlcjpwYXNzd29yZA==', 'Authorization: Basic [REDACTED:authorization-header]'],
  'environment file': ['DB_PASSWORD=correcthorse', 'DB_PASSWORD=[REDACTED:assigned-secret]'],
  'environment value with symbols': ['DB_PASSWORD=p@ss;w(or)d!\nDEBUG=1', 'DB_PASSWORD=[REDACTED:assigned-secret]\nDEBUG=1'],
  'environment name with a suffix': ['export API_KEY_PROD=9f8e7d6c5b4a', 'export API_KEY_PROD=[REDACTED:assigned-secret]'],
  'AWS secret key': ['aws_secret_access_key = wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', 'aws_secret_access_key = [REDACTED:assigned-secret]'],
  'YAML value': ['password: hunter2', 'password: [REDACTED:assigned-secret]'],
  'YAML value without digits': ['db:\n  password: correcthorse\n  port: 5432', 'db:\n  password: [REDACTED:assigned-secret]\n  port: 5432'],
  'string in code': ['const password = "hunter2";', 'const password = "[REDACTED:assigned-secret]";'],
  'passphrase with spaces': ['password: "correct horse battery staple"', 'password: "[REDACTED:assigned-secret]"'],
  'string with an escaped quote': [String.raw`password = "a\"b c"; next`, 'password = "[REDACTED:assigned-secret]"; next'],
  'string on the next line': ['const apiKey =\n  "abcdef";', 'const apiKey =\n  "[REDACTED:assigned-secret]";'],
  'JSON': ['{"client_secret":"abc123","id":7}', '{"client_secret":"[REDACTED:assigned-secret]","id":7}'],
  'JSON inside a string': [String.raw`"{\"password\":\"hunter2\",\"id\":7}"`, String.raw`"{\"password\":\"[REDACTED:assigned-secret]\",\"id\":7}"`],
  'generated token in code': ['const token = "a1B2c3D4e5F6";', 'const token = "[REDACTED:assigned-secret]";'],
  'comparison': ["if (password === 'hunter2')", "if (password === '[REDACTED:assigned-secret]')"],
  'nested in a call': ['login({ token: t, password: "hunter2" })', 'login({ token: t, password: "[REDACTED:assigned-secret]" })'],
};

for (const [name, [input, expected]] of Object.entries(HIDDEN)) {
  test(`hides only the secret: ${name}`, () => {
    const { text, kinds } = redactSecrets(input);
    assert.equal(text, expected);
    assert.ok(kinds.length > 0);
    assert.deepEqual(redactSecrets(text), { text: expected, kinds: [] }, 'redacted text has nothing left to redact');
  });
}

test('leaves ordinary code and prose alone', async (t) => {
  for (const line of [
    'max_tokens: 4096', 'MAX_TOKENS=4096', 'TOKEN_LIMIT: 128000', 'tokenizer: "cl100k_base"', 'design_tokens: "spacing.md"',
    'password: string', 'token: string;', 'token: AuthToken,', 'secret: bytes32;', 'token: Uint8Array', 'password: String!', 'token: Optional[str]', 'token: Promise<string>',
    'token: "spacing-4"', 'token: "color-primary-500"', 'API_KEY_HEADER = "X-Api-Key"', 'PASSWORD_HINT = "At least 8 characters"', 'secret: hashed,', 'password = form_password',
    'token = null', 'show_password: false', 'const token = getToken();', 'const token = await oauth2.getToken();', 'const digest = sha256(password);',
    'password: req.body.password,', 'const secret = userInput;', 'const apiKey = process.env.OPENAI_API_KEY;', 'clientSecret: config.auth0.clientSecret,', 'api_key = os.environ["API_KEY"]',
    'export GITHUB_TOKEN=$GH_TOKEN', 'TOKEN: ${{ secrets.GITHUB_TOKEN }}', 'ANTHROPIC_API_KEY=<your-key>', 'password: "{{ vault_password }}"', 'api_key = "sk_..."', 'postgres://app:${DB_PASSWORD}@db/app', 'fetch(`/verify?token=${token}`)',
    '--token: var(--color-primary)', '<div class="sk-fading-circle sk-circle12">', '<label for="password">Password: required</label>', '<input type="password" autocomplete="current-password">',
    'Bearer authentication is required', 'Basic accessibility checks', 'const TOKEN_PATTERN = /[a-z]+/;', 'tokens.map(token => token.trim())', 'http://localhost:3000/a@b', 'https://user@host/path',
    'if (pem.includes("-----BEGIN PRIVATE KEY-----")) throw new Error("no keys");',
  ]) {
    await t.test(line, () => assert.deepEqual(redactSecrets(line), { text: line, kinds: [] }));
  }
});
