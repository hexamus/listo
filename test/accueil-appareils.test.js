// Deux Accueils, tuiles « Une liste » et « Une note », emplacements vides
// (décisions du propriétaire du 10 décembre 2026, maquettes
// design/accueil-perso/appareils/, migration 64 : users.home_layouts).
// - Le téléphone et l'ordinateur ont chacun leur disposition, rien en
//   commun : changer l'une ne touche jamais l'autre. Au départ, celle de
//   l'ordinateur est la copie de celle du téléphone (l'Accueil de
//   l'ordinateur d'avant, exactement) ; dès qu'un appareil change, l'autre
//   garde la sienne.
// - « Une liste » : une liste de courses ou de tâches (jamais d'envies),
//   ses premiers éléments à faire (3, 5 ou 8), à cocher depuis l'Accueil.
// - « Une note » : son titre et le début de son texte.
// - Emplacements vides : l'ordinateur seulement.
// Règles pures (public/js/home-tiles.js, kind-tiles.js), serveur (forme,
// doublons, liste ou note que la personne voit, jamais envoyé à quelqu'un
// d'autre), copie locale (hors ligne) et écrans (lecture du code). Le rendu
// réel (Accueil, Réglages › Accueil, glisser, cocher) est vérifié dans
// Chromium.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { startTestApp, setupAdmin, addUser, login } from './helpers.js';
import {
  defaultHome, normalizeHome, deviceHome, homeChangeProblem, applyHomeChange, homeToKeep, pcFromPhone,
  LIST_TILES, NOTE_TILES, GAP_TILES, TILE_KIND_MAX, baseTile, tilesOfKind, kindTileChoice, kindIdsTaken,
  addKindTileChange, kindTileContentChange, removeTileChange, tileRemovable, widthLocked, tileWidth,
  pcTileSpans, PC_COLUMNS,
} from '../public/js/home-tiles.js';
import { listTileShown, noteTileShown, listTileChoices } from '../public/js/kind-tiles.js';
import { emptyState, applyOp, toSnapshot, fromSnapshot } from '../public/js/store.js';
import fr from '../public/js/i18n/fr.js';
import en from '../public/js/i18n/en.js';

const uuid = () => crypto.randomUUID();
const ROOT = new URL('..', import.meta.url).pathname;
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const code = (file) => read(file).split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
const id = (n) => `00000000-0000-4000-8000-00000000000${n}`;

// --- Règles pures ---

test('règles : noms des tuiles en plus, six de chaque sorte au plus', () => {
  assert.equal(TILE_KIND_MAX, 6);
  assert.deepEqual(LIST_TILES, ['list1', 'list2', 'list3', 'list4', 'list5', 'list6']);
  assert.deepEqual(NOTE_TILES.map(baseTile), Array(6).fill('note'));
  assert.deepEqual(GAP_TILES.map(baseTile), Array(6).fill('gap'));
  let home = defaultHome();
  const ids = [1, 2, 3, 4, 5, 6, 7].map(id);
  for (let i = 0; i < 6; i += 1) home = applyHomeChange(home, addKindTileChange(home, 'list', ids).change);
  assert.equal(tilesOfKind(home, 'list').length, 6);
  assert.equal(addKindTileChange(home, 'list', ids), null);
  // Chaque liste une seule fois, dans l'ordre donné, 5 éléments au départ
  assert.deepEqual(Object.values(home.listTiles).map((tile) => tile.listId), ids.slice(0, 6));
  assert.ok(Object.values(home.listTiles).every((tile) => tile.count === 5));
  // Plus aucune liste libre : rien à ajouter
  const notes = applyHomeChange(defaultHome(), addKindTileChange(defaultHome(), 'note', [id(1)]).change);
  assert.equal(addKindTileChange(notes, 'note', [id(1)]), null);
  assert.deepEqual(kindIdsTaken(notes, 'note'), [id(1)]);
  assert.deepEqual(kindIdsTaken(notes, 'note', 'note1'), []);
});

