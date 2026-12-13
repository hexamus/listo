// Textes de la langue utilisée seulement (13 décembre 2026, suite de
// l'audit PERF-03) : dans le navigateur, i18n.js ne charge que le français
// d'office ; l'anglais est chargé par loadLocale avant le premier dessin
// (écrans de l'application et page du lien public). Le serveur (Node) a
// toujours les deux langues.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('i18n.js : le français seul en importation fixe, l\'anglais chargé à la demande', () => {
  const i18n = read('public/js/i18n.js');
  assert.match(i18n, /^import fr from '\.\/i18n\/fr\.js';$/m);
  assert.doesNotMatch(i18n, /^import [^\n]*i18n\/en\.js/m, 'aucune importation fixe des textes anglais');
  assert.match(i18n, /const LOADERS = \{ en: \(\) => import\('\.\/i18n\/en\.js'\) \};/);
  assert.match(i18n, /export async function loadLocale\(locale\)/);
  // Fichier injoignable : le français sert de secours, sans erreur
  assert.match(i18n, /try \{\s*DICTIONARIES\[locale\] = \(await LOADERS\[locale\]\(\)\)\.default;\s*\} catch \{/);
  // Serveur et tests : toutes les langues tout de suite
  assert.match(i18n, /if \(typeof window === 'undefined'\) await Promise\.all\(LOCALES\.map\(loadLocale\)\);/);
});

test('les textes sont chargés avant le premier dessin (application, page du lien public)', () => {
  const app = read('public/js/app.js');
  assert.match(app, /export async function applyLanguage\(\) \{[^}]*await loadLocale\(wanted\);\s*const locale = setLocale\(wanted\);/);
  assert.match(app, /await applyLanguage\(\); \/\/ la langue du compte remplace celle du navigateur/);
  assert.match(app, /\n {2}await applyLanguage\(\);\n {2}if \(app\.user/);
  // Changement de langue dans Mon compte : la nouvelle langue est chargée avant de recharger
  assert.match(read('public/js/screens/account.js'), /if \(await applyLanguage\(\) !== before\) location\.reload\(\);/);
  const pub = read('public/js/public.js');
  assert.match(pub, /loadLocale\(visitorLocale\)\.then\(\(\) => \{\s*document\.documentElement\.lang = setLocale\(visitorLocale\);\s*load\(\);/);
  // Aucun autre écran ne pose la langue sans l'avoir chargée
  for (const file of fs.readdirSync(new URL('../public/js/screens/', import.meta.url))) {
    assert.doesNotMatch(read(`public/js/screens/${file}`), /\bsetLocale\(/, file);
  }
});

test('serveur : translate() connaît toujours l\'anglais ; hors ligne : le service worker garde les deux langues', async () => {
  const { translate } = await import('../public/js/i18n.js');
  assert.notEqual(translate('en', 'ops.listeIntrouvable'), translate('fr', 'ops.listeIntrouvable'));
  const sw = read('public/sw.js');
  for (const file of ['/js/i18n/fr.js', '/js/i18n/en.js', '/js/i18n/en/compte.js']) assert.ok(sw.includes(`'${file}'`), file);
});
