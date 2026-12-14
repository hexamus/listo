// Rappels (4 décembre 2026, docs/cadrage-rappels.md, sections 4, 5, 7 et 8) :
// migration 58, envoi (deux rappels, même moment, modification après envoi,
// heure déplacée, redémarrage, « Passer cette fois », tâche de chaque jour,
// rendez-vous qui se répète, carte), opérations (refus, ancien champ de la
// file d'attente) et cas où rien ne part.
//
// Les rappels remis se lisent dans la page Notifications (table inbox),
// remplie même sans téléphone inscrit.

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import { startTestApp, setupAdmin, addUser, login, tempDir, databaseAt, createClient } from './helpers.js';
import { fakePushService } from './push-helpers.js';
import { openDatabase, schemaVersion } from '../server/db.js';
import { REMIND_LATE_MS } from '../server/notify.js';

process.env.TZ = 'Europe/Paris';

const uuid = () => crypto.randomUUID();
// Heure locale (Paris) d'un jour d'octobre 2026
const at = (day, time, month = 10) => {
  const [hh, mm] = time.split(':').map(Number);
  return new Date(2026, month - 1, day, hh, mm).getTime();
};

// --- Migration 58 ---

test('migration 58 : chaque valeur convertie (« Toute la journée » 1440 → la veille à 18:00), suivi vide, reminders_set_at posé, colonnes retirées, formes contrôlées par la base', (t) => {
  const file = path.join(tempDir(t), 'old.db');
  const old = databaseAt(file, 57);
  old.prepare("INSERT INTO users (username, display_name, password_hash) VALUES ('anne', 'Anne', 'x')").run();
  old.prepare("INSERT INTO lists (id, name, type, owner_id, due_enabled) VALUES ('l', 'Maison', 'tasks', 1, 1)").run();
  const item = old.prepare("INSERT INTO items (id, list_id, name, created_by, due_date, due_time, remind_before) VALUES (?, 'l', ?, 1, '2026-11-28', ?, ?)");
  item.run('i60', 'A', '18:00', 60);
  item.run('i0', 'B', '18:00', 0);
  item.run('i1440', 'C', '18:00', 1440);
  item.run('aucun', 'D', null, null);
  old.prepare("INSERT INTO push_reminders (item_id, sent_key) VALUES ('i60', '2026-11-28 18:00 60')").run();
  old.prepare("INSERT INTO projects (id, owner_id, name, created_at, updated_at, changed_at) VALUES ('p', 1, 'P', 'x', 'x', 'x')").run();
  old.prepare("INSERT INTO project_columns VALUES ('c', 'p', 'C', 'c', 'gris', 1, 'x', 'x')").run();
  old.prepare("INSERT INTO cards (id, project_id, column_id, position, title, created_by, created_at, updated_at, due_date, due_time, remind_before) VALUES ('k', 'p', 'c', 1, 'T', 1, 'x', 'x', '2026-11-28', '18:00', 30)").run();
  const rdv = old.prepare(`INSERT INTO appointments (id, owner_id, title, date, all_day, start_time, end_time, remind_before, created_at, updated_at, changed_at)
    VALUES (?, 1, 'R', '2026-11-28', ?, ?, NULL, ?, 'x', 'x', 'x')`);
  rdv.run('heure', 0, '14:30', 15);
  rdv.run('journee', 1, null, 1440);
  rdv.run('rien', 0, '09:00', null);
  old.close();

  const before = Date.now();
  const db = openDatabase(file);
  assert.equal(schemaVersion(db), 67);
  assert.deepEqual(db.prepare('SELECT id, reminders FROM items ORDER BY id').all(),
    [{ id: 'aucun', reminders: null }, { id: 'i0', reminders: 'b0' }, { id: 'i1440', reminders: 'b1440' }, { id: 'i60', reminders: 'b60' }]);
  assert.equal(db.prepare("SELECT reminders FROM cards WHERE id = 'k'").pluck().get(), 'b30');
  assert.deepEqual(db.prepare('SELECT id, reminders FROM appointments ORDER BY id').all(),
    [{ id: 'heure', reminders: 'b15' }, { id: 'journee', reminders: 'd1@18:00' }, { id: 'rien', reminders: null }]);
  // Posé partout à l'heure de la migration : aucun moment déjà passé ne repart
  for (const table of ['items', 'cards', 'appointments']) {
    for (const stamp of db.prepare(`SELECT reminders_set_at FROM ${table}`).pluck().all()) assert.ok(Date.parse(stamp) >= before - 1000, `${table} : ${stamp}`);
  }
  for (const table of ['item_reminders', 'card_reminders', 'appointment_reminders']) assert.equal(db.prepare(`SELECT COUNT(*) FROM ${table}`).pluck().get(), 0, table);
  assert.equal(db.prepare("SELECT COUNT(*) FROM sqlite_master WHERE name = 'push_reminders'").pluck().get(), 0);
  for (const table of ['items', 'cards', 'appointments']) {
    assert.ok(!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === 'remind_before'), `${table} : remind_before retirée`);
  }
  // Formes refusées par la base même écrites directement
  for (const bad of ['x60', '6', 'b10080,b10075,b10070x']) {
    assert.throws(() => db.prepare("UPDATE items SET reminders = ? WHERE id = 'i60'").run(bad), /CHECK/, bad);
  }
  assert.throws(() => db.prepare("INSERT INTO item_reminders (item_id, moment, sent_at) VALUES ('i60', '2026-11-28', 'x')").run(), /CHECK/, 'un moment, à la minute');
  db.prepare("INSERT INTO item_reminders (item_id, moment, sent_at) VALUES ('i60', '2026-11-28T17:00', 'x')").run();
  db.prepare("DELETE FROM items WHERE id = 'i60'").run();
  assert.equal(db.prepare('SELECT COUNT(*) FROM item_reminders').pluck().get(), 0, 'effacé avec la tâche');
  assert.deepEqual(db.pragma('foreign_key_check'), []);
});

