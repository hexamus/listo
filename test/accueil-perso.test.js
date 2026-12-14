// Accueil à la carte (décision du propriétaire du 1er décembre 2026,
// docs/cadrage-accueil-perso.md, maquettes design/accueil-perso ; migration
// 56) : largeur de chaque tuile (« Moitié » ou « Pleine largeur »), contenu
// des tuiles Agenda, Listes, Notes et « À offrir ». Règles pures
// (home-tiles.js, agenda-tile.js, lists-tile.js), serveur (server/home.js,
// opération « account.home »), copie locale (hors ligne), et contrôles des
// écrans. Les captures avant / après (réglages de départ identiques au
// pixel près) sont faites à part, dans Chromium.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { startTestApp, setupAdmin, addUser, login } from './helpers.js';
import { openDatabase, schemaVersion, MIGRATIONS } from '../server/db.js';
import { homeFromRow } from '../server/home.js';
import {
  HOME_TILES, WIDE_TILES, defaultHome, normalizeHome, homeChangeProblem, applyHomeChange, homeToKeep, fullTiles, tileWidth,
  tileLayout, layoutRows, notesShown, giftsShown, LISTS_TILE_MAX, defaultAgendaTile,
} from '../public/js/home-tiles.js';
import { agendaTileView, agendaTileShown, agendaTileSection, nextEntries, agendaTileEntries, dayOf } from '../public/js/agenda-tile.js';
import { listsTileShown, chosenListIds, toggleChosenList } from '../public/js/lists-tile.js';
import { deadlineCounts, deadlineSectionFor } from '../public/js/deadlines.js';
import { emptyState, loadSync, applyOp, toSnapshot, fromSnapshot } from '../public/js/store.js';
import { setLocale, translate } from '../public/js/i18n.js';
import fr from '../public/js/i18n/fr.js';
import en from '../public/js/i18n/en.js';

setLocale('fr');
const uuid = () => crypto.randomUUID();
const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const code = (file) => read(file).split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
const TODAY = '2026-11-23'; // lundi
const NOW = '10:30';
const at = { today: TODAY, now: NOW };

// --- Largeurs et disposition ---

test('largeurs : celles de départ reproduisent l\'Accueil d\'avant (Agenda, À offrir, Projets pleine largeur ; Listes, Notes, Compte moitié)', () => {
  assert.deepEqual(fullTiles(null), WIDE_TILES);
  assert.deepEqual(HOME_TILES.map((name) => tileWidth(null, name)), ['full', 'half', 'half', 'full', 'half', 'full']);
  // Même disposition qu'avant pour l'ordre de départ (Compte, seul, s'étire)
  const before = tileLayout(['deadlines', 'lists', 'notes', 'gifts', 'account', 'projects']);
  const after = tileLayout(['deadlines', 'lists', 'notes', 'gifts', 'account', 'projects'], fullTiles(defaultHome()));
  assert.deepEqual(after, before);
  assert.deepEqual(after.filter((tile) => tile.alone).map((tile) => tile.name), ['account']);
  // Rien de choisi : rien de gardé
  assert.equal(homeToKeep(defaultHome()), null);
});

test('disposition : deux « Moitié » qui se suivent partagent une ligne ; une « Moitié » sans voisine prend toute la ligne (pas de trou)', () => {
  const home = { widths: { deadlines: 'half', lists: 'full', projects: 'half' } };
  const layout = tileLayout(['deadlines', 'notes', 'lists', 'account', 'projects'], fullTiles(home));
  assert.deepEqual(layoutRows(layout).map((row) => row.map((tile) => tile.name)), [['deadlines', 'notes'], ['lists'], ['account', 'projects']]);
  assert.equal(layout.some((tile) => tile.alone), false);
  // Compte « Pleine largeur », Listes seule entre deux larges : étirée
  const other = tileLayout(['deadlines', 'lists', 'gifts', 'account'], fullTiles({ widths: { account: 'full' } }));
  assert.deepEqual(layoutRows(other).map((row) => row.map((tile) => `${tile.name}${tile.alone ? '*' : ''}`)), [['deadlines'], ['lists*'], ['gifts'], ['account']]);
  // Toutes en « Moitié » : par deux, la dernière étirée
  const halves = Object.fromEntries(HOME_TILES.map((name) => [name, 'half']));
  assert.deepEqual(layoutRows(tileLayout(['deadlines', 'lists', 'notes'], fullTiles({ widths: halves }))).map((row) => row.length), [2, 1]);
});

// --- Réglage : normaliser et refuser ---