test('règles : ajouter se place après la dernière tuile de sa sorte ; retirer ; contenu', () => {
  let home = defaultHome();
  home = applyHomeChange(home, addKindTileChange(home, 'list', [id(1)]).change);
  assert.equal(home.order.at(-1), 'list1');
  home = applyHomeChange(home, { order: ['list1', ...home.order.filter((name) => name !== 'list1')] });
  home = applyHomeChange(home, addKindTileChange(home, 'list', [id(1), id(2)]).change);
  assert.deepEqual(home.order.slice(0, 2), ['list1', 'list2']);
  assert.deepEqual(kindTileChoice(home, 'list2'), { listId: id(2), count: 5 });
  // Nombre d'éléments : 3, 5 ou 8
  home = applyHomeChange(home, kindTileContentChange(home, 'list2', { listId: id(2), count: 8 }));
  assert.equal(kindTileChoice(home, 'list2').count, 8);
  assert.equal(homeChangeProblem(kindTileContentChange(home, 'list2', { listId: id(2), count: 4 }), home), 'ops.accueilTuileInvalide');
  // Retirer : la tuile disparaît (ordre, contenu) ; les tuiles de base ne
  // se retirent jamais
  assert.ok(tileRemovable(home, 'list1'));
  assert.ok(!tileRemovable(home, 'lists') && !tileRemovable(home, 'account'));
  assert.equal(removeTileChange(home, 'notes'), null);
  home = applyHomeChange(home, removeTileChange(home, 'list1'));
  assert.ok(!home.order.includes('list1'));
  assert.equal(kindTileChoice(home, 'list1'), null);
  assert.equal(removeTileChange(home, 'list1'), null);
});

test('règles : forme refusée, doublons refusés (identifiants sans tenir compte des majuscules)', () => {
  const bad = [
    { listTiles: { list7: { listId: id(1), count: 5 } } },
    { listTiles: { list1: { listId: 'pas-un-id', count: 5 } } },
    { listTiles: { list1: { listId: id(1) } } },
    { listTiles: { list1: { listId: id(1), count: 5, extra: 1 } } },
    { noteTiles: { note1: { noteId: id(1), count: 5 } } },
    { noteTiles: 'x' },
    // Emplacements vides : jamais sur le téléphone
    { gaps: ['gap1'] },
    { device: 'pc', gaps: ['gap7'] },
    { device: 'pc', gaps: ['gap1', 'gap1'] },
    // Largeurs : celles de l'appareil
    { widths: { lists: 2 } },
    { device: 'pc', widths: { lists: 'half' } },
    { device: 'pc', widths: { lists: 4 } },
  ];
  for (const change of bad) assert.equal(homeChangeProblem(change), 'ops.accueilTuileInvalide', JSON.stringify(change));
  assert.equal(homeChangeProblem({ device: 'tablette', order: ['lists'] }), 'ops.accueilReglageInvalide');
  const twice = { listTiles: { list1: { listId: id(1), count: 5 }, list2: { listId: id(1).toUpperCase(), count: 3 } } };
  assert.equal(homeChangeProblem(twice), 'ops.accueilTuileEnDouble');
  assert.equal(homeChangeProblem({ noteTiles: { note1: { noteId: id(2) }, note2: { noteId: id(2) } } }), 'ops.accueilTuileEnDouble');
  // Une même liste sur une tuile du téléphone et une de l'ordinateur : permis
  let home = applyHomeChange(defaultHome(), { listTiles: { list1: { listId: id(1), count: 5 } } });
  assert.equal(homeChangeProblem({ device: 'pc', listTiles: { list1: { listId: id(1), count: 3 } } }, home), null);
  assert.equal(homeChangeProblem({ device: 'pc', gaps: ['gap1'], widths: { lists: 3, gap1: 1 } }, home), null);
});

