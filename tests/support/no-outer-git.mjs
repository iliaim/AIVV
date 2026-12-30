// Import this in a test that runs Git. Git tells its hooks which repository they are for, and with these
// variables the Git commands of a test would change the repository that the tests are run from.
import { gitEnv } from '../../plugin/tools/storage-paths.mjs';

const wanted = gitEnv();
for (const name of Object.keys(process.env)) if (!Object.hasOwn(wanted, name)) delete process.env[name];
