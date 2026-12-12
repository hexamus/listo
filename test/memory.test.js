// Mémoire des noms réservée aux listes de courses (décision du 17 octobre
// 2026) : seules les listes de courses écrivent dans l'historique
// (item_history) et reçoivent des suggestions ; migration 8 qui retire de
// l'historique les noms venus seulement des autres listes.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startTestApp, setupAdmin, addUser, login } from './helpers.js';
import { openDatabase, migrate, pruneHistory, schemaVersion } from '../server/db.js';
import { remembersNames } from '../public/js/store.js';

const uuid = () => crypto.randomUUID();

async function household(t) {
  const app = await startTestApp(t);
  const admin = await setupAdmin(app, { username: 'admin' });
  const marieId = await addUser(app.db, { username: 'marie', password: 'MotDePasse-marie' });
  const marie = app.client();
  await login(marie, 'marie', 'MotDePasse-marie');
  const ref = (table, name) => app.db.prepare(`SELECT id FROM ${table} WHERE name = ?`).pluck().get(name);
  return { app, admin, marie, marieId, ref };
}

async function ok(client, op) {
  const res = await client.post('/api/ops', { ops: [{ id: uuid(), ...op }] });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.results[0].status, 200, `${op.type} : ${res.body.results[0].error}`);
  return res.body.results[0];
}

const history = (h) => h.app.db.prepare('SELECT name_normalized, store_id, aisle_id, use_count FROM item_history ORDER BY name_normalized, IFNULL(store_id, 0)').all();
const suggestions = async (client, typed, listId) => {
  const res = await client.get(`/api/suggestions?q=${encodeURIComponent(typed)}${listId ? `&listId=${listId}` : ''}`);
  return res.status === 200 ? res.body.suggestions.map((s) => s.name) : res.status;
};

// --- Écritures dans l'historique ---

test("une liste de tâches n'écrit rien dans l'historique (ajout, renommage) et ne reçoit pas de suggestions", async (t) => {
  const h = await household(t);
  const tasks = uuid();
  await ok(h.marie, { type: 'list.create', listId: tasks, name: 'Maison', listType: 'tasks' });
  const itemId = uuid();
  await ok(h.marie, { type: 'item.create', listId: tasks, itemId, name: 'Arroser les plantes' });
  await ok(h.marie, { type: 'item.update', itemId, name: 'Arroser le jardin' });
  await ok(h.marie, { type: 'item.update', itemId, note: 'le soir' });
  await ok(h.marie, { type: 'item.check', itemId, checked: true });
  assert.deepEqual(history(h), [], "rien dans l'historique");
  // L'élément est bien là
  const list = (await h.marie.get(`/api/lists/${tasks}`)).body;
  assert.deepEqual(list.groups.flatMap((g) => g.items.map((i) => i.name)), ['Arroser le jardin']);

  // Un article de courses est mémorisé, et suggéré dans une liste de courses
  // seulement
  const courses = uuid();
  await ok(h.marie, { type: 'list.create', listId: courses, name: 'Courses', listType: 'shopping' });
  await ok(h.marie, { type: 'item.create', listId: courses, itemId: uuid(), name: 'Arrosoir' });
  assert.deepEqual(await suggestions(h.marie, 'arro', courses), ['Arrosoir']);
  assert.deepEqual(await suggestions(h.marie, 'arro', tasks), [], 'pas de suggestions dans une liste de tâches');
  assert.deepEqual(await suggestions(h.marie, 'arro'), ['Arrosoir'], 'sans liste : les noms de courses');
  // Liste inconnue ou d'un autre compte : refusée comme partout
  const adminList = uuid();
  await ok(h.admin, { type: 'list.create', listId: adminList, name: 'Liste admin', listType: 'shopping' });
  assert.equal(await suggestions(h.marie, 'arro', adminList), 404);
  assert.equal(await suggestions(h.marie, 'arro', 'pas-un-uuid'), 400);
});