test('règles : téléphone et ordinateur séparés ; au départ, l\'ordinateur est la copie du téléphone', () => {
  let home = defaultHome();
  assert.equal(homeToKeep(home), null);
  // Départ : l'ordinateur = copie du téléphone (Moitié = 1, Pleine largeur = 2)
  const pc = deviceHome(home, 'pc');
  assert.equal(pc.device, 'pc');
  assert.deepEqual(pc.order, home.order);
  assert.equal(tileWidth(pc, 'deadlines'), 2);
  assert.equal(tileWidth(pc, 'lists'), 1);
  assert.deepEqual(pc.gaps, []);
  // Le téléphone change : l'ordinateur garde l'Accueil d'avant (gardé à part)
  const before = deviceHome(home, 'pc').order;
  home = applyHomeChange(home, { order: ['notes', 'lists', 'deadlines', 'gifts', 'account', 'projects'] });
  assert.deepEqual(deviceHome(home, 'pc').order, before);
  assert.deepEqual(Object.keys(homeToKeep(home)).sort(), ['pc', 'phone']);
  // L'ordinateur change : il garde sa disposition, le téléphone ne bouge pas
  home = applyHomeChange(home, { device: 'pc', order: ['projects', 'notes', 'lists', 'deadlines', 'gifts', 'account'], gaps: ['gap1'], widths: { projects: 3 } });
  assert.deepEqual(home.order, ['notes', 'lists', 'deadlines', 'gifts', 'account', 'projects']);
  assert.deepEqual(home.gaps, []);
  assert.equal(home.widths.projects, 'full');
  assert.equal(deviceHome(home, 'pc').order[0], 'projects');
  assert.equal(tileWidth(deviceHome(home, 'pc'), 'projects'), 3);
  assert.deepEqual(Object.keys(homeToKeep(home)).sort(), ['pc', 'phone']);
  // … et ne suit plus le téléphone
  home = applyHomeChange(home, { order: ['account', 'notes', 'lists', 'deadlines', 'gifts', 'projects'], listTiles: { list1: { listId: id(1), count: 3 } } });
  assert.equal(deviceHome(home, 'pc').order[0], 'projects');
  assert.deepEqual(deviceHome(home, 'pc').listTiles, {});
  // Réglages communs : la barre de menu sur l'Accueil, Afficher l'Accueil,
  // le premier écran
  home = applyHomeChange(home, { device: 'pc', enabled: false });
  assert.equal(home.enabled, false);
  // Relu depuis ce qui est gardé : identique
  assert.deepEqual(normalizeHome({ ...homeToKeep(home).phone, enabled: false, pc: homeToKeep(home).pc }), home);
  // Copie de départ : celle d'avant, exactement
  assert.deepEqual(pcFromPhone({ widths: { lists: 'full', notes: 'half' } }).widths, { lists: 2, notes: 1 });
});

test('règles : « Un projet » en pleine largeur sur le téléphone seulement ; largeur exacte sur l\'ordinateur', () => {
  let home = applyHomeChange(defaultHome(), { projectsTile: { mode: 'project', projectId: id(1) }, widths: { projects: 'half' } });
  assert.ok(widthLocked(home, 'projects'));
  assert.equal(tileWidth(home, 'projects'), 'full');
  // Choix gardé tel quel (le cadenas ne l'efface pas)
  assert.equal(home.widths.projects, 'half');
  home = applyHomeChange(home, { device: 'pc', projectsTile: { mode: 'project', projectId: id(1) }, widths: { projects: 1 } });
  assert.ok(!widthLocked(deviceHome(home, 'pc'), 'projects'));
  assert.equal(tileWidth(deviceHome(home, 'pc'), 'projects'), 1);
  // Grille de 3 colonnes : chaque tuile garde exactement sa largeur (une
  // case peut rester vide)
  const placed = pcTileSpans(['lists', 'gap1', 'notes', 'deadlines'], { lists: 1, gap1: 1, notes: 2, deadlines: 1 }, PC_COLUMNS);
  assert.deepEqual(placed.map((tile) => tile.span), [1, 1, 2, 1]);
});

// --- Ce que montrent les tuiles (copie locale) ---

