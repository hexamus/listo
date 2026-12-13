// Scan du code-barres plus rapide (13 décembre 2026) : le lecteur se prépare
// dès l'appui sur « Scanner » (jamais au chargement d'un écran), et le
// navigateur garde le lecteur (public/vendor/, adresse versionnée) un an,
// le reste de Listo restant revalidé à chaque chargement (no-cache).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startTestApp } from './helpers.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

test('lecteur (public/vendor/) gardé un an ; le reste toujours revalidé', async (t) => {
  const app = await startTestApp(t);
  for (const url of ['/vendor/zxing-wasm-3.1.4/reader/zxing_reader.wasm', '/vendor/zxing-wasm-3.1.4/es/reader/index.js']) {
    const res = await fetch(`${app.base}${url}`);
    assert.equal(res.status, 200, url);
    assert.equal(res.headers.get('cache-control'), 'public, max-age=31536000, immutable', url);
    await res.arrayBuffer();
  }
  const wasm = await fetch(`${app.base}/vendor/zxing-wasm-3.1.4/reader/zxing_reader.wasm`);
  assert.equal(wasm.headers.get('content-type'), 'application/wasm');
  await wasm.arrayBuffer();
  // Fichiers de Listo (dont le worker du lecteur, qui change avec Listo)
  for (const url of ['/js/barcode.js', '/js/barcode-worker.js', '/js/app.js', '/css/listo.css', '/manifest.webmanifest']) {
    const res = await fetch(`${app.base}${url}`);
    assert.equal(res.status, 200, url);
    assert.equal(res.headers.get('cache-control'), 'no-cache', url);
    await res.arrayBuffer();
  }
  // Le dossier est versionné : un nouveau lecteur aurait une autre adresse
  assert.match(read('public/js/barcode-worker.js'), /vendor\/zxing-wasm-3\.1\.4\//);
  assert.match(read('server/app.js'), /path\.join\(PUBLIC_DIR, 'vendor'\) \+ path\.sep/);
});

test('prepareReader : appelé au toucher des boutons « Scanner » seulement', () => {
  const scan = read('public/js/screens/scan.js');
  assert.match(scan, /button\.addEventListener\('click', prepareReader\);/);
  const sheet = read('public/js/screens/item-sheet.js');
  assert.match(sheet, /eanScan\.addEventListener\('click', prepareReader\);/);
  // Jamais appelé directement (au chargement d'un écran ou d'un module)
  const files = fs.readdirSync(path.join(ROOT, 'public/js'), { recursive: true })
    .filter((f) => f.endsWith('.js')).map((f) => `public/js/${f}`);
  for (const file of files) {
    assert.doesNotMatch(read(file), /(?<!function )prepareReader\(\)/, file);
  }
});

test('prepareReader : un seul worker, déjà en préparation pour le scan ; jamais d\'erreur', async () => {
  // Navigateur simulé : adresse de script acceptée, worker factice
  globalThis.trustedTypes = { createPolicy: () => ({ createScriptURL: (v) => v }) };
  const created = [];
  let fail = true;
  globalThis.Worker = class {
    constructor(url, options) {
      if (fail) throw new Error('worker refusé');
      this.url = url;
      this.options = options;
      this.posted = [];
      this.listeners = {};
      created.push(this);
    }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    postMessage(message) { this.posted.push(message); }
    terminate() {}
  };
  try {
    const { prepareReader } = await import('../public/js/barcode.js');
    // Worker impossible à créer : sans erreur (readBarcode le dira)
    assert.doesNotThrow(() => prepareReader());
    assert.equal(created.length, 0);
    fail = false;
    prepareReader();
    assert.equal(created.length, 1);
    assert.match(created[0].url, /\/js\/barcode-worker\.js$/);
    assert.deepEqual(created[0].options, { type: 'module' });
    assert.equal(created[0].posted[0].type, 'prepare');
    // Réponse du worker : la demande en attente se termine
    created[0].listeners.message({ data: { id: created[0].posted[0].id, ready: true } });
    // Nouvel appui : même worker (le lecteur n'est chargé qu'une fois)
    prepareReader();
    assert.equal(created.length, 1);
    assert.equal(created[0].posted.length, 2);
    created[0].listeners.message({ data: { id: created[0].posted[1].id, ready: true } });
  } finally {
    delete globalThis.trustedTypes;
    delete globalThis.Worker;
  }
});