test('normalizeHome : valeur inconnue ou abîmée = valeur de départ, sans rien dire ; jamais ni les deux décochés ni « rien du tout »', () => {
  const start = defaultHome();
  for (const value of [{ widths: 'x' }, { widths: { lists: 'large', inconnue: 'full' } }, { agendaTile: 42 }, { listsTile: [] }, { notesTile: { count: 4 } }, { giftsTile: { count: '3' } }]) {
    const home = normalizeHome(value);
    for (const key of ['widths', 'agendaTile', 'listsTile', 'notesTile', 'giftsTile']) assert.deepEqual(home[key], start[key], `${JSON.stringify(value)} ${key}`);
  }
  assert.deepEqual(normalizeHome({ agendaTile: { appointments: false, tasks: false } }).agendaTile, defaultAgendaTile());
  assert.equal(normalizeHome({ agendaTile: { counts: false, below: 'none' } }).agendaTile.counts, true);
  assert.deepEqual(normalizeHome({ agendaTile: { below: 'next', next: 5, tasks: false } }).agendaTile, { appointments: true, tasks: false, counts: true, below: 'next', next: 5 });
  // Listes choisies : bien formées, en minuscules, sans doublon, quatre au plus
  const ids = Array.from({ length: 6 }, () => uuid());
  const lists = normalizeHome({ listsTile: { mode: 'chosen', listIds: [ids[0].toUpperCase(), ids[0], 'pas-un-id', ...ids.slice(1)] } }).listsTile;
  assert.deepEqual(lists, { mode: 'chosen', listIds: ids.slice(0, LISTS_TILE_MAX) });
});

test('homeChangeProblem : chaque tuile envoyée entière et connue ; sinon refusée, rien n\'est appliqué', () => {
  const ok = [
    { widths: { account: 'full' } },
    { widths: { deadlines: 'half', lists: 'full' } },
    { agendaTile: { appointments: true, tasks: false, counts: true, below: 'next', next: 2 } },
    { listsTile: { mode: 'chosen', listIds: [uuid(), uuid()] } },
    { listsTile: { mode: 'types', listIds: [] } },
    { notesTile: { count: 5 } },
    { giftsTile: { count: 2 } },
  ];
  for (const change of ok) assert.equal(homeChangeProblem(change), null, JSON.stringify(change));
  const refused = [
    { widths: {} }, { widths: { meteo: 'full' } }, { widths: { lists: 'large' } }, { widths: ['full'] },
    { agendaTile: { appointments: true } },
    { agendaTile: { appointments: false, tasks: false, counts: true, below: 'today', next: 3 } },
    { agendaTile: { appointments: true, tasks: true, counts: false, below: 'none', next: 3 } },
    { agendaTile: { appointments: true, tasks: true, counts: true, below: 'today', next: 4 } },
    { agendaTile: { appointments: 'oui', tasks: true, counts: true, below: 'today', next: 3 } },
    { agendaTile: { ...defaultAgendaTile(), userId: 2 } },
    { listsTile: { mode: 'chosen', listIds: Array.from({ length: 5 }, () => uuid()) } },
    { listsTile: { mode: 'chosen', listIds: ['x'] } },
    { listsTile: { mode: 'tout', listIds: [] } },
    { listsTile: { mode: 'chosen' } },
    (() => { const id = uuid(); return { listsTile: { mode: 'chosen', listIds: [id, id.toUpperCase()] } }; })(),
    { notesTile: { count: 4 } }, { notesTile: { count: 2, extra: 1 } }, { giftsTile: 3 },
    // Une partie valable n'est jamais appliquée si une autre est refusée
    { enabled: false, notesTile: { count: 9 } },
  ];
  for (const change of refused) assert.equal(homeChangeProblem(change), 'ops.accueilTuileInvalide', JSON.stringify(change));
  // Largeurs : une tuile à la fois, les autres gardées ; une tuile entière remplace l'ancienne
  const home = applyHomeChange(applyHomeChange(null, { widths: { account: 'full' } }), { widths: { lists: 'full' } });
  assert.deepEqual(fullTiles(home), ['deadlines', 'lists', 'gifts', 'account', 'projects']);
  // (gardé pour le téléphone ; l'ordinateur, copié au premier changement,
  // ne le suit plus : gardé tel quel, au départ)
  assert.deepEqual(homeToKeep(home), { phone: { widths: { ...defaultHome().widths, lists: 'full', account: 'full' } }, pc: {} });
  assert.ok(fr['ops.accueilTuileInvalide'] && en['ops.accueilTuileInvalide']);
});