// --- Un foyer : Gabriel (Admin) et Léa ---

async function household(t) {
  const push = fakePushService();
  const app = await startTestApp(t, { config: { push: true }, pushRequest: push });
  push.clock = app.clock;
  const people = { gabriel: { client: await setupAdmin(app), id: 1 } };
  const id = await addUser(app.db, { username: 'lea', password: 'MotDePasse-lea' });
  app.db.prepare("UPDATE users SET display_name = 'Léa' WHERE id = ?").run(id);
  const client = app.client();
  await login(client, 'lea', 'MotDePasse-lea');
  people.lea = { client, id };
  app.db.prepare('UPDATE users SET projects_enabled = 1').run();
  const ops = async (who, list) => {
    const res = await people[who].client.post('/api/ops', { ops: list.map((op) => ({ id: uuid(), ...op })) });
    assert.equal(res.status, 200, res.text);
    return res.body.results;
  };
  const one = async (who, op) => (await ops(who, [op]))[0];
  const ok = async (who, op) => {
    const res = await one(who, op);
    assert.equal(res.status, 200, JSON.stringify(res));
    return res;
  };
  // Lignes « rappel » de la page Notifications d'une personne, pour une cible
  const reminders = (who, targetId) => app.db.prepare("SELECT COUNT(*) FROM inbox WHERE user_id = ? AND category = 'due' AND target_id = ? AND text_key IN ('reminder', 'card.reminder', 'appointment.reminder')")
    .pluck().get(people[who].id, targetId);
  const both = (targetId) => [reminders('gabriel', targetId), reminders('lea', targetId)];
  const run = async (ms) => {
    app.clock.now = ms;
    await app.ctx.notify.runReminders();
    await app.ctx.push.idle();
  };
  // Liste de tâches partagée avec Léa (« Peut modifier »)
  const maison = uuid();
  await ok('gabriel', { type: 'list.create', listId: maison, name: 'Maison', listType: 'tasks', dueEnabled: true });
  assert.equal((await people.gabriel.client.request('PUT', `/api/lists/${maison}/members`, { userIds: [id], access: { [id]: 'modification' } })).status, 200);
  const task = async (fields) => {
    const itemId = uuid();
    await ok('gabriel', { type: 'item.create', listId: maison, itemId, name: 'Tâche', ...fields });
    return itemId;
  };
  return { app, push, people, ops, one, ok, reminders, both, run, maison, task };
}

