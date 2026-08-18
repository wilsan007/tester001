import { cp, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Copie les définitions de workflows (YAML) dans le bundle compilé.
 *
 * Ce sont des données, pas du code : `tsc` les ignore, mais le registre les lit
 * au démarrage. La copie garantit que `dist/` est autoportant.
 */
const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(packageRoot, 'src', 'workflows', 'definitions');
const destination = join(packageRoot, 'dist', 'workflows', 'definitions');

await mkdir(destination, { recursive: true });
await cp(source, destination, { recursive: true });

console.log(`Définitions de workflows copiées vers ${destination}`);
