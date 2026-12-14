// Agenda, barre du haut du téléphone (décision du propriétaire du 1er
// décembre 2026, « B + C ») :
// - « B » : « Liste | Calendrier » devient deux icônes dans la barre du
//   haut, juste avant le « + » (role="radiogroup", noms lus) ;
// - « C » : « Toutes | Les miennes » devient un bouton rond « personne »
//   (aria-pressed), et le bandeau « Seulement les miennes · Tout afficher »
//   n'existe que quand le filtre est appliqué ;
// - plus aucune ligne .rdv-view ni .deadlines-scope sous la barre du
//   téléphone ; l'ordinateur ne change pas (.pc-tools ; « Exporter l'agenda »
//   y est ajouté le 13 décembre 2026, carte « Agenda au format iCal », et
//   « Importer » le 14 décembre 2026, carte « Importer un fichier .ics »).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { emptyState } from '../public/js/store.js';
import { mineBar, effectiveMine, scopeOffered } from '../public/js/deadlines.js';
import fr from '../public/js/i18n/fr.js';
import en from '../public/js/i18n/en.js';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const code = (file) => read(file).split('\n').map((line) => line.replace(/\/\/.*$/, '')).join('\n');
const screen = code('public/js/screens/deadlines.js');
// Partie téléphone de l'écran : après le « return » de l'ordinateur
const phone = screen.slice(screen.indexOf("const title = h('h1', { class: 'topbar__title' }"));

function state({ assign = false } = {}) {
  const s = emptyState();
  s.loaded = true;
  s.lists.set('l1', { id: 'l1', name: 'Maison', listType: 'tasks', ownerId: 1, access: 'owner', dueEnabled: true, assignEnabled: assign });
  return s;
}

test('bouton « personne » et bandeau : même condition que « Toutes | Les miennes », bandeau seulement quand le filtre est appliqué', () => {
  // Attribution activée dans une de mes listes : le bouton est là
  const offered = state({ assign: true });
  assert.equal(scopeOffered(offered), true);
  assert.deepEqual(mineBar(offered, false), { toggle: true, pressed: false, banner: false });
  assert.deepEqual(mineBar(offered, true), { toggle: true, pressed: true, banner: true });
  // Aucune attribution ni projet montré : ni bouton ni bandeau, même avec
  // « Les miennes » gardé sur l'appareil (le filtre n'est pas appliqué)
  const none = state();
  assert.equal(scopeOffered(none), false);
  assert.deepEqual(mineBar(none, true), { toggle: false, pressed: false, banner: false });
  assert.deepEqual(mineBar(none, false), { toggle: false, pressed: false, banner: false });
  // Une seule règle : le filtre appliqué est celui de effectiveMine (tuile de l'Accueil comprise)
  for (const s of [offered, none]) for (const mine of [true, false]) assert.equal(mineBar(s, mine).banner, effectiveMine(s, mine));
  assert.match(screen, /const bar = mineBar\(app\.data, mine\);\s*mineToggle\.hidden = !bar\.toggle;\s*mineToggle\.setAttribute\('aria-pressed', String\(bar\.pressed\)\);\s*mineBanner\.hidden = !bar\.banner;/);
});