test('tâches : deux rappels partent chacun une fois ; même moment = une seule notification ; modification après envoi : rien de renvoyé', async (t) => {
  const h = await household(t);
  h.app.clock.now = at(16, '14:00');
  const a = await h.task({ dueDate: '2026-10-18', dueTime: '18:00', reminders: ['b0', 'b1440'] });
  assert.equal(h.app.db.prepare('SELECT reminders FROM items WHERE id = ?').pluck().get(a), 'b1440,b0', 'du plus tôt au plus tard');
  await h.run(at(17, '17:59'));
  assert.deepEqual(h.both(a), [0, 0], 'pas avant le moment');
  await h.run(at(17, '18:00'));
  assert.deepEqual(h.both(a), [1, 1], 'la veille : aux deux membres');
  await h.run(at(17, '18:01'));
  assert.deepEqual(h.both(a), [1, 1], 'une seule fois');
  // Modification sans changer les rappels, puis rappels changés : le moment
  // déjà remis ne repart pas
  await h.ok('gabriel', { type: 'item.update', itemId: a, note: 'Clé sous le paillasson' });
  await h.ok('gabriel', { type: 'item.update', itemId: a, reminders: ['b1440', 'b30'] });
  await h.run(at(17, '18:10'));
  assert.deepEqual(h.both(a), [1, 1], 'rien de renvoyé');
  await h.run(at(18, '17:30'));
  assert.deepEqual(h.both(a), [2, 2], '30 min avant');

  // Deux règles qui tombent ensemble après un changement d'heure : une seule
  h.app.clock.now = at(18, '09:00');
  const b = await h.task({ dueDate: '2026-10-18', dueTime: '18:00', reminders: ['b120', 'd0@17:00'] });
  await h.ok('gabriel', { type: 'item.update', itemId: b, dueTime: '19:00' });
  assert.equal(h.app.db.prepare('SELECT reminders FROM items WHERE id = ?').pluck().get(b), 'b120,d0@17:00', 'la fiche garde les deux');
  await h.run(at(18, '17:00'));
  assert.deepEqual(h.both(b), [1, 1], 'même moment : une notification');
  await h.run(at(18, '17:05'));
  assert.deepEqual(h.both(b), [1, 1]);
});