// Depuis le 2 décembre 2026 (« + » dans le titre des tuiles) : trois notes au
// départ (cinq sur ordinateur), la ligne « Nouvelle note » ayant disparu
test('notes et cadeaux : 2, 3 ou 5 ; au départ, trois notes (cinq sur ordinateur) et trois cadeaux', () => {
  assert.equal(notesShown(null), 3);
  assert.equal(notesShown(null, true), 5);
  // Un choix gardé garde son sens (le nombre de notes montrées)
  assert.equal(notesShown({ notesTile: { count: 2 } }), 2);
  assert.equal(notesShown({ notesTile: { count: 2 } }, true), 4);
  assert.deepEqual(homeToKeep({ notesTile: { count: 2 } }), { phone: { notesTile: { count: 2 } } });
  assert.equal(homeToKeep({ notesTile: { count: 3 } }), null);
  assert.equal(giftsShown(null), 3);
  assert.equal(notesShown({ notesTile: { count: 5 } }), 5);
  assert.equal(notesShown({ notesTile: { count: 3 } }, true), 5);
  assert.equal(giftsShown({ giftsTile: { count: 2 } }), 2);
});

// --- Tuile « Agenda » ---

const appointment = (extra = {}) => ({
  id: uuid(), title: 'Dentiste Zoé', date: TODAY, allDay: false, start: '14:30', end: '15:00', place: 'Cabinet', note: '',
  repeat: null, repeatUntil: null, repeatCount: null, remindBefore: null, exceptions: [], version: 1, ownerId: 1, access: 'owner',
  members: [{ id: 1, displayName: 'Gabriel', active: true, isOwner: true }], deletedAt: null, ...extra,
});
// Données : tâches (en retard, du jour, demain, plus tard), rendez-vous
// (passé ce matin, cet après-midi, chaque semaine, jeudi, dans un mois)
function agendaState({ features = {} } = {}) {
  const state = emptyState();
  const appointments = [
    appointment({ title: 'Café', start: '08:00', end: '08:30' }), // terminé
    appointment({ title: 'Dentiste Zoé' }),
    appointment({ title: 'Judo de Hugo', date: '2026-09-07', start: '18:30', end: '19:30', repeat: 'week' }),
    appointment({ title: 'Réunion parents-profs', date: '2026-11-26', start: '18:00', end: null }),
    appointment({ title: 'Vaccin', date: '2026-12-21', start: '09:00', end: null }),
  ];
  loadSync(state, {
    serverTime: 't', listIds: ['maison'], stores: [], aisles: [], history: [], features: { deadlines: true, ...features },
    lists: [{ id: 'maison', name: 'Maison', type: 'tasks', dueEnabled: true, canEdit: true, members: [], updatedAt: '2026-11-20T10:00:00.000Z' }],
    items: [
      ['retard', 'Payer la cantine', '2026-11-19', null],
      ['matin', 'Relever le compteur', TODAY, '09:00'], // heure passée : en retard
      ['joint', 'Changer le joint de la douche', TODAY, null],
      ['plantes', 'Arroser les plantes', TODAY, '17:00'],
      ['demain', 'Changer l\'ampoule', '2026-11-24', null],
      ['loin', 'Repeindre le portail', '2026-12-12', null],
    ].map(([id, name, dueDate, dueTime]) => ({ id, listId: 'maison', name, dueDate, dueTime, checked: false, priority: 'normal', updatedAt: '2026-11-20T10:00:00.000Z' })),
    appointments, appointmentIds: appointments.map((a) => a.id), appointmentMine: {},
  });
  return state;
}
const counts = (view) => Object.fromEntries(view.counts.map((row) => [row.key, row.count]));
const titles = (entries) => entries.map((entry) => entry.occurrence?.title ?? entry.item?.name);

test('Agenda, au départ : exactement la tuile d\'avant (nombres de deadlineCounts, sections, rendez-vous du jour)', () => {
  const state = agendaState();
  const view = agendaTileView(state, null, at);
  assert.equal(view.shown.kinds, 'both');
  assert.deepEqual(counts(view), deadlineCounts(state, at));
  assert.deepEqual(counts(view), { late: 2, today: 5, later: 4 });
  for (const row of view.counts) assert.equal(agendaTileSection(view.entries, row, at), deadlineSectionFor(state, row.key, at), row.key);
  assert.equal(view.below.kind, 'appointments-today');
  assert.deepEqual(titles(view.below.entries), ['Dentiste Zoé', 'Judo de Hugo'], 'pas encore terminés');
});

