// Sous-tâches (décisions du 17 novembre 2026) : option de liste (migration
// 31, désactivée au départ), un seul niveau, même liste, jamais de
// répétition pour une sous-tâche ; cocher une principale coche ses
// sous-tâches, décocher une sous-tâche décoche sa principale ; une
// principale supprimée part avec ses sous-tâches et revient avec elles ;
// option coupée : tout à plat, rien d'effacé. Droits vérifiés par le
// serveur ; copie locale (hors ligne) ; Claude ; lien public.

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startTestApp, setupAdmin, addUser, login, createClient } from './helpers.js';
import { household as mcpHousehold, connect, claude, data, PASSWORD } from './mcp-helpers.js';
import * as refusals from '../public/js/subtasks.js';
import { nestItems, parentOf, progressOf } from '../public/js/subtasks.js';
import fr from '../public/js/i18n/fr.js';

const uuid = () => crypto.randomUUID();
// Refus : noms des textes ; l'application et Claude les donnent en français
const [SUBTASK_NOT_HERE, SUBTASKS_OFF, BAD_PARENT, PARENT_IS_SUBTASK, HAS_SUBTASKS, NOT_OWN_PARENT, SUBTASK_NO_REPEAT] = ['SUBTASK_NOT_HERE', 'SUBTASKS_OFF', 'BAD_PARENT', 'PARENT_IS_SUBTASK', 'HAS_SUBTASKS', 'NOT_OWN_PARENT', 'SUBTASK_NO_REPEAT'].map((name) => fr[refusals[name]]);

// Foyer : Gabriel (propriétaire), Léa (« Peut modifier »), Paul (lecture
// seule), Zoé (pas membre) ; « Refonte » (tâches, échéance et sous-tâches
// activées), « Perso » (tâches, sous-tâches désactivées), « Courses »
async function household(t) {
  const app = await startTestApp(t);
  const gabriel = await setupAdmin(app);
  const ids = { lea: 0, paul: 0, zoe: 0 };
  for (const name of ['lea', 'paul', 'zoe']) ids[name] = await addUser(app.db, { username: name, password: `MotDePasse-${name}` });
  const client = async (name) => {
    const c = app.client();
    await login(c, name, `MotDePasse-${name}`);
    return c;
  };
  const lists = { refonte: uuid(), perso: uuid(), courses: uuid() };
  const items = { authelia: uuid(), lot1: uuid(), lot2: uuid(), beszel: uuid(), lire: uuid(), lait: uuid() };
  const res = await gabriel.post('/api/ops', { ops: [
    { type: 'list.create', listId: lists.refonte, name: 'Refonte', listType: 'tasks', dueEnabled: true, subtasksEnabled: true },
    { type: 'item.create', listId: lists.refonte, itemId: items.authelia, name: 'Authelia' },
    { type: 'item.create', listId: lists.refonte, itemId: items.lot1, name: 'Lot 1', parentId: items.authelia },
    { type: 'item.create', listId: lists.refonte, itemId: items.lot2, name: 'Lot 2', parentId: items.authelia },
    { type: 'item.create', listId: lists.refonte, itemId: items.beszel, name: 'Beszel' },
    { type: 'list.create', listId: lists.perso, name: 'Perso', listType: 'tasks' },
    { type: 'item.create', listId: lists.perso, itemId: items.lire, name: 'Lire' },
    { type: 'list.create', listId: lists.courses, name: 'Courses', listType: 'shopping', subtasksEnabled: true },
    { type: 'item.create', listId: lists.courses, itemId: items.lait, name: 'Lait' },
  ].map((o) => ({ id: uuid(), ...o })) });
  assert.ok(res.body.results.every((r) => r.status === 200), res.text);
  for (const id of Object.values(lists)) {
    const shared = await gabriel.request('PUT', `/api/lists/${id}/members`, { userIds: [ids.lea, ids.paul], access: { [ids.lea]: 'modification', [ids.paul]: 'lecture' } });
    assert.equal(shared.status, 200, shared.text);
  }
  const row = (id) => app.db.prepare('SELECT parent_id, checked, checked_at, deleted_at, due_date FROM items WHERE id = ?').get(id);
  return { app, gabriel, lea: await client('lea'), paul: await client('paul'), zoe: await client('zoe'), ids, lists, items, row };
}

const op = async (client, operation) => {
  const res = await client.post('/api/ops', { ops: [{ id: uuid(), ...operation }] });
  assert.equal(res.status, 200, res.text);
  return res.body.results[0];
};

// --- Serveur ---

test('option : désactivée au départ, activée sur demande, synchronisée avec le lien de chaque sous-tâche', async (t) => {
  const h = await household(t);
  const flags = h.app.db.prepare('SELECT id, subtasks_enabled FROM lists').all();
  assert.equal(flags.find((l) => l.id === h.lists.perso).subtasks_enabled, 0, 'désactivée par défaut');
  assert.equal(flags.find((l) => l.id === h.lists.refonte).subtasks_enabled, 1);
  const sync = (await h.lea.get('/api/sync')).body;
  assert.equal(sync.lists.find((l) => l.id === h.lists.refonte).subtasksEnabled, true);
  assert.equal(sync.lists.find((l) => l.id === h.lists.perso).subtasksEnabled, false);
  assert.equal(sync.items.find((i) => i.id === h.items.lot1).parentId, h.items.authelia);
  assert.equal(sync.items.find((i) => i.id === h.items.authelia).parentId, null);
  // Réglage invalide refusé ; seul le propriétaire change l'option
  assert.equal((await op(h.gabriel, { type: 'list.update', listId: h.lists.perso, subtasksEnabled: 'oui' })).status, 400);
  assert.equal((await op(h.lea, { type: 'list.update', listId: h.lists.perso, subtasksEnabled: true })).status, 403);
});