function stateWithLists() {
  const state = emptyState();
  const user = { id: 1, displayName: 'Gabriel' };
  state.users = [user];
  const ctx = { user, now: '2026-12-10T10:00:00.000Z' };
  applyOp(state, { type: 'list.create', listId: id(1), name: 'Courses', listType: 'shopping' }, ctx);
  applyOp(state, { type: 'list.create', listId: id(2), name: 'Envies', listType: 'wishes' }, ctx);
  const names = ['Pain', 'Lait', 'Café', 'Beurre', 'Œufs', 'Thé', 'Riz'];
  names.forEach((name, i) => applyOp(state, { type: 'item.create', listId: id(1), itemId: `10000000-0000-4000-8000-00000000000${i}`, name }, ctx));
  applyOp(state, { type: 'item.check', itemId: '10000000-0000-4000-8000-000000000000', checked: true }, ctx);
  applyOp(state, { type: 'note.create', noteId: id(3), title: 'Codes', body: '**Portail** 1234' }, ctx);
  return { state, ctx };
}

test('tuiles : « Une liste » montre les éléments à faire (le nombre choisi) ; jamais une liste d\'envies', () => {
  const { state } = stateWithLists();
  assert.deepEqual(listTileChoices(state).map((list) => list.id), [id(1)]);
  let home = applyHomeChange(defaultHome(), { listTiles: { list1: { listId: id(1), count: 3 }, list2: { listId: id(2), count: 3 } } });
  const shown = listTileShown(home, state, 'list1');
  assert.equal(shown.list.name, 'Courses');
  assert.equal(shown.items.length, 3);
  assert.ok(shown.items.every((item) => !item.checked));
  assert.equal(shown.more, 3);
  assert.equal(listTileShown(home, state, 'list2'), null);
  home = applyHomeChange(home, kindTileContentChange(home, 'list1', { listId: id(1), count: 8 }));
  assert.deepEqual([listTileShown(home, state, 'list1').items.length, listTileShown(home, state, 'list1').more], [6, 0]);
  // Tuile de 2 ou 3 colonnes de l'ordinateur (11 décembre 2026) : au moins
  // le nombre choisi, les cases remplies, « N autres » dans la dernière ;
  // ce qui reste tient dans les cases : tout, sans « N autres »
  home = applyHomeChange(home, kindTileContentChange(home, 'list1', { listId: id(1), count: 3 }));
  const wide = (columns) => { const v = listTileShown(home, state, 'list1', { columns }); return [v.items.length, v.more]; };
  assert.deepEqual([wide(1), wide(2), wide(3)], [[3, 3], [3, 3], [6, 0]]);
  home = applyHomeChange(home, kindTileContentChange(home, 'list1', { listId: id(1), count: 5 }));
  assert.deepEqual([wide(1), wide(2), wide(3)], [[5, 1], [6, 0], [6, 0]]);
  // Liste qui n'est plus là : rien (le choix gardé ne change pas)
  state.lists.delete(id(1));
  assert.equal(listTileShown(home, state, 'list1'), null);
  assert.equal(kindTileChoice(home, 'list1').listId, id(1));
});

test('tuiles : « Une note » montre la note, plus rien quand elle est dans la corbeille', () => {
  const { state, ctx } = stateWithLists();
  const home = applyHomeChange(defaultHome(), { noteTiles: { note1: { noteId: id(3) } } });
  assert.equal(noteTileShown(home, state, 'note1').title, 'Codes');
  applyOp(state, { type: 'note.delete', noteId: id(3) }, ctx);
  assert.equal(noteTileShown(home, state, 'note1'), null);
  assert.equal(noteTileShown(home, state, 'note2'), null);
});

