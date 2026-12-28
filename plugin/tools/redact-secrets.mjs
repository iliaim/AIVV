// Replaces secrets in text before it leaves this machine or is kept in a record.
//
// Only the secret itself is replaced. A reviewer can still report that a password is written
// into the code, and ordinary code such as `token = getToken()` stays reviewable.

const RAW = String.raw;

// Credentials that are recognizable by their own format.
const FORMATS = [
  ['private-key', new RegExp(
    RAW`-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----(?:` +
    RAW`(?:(?!-----)(?:\\[nr]|[A-Za-z0-9+/=:,\s-])){1,20000}-----END [A-Z0-9 ]*PRIVATE KEY-----` +
    RAW`|(?:(?:\s|\\[nr])+[A-Za-z0-9+/=]{16,})+)`, 'g')],
  ['anthropic-token', /\bsk-ant-[\w-]{8,}/g],
  ['openai-token', /\bsk-(?=[A-Za-z_-]*\d)[\w-]{16,}/g],
  ['stripe-key', /\b[rs]k_(?:live|test)_[A-Za-z0-9]{10,}/g],
  ['github-token', /\b(?:gh[oprsu]_|github_pat_)\w{20,}/g],
  ['gitlab-token', /\bglpat-[\w-]{16,}/g],
  ['npm-token', /\bnpm_[A-Za-z0-9]{30,}/g],
  ['slack-token', /\bxox[a-z]-[A-Za-z0-9-]{10,}/g],
  ['google-key', /\bAIza[\w-]{30,}/g],
  ['aws-key-id', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ['json-web-token', /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g],
];

// Secrets that are recognizable by what stands in front of them: [kind, (before)(secret)].
const PLACES = [
  ['url-password', /\b([a-z][a-z0-9+.-]{0,20}:\/\/[^\s/:@"'`]*:)([^\s/@"'`]+)(?=@)/gi],
  ['url-credential', /([?&;](?:amp;)?(?:x-(?:amz|goog)-(?:credential|signature)|x-amz-security-token|api[_-]?key|key|(?:access|id|refresh|oauth)[_-]?token|token|client[_-]?secret|secret|password|signature|sig|credential)\s*=\s*)([^\s&#;"'`<>]+)/gi],
  ['authorization-header', /\b((?:Bearer|Basic)\s+)((?=[\w.~+/-]*[\d=])[\w.~+/=-]{12,})/gi],
];

// `NAME = value` and `NAME: value`. The name ends in one of these words, or has a suffix after
// an underscore, as in API_KEY_PROD.
const SECRET_WORD = '(?:api|access|private|secret|signing|encryption)[_-]?key|secret|token|passw(?:or)?d|passphrase';
const QUOTE = '\\\\?["\'`]';
const NAME = RAW`(?:${QUOTE})?(?<name>[\w$-]{0,60}?(?:${SECRET_WORD}))(?<suffix>\d*|_[A-Z0-9_]*)(?:${QUOTE})?`;
const OPERATOR = '(?:=>|:=|[!=]?={1,2}|:)';
const ASSIGNMENTS = [
  // password = "value"
  new RegExp(RAW`(?<![\w$])(?<before>${NAME}\s*${OPERATOR}\s*(?<quote>${QUOTE}))(?<value>(?:(?!\k<quote>)(?:\\.|[^\\\n]))+)(?=\k<quote>)`, 'gi'),
  // A line with nothing else on it, as in .env and YAML files
  new RegExp(RAW`^(?<before>[ \t]*(?:-[ \t]+|export[ \t]+)?${NAME}[ \t]*(?<operator>[:=])[ \t]*)(?<value>\S*[^\s,;])(?=(?<after>[,;]?)[ \t]*(?:#.*)?$)`, 'gim'),
  // --token=value, or an unquoted value inside a longer line
  new RegExp(RAW`(?<![\w$])(?<before>${NAME}[^\S\n]*${OPERATOR}[^\S\n]*)(?<value>[^\s"'\`&(){}[\]<>,;]+)(?=[\s"'\`&)\]},;>]|$)`, 'gi'),
];

// $VAR, ${VAR}, <placeholder>, {{ template }}, %VAR%, a URL, a list, sk_..., or something already redacted.
const REFERENCE = /^(?:\$[A-Za-z_({]|[<{%[]|[a-z][a-z0-9+.-]*:\/\/|(?:[\w-]*[_-])?\.{3}$)/i;
// Words that take the place of a value in a type, schema or form.
const TYPE_OR_LITERAL = /^(?:string|str|text|number|bool(?:ean)?|u?int\d*|[iuf]\d+|float\d*|bytes?\d*|\w+\d+\w*Array|any|unknown|never|void|object|null|nil|none|undefined|true|false|required|optional)[?!]*$/i;
// config.auth0.secret, getToken(…), os.environ[…]
const EXPRESSION = /^[A-Za-z_$][\w$]{0,40}(?:(?:\??\.[A-Za-z_$][\w$]{0,40})+$|(?:\??\.[A-Za-z_$][\w$]{0,40})*[([])/;
// Words with an optional number at the end, such as color-primary-500
const PLAIN_NAME = /^[a-z]+(?:[-_./][a-z]+)*[-_./]?\d*$/i;

function looksGenerated(value) {
  return value.length >= 8 && /\d/.test(value) && /[a-z]/i.test(value) && /^[\w+/=.~$-]+$/.test(value) && !PLAIN_NAME.test(value);
}

function isAssignedSecret({ name, suffix, value, quote, operator, after }) {
  if (value.length < 4 || REFERENCE.test(value) || TYPE_OR_LITERAL.test(value)) return false;
  if (!quote && EXPRESSION.test(value)) return false;
  const environmentStyle = !/[a-z]/.test(name);
  // "token" is also a word of design systems and parsers, and a suffix often names a setting.
  if (/_/.test(suffix) || (/token$/i.test(name) && !environmentStyle)) return looksGenerated(value);
  if (quote) return true;
  if (/\d/.test(value)) return /[a-z]/i.test(value) || /passw/i.test(name) || value.length >= 8;
  if (after !== '') return false;
  return environmentStyle || (operator === ':' && !/[A-Z]/.test(value));
}

export function redactSecrets(input) {
  let text = String(input ?? '');
  const kinds = [];
  const mark = (kind) => {
    kinds.push(kind);
    return `[REDACTED:${kind}]`;
  };
  for (const [kind, pattern] of FORMATS) text = text.replace(pattern, () => mark(kind));
  for (const [kind, pattern] of PLACES) {
    text = text.replace(pattern, (match, before, secret) => (REFERENCE.test(secret) ? match : before + mark(kind)));
  }
  for (const pattern of ASSIGNMENTS) {
    text = text.replace(pattern, (match, ...rest) => {
      const groups = rest.at(-1);
      return isAssignedSecret(groups) ? groups.before + mark('assigned-secret') : match;
    });
  }
  return { text, kinds };
}