test('tâches : heure déplacée, moment déjà passé à la modification, redémarrage dans les 30 minutes, « Passer cette fois », tâche de chaque jour « 2 jours avant »', async (t) => {
  const h = await household(t);
  h.app.clock.now = at(16, '14:00');
  // Moment déjà passé au moment de la modification : rien ; nouveau moment à venir : une fois
  const c = await h.task({ dueDate: '2026-10-17', dueTime: '20:00', reminders: ['b60'] });
  h.app.clock.now = at(17, '19:10');
  await h.ok('gabriel', { type: 'item.update', itemId: c, dueTime: '20:05' });
  await h.run(at(17, '19:11'));
  assert.deepEqual(h.both(c), [0, 0], '19:05 était déjà passé à la modification');
  await h.ok('gabriel', { type: 'item.update', itemId: c, dueTime: '21:00' });
  await h.run(at(17, '20:00'));
  assert.deepEqual(h.both(c), [1, 1], 'nouvelle heure : le nouveau moment part');
  await h.run(at(17, '20:01'));
  assert.deepEqual(h.both(c), [1, 1]);

  // Serveur arrêté : rattrapé dans les 30 minutes, abandonné après
  const d = await h.task({ dueDate: '2026-10-19', dueTime: '09:00', reminders: ['b0'] });
  const e = await h.task({ dueDate: '2026-10-19', dueTime: '10:00', reminders: ['b0'] });
  await h.run(at(19, '09:00') + REMIND_LATE_MS - 60000);
  assert.deepEqual(h.both(d), [1, 1], 'rattrapé');
  await h.run(at(19, '10:00') + REMIND_LATE_MS + 60000);
  assert.deepEqual(h.both(e), [0, 0], 'trop tard : abandonné');

  // « Passer cette fois » : l'échéance passe à la fois suivante, les
  // rappels de la fois passée ne partent plus
  h.app.clock.now = at(19, '12:00');
  const f = await h.task({ dueDate: '2026-10-21', dueTime: '18:00', repeat: 'week:3', reminders: ['b1440'] });
  h.app.clock.now = at(20, '10:00');
  await h.ok('gabriel', { type: 'item.update', itemId: f, dueDate: '2026-10-28' });
  await h.run(at(20, '18:00'));
  assert.deepEqual(h.both(f), [0, 0], 'fois passée : plus rien');
  await h.run(at(27, '18:00'));
  assert.deepEqual(h.both(f), [1, 1], 'la fois suivante : normalement');

  // Tâche de chaque jour, « 2 jours avant » : la fois n'est jamais
  // l'échéance en cours deux jours avant, donc rien ne part jamais
  h.app.clock.now = at(21, '08:00');
  const g = await h.task({ dueDate: '2026-10-21', dueTime: '09:00', repeat: 'day', reminders: ['d2@09:00'] });
  await h.run(at(21, '08:30'));
  h.app.clock.now = at(21, '10:00');
  await h.ok('gabriel', { type: 'item.check', itemId: g, checked: true });
  assert.equal(h.app.db.prepare('SELECT due_date FROM items WHERE id = ?').pluck().get(g), '2026-10-22');
  for (const ms of [at(21, '10:01'), at(22, '08:00'), at(22, '09:00')]) await h.run(ms);
  assert.deepEqual(h.both(g), [0, 0]);
});

test('tâches : rien pour une tâche cochée, une liste à l\'échéance désactivée, une liste dont on a coupé les notifications, la catégorie « Échéances » coupée', async (t) => {
  const h = await household(t);
  h.app.clock.now = at(16, '14:00');
  const checked = await h.task({ dueDate: '2026-10-17', dueTime: '18:00', reminders: ['b0'] });
  await h.ok('lea', { type: 'item.check', itemId: checked, checked: true });
  const muted = await h.task({ dueDate: '2026-10-17', dueTime: '18:00', reminders: ['d0@09:00'] });
  assert.equal((await h.people.lea.client.request('PUT', `/api/push/mutes/${h.maison}`, { muted: true })).status, 200);
  assert.equal((await h.people.gabriel.client.request('PUT', '/api/push/settings', { due: false })).status, 200);
  await h.run(at(17, '09:00'));
  await h.run(at(17, '18:00'));
  assert.deepEqual(h.both(checked), [0, 0], 'cochée');
  assert.deepEqual(h.both(muted), [0, 0], 'Léa : liste silencée ; Gabriel : catégorie coupée');
  // Échéance désactivée dans la liste : rien, rien d'effacé
  assert.equal((await h.people.lea.client.request('PUT', `/api/push/mutes/${h.maison}`, { muted: false })).status, 200);
  const off = await h.task({ dueDate: '2026-10-18', dueTime: '18:00', reminders: ['b0'] });
  await h.ok('gabriel', { type: 'list.update', listId: h.maison, dueEnabled: false });
  await h.run(at(18, '18:00'));
  assert.deepEqual(h.both(off), [0, 0]);
  assert.equal(h.app.db.prepare('SELECT reminders FROM items WHERE id = ?').pluck().get(off), 'b0');
});