test('règles : liste de tâches, option activée, même liste, un seul niveau, pas sa propre principale, jamais de répétition ; refus sans rien écrire', async (t) => {
  const h = await household(t);
  const add = (listId, parentId, extra = {}) => op(h.gabriel, { type: 'item.create', listId, itemId: uuid(), name: 'X', parentId, ...extra });
  assert.equal((await add(h.lists.perso, h.items.lire)).error, SUBTASKS_OFF);
  assert.equal((await add(h.lists.courses, h.items.lait)).error, SUBTASK_NOT_HERE, 'jamais dans une liste de courses, même option demandée');
  assert.equal((await add(h.lists.refonte, h.items.lire)).error, BAD_PARENT, 'principale d\'une autre liste');
  assert.equal((await add(h.lists.refonte, uuid())).error, BAD_PARENT);
  assert.equal((await add(h.lists.refonte, 'pas-un-uuid')).error, BAD_PARENT);
  assert.equal((await add(h.lists.refonte, h.items.lot1)).error, PARENT_IS_SUBTASK, 'un seul niveau');
  assert.equal((await add(h.lists.refonte, h.items.authelia, { dueDate: '2030-01-07', repeat: 'week:1' })).error, SUBTASK_NO_REPEAT);
  const move = (itemId, parentId) => op(h.gabriel, { type: 'item.update', itemId, parentId });
  assert.equal((await move(h.items.authelia, h.items.beszel)).error, HAS_SUBTASKS);
  assert.equal((await move(h.items.beszel, h.items.beszel)).error, NOT_OWN_PARENT);
  assert.equal((await move(h.items.beszel, h.items.lot2)).error, PARENT_IS_SUBTASK);
  // Une tâche qui se répète ne devient pas une sous-tâche ; une sous-tâche ne se met pas à se répéter
  await op(h.gabriel, { type: 'item.update', itemId: h.items.beszel, dueDate: '2030-01-07', repeat: 'week:1' });
  assert.equal((await move(h.items.beszel, h.items.authelia)).error, SUBTASK_NO_REPEAT);
  assert.equal((await op(h.gabriel, { type: 'item.update', itemId: h.items.lot1, dueDate: '2030-01-07', repeat: 'week:1' })).error, SUBTASK_NO_REPEAT);
  assert.equal(h.row(h.items.beszel).parent_id, null, 'rien n\'est écrit');
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM items WHERE name = ?').pluck().get('X'), 0);
  // Ranger puis sortir une tâche
  await op(h.gabriel, { type: 'item.update', itemId: h.items.beszel, repeat: null });
  assert.equal((await move(h.items.beszel, h.items.authelia)).status, 200);
  assert.equal(h.row(h.items.beszel).parent_id, h.items.authelia);
  assert.equal((await move(h.items.beszel, null)).status, 200);
  assert.equal(h.row(h.items.beszel).parent_id, null);
});

test('droits : lecture seule refusée (403), non-membre comme une liste inexistante (404)', async (t) => {
  const h = await household(t);
  assert.equal((await op(h.paul, { type: 'item.create', listId: h.lists.refonte, itemId: uuid(), name: 'X', parentId: h.items.authelia })).status, 403);
  assert.equal((await op(h.paul, { type: 'item.update', itemId: h.items.beszel, parentId: h.items.authelia })).status, 403);
  assert.equal((await op(h.zoe, { type: 'item.update', itemId: h.items.beszel, parentId: h.items.authelia })).status, 404);
  assert.equal((await op(h.zoe, { type: 'item.check', itemId: h.items.authelia, checked: true })).status, 404);
  assert.equal(h.row(h.items.lot1).checked, 0);
  // Une personne « Peut modifier » range et coche comme le propriétaire
  assert.equal((await op(h.lea, { type: 'item.update', itemId: h.items.beszel, parentId: h.items.authelia })).status, 200);
});

test('cocher : une principale est cochée si et seulement si toutes ses sous-tâches le sont (décisions du 7 décembre 2026)', async (t) => {
  const h = await household(t);
  let res = await op(h.gabriel, { type: 'item.check', itemId: h.items.lot1, checked: true });
  assert.equal(res.parent, undefined, 'il reste une sous-tâche à faire : rien');
  assert.equal(h.row(h.items.authelia).checked, 0);
  const before = h.row(h.items.lot1).checked_at;
  // La dernière sous-tâche cochée coche la principale toute seule
  res = await op(h.lea, { type: 'item.check', itemId: h.items.lot2, checked: true });
  assert.deepEqual(res.parent, { id: h.items.authelia });
  assert.equal(h.row(h.items.authelia).checked, 1);
  // Décocher une sous-tâche décoche la principale ; les autres ne bougent pas
  await op(h.lea, { type: 'item.check', itemId: h.items.lot2, checked: false });
  assert.equal(h.row(h.items.authelia).checked, 0);
  assert.equal(h.row(h.items.lot1).checked, 1);
  // Cocher la principale à la main coche ses sous-tâches à faire
  res = await op(h.gabriel, { type: 'item.check', itemId: h.items.authelia, checked: true });
  assert.deepEqual(res.children, [h.items.lot2], 'seules les sous-tâches cochées ici (pour « Annuler »)');
  assert.equal(h.row(h.items.lot2).checked, 1);
  assert.equal(h.row(h.items.lot1).checked_at, before, 'une sous-tâche déjà cochée garde sa date');
  // La décocher à la main les décoche toutes (tout est à refaire)
  res = await op(h.gabriel, { type: 'item.check', itemId: h.items.authelia, checked: false });
  assert.deepEqual(res.children.sort(), [h.items.lot1, h.items.lot2].sort());
  assert.deepEqual([h.items.lot1, h.items.lot2].map((id) => h.row(id).checked), [0, 0]);
  // Nouvelle sous-tâche sous une principale cochée : la principale se décoche
  await op(h.gabriel, { type: 'item.check', itemId: h.items.authelia, checked: true });
  const lot3 = uuid();
  await op(h.gabriel, { type: 'item.create', listId: h.lists.refonte, itemId: lot3, name: 'Lot 3', parentId: h.items.authelia });
  assert.equal(h.row(h.items.authelia).checked, 0);
  // Supprimer la dernière sous-tâche à faire coche la principale ; « Annuler » la décoche
  res = await op(h.gabriel, { type: 'item.delete', itemId: lot3 });
  assert.deepEqual(res.parent, { id: h.items.authelia });
  assert.equal(h.row(h.items.authelia).checked, 1);
  await op(h.gabriel, { type: 'item.restore', itemId: lot3 });
  assert.equal(h.row(h.items.authelia).checked, 0);
  // Sortir la dernière sous-tâche à faire : l'ancienne principale se coche
  res = await op(h.gabriel, { type: 'item.update', itemId: lot3, parentId: null });
  assert.deepEqual(res.parent, { id: h.items.authelia });
  assert.equal(h.row(h.items.authelia).checked, 1);
  // Tâche à faire rangée sous une principale cochée : décochée ; tâche cochée : rien
  await op(h.gabriel, { type: 'item.check', itemId: h.items.beszel, checked: true });
  await op(h.gabriel, { type: 'item.update', itemId: h.items.beszel, parentId: h.items.authelia });
  assert.equal(h.row(h.items.authelia).checked, 1);
  await op(h.gabriel, { type: 'item.update', itemId: h.items.beszel, parentId: null });
  await op(h.gabriel, { type: 'item.check', itemId: h.items.beszel, checked: false });
  await op(h.gabriel, { type: 'item.update', itemId: h.items.beszel, parentId: h.items.authelia });
  assert.equal(h.row(h.items.authelia).checked, 0);
  // Tâche cochée rangée sous une principale dont tout le reste est coché : elle se coche
  await op(h.gabriel, { type: 'item.update', itemId: h.items.beszel, parentId: null });
  assert.equal(h.row(h.items.authelia).checked, 1, 'sortie de la seule à faire : cochée');
  await op(h.gabriel, { type: 'item.check', itemId: h.items.lot1, checked: false });
  await op(h.gabriel, { type: 'item.update', itemId: h.items.lot1, parentId: null });
  assert.equal(h.row(h.items.authelia).checked, 1);
  await op(h.gabriel, { type: 'item.check', itemId: h.items.lot1, checked: true });
  await op(h.gabriel, { type: 'item.check', itemId: h.items.authelia, checked: false });
  await op(h.gabriel, { type: 'item.check', itemId: h.items.lot2, checked: true });
  assert.equal(h.row(h.items.authelia).checked, 1);
  await op(h.gabriel, { type: 'item.check', itemId: h.items.lot2, checked: false });
  res = await op(h.gabriel, { type: 'item.update', itemId: h.items.lot1, parentId: h.items.authelia });
  assert.equal(res.parent, undefined, 'Lot 2 reste à faire');
  await op(h.gabriel, { type: 'item.delete', itemId: h.items.lot2 });
  assert.equal(h.row(h.items.authelia).checked, 1, 'Lot 1, rangée cochée, est la seule qui reste');
  // Supprimer la seule sous-tâche : la principale redevient une tâche ordinaire, pas cochée pour autant
  await op(h.gabriel, { type: 'item.check', itemId: h.items.authelia, checked: false });
  await op(h.gabriel, { type: 'item.delete', itemId: h.items.lot1 });
  assert.equal(h.row(h.items.authelia).checked, 0);
});

