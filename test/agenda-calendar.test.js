// Agenda (« Échéances » renommé, décision du propriétaire du 1er décembre
// 2026 ; docs/cadrage-agenda.md, étape 1) : vue « Calendrier » et choix
// « Liste | Calendrier ».
//
// Points vérifiés : grille du mois, lundi d'abord, juste aux changements
// d'heure et les années bissextiles ; repères des jours (rendez-vous
// d'abord, en retard d'abord, trois au plus) avec la règle « en retard » de
// l'écran ; nom lu de chaque jour ; mêmes tâches que la vue Liste (jamais
// une liste d'envies ni de courses) ; choix de la vue retenu sur
// l'appareil seulement ; balisage accessible (grille, jour choisi,
// aujourd'hui), aucun curseur mis tout seul.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { emptyState } from '../public/js/store.js';
import { computeDeadlines, deadlineEntries, entryDate } from '../public/js/deadlines.js';
import {
  isDayKey, monthOf, shiftMonth, daysInMonth, monthGrid, dayForMonth, dayAfterKey, markOfEntry, marksByDay, dayDots,
  monthTitle, monthShortTitle, weekdayInitials, dayTitle, dayLabel, legendItems, loadAgendaView, saveAgendaView, VIEW_KEY, tileAppointments, EMPTY_DAY,
} from '../public/js/agenda-calendar.js';
import fr from '../public/js/i18n/fr.js';
import en from '../public/js/i18n/en.js';
import { setLocale } from '../public/js/i18n.js';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const code = (file) => read(file).split('\n').map((line) => line.replace(/\/\/.*$/, '')).join('\n');

// Lundi 23 novembre 2026, 10:30
const TODAY = '2026-11-23';
const NOW = '10:30';

