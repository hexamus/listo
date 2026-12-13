// Tests du service worker (étape 9) : liste des fichiers gardés pour
// l'ouverture sans réseau, et règles de ce qui n'est jamais gardé.
// (Le fonctionnement réel, réseau coupé, est vérifié dans un vrai navigateur.)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { startTestApp } from './helpers.js';

const PUBLIC = fileURLToPath(new URL('../public', import.meta.url));
const source = fs.readFileSync(path.join(PUBLIC, 'sw.js'), 'utf8');
const listed = JSON.parse(`[${source.match(/const APP_FILES = \[([\s\S]*?)\];/)[1].replace(/'/g, '"').replace(/,\s*$/, '')}]`);

function filesIn(dir, base = '') {
  return fs.readdirSync(path.join(dir, base), { withFileTypes: true }).flatMap((entry) => {
    const rel = `${base}/${entry.name}`;
    return entry.isDirectory() ? filesIn(dir, rel) : [rel];
  });
}

// Fichiers de la page publique (lien /p/…) : jamais gardés par le service
// worker, qui ne s'occupe pas de cette page
const PUBLIC_PAGE_FILES = ['/js/public.js'];
// Fichiers assemblés par le serveur (server/app.js), absents de public/ :
// /js/boot.js réunit les trois scripts de démarrage (audit PERF-04)
const SERVER_BUILT_FILES = ['/js/boot.js'];
// Lecteur de codes-barres (public/vendor/) : jamais copié à l'installation,
// téléchargé au premier scan (cache à part)
const isVendor = (file) => file.startsWith('/vendor/');

test("service worker : chaque fichier de l'application est gardé pour l'ouverture sans réseau", () => {
  const expected = filesIn(PUBLIC).filter((file) => file !== '/sw.js' && !PUBLIC_PAGE_FILES.includes(file) && !isVendor(file)).sort();
  const files = listed.filter((url) => url !== '/' && !SERVER_BUILT_FILES.includes(url)).sort();
  for (const url of SERVER_BUILT_FILES) assert.ok(listed.includes(url), url);
  assert.deepEqual(files, expected, 'APP_FILES (sw.js) doit lister exactement les fichiers de public/');
  assert.ok(listed.includes('/'));
});