test('cocher la dernière sous-tâche : la principale qui se répète passe à sa date suivante (chacun son tour : après la personne qui a coché)', async (t) => {
  const h = await household(t);
  await op(h.gabriel, { type: 'list.update', listId: h.lists.refonte, assignEnabled: true });
  const menage = uuid();
  const steps = [uuid(), uuid()];
  await op(h.gabriel, { type: 'item.create', listId: h.lists.refonte, itemId: menage, name: 'Ménage', dueDate: '2030-01-07', repeat: 'week:1', assignMode: 'turn', assignPeople: [h.ids.lea, 1] });
  for (const id of steps) await op(h.gabriel, { type: 'item.create', listId: h.lists.refonte, itemId: id, name: 'Étape', parentId: menage });
  await op(h.gabriel, { type: 'item.check', itemId: steps[0], checked: true });
  // Date proposée invalide : refus, rien d'écrit
  const bad = await op(h.lea, { type: 'item.check', itemId: steps[1], checked: true, parentNextDue: 'demain' });
  assert.equal(bad.status, 400);
  assert.equal(h.row(steps[1]).checked, 0);
  // Léa coche la dernière : la fois suivante, toutes les étapes décochées, est pour Gabriel
  const res = await op(h.lea, { type: 'item.check', itemId: steps[1], checked: true, parentNextDue: '2030-01-14' });
  assert.deepEqual(res.parent, { id: menage, repeated: '2030-01-14', nextPerson: 1 });
  assert.deepEqual([h.row(menage).checked, h.row(menage).due_date], [0, '2030-01-14']);
  assert.deepEqual(steps.map((id) => h.row(id).checked), [0, 0]);
  assert.equal(h.app.db.prepare('SELECT assigned_to FROM items WHERE id = ?').get(menage).assigned_to, 1);
  // Sans date proposée (Claude) : le serveur la calcule
  await op(h.gabriel, { type: 'item.check', itemId: steps[0], checked: true });
  const auto = await op(h.gabriel, { type: 'item.check', itemId: steps[1], checked: true });
  assert.ok(auto.parent.repeated > '2030-01-14');
  assert.equal(h.row(menage).checked, 0);
});

test('principale qui se répète : cochée, elle revient à sa date suivante avec toutes ses sous-tâches décochées', async (t) => {
  const h = await household(t);
  const menage = uuid();
  const steps = [uuid(), uuid()];
  await op(h.gabriel, { type: 'item.create', listId: h.lists.refonte, itemId: menage, name: 'Ménage', dueDate: '2030-01-07', repeat: 'week:1' });
  for (const id of steps) await op(h.gabriel, { type: 'item.create', listId: h.lists.refonte, itemId: id, name: 'Étape', parentId: menage });
  await op(h.gabriel, { type: 'item.check', itemId: steps[0], checked: true });
  const res = await op(h.gabriel, { type: 'item.check', itemId: menage, checked: true, nextDue: '2030-01-14' });
  assert.equal(res.repeated, '2030-01-14');
  assert.deepEqual([h.row(menage).checked, h.row(menage).due_date], [0, '2030-01-14']);
  assert.deepEqual(steps.map((id) => h.row(id).checked), [0, 0]);
});

test('supprimer : la principale part avec ses sous-tâches, « Annuler » ramène le groupe ; une sous-tâche seule revient sans principale supprimée', async (t) => {
  const h = await household(t);
  await op(h.gabriel, { type: 'item.delete', itemId: h.items.authelia });
  for (const id of [h.items.authelia, h.items.lot1, h.items.lot2]) assert.ok(h.row(id).deleted_at, id);
  assert.equal(h.row(h.items.beszel).deleted_at, null);
  const res = await op(h.gabriel, { type: 'item.restore', itemId: h.items.authelia });
  assert.deepEqual(res.children.sort(), [h.items.lot1, h.items.lot2].sort());
  for (const id of [h.items.authelia, h.items.lot1, h.items.lot2]) assert.equal(h.row(id).deleted_at, null, id);
  assert.equal(h.row(h.items.lot1).parent_id, h.items.authelia, 'toujours rangée');
  // Une sous-tâche supprimée seule, puis sa principale : elle revient seule, comme une tâche ordinaire
  await op(h.gabriel, { type: 'item.delete', itemId: h.items.lot1 });
  await op(h.gabriel, { type: 'item.delete', itemId: h.items.authelia });
  await op(h.gabriel, { type: 'item.restore', itemId: h.items.lot1 });
  assert.deepEqual([h.row(h.items.lot1).deleted_at, h.row(h.items.lot1).parent_id], [null, null]);
  assert.ok(h.row(h.items.authelia).deleted_at);
});

