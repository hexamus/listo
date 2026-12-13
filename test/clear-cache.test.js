// « Vider le cache » (Réglages › À propos) et mise à jour de l'écran de
// connexion (carte « Mise à jour automatique : comparer avec la recette de
// Popote », 13 décembre 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { clearAppCache, CACHE_PREFIX } from '../public/js/clear-cache.js';
import fr from '../public/js/i18n/fr.js';
import en from '../public/js/i18n/en.js';

const code = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

// Faux navigateur : caches, service worker, copie locale (IndexedDB) et
// réglages de l'appareil (localStorage), pour vérifier ce qui reste
function fakeBrowser() {
  const caches = new Map([['listo-app-v263', 1], ['listo-photos', 1], ['listo-vendor-zxing-wasm-3.1.4', 1], ['autre-site', 1]]);
  const indexedDB = new Map([['listo-u1', { queue: ['op1'] }]]);
  const localStorage = new Map([['listo-theme', 'dark']]);
  const registrations = [{ unregistered: false, async unregister() { this.unregistered = true; return true; } }];
  let reloaded = 0;
  return {
    caches, indexedDB, localStorage, registrations,
    reloads: () => reloaded,
    deps: {
      caches: { keys: async () => [...caches.keys()], delete: async (name) => caches.delete(name) },
      serviceWorker: { getRegistrations: async () => registrations },
      reload: () => { reloaded += 1; },
    },
  };
}

test('Vider le cache : les caches de Listo et son service worker, puis rechargement ; jamais la copie locale ni les réglages', async () => {
  const browser = fakeBrowser();
  const result = await clearAppCache(browser.deps);
  assert.deepEqual(result, { caches: 3, workers: 1 });
  assert.deepEqual([...browser.caches.keys()], ['autre-site'], 'seulement les caches « listo- »');
  assert.equal(CACHE_PREFIX, 'listo-');
  assert.ok(browser.registrations[0].unregistered);
  assert.equal(browser.reloads(), 1);
  // Copie locale (modifications pas encore envoyées comprises) et réglages gardés
  assert.deepEqual(browser.indexedDB.get('listo-u1'), { queue: ['op1'] });
  assert.equal(browser.localStorage.get('listo-theme'), 'dark');
  // Le module ne touche jamais à IndexedDB ni à localStorage
  const source = code('public/js/clear-cache.js').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(source, /indexedDB|localStorage|sessionStorage/);
});

test('Vider le cache : navigateur sans caches ni service worker, recharge quand même', async () => {
  let reloaded = false;
  assert.deepEqual(await clearAppCache({ caches: undefined, serviceWorker: undefined, reload: () => { reloaded = true; } }), { caches: 0, workers: 0 });
  assert.ok(reloaded);
});

test('Réglages › À propos : ligne « Vider le cache », confirmation, jamais hors ligne ; textes dans les deux langues', () => {
  const settings = code('public/js/screens/settings.js');
  assert.match(settings, /aboutGroup\(isAdmin\),\s*h\('div', \{ class: 'group' \}, clearCacheRow\(\)\)\)\);/);
  assert.match(settings, /if \(!navigator\.onLine\) return toast\(t\('reglages\.aPropos\.cache\.horsLigne'\)\);/);
  assert.match(settings, /const ok = await confirmDialog\(\{/);
  assert.match(settings, /if \(!ok\) return;/);
  assert.equal(fr['reglages.aPropos.cache.titre'], 'Vider le cache');
  assert.equal(en['reglages.aPropos.cache.titre'], 'Clear cache');
  assert.ok(code('public/sw.js').includes("'/js/clear-cache.js',"));
});

test('Écran de connexion : la version est vérifiée aussi (démarrage, premier plan, toutes les heures)', () => {
  const app = code('public/js/app.js');
  assert.match(app, /serverBuild: async \(\) => \(await get\(fullyLoggedIn\(\) \? '\/api\/about' : '\/api\/setup', \{ auth: false \}\)\)\.build,/);
  assert.match(app, /document\.addEventListener\('visibilitychange', \(\) => \{\n  if \(document\.visibilityState === 'visible'\) freshness\.check\(\);/);
  assert.match(app, /\} else \{\n    \/\/ Écran de connexion \(ou de première configuration\) : sa version aussi\n    freshness\.check\(\);/);
});