test('téléphone : plus de ligne .rdv-view ni .deadlines-scope ; barre « titre, pastille, cloche, personne, vues, + » ; bandeau sous la barre', () => {
  // Les deux choix en mots n'existent que sur ordinateur
  assert.match(screen, /h\('div', \{ class: pc \? 'segmented rdv-view' : 'rdv-views', role: 'radiogroup', 'aria-label': t\('agenda\.vue\.label'\) \}, viewButtons\)/);
  assert.match(screen, /const scope = pc \? h\('div', \{ class: 'segmented deadlines-scope', role: 'radiogroup', 'aria-label': t\('echeances\.filtre\.label'\) \}, scopeButtons\) : null;/);
  assert.match(screen, /const scopeButtons = pc \? \[/);
  assert.doesNotMatch(phone, /\bscope\b|segmented/);
  // Barre du haut : la cloche, puis le bouton « personne », la pilule des vues, le « + »
  assert.match(phone, /h\('header', \{ class: 'topbar topbar--plain topbar--status rdv-bar' \},\s*h\('div', \{ class: 'topbar__main' \}, title\),\s*syncPill\(\(\) => refreshData\(\{ full: true \}\), \{ inBar: true \}\),\s*topBell\(onLeave\),\s*mineToggle,\s*viewSwitch,\s*plusButton\);/);
  // Sous la barre : la recherche (loupe), le bandeau (caché sans filtre), la zone qui défile ; rien d'autre
  assert.match(phone, /return h\('div', \{ class: 'screen' \},\s*header,\s*search\.bar,\s*mineBanner,\s*content\);/);
});

test('« B » : deux boutons-icônes, radiogroup nommé, aria-checked, noms lus « Liste » / « Calendrier » ; même comportement qu\'avant', () => {
  assert.match(screen, /: h\('button', \{ class: 'rdv-views__opt', type: 'button', role: 'radio', 'data-view': value, 'aria-label': label, onClick: \(event\) => chooseView\(value, event\) \}, icon\(iconName\)\);/);
  assert.match(screen, /const VIEWS = \[\['list', 'menu-lines', t\('agenda\.vue\.liste'\)\], \['calendar', 'calendar', t\('agenda\.vue\.calendrier'\)\]\];/);
  assert.match(screen, /for \(const button of viewButtons\) button\.setAttribute\('aria-checked', String\(button\.dataset\.value === view\)\);/);
  // Vue retenue, loupe du téléphone pour la vue Liste seulement, recherche refermée dans le calendrier, « + » au jour choisi
  assert.match(screen, /view = value;\s*saveAgendaView\(view\);\s*if \(!pc && view === 'calendar'\) search\.close\(\);\s*paintView\(\);\s*draw\(\);/);
  assert.match(screen, /if \(!pc\) tabBar\(\)\.loupe\.set\(view === 'list' \? search\.loupe : null\);/);
  assert.match(screen, /date: view === 'calendar' \? calendarState\(todayKey\(\)\)\.selected : todayKey\(\),/);
  assert.equal(fr['agenda.vue.liste'], 'Liste');
  assert.equal(fr['agenda.vue.calendrier'], 'Calendrier');
  assert.equal(en['agenda.vue.liste'], 'List');
  assert.equal(en['agenda.vue.calendrier'], 'Calendar');
});

test('« C » : bouton « personne » à aria-pressed, nom lu ; bandeau « Seulement les miennes · Tout afficher » ; même choix gardé qu\'avant', () => {
  assert.match(screen, /h\('button', \{ class: 'rdv-mine', type: 'button', hidden: true, 'aria-pressed': 'false', 'aria-label': t\('agenda\.miennes\.bouton'\), onClick: \(\) => setMine\(!mine\) \}, icon\('user'\)\)/);
  assert.match(screen, /h\('div', \{ class: 'rdv-mine-banner', hidden: true \},\s*icon\('user', 'icon--sm'\),\s*h\('span', \{ class: 'rdv-mine-banner__text' \}, t\('agenda\.miennes\.bandeau'\)\),\s*h\('button', \{ class: 'rdv-mine-banner__all', type: 'button', onClick: \(\) => \{\s*setMine\(false\);\s*mineToggle\.focus\(\);/);
  // Même état gardé (listo-echeances-miennes) et même filtre, dans les deux vues
  assert.match(screen, /let mine = loadDeadlineScope\(\);/);
  assert.match(screen, /const setMine = \(value\) => \{\s*mine = value;\s*saveDeadlineScope\(mine\);\s*paintScope\(\);\s*draw\(\);\s*\};/);
  assert.match(screen, /computeDeadlines\(app\.data, \{ today, query: isSearching\(query\) \? query : '', mine, me: app\.user\.id \}\)/);
  assert.match(screen, /deadlineEntries\(app\.data, \{ query, mine, me: app\.user\.id, withAppointments: false \}\)/);
  // Textes, sans morceaux assemblés, en français et en anglais
  assert.equal(fr['agenda.miennes.bouton'], 'Seulement les miennes');
  assert.equal(fr['agenda.miennes.bandeau'], 'Seulement les miennes');
  assert.equal(fr['agenda.miennes.toutAfficher'], 'Tout afficher');
  assert.equal(en['agenda.miennes.bouton'], 'Only mine');
  assert.equal(en['agenda.miennes.bandeau'], 'Only mine');
  assert.equal(en['agenda.miennes.toutAfficher'], 'Show all');
});

test('place dans la barre : la pastille se réduit, puis .rdv-bar--tight, puis .rdv-bar--narrow ; mesures relâchées en quittant l\'écran', () => {
  assert.match(phone, /header\.classList\.remove\('rdv-bar--tight', 'rdv-bar--narrow'\);\s*for \(const step of \['rdv-bar--tight', 'rdv-bar--narrow'\]\) \{\s*if \(title\.scrollWidth <= title\.clientWidth \+ 0\.5\) return;\s*header\.classList\.add\(step\);\s*\}/);
  assert.match(phone, /const observer = new ResizeObserver\(\(\) => \{ fitBar\(\); fitCalendarNav\(\); \}\);\s*observer\.observe\(header\);\s*onLeave\(\(\) => observer\.disconnect\(\)\);/);
  assert.match(phone, /onLeave\(onDataChange\(\(\) => requestAnimationFrame\(fitBar\)\)\);/);
  // Barre étroite : le bouton touché disparaît, le focus passe à l'autre (un bouton)
  assert.match(screen, /if \(touched && document\.activeElement === touched && !touched\.offsetParent\) \{\s*const other = viewButtons\.find\(\(button\) => button !== touched\);\s*other\?\.focus\(\);/);
});

test('ordinateur inchangé : « Liste | Calendrier » en mots et « Toutes | Les miennes » dans .pc-tools', () => {
  assert.match(screen, /\? h\('button', \{ class: 'segmented__opt', type: 'button', role: 'radio', 'data-view': value, onClick: \(\) => chooseView\(value\) \}, icon\(iconName, 'icon--sm'\), label\)/);
  assert.match(screen, /h\('div', \{ class: 'pc-tools' \}, viewSwitch, scope, importButton, searchMeta, exportButton\),/);
  assert.match(screen, /replace\(button, on \? icon\('check', 'icon--sm icon--check'\) : null, button\.dataset\.label\);/);
  // Les nouvelles classes ne sont jamais posées sur ordinateur
  assert.match(screen, /const mineToggle = pc \? null :/);
  assert.match(screen, /const mineBanner = pc \? null :/);
});

test('kit 16.57 : mêmes règles dans les deux copies, zones touchées de 44 px, jamais la couleur seule, sans style en ligne', () => {
  const kit = read('public/css/listo.css');
  const design = read('design/listo.css');
  const section = (css) => css.slice(css.indexOf('/* 16.57 '), css.indexOf('.rdv-bar--narrow .rdv-views__opt::after'));
  assert.ok(section(kit).length > 500);
  assert.equal(section(kit), section(design));
  // Pilule de 44 px de haut, boutons de 40 × 38, zones touchées de 44 × 44
  assert.match(kit, /\.rdv-views \{ display: inline-flex; flex: none; gap: 2px; margin-right: 8px; padding: 3px;/);
  assert.match(kit, /\.rdv-views__opt \{ position: relative; display: inline-grid; place-items: center; width: 40px; height: 38px;/);
  assert.match(kit, /\.rdv-views__opt::after \{ content: ""; position: absolute; inset: -3px -2px -3px -4px; \}/);
  assert.match(kit, /\.rdv-views__opt\[aria-checked="true"\] \{ border-color: var\(--color-border\); background: var\(--color-surface\); color: var\(--color-accent\); box-shadow: var\(--shadow-1\); \}/);
  // Bouton « personne » : 44 px ; enfoncé = aria-pressed (et le bandeau)
  assert.match(kit, /\.rdv-mine \{ display: inline-grid; place-items: center; flex: none; width: 44px; height: 44px;/);
  assert.match(kit, /\.rdv-mine\[aria-pressed="true"\] \{ border-color: var\(--color-accent\); background: var\(--color-accent-soft\); color: var\(--color-accent\); \}/);
  assert.match(kit, /\.rdv-mine\[hidden\], \.rdv-mine-banner\[hidden\] \{ display: none; \}/);
  assert.match(kit, /\.rdv-mine-banner__all::after \{ content: ""; position: absolute; inset: -6px 0; \}/);
  assert.match(kit, /\.rdv-bar--narrow \.rdv-views__opt\[aria-checked="true"\] \{ display: none; \}/);
  assert.match(kit, /\.rdv-bar--narrow \.rdv-views__opt \{ width: 44px; height: 44px;/);
  // Variables du kit seulement (aucune couleur écrite en dur)
  assert.doesNotMatch(section(kit).replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-f]{3,8}\b|rgba?\(/i);
  assert.doesNotMatch(screen, /innerHTML|style=|\.style\b|style:/);
});
