---
name: sec
description: Security - who may do what, untrusted input, secrets, encryption, dependencies
detect_paths: "**/auth/**, **/*auth*, **/*login*, **/*signin*, **/*session*, **/*token*, **/*jwt*, **/*oauth*, **/*sso*, **/*crypto*, **/*password*, **/*secret*, **/*credential*, **/*.pem, **/*.key, **/middleware/**, **/*sql*, **/*query*"
high_risk_paths: "**/auth/**, **/*login*, **/*session*, **/*token*, **/*crypto*, **/*password*, **/*secret*, **/*credential*, **/*.pem, **/*.key, **/payments/**, **/*payment*, **/*billing*, **/*checkout*, **/*charge*, **/*invoice*, **/*stripe*, **/*pii*, **/*personal*, **/migrations/**, **/*migration*, **/*.env, **/*.env.*, **/secrets/**"
---

## Focus

Find the places where something from outside comes in: requests, files, messages, web pages, answers of other services. Follow it to where it does something. Read the code only; attack nothing.

### Who may do what

- Every endpoint that changes something checks who is asking before it acts, and whether that person may do it to this record. The check stands next to the action, not somewhere before it that a new route can skip.
- Nobody can raise their own rights: no role, owner or price comes from the request unchecked.
- A session ends at logout, and after a new password or role. Tokens expire, travel only over HTTPS and are not kept in `localStorage` if they matter.
- With session cookies, requests that change something need protection against CSRF. The cookies have `HttpOnly`, `Secure` and `SameSite`.

### Input

- It is checked where it enters, for what is allowed and not for known bad patterns, and its size is limited before it is parsed.
- Also check addresses for redirects and callbacks, file names and content types.

### Where input becomes a command

| Place | Safe | Not safe with input from outside |
|---|---|---|
| Database | Parameters | Text joined into a query, `raw()` and `exec()` of an ORM |
| Shell and code | A list of arguments without a shell | `shell=True`, `os.system(`, backticks in Ruby, PHP or Perl, `eval(`, `new Function(`, `setTimeout("text")` |
| Web page | The escaping of the framework | `dangerouslySetInnerHTML`, `v-html`, `innerHTML =`, `document.write(` without a sanitizer |
| Requests by the server (SSRF) | A list of allowed hosts | A URL from the user that can reach internal addresses, such as `169.254.169.254` or `metadata.google.internal` |
| Files | The resolved path is inside the allowed folder | A file name with `..` or an absolute path |
| Templates | Input as data | Input as the template itself |
| Stored objects | JSON and a schema | `pickle.loads(`, `yaml.load(` (PyYAML without `SafeLoader`, js-yaml before version 4), `jsonpickle.decode(`, `unserialize`, `ObjectInputStream` |

### Secrets

- No keys, passwords or tokens in the code, in tests, examples or settings that are checked in. Long random texts can also be commit IDs, checksums or lockfile entries: look before you report.
- `.env` files are ignored by Git and were never added.
- Logs and error messages contain no secrets. In production they show users no stack trace, SQL or paths, and they do not tell strangers whether a protected record exists.

### Encryption and random numbers

- Tokens come from a secure source (`crypto.randomBytes`, `crypto.randomUUID`, Python's `secrets`), not from `Math.random()` or `random`.
- Passwords are hashed with Argon2id, scrypt or bcrypt, or with PBKDF2 and [enough rounds](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) (600,000 with HMAC-SHA-256).
- MD5, SHA-1, DES and ECB protect nothing. MD5 or SHA-1 as a plain checksum or cache key is no finding.
- Messages are signed with an HMAC, and secrets are compared in constant time.
- The certificate check stays on: no `verify=False`, `rejectUnauthorized: false` or `InsecureSkipVerify: true`.
- The signature of a JWT is checked, also in development, and `alg: none` is refused.

### Other sites and packages

- `Access-Control-Allow-Credentials: true` with an `Access-Control-Allow-Origin` that repeats any `Origin` lets other sites read a signed-in user's data. With `*` the browser does not hand over the answer: a mistake, but no leak.
- The lockfile is checked in. A package that is known to be unsafe or abandoned is a finding only if you can name the source.

## Severity anchors

That something concerns security does not make it `CRITICAL`. What counts is what an attacker gets and whether they can reach it. If it depends on something you cannot see, such as a check in another service, say so.

With the severity model `impact_likelihood`, use these levels. Otherwise they only help you to judge.

**`impact_tier`**

- `CATASTROPHIC`: takes over any account or the whole service, shows the data of other customers, destroys data for good, or gives away a production secret.
- `SEVERE`: reads sensitive data or acts without permission, an injection on a path that matters, gets around the sign-in of one role.
- `MODERATE`: shows data that is not sensitive, slows or stops one part, or weakens a border that something else still guards.
- `NEGLIGIBLE`: a missing safeguard without a way to use it today.

**`likelihood`**

- `CERTAIN`: an ordinary request reaches it, without special rights or timing.
- `PROBABLE`: a real feature reaches it with common rights or settings.
- `POSSIBLE`: only an administrator, an import, unusual data or several steps reach it.
- `UNLIKELY`: code that is never called, tests only, or input that a check before it always stops.

Examples: an SQL injection in a public endpoint is `CATASTROPHIC` or `SEVERE`, and `CERTAIN`. The same line in a helper that nothing calls is `SEVERE` but `UNLIKELY`.

## Standards to consult

- [OWASP Top 10 (2025)](https://top10.owasp.org/2025/) for names, not as a list to tick off; [CWE](https://cwe.mitre.org/) for the number of a known kind of flaw
- AIVV's catalog has no security rules, so these findings usually have no `rule_id`. Never invent one.

If the project has to meet the security rules of an industry, such as HIPAA, PCI DSS or SOC 2, name them among what you could not check and recommend a specialist.