test('« Retirer les terminés » : une sous-tâche cochée sous une principale à faire reste à sa place', async (t) => {
  const h = await household(t);
  await op(h.gabriel, { type: 'item.check', itemId: h.items.lot1, checked: true });
  await op(h.gabriel, { type: 'item.check', itemId: h.items.beszel, checked: true });
  const res = await op(h.gabriel, { type: 'list.removeChecked', listId: h.lists.refonte });
  assert.equal(res.removed, 1);
  assert.equal(h.row(h.items.lot1).deleted_at, null);
  assert.ok(h.row(h.items.beszel).deleted_at);
  // Principale cochée (donc tout son groupe) : retirée avec ses sous-tâches
  await op(h.gabriel, { type: 'item.check', itemId: h.items.authelia, checked: true });
  assert.equal((await op(h.gabriel, { type: 'list.removeChecked', listId: h.lists.refonte })).removed, 3);
});

test('option coupée : tout à plat (ni cocher ni supprimer en groupe), lien gardé en base ; remise : regroupé', async (t) => {
  const h = await household(t);
  await op(h.gabriel, { type: 'list.update', listId: h.lists.refonte, subtasksEnabled: false });
  assert.equal((await op(h.gabriel, { type: 'item.update', itemId: h.items.beszel, parentId: h.items.authelia })).error, SUBTASKS_OFF);
  await op(h.gabriel, { type: 'item.check', itemId: h.items.authelia, checked: true });
  assert.equal(h.row(h.items.lot1).checked, 0, 'pas de coché en groupe');
  await op(h.gabriel, { type: 'item.check', itemId: h.items.authelia, checked: false });
  // Une sous-tâche peut se répéter tant que tout est à plat
  assert.equal((await op(h.gabriel, { type: 'item.update', itemId: h.items.lot1, dueDate: '2030-01-07', repeat: 'week:1' })).status, 200);
  await op(h.gabriel, { type: 'item.update', itemId: h.items.lot1, repeat: null });
  await op(h.gabriel, { type: 'item.delete', itemId: h.items.authelia });
  assert.equal(h.row(h.items.lot1).deleted_at, null, 'pas de suppression en groupe');
  await op(h.gabriel, { type: 'item.restore', itemId: h.items.authelia });
  assert.equal(h.row(h.items.lot1).parent_id, h.items.authelia, 'rien n\'est effacé');
  await op(h.gabriel, { type: 'list.update', listId: h.lists.refonte, subtasksEnabled: true });
  await op(h.gabriel, { type: 'item.check', itemId: h.items.authelia, checked: true });
  assert.equal(h.row(h.items.lot1).checked, 1, 'regroupé de nouveau');
});

test('dupliquer : les sous-tâches suivent leur principale (nouveaux identifiants), option copiée', async (t) => {
  const h = await household(t);
  const res = await h.gabriel.post(`/api/lists/${h.lists.refonte}/duplicate`, { name: 'Refonte (copie)', withItems: true });
  assert.equal(res.status, 201, res.text);
  const copy = res.body.list;
  assert.equal(copy.subtasksEnabled, true);
  const rows = h.app.db.prepare('SELECT id, name, parent_id FROM items WHERE list_id = ?').all(copy.id);
  const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
  assert.equal(byName['Lot 1'].parent_id, byName.Authelia.id);
  assert.equal(byName['Lot 2'].parent_id, byName.Authelia.id);
  assert.equal(byName.Beszel.parent_id, null);
  assert.ok(!Object.values(h.items).includes(byName.Authelia.id));
});

// --- Règles partagées (téléphone, page publique) ---

test('regroupement : une sous-tâche se range sous une principale présente et de premier niveau, sinon elle est à plat', () => {
  const item = (id, parentId = null, extra = {}) => ({ id, listId: 'L', parentId, checked: false, ...extra });
  const items = [item('a'), item('b', 'a', { checked: true }), item('c', 'a'), item('d', 'b'), item('e', 'absent'), item('f', 'f')];
  const { tops, childrenOf } = nestItems(items, true);
  assert.deepEqual(tops.map((i) => i.id), ['a', 'd', 'e', 'f'], 'd : sa principale est une sous-tâche ; e : principale absente ; f : elle-même');
  assert.deepEqual(childrenOf.get('a').map((i) => i.id), ['b', 'c']);
  assert.deepEqual(progressOf(childrenOf.get('a')), { done: 1, total: 2 });
  assert.deepEqual(nestItems(items, false).tops.map((i) => i.id), ['a', 'b', 'c', 'd', 'e', 'f'], 'option coupée : à plat');
  assert.equal(parentOf(item('x', 'a', { listId: 'M' }), new Map(items.map((i) => [i.id, i]))), null, 'jamais une principale d\'une autre liste');
});

// --- Copie locale du téléphone (hors ligne) : mêmes règles que le serveur ---