test('opérations : refus 400 sans rien écrire ; ancien champ remindBefore d\'une file d\'attente accepté ; lien public sans rappels', async (t) => {
  const h = await household(t);
  const plain = await h.task({ dueDate: '2026-12-10', dueTime: '18:00' });
  for (const [fields, code] of [
    [{ reminders: ['b0', 'b15', 'b30'] }, 'ops.rappelInvalide'],
    [{ reminders: ['b7'] }, 'ops.rappelInvalide'],
    [{ reminders: ['d8@09:00'] }, 'ops.rappelInvalide'],
    [{ reminders: 'b60' }, 'ops.rappelInvalide'],
    [{ reminders: ['b60', 'b60'] }, 'ops.rappelsIdentiques'],
    [{ reminders: ['b1440', 'd1@18:00'] }, 'ops.rappelsIdentiques'],
    [{ dueTime: null, reminders: ['b60'] }, 'ops.rappelSansHeure'],
    [{ remindBefore: 45.5 }, 'ops.rappelInvalide'],
  ]) {
    const res = await h.one('gabriel', { type: 'item.update', itemId: plain, ...fields });
    assert.deepEqual([res.status, res.code], [400, code], JSON.stringify(fields));
  }
  assert.equal(h.app.db.prepare('SELECT reminders FROM items WHERE id = ?').pluck().get(plain), null, 'rien d\'écrit');
  // File d'attente d'une ancienne version : remindBefore, un seul rappel
  await h.ok('lea', { type: 'item.update', itemId: plain, remindBefore: 30 });
  assert.equal(h.app.db.prepare('SELECT reminders FROM items WHERE id = ?').pluck().get(plain), 'b30');
  const synced = (await h.people.lea.client.get('/api/sync')).body.items.find((i) => i.id === plain);
  assert.deepEqual(synced.reminders, ['b30']);
  // Lien public : jamais les rappels (ni le champ, ni sa valeur)
  await h.ok('gabriel', { type: 'item.update', itemId: plain, reminders: ['d1@18:00', 'b30'] });
  const share = await h.people.gabriel.client.request('PUT', `/api/lists/${h.maison}/share`, {});
  const token = share.body.share.url.split('/p/')[1];
  const page = (await createClient(h.app.base, { ip: '203.0.113.9' }).get(`/api/public/${token}`)).body;
  assert.equal(page.groups.flatMap((g) => g.items).find((i) => i.id === plain || i.name === 'Tâche').dueTime, '18:00');
  assert.doesNotMatch(JSON.stringify(page), /remind|rappel|b30|d1@/i);
});

test('cartes : deux rappels chacun une fois, à tous les membres sans personne attribuée ; rien pour une carte faite ni avec l\'option « Échéances » désactivée', async (t) => {
  const h = await household(t);
  h.app.clock.now = at(16, '14:00');
  const projectId = uuid();
  await h.ok('gabriel', { type: 'project.create', projectId, name: 'Maison' });
  assert.equal((await h.people.gabriel.client.request('PUT', `/api/projects/${projectId}/members`, { userIds: [h.people.lea.id], access: { [h.people.lea.id]: 'modification' } })).status, 200);
  const columnId = h.app.db.prepare('SELECT id FROM project_columns WHERE project_id = ? ORDER BY position').pluck().get(projectId);
  const card = async (due) => {
    const cardId = uuid();
    await h.ok('gabriel', { type: 'card.create', projectId, cardId, columnId, title: 'Carte' });
    await h.ok('gabriel', { type: 'card.update', cardId, due });
    return cardId;
  };
  const two = await card({ date: '2026-10-18', time: '18:00', reminders: ['b0', 'b1440'] });
  const dayOnly = await card({ date: '2026-10-18', reminders: ['d0@08:00'] });
  const done = await card({ date: '2026-10-18', time: '18:00', reminders: ['b1440'] });
  await h.ok('lea', { type: 'card.done', cardId: done, done: true });
  await h.run(at(17, '18:00'));
  assert.deepEqual(h.both(two), [1, 1]);
  assert.deepEqual(h.both(done), [0, 0], 'faite : rien');
  await h.run(at(18, '08:00'));
  assert.deepEqual(h.both(dayOnly), [1, 1], 'date seulement : « le jour même à 8:00 »');
  await h.run(at(18, '18:00'));
  assert.deepEqual(h.both(two), [2, 2]);
  await h.run(at(18, '18:01'));
  assert.deepEqual(h.both(two), [2, 2], 'une fois chacun');
  // Option « Échéances » du projet désactivée : rien, rien d'effacé
  const later = await card({ date: '2026-10-20', time: '18:00', reminders: ['b0'] });
  await h.ok('gabriel', { type: 'project.update', projectId, deadlinesEnabled: false });
  await h.run(at(20, '18:00'));
  assert.deepEqual(h.both(later), [0, 0]);
  assert.equal(h.app.db.prepare('SELECT reminders FROM cards WHERE id = ?').pluck().get(later), 'b0');
});

