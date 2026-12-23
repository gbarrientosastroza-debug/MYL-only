// Arranque del juego en Netlify Server.
// El disco de Netlify se borra cuando el servidor se apaga, así que las cuentas
// se guardan en Netlify Blobs y se recuperan al arrancar.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { getStore } from '@netlify/blobs';

const dataDir = path.join(os.tmpdir(), 'myl-data');
process.env.MYL_DATA_DIR = dataDir;
process.env.NODE_ENV = 'production';
fs.mkdirSync(dataDir, { recursive: true });

const store = getStore({ name: 'myl-data', consistency: 'strong' });
const files = ['users.json', 'sessions.json', 'solo-tickets.json', 'vault-images.json', 'custom-cards.json'];

// Si la lectura falla, el arranque se detiene para no sobrescribir cuentas con datos vacíos.
for (const name of files) {
  const contents = await store.get(name, { type: 'text' });
  if (contents !== null) fs.writeFileSync(path.join(dataDir, name), contents, 'utf8');
}

// Las escrituras se hacen en orden, una tras otra.
let queue: Promise<unknown> = Promise.resolve();
(globalThis as any).__mylPersist = (name: string, contents: string) => {
  queue = queue
    .then(() => store.set(name, contents))
    .catch((err) => console.error(`No se pudo guardar ${name}:`, err));
};

await import('../../server');