test('copie locale : chaque appareil changé tout de suite (hors ligne compris), mêmes refus, gardé sur le téléphone', () => {
  const state = emptyState();
  const me = { user: { id: 1 } };
  applyOp(state, { type: 'account.home', device: 'pc', gaps: ['gap1'], order: ['gap1', 'lists'] }, me);
  assert.deepEqual(deviceHome(state.home, 'pc').order.slice(0, 2), ['gap1', 'lists']);
  assert.deepEqual(state.home.gaps, []);
  // Refusé : rien ne change
  applyOp(state, { type: 'account.home', gaps: ['gap2'] }, me);
  applyOp(state, { type: 'account.home', noteTiles: { note1: { noteId: id(1) }, note2: { noteId: id(1) } } }, me);
  assert.deepEqual(state.home.noteTiles, {});
  applyOp(state, { type: 'account.home', noteTiles: { note1: { noteId: id(1) } } }, me);
  const back = fromSnapshot(JSON.parse(JSON.stringify(toSnapshot(state, '2026-12-10T10:00:00.000Z'))));
  assert.deepEqual(back.home.noteTiles, { note1: { noteId: id(1) } });
  assert.deepEqual(deviceHome(back.home, 'pc').gaps, ['gap1']);
  assert.deepEqual(deviceHome(back.home, 'pc').noteTiles, {});
});

// --- Serveur ---

async function household(t) {
  const app = await startTestApp(t);
  const gabriel = await setupAdmin(app);
  const people = { gabriel: { client: gabriel, id: 1 } };
  for (const key of ['lea', 'zoe']) {
    const userId = await addUser(app.db, { username: key, password: `MotDePasse-${key}`, guest: key === 'zoe' ? 1 : 0 });
    const client = app.client();
    await login(client, key, `MotDePasse-${key}`);
    people[key] = { client, id: userId };
  }
  const run = async (who, op) => {
    const { id: opId, ...result } = (await people[who].client.post('/api/ops', { ops: [{ id: uuid(), ...op }] })).body.results[0];
    return result;
  };
  const sync = async (who) => (await people[who].client.get('/api/sync')).body;
  const kept = (who) => JSON.parse(app.db.prepare('SELECT home_layouts FROM users WHERE id = ?').get(people[who].id).home_layouts ?? 'null');
  return { app, people, run, sync, kept };
}

const code404 = (result) => [result.status, result.code];

test('serveur : « Une liste » seulement pour une liste de courses ou de tâches dont la personne est membre', async (t) => {
  const h = await household(t);
  const [mine, hers, wishes, trashed] = [uuid(), uuid(), uuid(), uuid()];
  assert.equal((await h.run('gabriel', { type: 'list.create', listId: mine, name: 'Courses', listType: 'shopping' })).status, 200);
  assert.equal((await h.run('gabriel', { type: 'list.create', listId: trashed, name: 'Vieille', listType: 'tasks' })).status, 200);
  assert.equal((await h.run('gabriel', { type: 'list.delete', listId: trashed })).status, 200);
  assert.equal((await h.run('gabriel', { type: 'list.create', listId: wishes, name: 'Envies de Léa', listType: 'wishes', forUserId: h.people.lea.id })).status, 200);
  assert.equal((await h.run('lea', { type: 'list.create', listId: hers, name: 'À Léa', listType: 'tasks' })).status, 200);
  const unknown = await h.run('gabriel', { type: 'account.home', listTiles: { list1: { listId: uuid(), count: 5 } } });
  assert.deepEqual(code404(unknown), [404, 'ops.listeIntrouvable']);
  // Liste de Léa, liste à la corbeille, liste d'envies : la réponse d'une liste inconnue
  for (const listId of [hers, trashed, wishes]) {
    assert.deepEqual(await h.run('gabriel', { type: 'account.home', listTiles: { list1: { listId, count: 5 } } }), unknown, listId);
  }
  // Pour Léa, bénéficiaire et membre de la liste d'envies : refusée aussi
  assert.deepEqual(code404(await h.run('lea', { type: 'account.home', listTiles: { list1: { listId: wishes, count: 5 } } })), [404, 'ops.listeIntrouvable']);
  assert.equal(h.kept('gabriel'), null);
  // La sienne : gardée (en minuscules), donnée par la synchronisation
  assert.deepEqual(await h.run('gabriel', { type: 'account.home', listTiles: { list1: { listId: mine.toUpperCase(), count: 8 } } }), { status: 200 });
  assert.deepEqual(h.kept('gabriel').phone.listTiles, { list1: { listId: mine, count: 8 } });
  assert.deepEqual((await h.sync('gabriel')).home.listTiles, { list1: { listId: mine, count: 8 } });
  // Doublon : 400, rien n'est écrit
  const twice = await h.run('gabriel', { type: 'account.home', listTiles: { list1: { listId: mine, count: 8 }, list2: { listId: mine, count: 3 } } });
  assert.deepEqual(code404(twice), [400, 'ops.accueilTuileEnDouble']);
  // Un invité sans les Listes : refusé
  h.app.db.prepare('UPDATE users SET lists_allowed = 0 WHERE id = ?').run(h.people.zoe.id);
  const guest = await h.run('zoe', { type: 'account.home', listTiles: { list1: { listId: mine, count: 5 } } });
  assert.deepEqual(code404(guest), [403, 'ops.listesNonAutorisees']);
});