test('grille du mois : lundi d\'abord, les semaines qui contiennent le mois (quatre à six), jours des mois voisins marqués', () => {
  const november = monthGrid({ year: 2026, month: 11 });
  assert.equal(november.length, 6, 'novembre 2026 : du lundi 26 octobre au dimanche 6 décembre');
  assert.deepEqual(november[0].map((d) => d.key), ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01']);
  assert.deepEqual(november[0].map((d) => d.inMonth), [false, false, false, false, false, false, true]);
  assert.deepEqual(november[5].map((d) => d.day), [30, 1, 2, 3, 4, 5, 6]);
  // Chaque semaine commence un lundi (getUTCDay 1) et compte sept jours
  for (const [year, month] of [[2026, 1], [2026, 3], [2026, 10], [2027, 2], [2028, 2], [2024, 12]]) {
    const grid = monthGrid({ year, month });
    for (const week of grid) {
      assert.equal(week.length, 7);
      assert.equal(new Date(`${week[0].key}T00:00:00Z`).getUTCDay(), 1, `${year}-${month}`);
    }
    assert.equal(grid.flat().filter((d) => d.inMonth).length, daysInMonth({ year, month }));
    assert.ok(grid.length >= 4 && grid.length <= 6);
  }
  // Février 2027 commence un lundi et compte 28 jours : quatre semaines pile
  assert.equal(monthGrid({ year: 2027, month: 2 }).length, 4);
  assert.equal(monthGrid({ year: 2027, month: 2 })[0][0].key, '2027-02-01');
});

test('changements d\'heure : jamais un jour sauté ni répété (fin mars, fin octobre), quel que soit le fuseau', () => {
  for (const [year, month] of [[2026, 3], [2026, 10], [2027, 3], [2027, 10]]) {
    const days = monthGrid({ year, month }).flat().map((d) => d.key);
    assert.equal(new Set(days).size, days.length);
    for (let i = 1; i < days.length; i++) {
      const gap = (Date.parse(`${days[i]}T00:00:00Z`) - Date.parse(`${days[i - 1]}T00:00:00Z`)) / 86400000;
      assert.equal(gap, 1, `${days[i - 1]} → ${days[i]}`);
    }
  }
  // Le 29 mars et le 25 octobre 2026 (changements d'heure en Europe) sont là, une fois
  assert.equal(monthGrid({ year: 2026, month: 3 }).flat().filter((d) => d.key === '2026-03-29').length, 1);
  assert.equal(monthGrid({ year: 2026, month: 10 }).flat().filter((d) => d.key === '2026-10-25').length, 1);
});

test('années bissextiles, mois voisins, clés de jour', () => {
  assert.equal(daysInMonth({ year: 2028, month: 2 }), 29);
  assert.equal(daysInMonth({ year: 2027, month: 2 }), 28);
  assert.equal(daysInMonth({ year: 2100, month: 2 }), 28, '2100 n\'est pas bissextile');
  assert.equal(daysInMonth({ year: 2000, month: 2 }), 29);
  assert.ok(monthGrid({ year: 2028, month: 2 }).flat().some((d) => d.key === '2028-02-29' && d.inMonth));
  assert.equal(isDayKey('2028-02-29'), true);
  assert.equal(isDayKey('2027-02-29'), false);
  assert.equal(isDayKey('2026-13-01'), false);
  assert.equal(isDayKey('26-11-23'), false);
  assert.equal(isDayKey(null), false);
  assert.deepEqual(monthOf(TODAY), { year: 2026, month: 11 });
  assert.deepEqual(shiftMonth({ year: 2026, month: 12 }, 1), { year: 2027, month: 1 });
  assert.deepEqual(shiftMonth({ year: 2027, month: 1 }, -1), { year: 2026, month: 12 });
  assert.deepEqual(shiftMonth({ year: 2026, month: 11 }, -23), { year: 2024, month: 12 });
  // Mois suivant ou précédent : aujourd'hui s'il y est, sinon le 1er
  assert.equal(dayForMonth({ year: 2026, month: 11 }, TODAY), TODAY);
  assert.equal(dayForMonth({ year: 2026, month: 12 }, TODAY), '2026-12-01');
});

test('clavier dans la grille : flèches (jour, semaine), Début et Fin (lundi, dimanche), pages (mois, dernier jour du mois au plus)', () => {
  assert.equal(dayAfterKey('2026-11-30', 'ArrowRight'), '2026-12-01');
  assert.equal(dayAfterKey('2026-11-01', 'ArrowLeft'), '2026-10-31');
  assert.equal(dayAfterKey(TODAY, 'ArrowUp'), '2026-11-16');
  assert.equal(dayAfterKey(TODAY, 'ArrowDown'), '2026-11-30');
  assert.equal(dayAfterKey('2026-11-26', 'Home'), TODAY);
  assert.equal(dayAfterKey('2026-11-26', 'End'), '2026-11-29');
  assert.equal(dayAfterKey('2026-11-29', 'End'), '2026-11-29');
  assert.equal(dayAfterKey('2027-01-31', 'PageDown'), '2027-02-28');
  assert.equal(dayAfterKey('2028-03-31', 'PageUp'), '2028-02-29');
  assert.equal(dayAfterKey(TODAY, 'a'), null);
  assert.equal(dayAfterKey(TODAY, 'Enter'), null);
});

// Copie locale : listes et tâches (et une liste d'envies, une de courses)
function state() {
  const s = emptyState();
  s.loaded = true;
  for (const list of [
    { id: 'maison', name: 'Maison', type: 'tasks', dueEnabled: true, canEdit: true },
    { id: 'courses', name: 'Courses', type: 'shopping', dueEnabled: true, canEdit: true },
    { id: 'envies', name: 'Envies de Léa', type: 'wishes', dueEnabled: true, canEdit: true },
  ]) s.lists.set(list.id, list);
  const items = [
    ['a', 'maison', 'Payer la cantine', '2026-11-19'],
    ['b', 'maison', 'Rendre les livres', '2026-11-20'],
    ['c', 'maison', 'Dentiste', TODAY, '09:15'], // heure passée : en retard
    ['d', 'maison', 'Arroser les plantes', TODAY],
    ['e', 'maison', 'Changer l\'ampoule', '2026-11-24'],
    ['f', 'maison', 'Fixer l\'étagère', '2026-11-24'],
    ['g', 'maison', 'Peindre', '2026-11-24'],
    ['h', 'maison', 'Repeindre le portail', '2026-11-24'],
    ['i', 'maison', 'Déjà fait', '2026-11-25', null, true],
    ['j', 'courses', 'Lait (courses)', '2026-11-25'],
    ['k', 'envies', 'Vélo (envies)', '2026-11-25'],
  ];
  for (const [id, listId, name, dueDate, dueTime = null, checked = false] of items) s.items.set(id, { id, listId, name, dueDate, dueTime, checked, priority: 'normal' });
  return s;
}

test('repères : mêmes tâches que la vue Liste (jamais d\'envies ni de courses), « en retard » comme l\'écran (heure passée comprise)', () => {
  const s = state();
  const entries = deadlineEntries(s, {});
  const listIds = computeDeadlines(s, { today: TODAY, now: NOW }).flatMap((g) => g.entries.map((e) => e.item.id)).sort();
  assert.deepEqual(entries.map((e) => e.item.id).sort(), listIds, 'les mêmes que la vue Liste');
  const days = marksByDay(entries.map((e) => markOfEntry(e, TODAY, NOW)));
  assert.deepEqual(days.get('2026-11-19'), { appointments: 0, tasks: 1, late: 1 });
  assert.deepEqual(days.get(TODAY), { appointments: 0, tasks: 2, late: 1 }, 'le dentiste de 9:15 est en retard à 10:30');
  assert.deepEqual(marksByDay(entries.map((e) => markOfEntry(e, TODAY, '08:00'))).get(TODAY), { appointments: 0, tasks: 2, late: 0 });
  assert.deepEqual(days.get('2026-11-24'), { appointments: 0, tasks: 4, late: 0 });
  assert.equal(days.has('2026-11-25'), false, 'cochée, courses, envies : rien');
  assert.equal(entryDate(entries[0]), '2026-11-19');
  // « Les miennes » et la recherche : les mêmes filtres que la vue Liste
  assert.deepEqual(deadlineEntries(s, { query: 'livres' }).map((e) => e.item.id), ['b']);
  assert.deepEqual(deadlineEntries(s, { mine: true, me: 1 }), []);
  // Repères abîmés ignorés
  assert.equal(marksByDay([{ date: 'x', kind: 'task' }, null]).size, 0);
});

test('repères d\'un jour : trois au plus, rendez-vous d\'abord (deux au plus s\'il y a des tâches), tâches en retard avant les autres', () => {
  assert.deepEqual(dayDots(EMPTY_DAY), []);
  assert.deepEqual(dayDots(), []);
  assert.deepEqual(dayDots({ appointments: 0, tasks: 1, late: 0 }), ['task']);
  assert.deepEqual(dayDots({ appointments: 0, tasks: 2, late: 1 }), ['late', 'task']);
  assert.deepEqual(dayDots({ appointments: 0, tasks: 5, late: 1 }), ['late', 'task', 'task']);
  assert.deepEqual(dayDots({ appointments: 0, tasks: 5, late: 5 }), ['late', 'late', 'late']);
  assert.deepEqual(dayDots({ appointments: 1, tasks: 0, late: 0 }), ['appointment']);
  assert.deepEqual(dayDots({ appointments: 4, tasks: 0, late: 0 }), ['appointment', 'appointment', 'appointment']);
  assert.deepEqual(dayDots({ appointments: 4, tasks: 1, late: 1 }), ['appointment', 'appointment', 'late'], 'une tâche se voit toujours');
  assert.deepEqual(dayDots({ appointments: 1, tasks: 3, late: 0 }), ['appointment', 'task', 'task']);
  // Les rendez-vous (étape 2) comptent à part des tâches
  const days = marksByDay([{ date: TODAY, kind: 'appointment' }, { date: TODAY, kind: 'task', late: true }]);
  assert.deepEqual(days.get(TODAY), { appointments: 1, tasks: 1, late: 1 });
});

test('textes : titre du mois, initiales des jours, titre et nom lu d\'un jour, légende (français et anglais)', () => {
  assert.equal(monthTitle({ year: 2026, month: 11 }), 'Novembre 2026');
  assert.deepEqual(weekdayInitials(), ['L', 'M', 'M', 'J', 'V', 'S', 'D']);
  assert.equal(dayTitle(TODAY, TODAY), 'Lundi 23 novembre · aujourd\'hui');
  assert.equal(dayTitle('2026-11-26', TODAY), 'Jeudi 26 novembre');
  assert.equal(dayTitle('2027-01-04', TODAY), 'Lundi 4 janvier 2027', 'une autre année : écrite');
  assert.equal(dayLabel(TODAY, { appointments: 0, tasks: 2, late: 1 }, TODAY), 'lundi 23 novembre, aujourd\'hui, 1 tâche, 1 en retard');
  assert.equal(dayLabel('2026-11-24', { appointments: 0, tasks: 4, late: 0 }, TODAY, { cards: true }), 'mardi 24 novembre, 4 tâches ou cartes');
  assert.equal(dayLabel('2026-11-25', EMPTY_DAY, TODAY), 'mercredi 25 novembre, rien de prévu');
  assert.equal(dayLabel('2026-11-26', { appointments: 2, tasks: 0, late: 0 }, TODAY), 'jeudi 26 novembre, 2 rendez-vous');
  assert.deepEqual(legendItems().map(([kind, key]) => [kind, fr[key]]), [['task', 'Tâche'], ['late', 'En retard']], 'pas de rendez-vous à l\'étape 1');
  assert.deepEqual(legendItems({ cards: true, appointments: true }).map(([, key]) => fr[key]), ['Rendez-vous', 'Tâche ou carte', 'En retard']);
  setLocale('en');
  try {
    assert.equal(monthTitle({ year: 2026, month: 11 }), 'November 2026');
    assert.deepEqual(weekdayInitials(), ['M', 'T', 'W', 'T', 'F', 'S', 'S'], 'lundi d\'abord aussi en anglais');
    assert.equal(dayTitle(TODAY, TODAY), 'Monday, November 23 · today');
    assert.equal(dayLabel(TODAY, { appointments: 1, tasks: 3, late: 1 }, TODAY, { cards: true }), 'Monday, November 23, today, 1 appointment, 2 tasks or cards, 1 overdue');
    assert.equal(dayLabel('2026-11-25', EMPTY_DAY, TODAY), 'Wednesday, November 25, nothing planned');
  } finally {
    setLocale('fr');
  }
  for (const key of Object.keys(fr).filter((k) => k.startsWith('agenda.'))) assert.ok(key in en, `${key} : traduit`);
  assert.equal(fr['agenda.jour.rien'], 'Rien ce jour-là');
  assert.equal(fr['agenda.vue.liste'], 'Liste');
  assert.equal(fr['agenda.vue.calendrier'], 'Calendrier');
});

test('choix de la vue : « Liste » au départ, retenu sur cet appareil seulement (jamais envoyé), stockage indisponible sans erreur', () => {
  const memory = new Map();
  const storage = () => ({ getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: (k) => memory.delete(k) });
  assert.equal(loadAgendaView(storage), 'list');
  saveAgendaView('calendar', storage);
  assert.equal(memory.get(VIEW_KEY), 'calendar');
  assert.equal(loadAgendaView(storage), 'calendar');
  saveAgendaView('list', storage);
  assert.equal(memory.has(VIEW_KEY), false);
  memory.set(VIEW_KEY, 'autre chose');
  assert.equal(loadAgendaView(storage), 'list');
  const broken = () => { throw new Error('stockage bloqué'); };
  assert.equal(loadAgendaView(broken), 'list');
  assert.doesNotThrow(() => saveAgendaView('calendar', broken));
  // Jamais envoyé au serveur ni à la synchronisation
  for (const file of ['public/js/store.js', 'public/js/actions.js', 'public/js/queue.js']) assert.doesNotMatch(read(file), /listo-agenda-vue|saveAgendaView/, file);
});

test('écran : « Liste | Calendrier » (barre du haut du téléphone, sous le titre sur ordinateur), grille accessible, jour choisi et aujourd\'hui sans la couleur seule, jour vide', () => {
  const screen = code('public/js/screens/deadlines.js');
  // Le choix de la vue : un groupe de boutons radio nommé ; ordinateur : en mots, à côté de « Toutes | Les miennes » ;
  // téléphone (1er décembre 2026) : deux icônes dans la barre du haut (test/agenda-barre.test.js)
  assert.match(screen, /h\('div', \{ class: pc \? 'segmented rdv-view' : 'rdv-views', role: 'radiogroup', 'aria-label': t\('agenda\.vue\.label'\) \}, viewButtons\)/);
  assert.match(screen, /search\.bar,\s*mineBanner,\s*content\);/);
  assert.match(screen, /h\('div', \{ class: 'pc-tools' \}, viewSwitch, scope, importButton, searchMeta, exportButton\)/);
  assert.match(screen, /saveAgendaView\(view\);/);
  // Ouvert depuis une ligne de la tuile : la vue Liste à sa section, sans changer le choix retenu
  assert.match(screen, /let view = app\.openDeadlines \? 'list' : loadAgendaView\(\);/);
  // Grille : role="grid", des lignes, des cases (boutons) avec leur nom lu, le jour choisi et aujourd'hui
  assert.match(screen, /h\('div', \{ class: 'cal__grid', role: 'grid', 'aria-label': title, onKeydown: onGridKey \}/);
  assert.match(screen, /role: 'gridcell',/);
  assert.match(screen, /'aria-selected': String\(cell\.key === state\.selected\),/);
  assert.match(screen, /'aria-current': cell\.key === today \? 'date' : null,/);
  assert.match(screen, /'aria-label': dayLabel\(cell\.key, days\.get\(cell\.key\) \?\? EMPTY_DAY, today, \{ cards \}\),/);
  assert.match(screen, /tabindex: cell\.key === state\.selected \? '0' : '-1',/);
  // Les repères sont cachés aux lecteurs d'écran (le nom lu dit tout) ; le mois est annoncé
  assert.match(screen, /h\('span', \{ class: 'cal__dots', 'aria-hidden': 'true' \}/);
  assert.match(screen, /h\('h2', \{ class: 'cal__month', 'aria-live': 'polite' \}, title\)/);
  assert.match(screen, /'aria-label': t\('agenda\.mois\.precedent', \{ month: monthTitle\(before\) \}\)/);
  // Agenda du jour : les lignes de la vue Liste ; jour vide : « Rien ce jour-là » (pas de « + Nouveau rendez-vous »)
  assert.match(screen, /chosen\.map\(\(entry\) => entryRow\(entry, today, \{ joined: true \}\)\)/);
  assert.match(screen, /h\('li', \{ class: 'rdv-none' \}, t\('agenda\.jour\.rien'\)\)/);
  assert.doesNotMatch(screen, /rdv-add|nouveau rendez-vous/i);
  // Ordinateur : le mois à gauche, l'agenda du jour à droite
  assert.match(screen, /search\.show\(pc \? h\('div', \{ class: 'rdv-pc' \}, card, h\('div', \{\}, agenda\)\) : \[card, agenda\]\);/);
  // La loupe du téléphone sert la vue Liste seulement
  assert.match(screen, /if \(!pc\) tabBar\(\)\.loupe\.set\(view === 'list' \? search\.loupe : null\);/);
  // Aucun texte en dur, aucune mise en page en ligne (CSP stricte)
  assert.doesNotMatch(screen, /innerHTML|style=|\.style\b|style:/);
  // Le kit : aujourd'hui cerclé, le jour choisi plein ; carrés et rond ; mêmes règles dans les deux copies
  const kit = read('public/css/listo.css');
  assert.match(kit, /\.cal__day\[aria-current="date"\] \.cal__num \{ box-shadow: inset 0 0 0 2px var\(--color-accent\);/);
  assert.match(kit, /\.cal__day\[aria-selected="true"\] \.cal__num \{ background: var\(--color-accent\);/);
  assert.match(kit, /\.cal__week \{ display: contents; \}/);
  assert.match(kit, /\.rdv-pc \{ display: grid; grid-template-columns: 420px minmax\(0, 1fr\);/);
  const design = read('design/listo.css');
  const section = (css, end) => css.slice(css.indexOf('/* 16.56 Agenda'), end === -1 ? undefined : end).trim();
  assert.equal(section(design, design.indexOf('/* ---------- 17. Présentation des maquettes')), section(kit, -1), 'section 16.56 identique dans design/ et public/');
});

test('tuile « Agenda » de l\'Accueil : trois nombres côte à côte ; rendez-vous du jour (étape 2) : deux au plus, « toute la journée » d\'abord, rien sans rendez-vous', () => {
  assert.deepEqual(tileAppointments([]), []);
  assert.deepEqual(tileAppointments(), []);
  const list = [{ title: 'Judo', start: '18:30' }, { title: 'Dentiste', start: '14:30' }, { title: 'Anniversaire', allDay: true, start: null }];
  assert.deepEqual(tileAppointments(list).map((a) => a.title), ['Anniversaire', 'Dentiste']);
  assert.deepEqual(tileAppointments(list, 3).map((a) => a.title), ['Anniversaire', 'Dentiste', 'Judo']);
  assert.equal(list[0].title, 'Judo', 'la liste reçue n\'est pas réordonnée');
  const home = code('public/js/screens/home.js');
  assert.match(home, /h\('ul', \{ class: 'rdv-tile__stats' \}/);
  assert.match(home, /speakAs\(h\('button', \{ class: 'tile__row rdv-tile__stat', type: 'button', onClick: line\.onClick \}/);
  assert.match(home, /const shownToday = tileAppointments\(below\.entries\.map\(\(\{ appointment, occurrence, day \}\) => appointmentInfo\(appointment, occurrence, \{ day \}\)\), filledCount\(TILE_APPOINTMENTS, columns\)\);\s*if \(!shownToday\.length\) return null;/);
  assert.match(home, /const caption = \(text\) => h\('p', \{ class: 'rdv-tile__caption', 'aria-hidden': 'true' \}, text\);/);
  assert.match(home, /return \[caption\(t\('accueil\.agenda\.rendezVous'\)\), rowsOf\(shownToday\.map\(\(info\) => entryRow\(info, wide\)\), columns\)\];/);
  assert.equal(fr['accueil.echeances'], 'Agenda');
  assert.equal(en['accueil.echeances'], 'Agenda');
});

// En-tête du calendrier d'un petit téléphone (1er décembre 2026) : le mois
// abrégé quand il ne tient pas, son nom lu restant entier
test('en-tête du calendrier : mois abrégé et resserrement sur petit téléphone', async () => {
  const { setLocale } = await import('../public/js/i18n.js');
  setLocale('fr');
  assert.equal(monthShortTitle({ year: 2026, month: 9 }), 'Sept. 2026');
  assert.equal(monthShortTitle({ year: 2026, month: 11 }), 'Nov. 2026');
  setLocale('en');
  assert.equal(monthShortTitle({ year: 2026, month: 9 }), 'Sep 2026');
  setLocale('fr');
  const fs = await import('node:fs');
  const screen = fs.readFileSync(new URL('../public/js/screens/deadlines.js', import.meta.url), 'utf8');
  // Mois entier d'abord, puis .cal__nav--tight, puis mois abrégé avec le nom lu entier
  assert.match(screen, /function fitMonthNav\(nav, monthEl, full, short\)/);
  assert.match(screen, /classList\.add\('cal__nav--tight'\)[\s\S]*textContent = short;[\s\S]*setAttribute\('aria-label', full\)/);
  // Refait à chaque dessin du mois et quand la largeur change
  assert.match(screen, /requestAnimationFrame\(fitCalendarNav\)/);
  assert.match(screen, /fitBar\(\); fitCalendarNav\(\);/);
  for (const file of ['../public/css/listo.css', '../design/listo.css']) {
    const css = fs.readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.match(css, /\.cal__nav--tight \.cal__month \{ font-size: var\(--text-base\); \}/);
  }
});