test('copie locale : les mêmes gestes donnent le même résultat que sur le serveur (cocher, décocher, ajouter, supprimer, « Annuler », retirer les terminés)', async (t) => {
  const { emptyState, loadSync, applyOp, computeListView, listOptions } = await import('../public/js/store.js');
  const h = await household(t);
  const state = emptyState();
  loadSync(state, (await h.gabriel.get('/api/sync')).body);
  const me = (await h.gabriel.get('/api/me')).body.user;
  assert.equal(listOptions(state.lists.get(h.lists.refonte)).subtasks, true);
  assert.equal(listOptions(state.lists.get(h.lists.perso)).subtasks, false);
  const lot3 = uuid();
  const steps = [
    { type: 'item.check', itemId: h.items.lot1, checked: true },
    { type: 'item.check', itemId: h.items.authelia, checked: true },
    { type: 'item.check', itemId: h.items.lot2, checked: false },
    { type: 'item.check', itemId: h.items.authelia, checked: true },
    { type: 'item.create', listId: h.lists.refonte, itemId: lot3, name: 'Lot 3', parentId: h.items.authelia },
    { type: 'item.check', itemId: h.items.beszel, checked: true },
    { type: 'list.removeChecked', listId: h.lists.refonte },
    { type: 'item.delete', itemId: h.items.authelia },
    { type: 'item.restore', itemId: h.items.authelia },
  ];
  for (const step of steps) {
    applyOp(state, step, { user: me, now: new Date().toISOString() });
    assert.equal((await op(h.gabriel, step)).status, 200, step.type);
    const server = h.app.db.prepare('SELECT id, checked, parent_id FROM items WHERE list_id = ? AND deleted_at IS NULL ORDER BY id').all(h.lists.refonte)
      .map((r) => [r.id, r.checked === 1, r.parent_id]);
    const local = [...state.items.values()].filter((i) => i.listId === h.lists.refonte).sort((a, b) => a.id.localeCompare(b.id))
      .map((i) => [i.id, i.checked, i.parentId]);
    assert.deepEqual(local, server, `après ${JSON.stringify(step)}`);
  }
  // Affichage : seules les principales sont groupées ; sous-tâches à part
  const view = computeListView(state, h.lists.refonte);
  const shown = view.groups.flatMap((g) => g.items.map((i) => i.id));
  assert.ok(shown.includes(h.items.authelia) && !shown.includes(h.items.lot1));
  assert.deepEqual(view.subtasks.get(h.items.authelia).map((i) => i.name), ['Lot 1', 'Lot 2', 'Lot 3'], 'ordre manuel (ordre d\'ajout), cochées à leur place');
});

test('copie locale : la principale se coche toute seule comme sur le serveur (cocher, décocher, supprimer, « Annuler », sortir, ranger, se répéter)', async (t) => {
  const { emptyState, loadSync, applyOp } = await import('../public/js/store.js');
  const h = await household(t);
  const menage = uuid();
  const sol = uuid();
  await op(h.gabriel, { type: 'item.create', listId: h.lists.refonte, itemId: menage, name: 'Ménage', dueDate: '2030-01-07', repeat: 'week:1' });
  await op(h.gabriel, { type: 'item.create', listId: h.lists.refonte, itemId: sol, name: 'Sol', parentId: menage });
  const state = emptyState();
  loadSync(state, (await h.gabriel.get('/api/sync')).body);
  const me = (await h.gabriel.get('/api/me')).body.user;
  const steps = [
    { type: 'item.check', itemId: h.items.lot1, checked: true },
    { type: 'item.check', itemId: h.items.lot2, checked: true },
    { type: 'item.check', itemId: h.items.lot2, checked: false },
    { type: 'item.delete', itemId: h.items.lot2 },
    { type: 'item.restore', itemId: h.items.lot2 },
    { type: 'item.update', itemId: h.items.lot2, parentId: null },
    { type: 'item.check', itemId: h.items.authelia, checked: false },
    { type: 'item.check', itemId: h.items.lot2, checked: true },
    { type: 'item.update', itemId: h.items.lot2, parentId: h.items.authelia },
    { type: 'item.check', itemId: h.items.lot1, checked: true },
    { type: 'item.check', itemId: sol, checked: true, parentNextDue: '2030-01-14' },
    { type: 'item.check', itemId: sol, checked: true, parentNextDue: '2030-01-21' },
  ];
  for (const step of steps) {
    applyOp(state, step, { user: me, now: new Date().toISOString() });
    assert.equal((await op(h.gabriel, step)).status, 200, step.type);
    const server = h.app.db.prepare('SELECT id, checked, parent_id, due_date FROM items WHERE list_id = ? AND deleted_at IS NULL ORDER BY id').all(h.lists.refonte)
      .map((r) => [r.id, r.checked === 1, r.parent_id, r.due_date]);
    const local = [...state.items.values()].filter((i) => i.listId === h.lists.refonte).sort((a, b) => a.id.localeCompare(b.id))
      .map((i) => [i.id, i.checked, i.parentId, i.dueDate]);
    assert.deepEqual(local, server, `après ${JSON.stringify(step)}`);
  }
  assert.equal(state.items.get(menage).dueDate, '2030-01-21');
});

test('copie locale : principale qui se répète, sous-tâches décochées ; option coupée, tout à plat', async () => {
  const { emptyState, applyOp, computeListView } = await import('../public/js/store.js');
  const state = emptyState();
  const user = { id: 1, username: 'g', displayName: 'G' };
  const now = '2030-01-07T10:00:00.000Z';
  applyOp(state, { type: 'list.create', listId: 'L', name: 'Maison', listType: 'tasks', dueEnabled: true, subtasksEnabled: true }, { user, now });
  applyOp(state, { type: 'item.create', listId: 'L', itemId: 'm', name: 'Ménage', dueDate: '2030-01-07', repeat: 'week:1' }, { user, now });
  applyOp(state, { type: 'item.create', listId: 'L', itemId: 's', name: 'Sol', parentId: 'm' }, { user, now });
  applyOp(state, { type: 'item.check', itemId: 's', checked: true }, { user, now });
  applyOp(state, { type: 'item.check', itemId: 'm', checked: true, nextDue: '2030-01-14' }, { user, now });
  assert.deepEqual([state.items.get('m').dueDate, state.items.get('m').checked, state.items.get('s').checked], ['2030-01-14', false, false]);
  applyOp(state, { type: 'list.update', listId: 'L', subtasksEnabled: false }, { user, now });
  const flat = computeListView(state, 'L');
  assert.deepEqual(flat.groups.flatMap((g) => g.items.map((i) => i.id)).sort(), ['m', 's']);
  assert.equal(flat.subtasks.size, 0);
  applyOp(state, { type: 'item.check', itemId: 'm', checked: true, nextDue: '2030-01-21' }, { user, now });
  applyOp(state, { type: 'item.check', itemId: 's', checked: true }, { user, now });
  applyOp(state, { type: 'item.delete', itemId: 'm' }, { user, now });
  assert.ok(state.items.has('s'), 'option coupée : pas de suppression en groupe');
  assert.equal(state.items.get('s').parentId, 'm', 'le lien est gardé');
});

// --- Lien public ---