test('rendez-vous : chaque fois, chaque personne, une fois déplacée (règles de la série sur sa nouvelle date) ; sourdine : rien', async (t) => {
  const h = await household(t);
  h.app.clock.now = at(16, '14:00');
  const judo = uuid();
  await h.ok('gabriel', { type: 'appointment.create', appointmentId: judo, fields: { title: 'Judo', date: '2026-10-19', allDay: false, start: '18:30', end: '19:30', repeat: 'week', reminders: ['b30', 'd1@18:00'] } });
  assert.equal(h.app.db.prepare('SELECT reminders FROM appointments WHERE id = ?').pluck().get(judo), 'd1@18:00,b30');
  assert.equal((await h.people.gabriel.client.request('PUT', `/api/appointments/${judo}/members`, { userIds: [h.people.lea.id], access: { [h.people.lea.id]: 'modification' } })).status, 200);
  await h.run(at(18, '18:00'));
  assert.deepEqual(h.both(judo), [1, 1], 'la veille à 18:00');
  await h.run(at(19, '18:00'));
  assert.deepEqual(h.both(judo), [2, 2], '30 min avant');
  await h.run(at(19, '18:05'));
  assert.deepEqual(h.both(judo), [2, 2], 'une fois');
  // La fois du 26 déplacée au 27 : la veille du 27, et 30 min avant 18:30 le 27
  await h.ok('gabriel', { type: 'appointment.update', appointmentId: judo, scope: 'this', occurrence: '2026-10-26', fields: { date: '2026-10-27' } });
  await h.run(at(25, '18:00'));
  assert.deepEqual(h.both(judo), [2, 2], 'plus rien la veille du 26');
  await h.run(at(26, '18:00'));
  assert.deepEqual(h.both(judo), [3, 3], 'la veille du 27');
  // Léa coupe les notifications de ce rendez-vous
  await h.ok('lea', { type: 'appointment.state', appointmentId: judo, mutedPush: true });
  await h.run(at(27, '18:00'));
  assert.deepEqual(h.both(judo), [4, 3]);
  // « Ce rendez-vous seulement » ne change pas les rappels
  const res = await h.one('gabriel', { type: 'appointment.update', appointmentId: judo, scope: 'this', occurrence: '2026-11-02', fields: { reminders: [] } });
  assert.equal(res.status, 400);
});

test('appareil : le deuxième rappel remplace le premier (même tag par tâche, carte ou fois d\'un rendez-vous, décision 10.9)', async () => {
  const fs = await import('node:fs');
  const notify = fs.readFileSync(new URL('../server/notify.js', import.meta.url), 'utf8');
  assert.match(notify, /tag: `rappel-\$\{task\.id\}`/);
  assert.match(notify, /tag: `rappel-carte-\$\{card\.id\}`/);
  assert.match(notify, /tag: `rappel-rdv-\$\{id\}-\$\{occurrence\.original\}`/);
});
