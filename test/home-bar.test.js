// Écran « Listes » (« Mes listes » jusqu'au 23 novembre 2026, l'accueil
// d'alors) : une seule barre du haut (titre, pastille d'état,
// tri des listes, « + » Nouvelle liste ; Réglages est dans le bandeau du
// bas depuis le 11 novembre 2026) ; la pastille se réduit à l'icône quand la place
// manque, sans jamais cacher son texte aux lecteurs d'écran. (Rendu réel :
// vérifié dans un vrai navigateur, à 360, 390 et 430 px, texte à 130 %.)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fr from '../public/js/i18n/fr.js';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const lists = read('public/js/screens/lists.js');
const ui = read('public/js/ui.js');

test('barre de « Listes » : titre, pastille, tri, « + », sur une ligne ; plus de ligne d\'état dessous', () => {
  const screen = lists.slice(lists.indexOf('export function renderLists'), lists.indexOf('// --- Colonne de gauche'));
  const bar = screen.slice(screen.indexOf("h('header', { class: 'topbar topbar--plain topbar--status' }"));
  const order = ["h('h1', { class: 'topbar__title' }, t('listes.titre'))", 'syncPill(() => refreshData({ full: true }), { inBar: true })', 'sorter.button', "iconButton('plus', t('listes.nouvelle'), () => navigate('newList'), 'icon-btn--accent')"];
  assert.equal(fr['listes.titre'], 'Listes'); // « Listes » partout, jamais « Mes listes » (23 novembre 2026)
  assert.equal(fr['listes.nouvelle'], 'Nouvelle liste');
  const at = order.map((text) => bar.indexOf(text));
  for (const [i, text] of order.entries()) assert.ok(at[i] >= 0, text);
  assert.deepEqual([...at].sort((a, b) => a - b), at, 'ordre de la barre');
  assert.equal(screen.includes("class: 'statusbar'"), false, 'la ligne sous la barre a disparu');
  assert.equal(screen.includes("'Réglages'"), false, 'Réglages : dans le bandeau du bas');
  assert.equal(screen.includes("t('navigation.reglages')"), false, 'Réglages : dans le bandeau du bas');
});

test('pastille : texte toujours lu, réduite à l\'icône (et au nombre) seulement si la place manque', () => {
  // Bouton (synchroniser maintenant) avec annonce polie des changements
  assert.match(ui, /h\('button', \{ type: 'button', 'aria-live': 'polite', onClick: onRefresh \}\)/);
  // Texte dans .sync__text ; nombre en attente à part, caché aux lecteurs d'écran (déjà dans le texte)
  assert.match(ui, /h\('span', \{ class: 'sync__text' \}, text\)/);
  assert.match(ui, /h\('span', \{ class: 'sync__count', 'aria-hidden': 'true' \}, String\(pendingCount\)\)/);
  // Réduite seulement si le texte dépasse la place laissée
  assert.match(ui, /if \(pill\.scrollWidth > slot\.clientWidth \+ 0\.5\) \{\s*pill\.classList\.add\('sync--compact'\);/);
  // Textes d'état inchangés
  for (const text of ["t('fenetres.sync.aJour')", "t('fenetres.sync.enCours')", "t('fenetres.sync.horsLigne.enAttente', { count: pendingCount })", "t('fenetres.sync.horsLigne')"]) assert.ok(ui.includes(text), text);
  assert.equal(fr['fenetres.sync.aJour'], 'À jour');
  assert.equal(fr['fenetres.sync.enCours'], 'Synchronisation…');
  assert.equal(fr['fenetres.sync.horsLigne.enAttente'], 'Hors ligne · {count} en attente');
  assert.equal(fr['fenetres.sync.horsLigne'], 'Hors ligne');
  // Réduite : texte masqué visuellement (pas display: none), donc toujours lu
  const css = read('public/css/listo.css');
  const rule = css.match(/\.sync--compact \.sync__text \{([^}]*)\}/)[1];
  assert.match(rule, /position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect\(0 0 0 0\)/);
  assert.equal(rule.includes('display: none'), false);
  assert.match(css, /\.topbar__status button\.sync::after \{ content: ""; position: absolute; inset: -8px -2px; \}/, 'zone tactile de 44 px');
  // Kit et application identiques
  const section = (text) => text.slice(text.indexOf('/* 16.10'), text.indexOf('.sync--compact .sync__count'));
  assert.equal(section(read('design/listo.css')), section(css));
});

test('écran d\'une liste : pastille laissée sous la barre (le titre y perdrait la moitié de sa place)', () => {
  const list = (read('public/js/screens/list.js') + read('public/js/screens/item-sheet.js'));
  // (puis le compteur d'avancement ; à droite, « Tout replier / Tout déplier »
  // quand la liste a des groupes ;
  // la recherche ouverte prend la place de cette ligne)
  assert.match(list, /replace\(statusbar, syncPill\(\(\) => refreshData\(\{ full: true \}\), \{ inBar: true \}\), progress, foldAll\);/);
  assert.match(list, /statusbar\.hidden = open;/);
});