test("une liste de courses continue d'écrire dans l'historique (ajout, renommage, rayon, magasin)", async (t) => {
  const h = await household(t);
  const lidl = h.ref('stores', 'Lidl');
  const fruits = h.ref('aisles', 'Fruits et légumes');
  const courses = uuid();
  await ok(h.marie, { type: 'list.create', listId: courses, name: 'Courses', listType: 'shopping', storeId: lidl });
  const itemId = uuid();
  await ok(h.marie, { type: 'item.create', listId: courses, itemId, name: 'Tomates' });
  await ok(h.marie, { type: 'item.update', itemId, aisleId: fruits });
  await ok(h.marie, { type: 'item.update', itemId, name: 'Tomates cerises' });
  assert.deepEqual(history(h), [
    { name_normalized: 'tomates', store_id: null, aisle_id: fruits, use_count: 1 },
    { name_normalized: 'tomates', store_id: lidl, aisle_id: fruits, use_count: 1 },
    { name_normalized: 'tomates cerises', store_id: null, aisle_id: fruits, use_count: 1 },
    { name_normalized: 'tomates cerises', store_id: lidl, aisle_id: fruits, use_count: 1 },
  ]);
});

test("changement de catégorie : rien n'est écrit ni effacé dans l'historique ; la suite suit la nouvelle catégorie", async (t) => {
  const h = await household(t);
  const fruits = h.ref('aisles', 'Fruits et légumes');
  const listId = uuid();
  await ok(h.marie, { type: 'list.create', listId, name: 'Marché', listType: 'shopping' });
  const pommes = uuid();
  await ok(h.marie, { type: 'item.create', listId, itemId: pommes, name: 'Pommes', aisleId: fruits });
  const before = history(h);

  // Courses → Tâches : l'historique ne bouge pas ; les nouveaux éléments ne
  // sont plus mémorisés
  await ok(h.marie, { type: 'list.update', listId, listType: 'tasks' });
  assert.deepEqual(history(h), before);
  await ok(h.marie, { type: 'item.create', listId, itemId: uuid(), name: 'Poires' });
  await ok(h.marie, { type: 'item.update', itemId: pommes, name: 'Pommes golden' });
  assert.deepEqual(history(h), before, 'rien de nouveau');
  assert.deepEqual(await suggestions(h.marie, 'po', listId), []);

  // Tâches → Courses : les éléments sans rayon reçoivent leur rayon habituel
  // (lecture seule de l'historique), rien n'est écrit ; les ajouts suivants
  // sont mémorisés
  await ok(h.marie, { type: 'item.create', listId, itemId: uuid(), name: 'Pommes' });
  await ok(h.marie, { type: 'list.update', listId, listType: 'shopping' });
  assert.deepEqual(history(h), before);
  const items = h.app.db.prepare('SELECT name, aisle_id FROM items WHERE list_id = ? ORDER BY name').all(listId);
  assert.deepEqual(items, [
    { name: 'Poires', aisle_id: null },
    { name: 'Pommes', aisle_id: fruits },
    { name: 'Pommes golden', aisle_id: fruits },
  ]);
  await ok(h.marie, { type: 'item.create', listId, itemId: uuid(), name: 'Poires', aisleId: fruits });
  assert.ok(history(h).some((line) => line.name_normalized === 'poires'));
  assert.deepEqual(await suggestions(h.marie, 'poi', listId), ['Poires']);
});

test('téléphone : seules les listes de courses mémorisent et suggèrent', () => {
  assert.equal(remembersNames({ type: 'shopping' }), true);
  assert.equal(remembersNames({ type: 'tasks' }), false);
  assert.equal(remembersNames(null), false);
});

// --- Migration 8 ---