test('Agenda, « Rendez-vous » seulement : Aujourd\'hui · Demain · Plus tard, jamais en retard ; « Tâches et cartes » seulement : les tâches', () => {
  const state = agendaState();
  const rdv = agendaTileView(state, { ...defaultAgendaTile(), tasks: false }, at);
  assert.equal(rdv.shown.kinds, 'appointments');
  assert.deepEqual(rdv.counts.map((row) => row.key), ['today', 'tomorrow', 'later']);
  assert.deepEqual(counts(rdv), { today: 3, tomorrow: 0, later: 2 });
  assert.ok(rdv.entries.every((entry) => entry.appointment));
  const tasks = agendaTileView(state, { ...defaultAgendaTile(), appointments: false }, at);
  assert.equal(tasks.shown.kinds, 'tasks');
  assert.deepEqual(counts(tasks), { late: 2, today: 2, later: 2 });
  assert.ok(tasks.entries.every((entry) => !entry.appointment));
  // « Les tâches du jour » : celles du jour pas en retard, deux au plus
  assert.equal(tasks.below.kind, 'tasks-today');
  assert.deepEqual(titles(tasks.below.entries), ['Arroser les plantes', 'Changer le joint de la douche']);
  // Les nombres désactivés : aucun
  assert.deepEqual(agendaTileView(state, { ...defaultAgendaTile(), counts: false }, at).counts, []);
  assert.deepEqual(agendaTileView(state, { ...defaultAgendaTile(), below: 'none' }, at).below, { kind: 'none', entries: [] });
});

test('Agenda, « Les prochains » : 2, 3 ou 5, mêlés par date et heure (toute la journée, l\'heure, puis sans heure) ; ni en retard ni terminés', () => {
  const state = agendaState();
  const next = (n, extra = {}) => titles(agendaTileView(state, { ...defaultAgendaTile(), below: 'next', next: n, ...extra }, at).below.entries);
  assert.deepEqual(next(2), ['Dentiste Zoé', 'Arroser les plantes']);
  assert.deepEqual(next(3), ['Dentiste Zoé', 'Arroser les plantes', 'Judo de Hugo']);
  assert.deepEqual(next(5), ['Dentiste Zoé', 'Arroser les plantes', 'Judo de Hugo', 'Changer le joint de la douche', 'Changer l\'ampoule']);
  // Rendez-vous seulement : une répétition revient à chacune de ses fois
  assert.deepEqual(next(5, { tasks: false }), ['Dentiste Zoé', 'Judo de Hugo', 'Réunion parents-profs', 'Judo de Hugo', 'Judo de Hugo']);
  const view = agendaTileView(state, { ...defaultAgendaTile(), below: 'next', next: 5, tasks: false }, at);
  assert.deepEqual(view.below.entries.map((entry) => entry.occurrence.date), [TODAY, TODAY, '2026-11-26', '2026-11-30', '2026-12-07']);
  // Tâches seulement
  assert.deepEqual(next(3, { appointments: false }), ['Arroser les plantes', 'Changer le joint de la douche', 'Changer l\'ampoule']);
  // Directement : jamais plus que demandé
  const shown = agendaTileShown({ ...defaultAgendaTile(), below: 'next' });
  assert.equal(nextEntries(state, shown, agendaTileEntries(state, shown, at), 2, at).length, 2);
  // Tuile de 2 ou 3 colonnes de l'ordinateur (11 décembre 2026,
  // tile-columns.js) : le nombre arrondi pour finir la dernière rangée
  const wide = (n, columns) => agendaTileView(state, { ...defaultAgendaTile(), below: 'next', next: n }, { ...at, columns }).below.entries.length;
  assert.deepEqual([wide(2, 1), wide(3, 2), wide(5, 2), wide(2, 3), wide(5, 3)], [2, 4, 6, 3, 6]);
  assert.equal(dayOf(TODAY, TODAY), 'today');
  assert.equal(dayOf('2026-11-24', TODAY), 'tomorrow');
  assert.equal(dayOf('2026-11-26', TODAY), 'date');
});

test('Agenda : rendez-vous non utilisés (invité sans la case de l\'Admin) : les choix « Rendez-vous » ne font rien', () => {
  const state = agendaState();
  const view = agendaTileView(state, { ...defaultAgendaTile(), tasks: false }, { ...at, appointmentsUsed: false });
  assert.equal(view.shown.kinds, 'tasks');
  assert.ok(view.entries.every((entry) => !entry.appointment));
  // Au départ : « du jour » reste les rendez-vous (aucun), comme avant
  const start = agendaTileView(state, null, { ...at, appointmentsUsed: false });
  assert.deepEqual(start.below, { kind: 'appointments-today', entries: [] });
  // Agenda désactivé : aucun rendez-vous dans les prochains non plus
  const off = agendaState({ features: { deadlines: false } });
  assert.ok(agendaTileView(off, { ...defaultAgendaTile(), below: 'next', next: 5 }, at).below.entries.every((entry) => !entry.appointment));
});