test("service worker : l'API, le flux temps réel et le lien public ne sont jamais gardés", () => {
  assert.equal(listed.some((url) => url.startsWith('/api') || url.startsWith('/p/')), false);
  // Seules les photos (articles, et cartes d'un projet depuis la migration 60)
  // échappent à la règle « /api/ jamais gardé »
  assert.match(source, /if \(url\.pathname\.startsWith\('\/api\/'\)\) \{\s*\/\/[^\n]*\n\s*if \(PHOTO_PATH\.test\(url\.pathname\)\)[^\n]*\n\s*return;/);
  assert.match(source, /if \(url\.pathname\.startsWith\('\/p\/'\)\) return;/);
  assert.match(source, /if \(request\.method !== 'GET'\) return;/);
  assert.match(source, /PHOTO_PATH = \/\^\\\/api\\\/\(items\\\/\[0-9a-f-\]\{36\}\\\/photo\|cards\\\/\[0-9a-f-\]\{36\}\\\/photos\\\/\[0-9a-f-\]\{36\}\)\$\//);
});

test('sw.js est servi sans cache (une nouvelle version est vue tout de suite)', async (t) => {
  const app = await startTestApp(t);
  const res = await fetch(`${app.base}/sw.js`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-cache');
  assert.match(res.headers.get('content-type'), /javascript/);
});

// Fait tourner sw.js dans un faux navigateur et renvoie son gestionnaire
// « fetch » : on peut alors lui présenter des requêtes et voir s'il les prend
// en charge (respondWith) ou s'il les laisse passer vers le serveur.
function workerFetchHandler() {
  const listeners = {};
  const fakeCache = { match: async () => undefined, put: async () => {}, keys: async () => [], delete: async () => true, addAll: async () => {} };
  const context = {
    self: { addEventListener: (type, fn) => { listeners[type] = fn; }, location: { origin: 'https://listo.test' } },
    caches: { open: async () => fakeCache, keys: async () => [], delete: async () => true },
    fetch: () => Promise.reject(new Error('pas de réseau')),
    indexedDB: { open: () => ({}) },
    URL, Request, Response, setTimeout, clearTimeout, Promise,
  };
  vm.runInNewContext(source, context);
  return (url, { mode = 'no-cors', method = 'GET' } = {}) => {
    let taken = false;
    listeners.fetch({
      request: { url: `https://listo.test${url}`, mode, method },
      respondWith: (promise) => { taken = true; Promise.resolve(promise).catch(() => {}); },
    });
    return taken;
  };
}

test('service worker (exécuté) : ne garde ni ne détourne jamais /p/ ni /api/public/', () => {
  const takes = workerFetchHandler();
  const token = 'A'.repeat(43);
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  // Lien public : page, données, photos, mot de passe, fichier de la page
  assert.equal(takes(`/p/${token}`, { mode: 'navigate' }), false);
  assert.equal(takes('/p/', { mode: 'navigate' }), false);
  assert.equal(takes(`/api/public/${token}`, { mode: 'cors' }), false);
  assert.equal(takes(`/api/public/${token}/photos/${id}`), false);
  assert.equal(takes(`/api/public/${token}/acces`, { method: 'POST', mode: 'cors' }), false);
  assert.equal(takes('/js/public.js', { mode: 'cors' }), false);
  // Reste de l'API : jamais pris non plus (sauf les photos d'articles)
  assert.equal(takes('/api/sync', { mode: 'cors' }), false);
  assert.equal(takes('/api/events', { mode: 'cors' }), false);
  assert.equal(takes(`/api/items/${id}/photo?v=1`), true);
  // Contrôle : l'application elle-même est bien prise en charge
  assert.equal(takes('/', { mode: 'navigate' }), true);
  assert.equal(takes('/js/app.js', { mode: 'cors' }), true);
});

test('service worker : lecteur de codes-barres téléchargé au premier scan, dans un cache à part', () => {
  // Jamais dans la copie faite à l'installation
  assert.equal(listed.some(isVendor), false);
  // Le dossier du lecteur et le nom de son cache portent la même version
  const versions = fs.readdirSync(path.join(PUBLIC, 'vendor'));
  assert.deepEqual(versions, ['zxing-wasm-3.1.4']);
  assert.match(source, /const VENDOR_PREFIX = '\/vendor\/zxing-wasm-3\.1\.4\/';/);
  assert.match(source, /const VENDOR_CACHE = 'listo-vendor-zxing-wasm-3\.1\.4';/);
  // Servi par vendorFile (copie gardée d'abord) ; ancienne version effacée
  assert.match(source, /if \(url\.pathname\.startsWith\(VENDOR_PREFIX\)\) \{\s*event\.respondWith\(vendorFile\(request\)\);/);
  assert.match(source, /name\.startsWith\('listo-vendor-'\) && name !== VENDOR_CACHE/);
  // Le worker du lecteur pointe vers ce même dossier
  const worker = fs.readFileSync(path.join(PUBLIC, 'js', 'barcode-worker.js'), 'utf8');
  assert.match(worker, /\.\.\/vendor\/zxing-wasm-3\.1\.4\/es\/reader\/index\.js/);
  assert.match(worker, /\.\.\/vendor\/zxing-wasm-3\.1\.4\/reader\/zxing_reader\.wasm/);
});

// Fait tourner sw.js comme une version installée (BUILD connu) ou en
// développement, avec une copie gardée et un faux réseau qui compte ses appels
function workerWithCache(build) {
  const listeners = {};
  const stored = new Map([['/js/app.js', 'copie'], ['/index.html', 'page gardée']]);
  const calls = [];
  const fakeCache = {
    match: async (key) => (stored.has(key) ? new Response(stored.get(key)) : undefined),
    put: async (key, response) => { stored.set(key, await response.text()); },
    keys: async () => [], delete: async () => true, addAll: async () => {},
  };
  const context = {
    self: { addEventListener: (type, fn) => { listeners[type] = fn; }, location: { origin: 'https://listo.test' } },
    caches: { open: async () => fakeCache, keys: async () => [], delete: async () => true },
    fetch: async (request) => { calls.push(new URL(request.url).pathname); return new Response('réseau'); },
    indexedDB: { open: () => ({}) },
    URL, Request, Response, setTimeout, clearTimeout, Promise,
  };
  const code = build ? source.replace('const BUILD = null;', `const BUILD = '${build}';`) : source;
  vm.runInNewContext(code, context);
  const respond = (url, mode = 'cors') => new Promise((resolve) => {
    listeners.fetch({
      request: { url: `https://listo.test${url}`, mode, method: 'GET' },
      respondWith: (promise) => resolve(Promise.resolve(promise).then((r) => r.text())),
    });
  });
  return { respond, calls };
}

test('service worker (version installée) : fichiers et page de l\'application pris dans la copie gardée, sans attendre le réseau', async () => {
  const { respond, calls } = workerWithCache('abc123');
  assert.equal(await respond('/js/app.js'), 'copie');
  assert.equal(await respond('/', 'navigate'), 'page gardée');
  assert.deepEqual(calls, [], 'aucun appel réseau quand la copie existe');
  // Fichier absent de la copie : le réseau, puis gardé
  assert.equal(await respond('/js/ui.js'), 'réseau');
  assert.equal(await respond('/js/ui.js'), 'réseau');
  assert.deepEqual(calls, ['/js/ui.js'], 'un seul appel : la seconde fois, la copie');
  // Autre page (autorisation de Claude…) : toujours le serveur d'abord
  await respond('/oauth/authorize?x=1', 'navigate');
  assert.ok(calls.includes('/oauth/authorize'));
});

test('service worker (développement) : réseau d\'abord, pour voir chaque fichier modifié', async () => {
  const { respond, calls } = workerWithCache(null);
  assert.equal(await respond('/js/app.js'), 'réseau');
  assert.deepEqual(calls, ['/js/app.js']);
});

// Audit PERF-02 et PERF-04 (13 décembre 2026)
test('fichiers de l\'interface : « no-cache » (revalidés, jamais « no-store ») ; /js/boot.js = les trois scripts de démarrage, dans l\'ordre', async (t) => {
  const app = await startTestApp(t);
  for (const url of ['/', '/index.html', '/js/app.js', '/css/listo.css', '/icons/icon.svg', '/js/boot.js']) {
    const res = await fetch(`${app.base}${url}`);
    assert.equal(res.status, 200, url);
    assert.equal(res.headers.get('cache-control'), 'no-cache', url);
    assert.ok(res.headers.get('etag'), `${url} : ETag (réponse 304 quand rien n'a changé)`);
  }
  // Revalidation : « pas changé » (304). Par http.get, car fetch ajoute
  // « Cache-Control: no-cache » à une requête conditionnelle et le serveur
  // renvoie alors tout le fichier.
  const res = await fetch(`${app.base}/js/app.js`);
  const status = await new Promise((resolve, reject) => {
    http.get(`${app.base}/js/app.js`, { headers: { 'if-none-match': res.headers.get('etag') } }, (answer) => {
      answer.resume();
      resolve(answer.statusCode);
    }).on('error', reject);
  });
  assert.equal(status, 304);
  const boot = await (await fetch(`${app.base}/js/boot.js`)).text();
  const parts = ['theme-boot.js', 'viewport.js', 'app-height.js'].map((file) => fs.readFileSync(path.join(PUBLIC, 'js', file), 'utf8'));
  let from = 0;
  for (const part of parts) {
    const at = boot.indexOf(part, from);
    assert.ok(at >= from, 'chaque script en entier, dans l\'ordre');
    from = at + part.length;
  }
  const index = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
  assert.equal((index.match(/<script /g) ?? []).length, 2, 'boot.js et app.js seulement');
  assert.ok(index.indexOf('<script src="/js/boot.js"></script>') < index.indexOf('<link rel="stylesheet"'));
});