test('lien public : sous-tâches rangées sous leur principale, décrites champ par champ, sans identifiant ; option coupée : à plat', async (t) => {
  const h = await household(t);
  await op(h.gabriel, { type: 'item.check', itemId: h.items.lot1, checked: true });
  const share = await h.gabriel.request('PUT', `/api/lists/${h.lists.refonte}/share`, {});
  const token = share.body.share.url.split('/p/')[1];
  const visitor = createClient(h.app.base, { ip: '203.0.113.40' });
  const page = (await visitor.get(`/api/public/${token}`)).body;
  const tops = page.groups.flatMap((g) => g.items);
  assert.deepEqual(tops.map((i) => i.name).sort(), ['Authelia', 'Beszel']);
  const authelia = tops.find((i) => i.name === 'Authelia');
  assert.deepEqual(authelia.subtasks.map((i) => [i.name, i.checked]), [['Lot 1', true], ['Lot 2', false]], 'ordre manuel, cochée à sa place');
  const text = JSON.stringify(page);
  for (const secret of [...Object.values(h.items), 'parentId', 'parent_id', 'subtasksEnabled']) assert.ok(!text.includes(secret), secret);
  await op(h.gabriel, { type: 'list.update', listId: h.lists.refonte, subtasksEnabled: false });
  const flat = (await visitor.get(`/api/public/${token}`)).body;
  assert.equal(flat.groups.flatMap((g) => g.items).length + flat.done.length, 4);
  assert.ok(!JSON.stringify(flat).includes('subtasks'));
});

// --- Claude (connexion MCP) ---

test('Claude : set_checked suit la même règle (la dernière sous-tâche coche la principale, qui se répète ou non) ; demandées avec leur principale, jamais deux fois', async (t) => {
  const h = await mcpHousehold(t);
  const c = claude(h, (await connect(h, h.gabriel, PASSWORD, { scope: 'write' })).access_token);
  const L = h.ids.maison;
  const [douille, escabeau, sol, vitres] = [uuid(), uuid(), uuid(), uuid()];
  const menage = uuid();
  const res = await h.gabriel.post('/api/ops', { ops: [
    { type: 'list.update', listId: L, subtasksEnabled: true },
    { type: 'item.create', listId: L, itemId: douille, name: 'Douille', parentId: h.ids.ampoule },
    { type: 'item.create', listId: L, itemId: escabeau, name: 'Escabeau', parentId: h.ids.ampoule },
    { type: 'item.create', listId: L, itemId: menage, name: 'Ménage', dueDate: '2030-01-07', repeat: 'week:1' },
    { type: 'item.create', listId: L, itemId: sol, name: 'Sol', parentId: menage },
    { type: 'item.create', listId: L, itemId: vitres, name: 'Vitres', parentId: menage },
  ].map((o) => ({ id: uuid(), ...o })) });
  assert.ok(res.body.results.every((r) => r.status === 200), res.text);
  const checkedOf = (id) => h.app.db.prepare('SELECT checked, due_date FROM items WHERE id = ?').get(id);
  // Les deux sous-tâches : la principale se coche toute seule
  let out = data(await c.tool('set_checked', { list_id: L, item_ids: [douille, escabeau], checked: true }));
  assert.deepEqual(out.results.map((r) => r.parent ?? null), [null, { id: h.ids.ampoule, checked: true }]);
  assert.equal(checkedOf(h.ids.ampoule).checked, 1);
  // Décocher une sous-tâche décoche la principale
  data(await c.tool('set_checked', { list_id: L, item_ids: [douille], checked: false }));
  assert.equal(checkedOf(h.ids.ampoule).checked, 0);
  // Principale qui se répète, cochée avec ses sous-tâches dans le même appel : une seule fois suivante
  out = data(await c.tool('set_checked', { list_id: L, item_ids: [sol, vitres, menage], checked: true }));
  assert.equal(out.changed, 3);
  assert.equal(out.results[2].next_due_date, '2030-01-14');
  assert.deepEqual([checkedOf(menage).checked, checkedOf(menage).due_date], [0, '2030-01-14']);
  // Ses deux sous-tâches une à une : la seconde la fait passer à la fois suivante
  data(await c.tool('set_checked', { list_id: L, item_ids: [sol], checked: true }));
  out = data(await c.tool('set_checked', { list_id: L, item_ids: [vitres], checked: true }));
  assert.equal(out.results[0].parent.id, menage);
  assert.ok(out.results[0].parent.next_due_date > '2030-01-14');
  assert.deepEqual([sol, vitres].map((id) => checkedOf(id).checked), [0, 0]);
});

test('Claude : read_list donne la principale de chaque sous-tâche ; add_items et update_items rangent, tout ou rien ; jamais sans l\'option', async (t) => {
  const h = await mcpHousehold(t);
  const c = claude(h, (await connect(h, h.gabriel, PASSWORD, { scope: 'write' })).access_token);
  const toolError = (r) => (r.body.result?.isError ? r.body.result.content[0].text : null);
  const L = h.ids.maison;
  // Option désactivée : refus de tout l'appel, rien n'est écrit
  assert.equal(toolError(await c.tool('add_items', { list_id: L, items: [{ name: 'Douille', parent_id: h.ids.ampoule }] })), SUBTASKS_OFF);
  assert.equal(toolError(await c.tool('add_items', { list_id: h.ids.courses, items: [{ name: 'Beurre', parent_id: h.ids.lait }] })), SUBTASK_NOT_HERE);
  await h.gabriel.post('/api/ops', { ops: [{ id: uuid(), type: 'list.update', listId: L, subtasksEnabled: true }] });
  let list = data(await c.tool('read_list', { list_id: L }));
  assert.equal(list.list.subtasks, true);
  // Ajout : sous-tâches de l'ampoule ; même nom sous deux principales permis
  const added = data(await c.tool('add_items', { list_id: L, items: [{ name: 'Douille', parent_id: h.ids.ampoule }, { name: 'Escabeau', parent_id: h.ids.ampoule }, { name: 'Tester' }] }));
  assert.equal(added.created, 3);
  assert.equal(added.results[0].parent_id, h.ids.ampoule);
  const tester = added.results[2].id;
  const again = data(await c.tool('add_items', { list_id: L, items: [{ name: 'Tester', parent_id: h.ids.ampoule }] }));
  assert.equal(again.created, 1, 'pas un doublon : une autre principale');
  // Lecture : chaque sous-tâche juste après sa principale, avec parent_id
  list = data(await c.tool('read_list', { list_id: L }));
  const names = list.items.map((i) => [i.name, i.parent_id ?? null]);
  const at = names.findIndex(([n]) => n === 'Ampoule');
  assert.deepEqual(names.slice(at, at + 4).map(([n, p]) => [n, p === h.ids.ampoule]), [['Ampoule', false], ['Douille', true], ['Escabeau', true], ['Tester', true]]);
  // Refus, tout ou rien
  const douille = added.results[0].id;
  assert.equal(toolError(await c.tool('add_items', { list_id: L, items: [{ name: 'X' }, { name: 'Y', parent_id: douille }] })), PARENT_IS_SUBTASK);
  assert.equal(toolError(await c.tool('add_items', { list_id: L, items: [{ name: 'Z', parent_id: crypto.randomUUID() }] })), BAD_PARENT);
  assert.equal(toolError(await c.tool('add_items', { list_id: L, items: [{ name: 'Z', parent_id: h.ids.ampoule, due_date: '2030-01-07', repeat: { every: 'week', weekdays: ['monday'] } }] })), SUBTASK_NO_REPEAT);
  assert.equal(toolError(await c.tool('update_items', { list_id: L, items: [{ id: h.ids.ampoule, parent_id: tester }] })), HAS_SUBTASKS);
  assert.equal(toolError(await c.tool('update_items', { list_id: L, items: [{ id: tester, parent_id: tester }] })), NOT_OWN_PARENT);
  assert.equal(toolError(await c.tool('update_items', { list_id: L, items: [{ id: douille, repeat: { every: 'week', weekdays: ['monday'] } }] })), SUBTASK_NO_REPEAT);
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM items WHERE name IN (?, ?, ?)').pluck().get('X', 'Y', 'Z'), 0);
  // Ranger puis sortir une tâche
  const moved = data(await c.tool('update_items', { list_id: L, items: [{ id: tester, parent_id: h.ids.ampoule }] }));
  assert.equal(moved.results[0].parent_id, h.ids.ampoule);
  const out = data(await c.tool('update_items', { list_id: L, items: [{ id: douille, parent_id: null }] }));
  assert.equal(out.results[0].parent_id, null);
  // Cocher la principale par Claude coche ses sous-tâches (règle du serveur)
  await c.tool('set_checked', { list_id: L, item_ids: [h.ids.ampoule], checked: true });
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM items WHERE parent_id = ? AND checked = 0 AND deleted_at IS NULL').pluck().get(h.ids.ampoule), 0);
});