// --- Tuile « Listes » ---

function listsState() {
  const state = emptyState();
  const lists = ['courses', 'maison', 'bricolage', 'envies', 'drive'].map((id, i) => ({
    id: uuid(), key: id, name: id, type: id === 'envies' ? 'wishes' : id === 'courses' || id === 'drive' ? 'shopping' : 'tasks',
    canEdit: true, members: [], updatedAt: `2026-11-2${i}T10:00:00.000Z`,
  }));
  loadSync(state, {
    serverTime: 't', listIds: lists.map((list) => list.id), stores: [], aisles: [], history: [], lists,
    items: [
      { id: uuid(), listId: lists[0].id, name: 'Lait', checked: false, updatedAt: '2026-11-20T10:00:00.000Z' },
      { id: uuid(), listId: lists[0].id, name: 'Pain', checked: true, updatedAt: '2026-11-20T10:00:00.000Z' },
      { id: uuid(), listId: lists[2].id, name: 'Clou', checked: false, updatedAt: '2026-11-20T10:00:00.000Z' },
    ],
  });
  return { state, ids: Object.fromEntries(lists.map((list) => [list.key, list.id])) };
}

test('Listes : « Par type » au départ ; listes choisies dans l\'ordre de l\'écran Listes, quatre au plus, avec ce qui reste', () => {
  const { state, ids } = listsState();
  assert.deepEqual(listsTileShown(null, state), { mode: 'types', lists: [] });
  const home = { listsTile: { mode: 'chosen', listIds: [ids.courses, ids.envies, ids.bricolage] } };
  const alpha = listsTileShown(home, state, { sort: 'alpha' });
  assert.equal(alpha.mode, 'chosen');
  assert.deepEqual(alpha.lists.map((list) => list.name), ['bricolage', 'courses', 'envies']);
  assert.deepEqual(alpha.lists.map((list) => list.remaining), [1, 1, 0]);
  // Plus récentes d'abord : l'ordre suit le tri de l'écran Listes
  assert.deepEqual(listsTileShown(home, state, { sort: 'recent' }).lists.map((list) => list.name), ['envies', 'bricolage', 'courses']);
  // « Par type » gardé avec ses listes : elles ne sont pas montrées
  assert.equal(listsTileShown({ listsTile: { mode: 'types', listIds: [ids.courses] } }, state).mode, 'types');
});

test('Listes : une liste choisie que je ne vois plus disparaît sans rien dire ; plus aucune : « Par type »', () => {
  const { state, ids } = listsState();
  const gone = uuid();
  const home = { listsTile: { mode: 'chosen', listIds: [gone, ids.maison] } };
  assert.deepEqual(listsTileShown(home, state, { sort: 'alpha' }).lists.map((list) => list.name), ['maison']);
  assert.deepEqual(chosenListIds(home, state), [ids.maison], 'jamais renvoyée au serveur');
  state.lists.delete(ids.maison);
  assert.deepEqual(listsTileShown(home, state), { mode: 'types', lists: [] });
  assert.deepEqual(listsTileShown({ listsTile: { mode: 'chosen', listIds: [] } }, state), { mode: 'types', lists: [] });
  // Feuille : cocher dans l'ordre de l'écran ; une cinquième refusée
  const ordered = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(toggleChosenList(['c'], 'a', ordered), ['a', 'c']);
  assert.deepEqual(toggleChosenList(['a', 'c'], 'c', ordered), ['a']);
  assert.equal(toggleChosenList(['a', 'b', 'c', 'd'], 'e', ordered), null);
});

// --- Base et serveur ---

const run = async (client, op) => {
  const { id, ...result } = (await client.post('/api/ops', { ops: [{ id: uuid(), ...op }] })).body.results[0];
  return result;
};