// Base de test au schéma actuel, avec des données « d'avant » la règle
function oldData() {
  const db = openDatabase(':memory:');
  // Les catégories d'avant la migration 32, remises comme à l'époque
  db.exec(`CREATE TABLE categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, is_shopping INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1); INSERT INTO categories (id, name, is_shopping) VALUES (1, 'Courses', 1), (2, 'Tâches', 0); ALTER TABLE lists ADD COLUMN category_id INTEGER REFERENCES categories(id);`);
  db.prepare("INSERT INTO users (username, display_name, password_hash) VALUES ('a', 'A', 'x')").run();
  const ref = (table, name) => db.prepare(`SELECT id FROM ${table} WHERE name = ?`).pluck().get(name);
  const list = (category, { deleted = false } = {}) => {
    const id = uuid();
    db.prepare('INSERT INTO lists (id, name, category_id, owner_id, deleted_at) VALUES (?, ?, ?, 1, ?)')
      .run(id, 'Liste', ref('categories', category), deleted ? '2026-10-01T00:00:00.000Z' : null);
    return id;
  };
  const item = (listId, name, { deleted = false } = {}) => db.prepare('INSERT INTO items (id, list_id, name, created_by, deleted_at) VALUES (?, ?, ?, 1, ?)')
    .run(uuid(), listId, name, deleted ? '2026-10-01T00:00:00.000Z' : null);
  const line = (key, display, { storeId = null, aisleId = null } = {}) => db.prepare('INSERT INTO item_history (name_normalized, store_id, display_name, aisle_id, use_count) VALUES (?, ?, ?, ?, 1)')
    .run(key, storeId, display, aisleId);

  const courses = list('Courses');
  const tasks = list('Tâches');
  const oldCourses = list('Courses', { deleted: true });
  // Noms qui ne viennent que des tâches : à retirer
  line('arroser les plantes', 'Arroser les plantes');
  item(tasks, 'Arroser les plantes');
  line('sortir les poubelles', 'Sortir les poubelles');
  // Noms de courses : à garder
  line('lait', 'Lait', { aisleId: ref('aisles', 'Crèmerie') });             // rayon, plus aucun article
  line('comte', 'Comté', {});
  line('comte', 'Comté', { storeId: ref('stores', 'Lidl') });              // ligne de magasin
  line('pain', 'Pain');
  item(courses, 'PAIN');                                                   // article de courses actif
  line('chips', 'Chips');
  item(courses, 'Chips', { deleted: true });                               // supprimé, pas encore purgé
  line('olives', 'Olives');
  item(oldCourses, 'Olives');                                              // liste de courses supprimée, pas purgée
  // Même nom dans une liste de tâches ET de courses : gardé
  line('ampoules', 'Ampoules');
  item(tasks, 'Ampoules');
  item(courses, 'Ampoules');
  // Ancien nom de courses sans rayon ni magasin, plus aucun article : retiré
  // (seul cas de courses touché par la règle prudente)
  line('glacons', 'Glaçons');
  return db;
}

const keys = (db) => db.prepare('SELECT DISTINCT name_normalized FROM item_history ORDER BY 1').pluck().all();

test('migration 8 : retire les noms venus seulement des autres listes, garde les noms de courses', () => {
  const db = oldData();
  assert.equal(pruneHistory(db), 3);
  assert.deepEqual(keys(db), ['ampoules', 'chips', 'comte', 'lait', 'olives', 'pain']);
  // Relancée : plus rien à effacer, aucune erreur
  assert.equal(pruneHistory(db), 0);
  assert.deepEqual(keys(db), ['ampoules', 'chips', 'comte', 'lait', 'olives', 'pain']);
  // Les listes et les articles ne changent pas
  assert.equal(db.prepare('SELECT COUNT(*) FROM items').pluck().get(), 6);
  db.close();
});

