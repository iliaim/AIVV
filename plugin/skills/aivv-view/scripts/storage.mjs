#!/usr/bin/env node
// Read-only bridge for shell viewers. Roots are injectable only through the
// exported JavaScript entrypoint, never through public CLI/environment flags.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const objects = (value) => Array.isArray(value) ? value.filter(isObject) : [];
const texts = (value) => Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
// A finding ID, or an object with the ID and the reason.
const references = (value) => objects(Array.isArray(value) ? value.map((item) => typeof item === 'string' ? { finding_id: item } : item) : []);
const compareText = (a, b) => a < b ? -1 : Number(a > b);
// When a run started, as sortable text: its own time, else the time in its ID.
const startedAt = (record, id) =>
  /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?)Z$/.exec(record?.invoked_at)?.[1] ??
  /^(\d{4}-\d\d-\d\dT\d\d)-(\d\d)-(\d\d)-/.exec(id)?.slice(1).join(':') ?? '';

export async function main(argv, options = {}) {
  const [runtimeRoot, command, ...args] = argv;
  if (command === 'canonical-review') {
    const file = fs.realpathSync.native(args[0]);
    // Shell path handling is line-based. Check the physical path before any
    // shell substitution can strip a newline from the review or its store.
    if (file.includes('\n')) {
      process.stderr.write('aivv-view: --review-file resolves to a path containing a newline. Copy the review and the records next to it to a path without newlines and retry.\n');
      process.exitCode = 64;
      return;
    }
    const parent = path.dirname(file);
    let store = parent;
    let child;
    const archiveOwners = [];
    let managed = false;
    for (let directory = parent; directory !== path.dirname(directory); directory = path.dirname(directory)) {
      const owner = path.dirname(directory);
      if (path.basename(directory) === 'state' &&
          (path.basename(owner) === '.aivv' || fs.existsSync(path.join(owner, 'target.json')))) {
        store = child === 'archive' ? directory : parent;
        managed = true;
        break;
      }
      child = path.basename(directory);
      if (child === 'archive') archiveOwners.push(owner);
    }

    if (!managed && archiveOwners.length) {
      const [nearestOwner] = archiveOwners;
      const selector = args[1] && fs.existsSync(args[1]) ? fs.realpathSync.native(args[1]) : null;
      if (path.basename(parent) === 'archive') {
        store = nearestOwner;
      } else {
        // A review-specific companion outranks a registry from an enclosing
        // archive. Both searches use nearest-first physical ancestry.
        const readRecord = candidate => {
          try {
            if (fs.lstatSync(candidate).isFile()) return JSON.parse(fs.readFileSync(candidate, 'utf8'));
          } catch {}
          return null;
        };
        const record = readRecord(file);
        const id = record?.id ?? record?.review_id;
        let matchingOwner;
        if (typeof id === 'string' && id && !/[\\/]/.test(id)) {
          const { effectiveSourceReviewId } = await import(pathToFileURL(path.join(runtimeRoot, 'tools/state-compat-index.mjs')));
          const hasFix = (directory, recursive = false) => {
            if (!fs.lstatSync(directory, { throwIfNoEntry: false })?.isDirectory()) return false;
            return fs.readdirSync(directory, { withFileTypes: true }).some(entry => {
              const candidate = path.join(directory, entry.name);
              if (recursive && entry.isDirectory()) return hasFix(candidate, true);
              if (!entry.isFile() || !entry.name.startsWith('fix-') || !entry.name.endsWith('.json')) return false;
              const fix = readRecord(candidate);
              return fix && effectiveSourceReviewId(fix) === id;
            });
          };
          matchingOwner = archiveOwners.find(owner => {
            const decision = readRecord(path.join(owner, `decisions-${id}.json`));
            return decision?.review_id === id || hasFix(owner) || hasFix(path.join(owner, 'archive'), true);
          });
        }
        store = matchingOwner ??
          archiveOwners.find(owner => fs.existsSync(path.join(owner, 'wont-fix-registry.json'))) ??
          (selector === nearestOwner ? nearestOwner : parent);
      }
    }
    // Git Bash can use drive-qualified paths with forward slashes; keep POSIX names literal.
    const shellPath = (value) => process.platform === 'win32' ? value.replace(/\\/g, '/') : value;
    process.stdout.write(`${shellPath(file)}\n${shellPath(store)}\n`);
    return;
  }
  const tool = (name) => import(pathToFileURL(path.join(runtimeRoot, 'tools', name)));
  const { resolveStorage, ensureReportCache, otherStores, readStorageContext, requireWritable, withExistingStorageReadLock, validateContainedPath } = await tool('storage-paths.mjs');
  const { pendingImports } = await tool('state-import.mjs');
  const contextIndex = args.indexOf('--storage-context');
  const contextFile = contextIndex >= 0 ? args.splice(contextIndex, 2)[1] : null;
  const storageContext = () => contextFile ? readStorageContext(contextFile) : resolveStorage(options);

  function externalStore(file) {
    let directory = path.resolve(file);
    if (!fs.statSync(directory, { throwIfNoEntry: false })?.isDirectory()) directory = path.dirname(directory);
    while (directory !== path.dirname(directory)) {
      const target_dir = path.dirname(directory);
      if (path.basename(directory) === 'state' && fs.existsSync(path.join(target_dir, 'target.json'))) {
        return { state_dir: directory, target_dir, root: path.dirname(path.dirname(target_dir)) };
      }
      directory = target_dir;
    }
    return null;
  }
  function withRead(file, work) {
    const store = externalStore(file);
    return store ? withExistingStorageReadLock(store, work) : work();
  }
  // What an unfinished import has written so far stays hidden until it completes.
  const hidden = new Map();
  function visible(file) {
    let directory = path.dirname(path.resolve(file));
    while (path.basename(directory) !== 'state') {
      if (directory === path.dirname(directory)) return true;
      directory = path.dirname(directory);
    }
    if (!hidden.has(directory)) {
      const pending = pendingImports({ state_dir: directory, target_dir: path.dirname(directory) });
      hidden.set(directory, new Set(pending.flatMap(({ writes }) => writes.map(({ destination }) => path.resolve(destination)))));
    }
    return !hidden.get(directory).has(path.resolve(file));
  }
  function recordFiles(directory, prefix, nested = false) {
    if (!fs.existsSync(directory)) return [];
    // AIVV never puts a control character into a name. A project from somebody else could, to act on the terminal.
    return fs.readdirSync(directory, { withFileTypes: true }).filter(({ name }) => !/\p{Cc}/u.test(name)).sort((a, b) => compareText(a.name, b.name)).flatMap((entry) => {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) return nested ? recordFiles(file, prefix, true) : [];
      const isRecord = entry.name.startsWith(prefix) && entry.name.endsWith('.json') && fs.statSync(file, { throwIfNoEntry: false })?.isFile();
      return isRecord && visible(file) ? [file] : [];
    });
  }
  // One file name is one review: the active copy wins over the archived and the historical one.
  const seen = new Set();
  function reviewFiles(directory) {
    return [directory, path.join(directory, 'archive')].flatMap((folder) => recordFiles(folder, 'review-')).filter((file) => {
      const name = path.basename(file);
      if (seen.has(name)) process.stderr.write(`aivv-view: duplicate review log '${name}' in state/archive/history; using first copy.\n`);
      return !seen.has(name) && seen.add(name);
    });
  }
  // Errors name the problem but never quote the file: a damaged record can still hold a secret.
  function readRecord(file, accepts = isObject) {
    let text;
    try {
      const store = externalStore(file);
      if (store) validateContainedPath(file, store.state_dir);
      text = fs.readFileSync(file, 'utf8');
    } catch (error) { throw new Error(`cannot be read (${error.code})`); }
    let record;
    try { record = JSON.parse(text); } catch { throw Object.assign(new Error('is not valid JSON'), { text }); }
    if (!accepts(record)) throw new Error('does not have the shape of an AIVV record');
    return record;
  }
  function readReview(file) {
    if (!visible(file)) throw new Error('belongs to an import that has not finished; retry when it has');
    const review = readRecord(file);
    const listed = Array.isArray(review.findings) || isObject(review.findings);
    if (!listed && (review.findings != null || review.status === 'completed')) throw new Error('has no list of findings');
    return review;
  }

  if (command === 'load') {
    const { effectiveSourceReviewId, registryForMatching } = await tool('state-compat-index.mjs');
    const { validateIncidentRecord, validateProblemRecord, validateLocalIssueRecord } = await tool('incident-state.mjs');

    // One store: its reviews and every record that can belong to them.
    function readStore(directory, registry, files) {
      // A damaged companion is reported next to the review; it never stops the review from opening.
      const damaged = [];
      const attempt = (file, kind, read, reviewOf = () => null) => {
        try { return read(); } catch (error) {
          damaged.push({ file, kind, detail: error.message, review: reviewOf(error) });
          return null;
        }
      };
      const claimedReview = ({ text }) => /"source_review_id"\s*:\s*"(?:review-)?([^"]+)"/.exec(text)?.[1] ?? null;

      // Oldest first, and every archived log before the active ones.
      const fixesIn = (folder, nested) => recordFiles(folder, 'fix-', nested).flatMap((file) => {
        const fix = attempt(file, 'fix_log_malformed', () => readRecord(file), claimedReview);
        if (!fix) return [];
        const invocation_id = fix.invocation_id ?? fix.id ?? null;
        return [{
          review: effectiveSourceReviewId(fix),
          started: startedAt(fix, invocation_id),
          log: {
            invocation_id,
            status: fix.status ?? null,
            ended_at: fix.completed_at ?? fix.invoked_at ?? null,
            // null means that the log does not say which files the run changed.
            changed_files: fix.files_modified == null && fix.files_created == null ? null : [...texts(fix.files_modified), ...texts(fix.files_created)],
            findings_addressed: texts(fix.findings_addressed),
            findings_deferred: references(fix.findings_deferred),
            findings_wont_fix: references(fix.findings_wont_fix),
            fix_plans: objects(fix.fix_plans),
            changes_summary: objects(fix.changes_summary),
            verification_cycles: objects(fix.verification_cycles),
            final_dispositions: objects(fix.final_dispositions),
            objective_evidence: objects(fix.objective_evidence),
          },
        }];
      }).sort((a, b) => compareText(a.started, b.started) || compareText(String(a.log.invocation_id), String(b.log.invocation_id)));
      const fixes = [...fixesIn(path.join(directory, 'archive'), true), ...fixesIn(directory)];

      const hasRegistry = fs.existsSync(registry) && visible(registry);
      const dismissed = hasRegistry && attempt(registry, 'wont_fix_registry_malformed', () => {
        const saved = readRecord(registry, (value) => Array.isArray(value) || Array.isArray(value?.entries));
        const store = externalStore(registry);
        if (!store) return objects(Array.isArray(saved) ? saved : saved.entries);
        const matching = registryForMatching(saved, readRecord(path.join(store.target_dir, 'target.json')).identity.target);
        for (const { code, entry_index } of matching.warnings) process.stderr.write(`aivv-view: ${code}: registry entry ${entry_index} skipped for compatibility matching.\n`);
        return matching.entries;
      });

      const lifecycle = (folder, prefix, validate) => recordFiles(path.join(directory, folder), prefix).flatMap((file) => attempt(file, 'lifecycle_record_malformed', () => {
        const record = readRecord(file);
        if (validate(record, { file, stateDir: directory }).status !== 'valid') throw new Error('does not have the shape of an AIVV record');
        return [record];
      }) ?? []);
      const incidents = lifecycle('incidents', 'incident-', validateIncidentRecord);
      const problems = lifecycle('problems', 'problem-', validateProblemRecord);
      const issues = lifecycle('issues', 'issue-', validateLocalIssueRecord);

      const reviews = files().map((file) => {
        try {
          const review = readReview(file);
          const id = String(review.id ?? review.review_id ?? '');
          const saved = path.join(directory, `decisions-${id}.json`);
          const hasDecisions = id && !/[\\/]/.test(id) && fs.existsSync(saved) && visible(saved);
          return {
            file,
            review,
            fixes: fixes.filter((fix) => id && fix.review === id).map(({ log }) => log),
            decisions: hasDecisions ? { file: saved, record: attempt(saved, 'decisions_record_malformed', () => readRecord(saved), () => id) } : null,
          };
        } catch (error) { return { file, error: error.message }; }
      });
      return { dismissed: dismissed || [], incidents, problems, issues, damaged, reviews };
    }

    const option = (name) => args.includes(name) ? path.resolve(args[args.indexOf(name) + 1]) : null;
    const file = option('--file');
    if (file) {
      const folder = path.dirname(file);
      const directory = option('--fix-dir') ?? (path.basename(folder) === 'archive' ? path.dirname(folder) : folder);
      const registry = option('--wont-fix') ?? path.join(directory, 'wont-fix-registry.json');
      const store = withRead(directory, () => readStore(directory, registry, () => [file]));
      if (store.reviews[0].error) throw new Error(`the review '${file}' ${store.reviews[0].error}. To open another one, --list shows them all.`);
      process.stdout.write(`${JSON.stringify({ named: true, ...store })}\n`);
    } else {
      const history = args.includes('--history') ? storageContext().legacy_state_dirs : [];
      for (const directory of new Set([option('--state-dir'), ...history])) {
        const store = withRead(directory, () => readStore(directory, path.join(directory, 'wont-fix-registry.json'), () => reviewFiles(directory)));
        process.stdout.write(`${JSON.stringify(store)}\n`);
      }
    }
    return;
  }
  if (command === 'context') {
    const context = storageContext();
    requireWritable(context.target_dir, context.root);
    process.stdout.write(`${JSON.stringify(context)}\n`);
  } else if (command === 'cache') {
    const context = storageContext();
    ensureReportCache(context);
    process.stdout.write(`${context.reports_dir}\n`);
  } else if (command === 'elsewhere') {
    const context = storageContext();
    const say = (which) => process.stdout.write(` Reviews of ${which}. To see them here, ask your agent to import them.`);
    let older = 0;
    for (const { store, identity, same } of otherStores(context, 'state', { earlier: args[0] === 'earlier' })) {
      const directory = path.join(store, 'state');
      if (!reviewFiles(directory).length) continue;
      if (same && identity.target === context.target) older += 1;
      else say(`${same ? `this folder from ${identity.target}` : 'an earlier folder at this path'} are in ${directory}`);
    }
    if (older) say(`this folder are also in ${older === 1 ? 'an older data folder' : `${older} older data folders`}`);
  } else if (['reviews', 'latest', 'list'].includes(command)) {
    const [stateDir, scope, prefix = ''] = args;
    const directories = new Set([stateDir, ...(scope === 'history' ? storageContext().legacy_state_dirs : [])]);
    const found = [...directories].flatMap((directory) => withRead(directory, () => reviewFiles(directory).map((file) => {
      const name = path.basename(file, '.json').slice('review-'.length);
      if (command === 'reviews') return { file, name };
      try {
        const review = readReview(file);
        return { file, started: startedAt(review, name), row: {
          review_id: review.id ?? review.review_id ?? null, finding_count: Object.keys(review.findings ?? {}).length,
          lens: review.lens ?? null, reviewers: review.reviewers ?? null, review_mode: review.review_mode ?? null,
          status: review.status ?? null, invoked_at: review.invoked_at ?? null, source_file: file,
        } };
      } catch {
        return { file, started: startedAt(null, name), row: {
          review_id: name, finding_count: null, lens: null, reviewers: null, review_mode: null,
          status: 'list-error', invoked_at: null, source_file: file, warning: 'list_parse_error',
        } };
      }
    })));
    if (command === 'reviews') process.stdout.write(found.filter(({ name }) => name.startsWith(prefix)).map(({ file }) => `${file}\n`).join(''));
    else {
      found.sort((a, b) => compareText(b.started, a.started));
      process.stdout.write(command === 'list' ? `${JSON.stringify(found.map(({ row }) => row))}\n` : found.slice(0, 1).map(({ file }) => `${file}\n`).join(''));
    }
  } else throw new Error(`unknown viewer storage operation ${command}`);
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  // jq stops reading when it finds an error, and says why itself.
  process.stdout.on('error', () => process.exit(1));
  main(process.argv.slice(2)).catch(error => { process.stderr.write(`aivv-view: ${error.message}\n`); process.exitCode = 65; });
}
