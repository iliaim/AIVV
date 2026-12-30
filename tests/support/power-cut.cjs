// Loaded with --require, this shows what a power cut right after the program would leave. A file that
// got its name before its text was on the disk is empty then.
const fs = require('node:fs');

const names = new Map(), unsaved = new Set();
const { openSync, writeFileSync, fsyncSync } = fs;
fs.openSync = (file, ...rest) => { const fd = openSync(file, ...rest); names.set(fd, file); return fd; };
fs.writeFileSync = (file, ...rest) => { writeFileSync(file, ...rest); unsaved.add(names.get(file) ?? file); };
fs.fsyncSync = (fd) => { fsyncSync(fd); unsaved.delete(names.get(fd)); };
for (const name of ['renameSync', 'linkSync']) {
  const real = fs[name];
  fs[name] = (from, to) => { real(from, to); if (unsaved.delete(from)) unsaved.add(to); };
}
process.on('exit', () => { for (const file of unsaved) if (fs.existsSync(file)) fs.truncateSync(file); });
require('node:module').syncBuiltinESMExports();
