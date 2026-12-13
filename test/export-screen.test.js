// Page « Exporter mes données » (Mon compte › Mes données ; maquettes
// design/export/) : textes calculés à partir du résumé du serveur, place de
// la ligne dans Mon compte, adresse, parent, fichiers servis.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sizeText, contentRows, photosText } from '../public/js/export-summary.js';
import { setLocale, loadLocale } from '../public/js/i18n.js';
import { matchRoute } from '../public/js/router.js';
import { parentOf } from '../public/js/parents.js';

const code = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

// Résumé tel que le serveur le renvoie (GET /api/me/export)
const SUMMARY = {
  lists: 7, archived: 1, notes: 5, projects: 2, cards: 34, appointments: 8,
  photos: 23, itemPhotos: 19, cardPhotos: 4, photoBytes: 12.4 * 1024 * 1024,
  features: { lists: true, notes: true, projects: true, agenda: true },
};

test('« Dans le fichier » : une ligne par fonction utilisée, nombres accordés', (t) => {
  setLocale('fr');
  assert.deepEqual(contentRows(SUMMARY).map((r) => [r.iconName, r.title, r.sub]), [
    ['tasks', 'Listes', '7 listes, dont 1 archivée'],
    ['note', 'Notes', '5 notes'],
    ['kanban', 'Projets', '2 projets, 34 cartes et leurs commentaires'],
    ['calendar', 'Agenda', '8 rendez-vous'],
  ]);
  // Sans liste archivée ; une seule carte
  const one = { ...SUMMARY, lists: 1, archived: 0, projects: 1, cards: 1 };
  assert.equal(contentRows(one)[0].sub, '1 liste');
  assert.equal(contentRows(one)[2].sub, '1 projet, 1 carte et ses commentaires');
  // Invité « projets seulement » : la seule ligne Projets (maquette H)
  const guest = { ...SUMMARY, features: { lists: false, notes: false, projects: true, agenda: false } };
  assert.deepEqual(contentRows(guest).map((r) => r.title), ['Projets']);
});

test('« Avec les photos » : d\'où viennent les photos, taille lisible', () => {
  setLocale('fr');
  assert.equal(photosText(SUMMARY), '23 photos des articles et des cartes, environ 12,4 Mo de plus');
  assert.equal(photosText({ ...SUMMARY, photos: 4, itemPhotos: 0, photoBytes: 2 * 1024 * 1024 }), '4 photos des cartes, environ 2 Mo de plus');
  assert.equal(photosText({ ...SUMMARY, photos: 1, cardPhotos: 0, photoBytes: 9000 }), '1 photo des articles, environ 9 Ko de plus');
  assert.equal(sizeText(10), '1 Ko');
  assert.equal(sizeText(850 * 1024), '850 Ko');
});

test('En anglais', async (t) => {
  await loadLocale('en');
  setLocale('en');
  t.after(() => setLocale('fr'));
  assert.deepEqual(contentRows(SUMMARY).map((r) => r.sub), ['7 lists, 1 archived', '5 notes', '2 projects, 34 cards and their comments', '8 appointments']);
  assert.equal(photosText(SUMMARY), '23 photos of items and cards, about 12.4 MB more');
});

test('Mon compte › « Mes données » ; adresse #/reglages/compte/export ; parent Mon compte ; fichiers servis', () => {
  assert.deepEqual(matchRoute('#/reglages/compte/export'), { name: 'exportData', params: {} });
  assert.deepEqual(parentOf({ name: 'exportData', params: {} }), { name: 'account', params: {} });
  const account = code('public/js/screens/account.js');
  assert.match(account, /t\('export\.section'\)/);
  assert.match(account, /navigate\('exportData'\)/);
  assert.match(code('public/js/app.js'), /case 'exportData': mount\(\(\) => renderExport\(\)\); break;/);
  const sw = code('public/sw.js');
  // Kit 16.81, le même dans le design et dans l'application
  const block = (file) => code(file).match(/\/\* 16\.81[\s\S]*?(?=\n\/\* |$)/)[0].trimEnd();
  assert.equal(block('design/listo.css'), block('public/css/listo.css'));
  assert.match(block('public/css/listo.css'), /\.export__action \{/);
  for (const file of ['/js/screens/export.js', '/js/export-summary.js', '/js/i18n/fr/export.js', '/js/i18n/en/export.js']) assert.ok(sw.includes(`'${file}'`), file);
});

test('Page : le ticket ne passe jamais dans une adresse ; jamais innerHTML ; hors ligne indisponible', () => {
  const screen = code('public/js/screens/export.js');
  // Formulaire envoyé en POST, ticket dans un champ caché
  assert.match(screen, /h\('form', \{ method: 'post', action: '\/api\/me\/export\/download', hidden: true \}/);
  assert.match(screen, /h\('input', \{ type: 'hidden', name: 'ticket', value: ticket \}\)/);
  assert.doesNotMatch(screen, /download\?ticket|innerHTML/);
  assert.match(screen, /if \(!navigator\.onLine\) return replace\(container, topbar\(t\('export\.titre'\), goParent\), offlineBody\(\)\);/);
  // Fournisseur d'identité : départ vers /oidc/connexion?export
  assert.match(screen, /location\.assign\('\/oidc\/connexion\?export'\)/);
});