test('serveur : « Une note » seulement pour une note que la personne voit, hors corbeille ; notes non autorisées refusées', async (t) => {
  const h = await household(t);
  const [mine, hers, trashed] = [uuid(), uuid(), uuid()];
  assert.equal((await h.run('gabriel', { type: 'note.create', noteId: mine, title: 'Codes', body: '' })).status, 200);
  assert.equal((await h.run('gabriel', { type: 'note.create', noteId: trashed, title: 'Vieille', body: '' })).status, 200);
  assert.equal((await h.run('gabriel', { type: 'note.delete', noteId: trashed })).status, 200);
  assert.equal((await h.run('lea', { type: 'note.create', noteId: hers, title: 'À Léa', body: '' })).status, 200);
  const unknown = await h.run('gabriel', { type: 'account.home', noteTiles: { note1: { noteId: uuid() } } });
  assert.deepEqual(code404(unknown), [404, 'ops.noteIntrouvable']);
  for (const noteId of [hers, trashed]) {
    assert.deepEqual(await h.run('gabriel', { type: 'account.home', noteTiles: { note1: { noteId } } }), unknown, noteId);
  }
  assert.deepEqual(await h.run('gabriel', { type: 'account.home', device: 'pc', noteTiles: { note1: { noteId: mine } } }), { status: 200 });
  // Gardée pour l'ordinateur seulement
  assert.deepEqual(h.kept('gabriel').pc.noteTiles, { note1: { noteId: mine } });
  assert.equal(h.kept('gabriel').phone, undefined);
  // Invité sans les notes
  h.app.db.prepare('UPDATE users SET notes_allowed = 0 WHERE id = ?').run(h.people.zoe.id);
  const guest = await h.run('zoe', { type: 'account.home', noteTiles: { note1: { noteId: mine } } });
  assert.deepEqual(code404(guest), [403, 'ops.notesNonAutorisees']);
});

test('serveur : chaque appareil gardé à part (users.home_layouts), emplacements vides de l\'ordinateur seulement', async (t) => {
  const h = await household(t);
  assert.deepEqual(await h.run('gabriel', { type: 'account.home', device: 'pc', gaps: ['gap1'], order: ['gap1', 'lists'], widths: { lists: 3 } }), { status: 200 });
  const kept = h.kept('gabriel');
  assert.deepEqual(Object.keys(kept), ['pc']);
  assert.deepEqual(kept.pc.gaps, ['gap1']);
  assert.equal(kept.pc.widths.lists, 3);
  const home = (await h.sync('gabriel')).home;
  assert.deepEqual(home.gaps, []);
  assert.deepEqual(home.pc.gaps, ['gap1']);
  assert.deepEqual(home.pc.order.slice(0, 2), ['gap1', 'lists']);
  // Le téléphone ne prend ni emplacement vide ni largeur en colonnes
  for (const change of [{ gaps: ['gap1'] }, { widths: { lists: 3 } }]) {
    assert.deepEqual(code404(await h.run('gabriel', { type: 'account.home', ...change })), [400, 'ops.accueilTuileInvalide']);
  }
  assert.deepEqual(h.kept('gabriel'), kept);
});