// --- « Tout déplier / Tout replier » ---

test('« Tout déplier / Tout replier » agit aussi sur les sous-tâches (pas pendant la recherche)', async () => {
  const fs = await import('node:fs');
  const list = (fs.readFileSync(new URL('../public/js/screens/list.js', import.meta.url), 'utf8') + fs.readFileSync(new URL('../public/js/screens/item-sheet.js', import.meta.url), 'utf8'));
  assert.match(list, /show\(reordering \|\| inSearch \|\| openSubtasks\.has\(item\.id\)\);\n    if \(!inSearch\) foldables\.push\(foldable\);/);
  assert.match(list, /if \(inSearch\) show\(open\);\n      else foldable\.setOpen\(open\);\n      drawFoldAll\(\);/);
});

// --- Ordre manuel des sous-tâches (migration 33) ---

test('ordre manuel : ajout à la fin, déplacement (après une autre, en premier), refus sans rien écrire, droits', async (t) => {
  const [NOT_A_SUBTASK, BAD_PLACE] = [refusals.NOT_A_SUBTASK, refusals.BAD_PLACE].map((key) => fr[key]);
  const h = await household(t);
  const lot3 = uuid();
  await op(h.gabriel, { type: 'item.create', listId: h.lists.refonte, itemId: lot3, name: 'Lot 3', parentId: h.items.authelia });
  const order = () => h.app.db.prepare('SELECT name FROM items WHERE parent_id = ? AND deleted_at IS NULL ORDER BY position').pluck().all(h.items.authelia);
  assert.deepEqual(order(), ['Lot 1', 'Lot 2', 'Lot 3'], 'ordre d\'ajout');
  assert.equal((await op(h.lea, { type: 'item.move', itemId: lot3, afterId: null })).status, 200);
  assert.deepEqual(order(), ['Lot 3', 'Lot 1', 'Lot 2']);
  await op(h.gabriel, { type: 'item.move', itemId: lot3, afterId: h.items.lot2 });
  assert.deepEqual(order(), ['Lot 1', 'Lot 2', 'Lot 3']);
  await op(h.gabriel, { type: 'item.move', itemId: h.items.lot1, afterId: h.items.lot2 });
  assert.deepEqual(order(), ['Lot 2', 'Lot 1', 'Lot 3']);
  assert.deepEqual(h.app.db.prepare('SELECT position FROM items WHERE parent_id = ? ORDER BY position').pluck().all(h.items.authelia), [1, 2, 3], 'places renumérotées');
  // Refus : pas une sous-tâche, place d'une autre principale ou inconnue, elle-même
  assert.equal((await op(h.gabriel, { type: 'item.move', itemId: h.items.beszel, afterId: null })).error, NOT_A_SUBTASK);
  assert.equal((await op(h.gabriel, { type: 'item.move', itemId: h.items.lot1, afterId: h.items.beszel })).error, BAD_PLACE);
  assert.equal((await op(h.gabriel, { type: 'item.move', itemId: h.items.lot1, afterId: uuid() })).error, BAD_PLACE);
  assert.equal((await op(h.gabriel, { type: 'item.move', itemId: h.items.lot1, afterId: h.items.lot1 })).error, BAD_PLACE);
  assert.equal((await op(h.gabriel, { type: 'item.move', itemId: h.items.lot1 })).error, BAD_PLACE, 'afterId obligatoire (null : en premier)');
  // Droits : lecture seule 403, non-membre 404
  assert.equal((await op(h.paul, { type: 'item.move', itemId: lot3, afterId: null })).status, 403);
  assert.equal((await op(h.zoe, { type: 'item.move', itemId: lot3, afterId: null })).status, 404);
  assert.deepEqual(order(), ['Lot 2', 'Lot 1', 'Lot 3'], 'rien n\'a bougé');
  // Rangée sous une principale : à la fin ; option coupée : plus de déplacement
  await op(h.gabriel, { type: 'item.update', itemId: h.items.beszel, parentId: h.items.authelia });
  assert.deepEqual(order(), ['Lot 2', 'Lot 1', 'Lot 3', 'Beszel']);
  await op(h.gabriel, { type: 'list.update', listId: h.lists.refonte, subtasksEnabled: false });
  assert.equal((await op(h.gabriel, { type: 'item.move', itemId: lot3, afterId: null })).error, NOT_A_SUBTASK);
});