test('migration 8 : appliquée une seule fois par le mécanisme des migrations numérotées', () => {
  const db = oldData();
  assert.equal(schemaVersion(db), 66); // toutes les migrations, jusqu'à la 19 (listes d'envies)
  // Comme une base restée en version 7 (avant les migrations 8 à 11) :
  // la migration 8 s'applique au démarrage
  db.exec('ALTER TABLE items DROP COLUMN price_checked_at; ALTER TABLE items DROP COLUMN price_auto; ALTER TABLE lists DROP COLUMN archived_at; ALTER TABLE users DROP COLUMN home_layouts; ALTER TABLE users DROP COLUMN changelog_dismissed; ALTER TABLE users DROP COLUMN changelog_seen; DROP TABLE oidc_settings; DROP TABLE card_photos; DROP TABLE item_reminders; ALTER TABLE items DROP COLUMN reminders_set_at; ALTER TABLE items DROP COLUMN reminders; ALTER TABLE items ADD COLUMN remind_before INTEGER; CREATE TABLE push_reminders (item_id TEXT PRIMARY KEY, sent_key TEXT NOT NULL); ALTER TABLE users DROP COLUMN home_options; DROP TABLE appointment_reminders; DROP TABLE appointment_user_state; DROP TABLE appointment_exceptions; DROP TABLE appointment_members; DROP TABLE appointments; ALTER TABLE users DROP COLUMN agenda_allowed; ALTER TABLE users DROP COLUMN dictation_enabled; ALTER TABLE users DROP COLUMN deadlines_enabled; ALTER TABLE users DROP COLUMN sso_only; ALTER TABLE users DROP COLUMN home_project_id; ALTER TABLE users DROP COLUMN home_projects; ALTER TABLE users DROP COLUMN lists_enabled; ALTER TABLE users DROP COLUMN lists_allowed; ALTER TABLE users DROP COLUMN mcp_allowed; ALTER TABLE users DROP COLUMN projects_create; ALTER TABLE users DROP COLUMN projects_allowed; ALTER TABLE users DROP COLUMN notes_allowed; ALTER TABLE users DROP COLUMN guest; DROP TABLE card_follows; DROP TABLE card_comments; DROP TABLE card_reminders; DROP TABLE card_links; DROP TABLE project_user_state; DROP TABLE card_events; DROP TABLE card_assignees; DROP TABLE card_labels; DROP TABLE cards; DROP TABLE project_labels; DROP TABLE project_columns; DROP TABLE project_members; DROP TABLE projects; ALTER TABLE users DROP COLUMN projects_enabled; DROP TABLE note_labels; DROP TABLE labels; ALTER TABLE users DROP COLUMN notes_enabled; ALTER TABLE users DROP COLUMN home_tiles; ALTER TABLE users DROP COLUMN home_start; ALTER TABLE users DROP COLUMN home_enabled; DROP TRIGGER gift_bought_cleanup; DROP TABLE gift_bought; DROP TABLE inbox; ALTER TABLE users DROP COLUMN inbox_seq; DROP TABLE note_public_shares; DROP TABLE note_members; DROP TABLE note_user_state; DROP TABLE notes; DROP INDEX aisles_store_name; DROP INDEX aisles_store; ALTER TABLE aisles DROP COLUMN store_id; ALTER TABLE users DROP COLUMN locale; ALTER TABLE items DROP COLUMN position; DROP INDEX items_parent; ALTER TABLE items DROP COLUMN parent_id; ALTER TABLE lists DROP COLUMN subtasks_enabled; ALTER TABLE sessions DROP COLUMN method; DROP TABLE account_requests; DROP INDEX users_oidc_sub; ALTER TABLE users DROP COLUMN oidc_sub; ALTER TABLE items DROP COLUMN assign_people; ALTER TABLE items DROP COLUMN assign_mode; ALTER TABLE item_history DROP COLUMN hidden_at; DROP TABLE push_reminders; ALTER TABLE items DROP COLUMN remind_before; ALTER TABLE items DROP COLUMN due_time; ALTER TABLE items DROP COLUMN assigned_to; ALTER TABLE lists DROP COLUMN assign_enabled; ALTER TABLE items DROP COLUMN repeat; DROP TABLE push_subscriptions; DROP TABLE push_settings; DROP TABLE push_list_mutes; DROP TABLE push_digests; DROP TABLE visitor_reservations; DROP TABLE reservations; ALTER TABLE items DROP COLUMN link; ALTER TABLE items DROP COLUMN price_cents; ALTER TABLE lists DROP COLUMN for_name; ALTER TABLE lists DROP COLUMN for_user_id; ALTER TABLE items DROP COLUMN checked_at; ALTER TABLE items DROP COLUMN priority; ALTER TABLE items DROP COLUMN due_date; ALTER TABLE items DROP COLUMN ean; ALTER TABLE lists DROP COLUMN priority_enabled; ALTER TABLE lists DROP COLUMN due_enabled; ALTER TABLE lists DROP COLUMN icon; ALTER TABLE lists DROP COLUMN add_mode; ALTER TABLE lists DROP COLUMN type; DROP TABLE oauth_tokens; DROP TABLE oauth_codes; DROP TABLE oauth_grant_lists; DROP TABLE oauth_grants; DROP TABLE oauth_requests; DROP TABLE oauth_clients; DROP TABLE list_events; DROP TABLE list_reads; ALTER TABLE users DROP COLUMN news_enabled; ALTER TABLE users DROP COLUMN news_checks');
  db.pragma('user_version = 7');
  migrate(db);
  assert.equal(schemaVersion(db), 66); // toutes les migrations, jusqu'à la 19 (listes d'envies)
  assert.deepEqual(keys(db), ['ampoules', 'chips', 'comte', 'lait', 'olives', 'pain']);
  // Un second démarrage ne refait rien
  migrate(db);
  assert.equal(schemaVersion(db), 66); // toutes les migrations, jusqu'à la 19 (listes d'envies)
  db.close();
});