test('serveur : l\'Accueil d\'une personne n\'est jamais envoyé à une autre', async (t) => {
  const h = await household(t);
  const shared = uuid();
  assert.equal((await h.run('lea', { type: 'list.create', listId: shared, name: 'Commune', listType: 'tasks' })).status, 200);
  assert.equal((await h.people.lea.client.request('PUT', `/api/lists/${shared}/members`, { userIds: [1], access: { 1: 'modification' } })).status, 200);
  const before = { sync: await h.sync('lea'), me: (await h.people.lea.client.get('/api/me')).body };
  assert.deepEqual(await h.run('gabriel', { type: 'account.home', listTiles: { list1: { listId: shared, count: 3 } } }), { status: 200 });
  assert.deepEqual(await h.run('gabriel', { type: 'account.home', device: 'pc', gaps: ['gap1'], listTiles: { list1: { listId: shared, count: 8 } } }), { status: 200 });
  const after = { sync: await h.sync('lea'), me: (await h.people.lea.client.get('/api/me')).body };
  const strip = ({ serverTime, ...rest }) => rest;
  assert.deepEqual(strip(after.sync), strip(before.sync));
  assert.deepEqual(after.me, before.me);
  // Un champ « userId » dans l'opération ne change rien
  assert.deepEqual(await h.run('lea', { type: 'account.home', device: 'pc', gaps: ['gap2'], userId: 1 }), { status: 200 });
  assert.deepEqual(h.kept('gabriel').pc.gaps, ['gap1']);
  assert.deepEqual(h.kept('lea').pc.gaps, ['gap2']);
});

// --- Écrans et textes ---

test('écrans : Accueil de cet appareil, cocher depuis l\'Accueil, « + » de la tuile, réglages par appareil, textes sans HTML', () => {
  const home = code('public/js/screens/home.js');
  assert.match(home, /const homeNow = \(\) => deviceHome\(app\.data\.home, isDesktop\(\) \? 'pc' : 'phone'\);/);
  assert.doesNotMatch(home, /innerHTML|insertAdjacentHTML|outerHTML/);
  // Le « + » de la tuile « Une liste » : relais à usage unique, effacé à
  // chaque rendu de l'Accueil
  assert.match(home, /app\.openListAdd = null;/);
  assert.match((code('public/js/screens/list.js') + code('public/js/screens/item-sheet.js')), /app\.openListAdd/);
  const settings = code('public/js/screens/home-settings.js');
  assert.doesNotMatch(settings, /innerHTML|insertAdjacentHTML|outerHTML|position: fixed|fetch\(/);
  // Les modifications vont à l'appareil choisi en haut de la page
  assert.match(settings, /actions\.setHome\(device === 'pc' \? \{ device: 'pc', \.\.\.change \} : change\)/);
  // Glisser dans l'aperçu : suivi sur la fenêtre (le pointeur n'est pas perdu
  // quand la tuile change de place)
  assert.match(settings, /window\.addEventListener\('pointerup'/);
  const css = read('public/css/listo.css');
  for (const name of ['.tile__row--check', '.tile-gap', '.home-device', '.home-preview--edit', '.home-preview__ghost']) assert.ok(css.includes(name), name);
  for (const key of ['reglages.accueil.appareil', 'reglages.accueil.uneListe', 'reglages.accueil.uneNote', 'reglages.accueil.apercu.modifier', 'accueil.liste.cocher', 'accueil.note.ouvrir']) {
    assert.ok(fr[key] && en[key], key);
  }
  // Ces réglages ne vont jamais dans un journal ni à un assistant IA
  for (const file of ['server/mcp.js', 'server/mcp-lists.js', 'server/mcp-notes.js', 'server/public-share.js']) {
    if (fs.existsSync(path.join(ROOT, file))) assert.doesNotMatch(read(file), /home_layouts|listTiles|noteTiles/, file);
  }
});