test('migration 56 : colonne home_options, vide au départ, 1 000 caractères au plus ; texte abîmé = l\'Accueil d\'avant', () => {
  const db = openDatabase(':memory:');
  assert.equal(MIGRATIONS.length, 67);
  assert.equal(schemaVersion(db), 67);
  const id = db.prepare("INSERT INTO users (username, display_name, password_hash, role) VALUES ('lea', 'Léa', 'x', 'user')").run().lastInsertRowid;
  assert.equal(db.prepare('SELECT home_options FROM users WHERE id = ?').pluck().get(id), null);
  assert.throws(() => db.prepare('UPDATE users SET home_options = ? WHERE id = ?').run('x'.repeat(1001), id), /CHECK/);
  db.prepare("UPDATE users SET home_options = 'abîmé' WHERE id = ?").run(id);
  assert.deepEqual(homeFromRow(db.prepare('SELECT * FROM users WHERE id = ?').get(id)), defaultHome());
  db.prepare('UPDATE users SET home_options = ? WHERE id = ?').run(JSON.stringify({ notesTile: { count: 5 }, widths: { lists: 'géante' } }), id);
  const home = homeFromRow(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
  assert.equal(home.notesTile.count, 5);
  assert.equal(home.widths.lists, 'half');
});

test('serveur : « account.home » à la carte enregistré, donné par /api/me et la synchronisation ; jamais dans celle d\'un autre compte', async (t) => {
  const app = await startTestApp(t);
  const admin = await setupAdmin(app);
  await addUser(app.db, { username: 'lea', password: 'MotDePasse-lea' });
  const lea = app.client();
  await login(lea, 'lea', 'MotDePasse-lea');
  const listId = uuid();
  assert.equal((await run(admin, { type: 'list.create', listId, name: 'Courses', listType: 'shopping' })).status, 200);
  const agendaTile = { appointments: true, tasks: false, counts: true, below: 'next', next: 5 };
  assert.deepEqual(await run(admin, { type: 'account.home', widths: { account: 'full', lists: 'full' } }), { status: 200 });
  assert.deepEqual(await run(admin, { type: 'account.home', agendaTile, notesTile: { count: 3 }, giftsTile: { count: 5 } }), { status: 200 });
  assert.deepEqual(await run(admin, { type: 'account.home', listsTile: { mode: 'chosen', listIds: [listId.toUpperCase()] } }), { status: 200 });
  const expected = {
    ...defaultHome(), widths: { ...defaultHome().widths, account: 'full', lists: 'full' }, agendaTile,
    listsTile: { mode: 'chosen', listIds: [listId] }, notesTile: { count: 3 }, giftsTile: { count: 5 },
  };
  assert.deepEqual((await admin.get('/api/sync')).body.home, expected);
  assert.deepEqual((await admin.get('/api/me')).body.user.home, expected);
  // Gardé dans la seule colonne home_layouts (migration 64), seulement ce
  // qui diffère ; les colonnes d'avant restent vides
  assert.deepEqual(JSON.parse(app.db.prepare('SELECT home_layouts FROM users WHERE id = 1').pluck().get()), homeToKeep(expected));
  assert.equal(app.db.prepare('SELECT home_options FROM users WHERE id = 1').pluck().get(), null);
  // Léa ne reçoit rien de ce réglage (ni son identifiant de liste)
  const leaSync = (await lea.get('/api/sync')).body;
  assert.deepEqual(leaSync.home, defaultHome());
  assert.doesNotMatch(JSON.stringify(leaSync), new RegExp(listId));
  assert.doesNotMatch(JSON.stringify((await lea.get('/api/users')).body), /home|agendaTile|listsTile/);
  // Retour aux valeurs de départ : colonne vide
  assert.deepEqual(await run(admin, {
    type: 'account.home', widths: defaultHome().widths, agendaTile: defaultAgendaTile(), listsTile: { mode: 'types', listIds: [] }, notesTile: { count: 3 }, giftsTile: { count: 3 },
  }), { status: 200 });
  assert.equal(app.db.prepare('SELECT home_layouts FROM users WHERE id = 1').pluck().get(), null);
});

test('serveur : une liste choisie que la personne ne voit pas = la réponse d\'une liste inconnue (404), rien n\'est écrit ; invité sans Listes : 403', async (t) => {
  const app = await startTestApp(t);
  const admin = await setupAdmin(app);
  const leaId = await addUser(app.db, { username: 'lea', password: 'MotDePasse-lea' });
  const lea = app.client();
  await login(lea, 'lea', 'MotDePasse-lea');
  const mine = uuid();
  const hers = uuid();
  const trashed = uuid();
  await run(admin, { type: 'list.create', listId: mine, name: 'À moi', listType: 'tasks' });
  await run(admin, { type: 'list.create', listId: trashed, name: 'Supprimée', listType: 'tasks' });
  await run(admin, { type: 'list.delete', listId: trashed });
  await run(lea, { type: 'list.create', listId: hers, name: 'À Léa', listType: 'tasks' });
  const unknown = await run(admin, { type: 'account.home', listsTile: { mode: 'chosen', listIds: [uuid()] } });
  for (const listIds of [[hers], [mine, hers], [trashed]]) {
    const result = await run(admin, { type: 'account.home', listsTile: { mode: 'chosen', listIds } });
    assert.equal(result.status, 404, JSON.stringify(listIds));
    assert.deepEqual(result, unknown, 'même réponse qu\'une liste qui n\'existe pas');
  }
  // Une partie valable n'est pas écrite non plus
  assert.equal((await run(admin, { type: 'account.home', notesTile: { count: 5 }, listsTile: { mode: 'chosen', listIds: [hers] } })).status, 404);
  assert.equal(app.db.prepare('SELECT home_layouts FROM users WHERE id = 1').pluck().get(), null);
  // Partagée avec moi : acceptée
  await lea.request('PUT', `/api/lists/${hers}/members`, { userIds: [1], access: { 1: 'lecture' } });
  assert.deepEqual(await run(admin, { type: 'account.home', listsTile: { mode: 'chosen', listIds: [mine, hers] } }), { status: 200 });
  // Invité sans Listes : refusé (le contrôle des listes), même vide
  const guestId = await addUser(app.db, { username: 'max', password: 'MotDePasse-max', guest: 1 });
  app.db.prepare('UPDATE users SET lists_allowed = 0, lists_enabled = 0 WHERE id = ?').run(guestId);
  const max = app.client();
  await login(max, 'max', 'MotDePasse-max');
  for (const listsTile of [{ mode: 'types', listIds: [] }, { mode: 'chosen', listIds: [mine] }]) {
    assert.equal((await run(max, { type: 'account.home', listsTile })).status, 403);
  }
  assert.deepEqual(await run(max, { type: 'account.home', notesTile: { count: 3 } }), { status: 200 });
  assert.ok(leaId);
});

test('serveur : refus de forme (400) pour chaque partie à la carte, rien n\'est écrit', async (t) => {
  const app = await startTestApp(t);
  const admin = await setupAdmin(app);
  for (const change of [{ widths: { meteo: 'full' } }, { agendaTile: { below: 'next' } }, { listsTile: { mode: 'chosen', listIds: ['x'] } }, { notesTile: { count: 7 } }, { giftsTile: null }]) {
    const result = await run(admin, { type: 'account.home', ...change });
    if (change.giftsTile === null) {
      assert.equal(result.status, 400);
      continue;
    }
    assert.equal(result.status, 400, JSON.stringify(change));
    assert.equal(result.code, 'ops.accueilTuileInvalide');
  }
  assert.equal(app.db.prepare('SELECT home_layouts FROM users WHERE id = 1').pluck().get(), null);
});

test('copie locale : appliqué tout de suite, hors ligne compris (mêmes règles), gardé sur le téléphone', () => {
  const state = emptyState();
  const listId = uuid();
  applyOp(state, { type: 'account.home', widths: { notes: 'full' } }, { user: { id: 1 } });
  applyOp(state, { type: 'account.home', listsTile: { mode: 'chosen', listIds: [listId] } }, { user: { id: 1 } });
  assert.equal(state.home.widths.notes, 'full');
  assert.deepEqual(state.home.listsTile, { mode: 'chosen', listIds: [listId] });
  // Refusée par les mêmes règles : rien ne change
  applyOp(state, { type: 'account.home', notesTile: { count: 9 } }, { user: { id: 1 } });
  applyOp(state, { type: 'account.home', agendaTile: { ...defaultAgendaTile(), appointments: false, tasks: false } }, { user: { id: 1 } });
  assert.deepEqual(state.home.notesTile, { count: 3 });
  assert.deepEqual(state.home.agendaTile, defaultAgendaTile());
  const back = fromSnapshot(JSON.parse(JSON.stringify(toSnapshot(state, '2026-12-01T10:00:00.000Z'))));
  assert.deepEqual(back.home, state.home);
});

// --- Écrans ---

test('écrans : textes posés sans HTML, aucun curseur, tout par la file d\'attente ; une règle pour la tuile Agenda', () => {
  const home = code('public/js/screens/home.js');
  const settings = code('public/js/screens/home-settings.js');
  for (const source of [home, settings]) assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|outerHTML|style: |\bput\(|\bpost\(|fetch\(/);
  assert.doesNotMatch(home, /\.focus\(/);
  // La tuile lit agenda-tile.js, jamais un calcul à part
  assert.match(home, /const view = agendaTileView\(app\.data, choice, \{ \.\.\.options, appointmentsUsed: appointmentsOn\(app\.data, app\.user\?\.role\), columns \}\);/);
  assert.doesNotMatch(home, /deadlineCounts|computeDeadlines/);
  // Pastilles du bandeau, résumé du matin et écran Agenda : inchangés
  for (const file of ['public/js/tabbar.js', 'server/notify.js', 'public/js/screens/deadlines.js', 'public/js/deadlines.js']) assert.doesNotMatch(read(file), /agendaTile|agenda-tile/, file);
  // Réglages : sous l'aperçu, la tuile choisie, « Largeur » sur sa ligne,
  // puis son contenu à la suite (plus de feuille par tuile, 10 décembre
  // 2026), appliqué tout de suite, à l'Accueil choisi (« Téléphone |
  // Ordinateur » : device: 'pc' pour l'ordinateur)
  assert.match(settings, /const send = \(change\) => actions\.setHome\(device === 'pc' \? \{ device: 'pc', \.\.\.change \} : change\);/);
  assert.match(settings, /h\('div', \{ class: 'home-preview__bar' \}, nameEl, width\.el, h\('span', \{ class: 'home-preview__tools' \}, before, after, remove\)\),/);
  assert.match(settings, /content\.length \? h\('div', \{ class: 'home-preview__content' \}, content\) : null/);
  assert.doesNotMatch(settings, /openTileSheet|reglages\.accueil\.contenu/);
  assert.match(settings, /send\(\{ widths: \{ \[name\]: value \} \}\);/);
  assert.match(settings, /send\(\{ agendaTile: \{ \.\.\.value \} \}\);/);
  assert.match(settings, /send\(\{ listsTile: \{ mode: value\.mode, listIds: \[\.\.\.value\.listIds\] \} \}\);/);
  assert.match(settings, /send\(\{ \[key\]: \{ count: n \} \}\);/);
  // Aperçu : une liste de tuiles (boutons), lue en une phrase
  assert.match(settings, /class: `home-preview__grid\$\{onPc\(\) \? ' home-preview__grid--pc' : ''\} home-preview__grid--edit`, role: 'list',\s*'aria-label': t\('reglages\.accueil\.apercu\.lu', \{ rows: spoken \}\),/);
  // Listes choisies : seulement celles que je vois encore
  assert.match(settings, /listIds: chosenListIds\(view\(\), app\.data\)/);
  // Textes
  assert.equal(translate('fr', 'reglages.accueil.apercu.cote', { names: 'Listes et Notes' }), 'Listes et Notes côte à côte');
  assert.equal(translate('fr', 'accueil.agenda.prochains', { count: 3 }), 'Les 3 prochains');
  assert.equal(translate('en', 'accueil.agenda.prochains', { count: 3 }), 'Next 3');
  assert.equal(translate('fr', 'reglages.accueil.agenda.resume.prochains', { count: 5 }), '5 prochains');
  assert.equal(translate('fr', 'accueil.agenda.rdv.demain.lu', { count: 0 }), 'Demain, 0 rendez-vous');
  assert.equal(translate('en', 'reglages.accueil.tuile.titre', { name: 'Agenda' }), 'Agenda tile');
});

test('kit : section 16.58 identique dans les deux feuilles de style ; service worker à jour', () => {
  const kit = (file) => read(file).slice(read(file).indexOf('/* 16.58 Accueil à la carte'), read(file).indexOf('/* ---------- 17') > 0 ? read(file).indexOf('/* ---------- 17') : undefined).trim();
  assert.ok(kit('public/css/listo.css').length > 100);
  assert.equal(kit('public/css/listo.css'), kit('design/listo.css'));
  for (const rule of ['.home-preview__tile--alone::after {', '.home-sum__part {', '.segmented--mini {', '.tile__aside {', '.agenda-tile__task {', '.radio-row--with {']) assert.ok(kit('public/css/listo.css').includes(rule), rule);
  assert.doesNotMatch(kit('public/css/listo.css'), /#[0-9a-fA-F]{3,6}\b|rgb\(/, 'variables du kit seulement');
  const sw = read('public/sw.js');
  for (const file of ['/js/agenda-tile.js', '/js/lists-tile.js']) assert.ok(sw.includes(`'${file}'`), file);
  assert.ok(Number(/const VERSION = `v(\d+)-/.exec(sw)?.[1]) >= 198);
});
