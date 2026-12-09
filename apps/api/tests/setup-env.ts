import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
process.loadEnvFile(path.resolve(here, '../.env.test'));