test('ordre manuel : la copie locale fait comme le serveur, cochées à leur place ; lien public dans le même ordre', async (t) => {
  const { emptyState, loadSync, applyOp, computeListView } = await import('../public/js/store.js');
  const h = await household(t);
  const state = emptyState();
  loadSync(state, (await h.gabriel.get('/api/sync')).body);
  const me = (await h.gabriel.get('/api/me')).body.user;
  const lot3 = uuid();
  const steps = [
    { type: 'item.create', listId: h.lists.refonte, itemId: lot3, name: 'Lot 3', parentId: h.items.authelia },
    { type: 'item.check', itemId: h.items.lot1, checked: true },
    { type: 'item.move', itemId: lot3, afterId: null },
    { type: 'item.move', itemId: h.items.lot1, afterId: h.items.lot2 },
  ];
  for (const step of steps) {
    applyOp(state, step, { user: me, now: new Date().toISOString() });
    assert.equal((await op(h.gabriel, step)).status, 200);
  }
  const local = computeListView(state, h.lists.refonte).subtasks.get(h.items.authelia).map((i) => [i.name, i.checked]);
  assert.deepEqual(local, [['Lot 3', false], ['Lot 2', false], ['Lot 1', true]], 'la cochée reste à sa place');
  const server = h.app.db.prepare('SELECT name FROM items WHERE parent_id = ? ORDER BY position').pluck().all(h.items.authelia);
  assert.deepEqual(local.map(([name]) => name), server);
  const share = await h.gabriel.request('PUT', `/api/lists/${h.lists.refonte}/share`, {});
  const page = (await createClient(h.app.base, { ip: '203.0.113.41' }).get(`/api/public/${share.body.share.url.split('/p/')[1]}`)).body;
  const authelia = page.groups.flatMap((g) => g.items).find((i) => i.name === 'Authelia');
  assert.deepEqual(authelia.subtasks.map((i) => i.name), server);
  assert.ok(!JSON.stringify(page).includes('position'), 'la place n\'est jamais envoyée');
});

test('ordre manuel : deux déplacements en même temps, le dernier arrivé l\'emporte sans rien perdre', async (t) => {
  const h = await household(t);
  const lot3 = uuid();
  await op(h.gabriel, { type: 'item.create', listId: h.lists.refonte, itemId: lot3, name: 'Lot 3', parentId: h.items.authelia });
  // Gabriel (hors ligne) met Lot 3 en premier ; Léa met Lot 1 en dernier ; les deux arrivent
  await op(h.lea, { type: 'item.move', itemId: h.items.lot1, afterId: lot3 });
  await op(h.gabriel, { type: 'item.move', itemId: lot3, afterId: null });
  const order = h.app.db.prepare('SELECT name FROM items WHERE parent_id = ? ORDER BY position').pluck().all(h.items.authelia);
  assert.deepEqual(order, ['Lot 3', 'Lot 2', 'Lot 1']);
});

test('ordre manuel : migration 33, les sous-tâches existantes gardent l\'ordre affiché (à faire puis cochées, ordre alphabétique)', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { databaseAt } = await import('./helpers.js');
  const { openDatabase, schemaVersion } = await import('../server/db.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'listo-ordre-'));
  const file = path.join(dir, 'listo.db');
  let db = databaseAt(file, 32);
  db.prepare("INSERT INTO users (username, display_name, password_hash) VALUES ('a', 'A', 'x')").run();
  db.prepare("INSERT INTO lists (id, name, type, owner_id, subtasks_enabled) VALUES ('l', 'Maison', 'tasks', 1, 1)").run();
  const add = db.prepare('INSERT INTO items (id, list_id, name, checked, parent_id, created_by) VALUES (?, ?, ?, ?, ?, 1)');
  add.run('p', 'l', 'Principale', 0, null);
  add.run('c', 'l', 'Zinc', 0, 'p');
  add.run('a', 'l', 'Ardoise', 1, 'p');
  add.run('b', 'l', 'éponge', 0, 'p');
  db.close();
  db = openDatabase(file);
  assert.equal(schemaVersion(db), 67);
  assert.deepEqual(db.prepare('SELECT id, position FROM items ORDER BY id').all(), [
    { id: 'a', position: 3 }, { id: 'b', position: 1 }, { id: 'c', position: 2 }, { id: 'p', position: null },
  ]);
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Claude : read_list donne les sous-tâches dans l\'ordre manuel ; update_items les réordonne (after_id), tout ou rien', async (t) => {
  const [BAD_PLACE, NOT_A_SUBTASK] = [refusals.BAD_PLACE, refusals.NOT_A_SUBTASK].map((key) => fr[key]);
  const h = await mcpHousehold(t);
  const c = claude(h, (await connect(h, h.gabriel, PASSWORD, { scope: 'write' })).access_token);
  const toolError = (r) => (r.body.result?.isError ? r.body.result.content[0].text : null);
  const L = h.ids.maison;
  await h.gabriel.post('/api/ops', { ops: [{ id: uuid(), type: 'list.update', listId: L, subtasksEnabled: true }] });
  const added = data(await c.tool('add_items', { list_id: L, items: [{ name: 'Couper le courant', parent_id: h.ids.ampoule }, { name: 'Changer', parent_id: h.ids.ampoule }, { name: 'Tester', parent_id: h.ids.ampoule }] }));
  const [couper, changer, tester] = added.results.map((r) => r.id);
  const names = async () => data(await c.tool('read_list', { list_id: L })).items.filter((i) => i.parent_id === h.ids.ampoule).map((i) => i.name);
  assert.deepEqual(await names(), ['Couper le courant', 'Changer', 'Tester']);
  const moved = data(await c.tool('update_items', { list_id: L, items: [{ id: tester, after_id: null }] }));
  assert.equal(moved.results[0].status, 'updated');
  assert.equal(moved.results[0].position, 1);
  assert.deepEqual(await names(), ['Tester', 'Couper le courant', 'Changer']);
  await c.tool('update_items', { list_id: L, items: [{ id: tester, after_id: changer }] });
  assert.deepEqual(await names(), ['Couper le courant', 'Changer', 'Tester']);
  assert.equal(toolError(await c.tool('update_items', { list_id: L, items: [{ id: couper, name: 'Couper' }, { id: tester, after_id: h.ids.ampoule }] })), BAD_PLACE);
  assert.equal(toolError(await c.tool('update_items', { list_id: L, items: [{ id: h.ids.ampoule, after_id: null }] })), NOT_A_SUBTASK);
  assert.deepEqual(await names(), ['Couper le courant', 'Changer', 'Tester'], 'rien n\'est écrit');
});
