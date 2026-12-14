// Rendez-vous de l'Agenda, serveur (server/appointments.js,
// server/routes/appointments.js, migration 55 ; docs/cadrage-agenda.md,
// étape 2) : droits de chaque opération et de chaque route pour le
// propriétaire, « Peut modifier », « Lecture seule », un non-membre,
// l'Admin non membre et un invité ; portées « ce rendez-vous seulement »,
// « celui-ci et les suivants », « tous » ; corbeille et effacement ;
// quitter ; réglages à soi ; synchronisation champ par champ ; file
// d'attente rejouée sans doublon ; Agenda désactivé ou non autorisé ;
// journal de sécurité sans contenu.
//
// Foyer : Léa (propriétaire), Marc (« Peut modifier »), Zoé (« Lecture
// seule »), Paul (n'a rien), Gabriel (Admin, n'a rien non plus), Max
// (invité, case « Agenda » cochée).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import Database from 'better-sqlite3';
import { startTestApp, setupAdmin, addUser, login, tempDir, databaseAt } from './helpers.js';
import { openDatabase, schemaVersion, migrate, MIGRATIONS } from '../server/db.js';
import { appointmentAccess } from '../server/appointments.js';

const uuid = () => crypto.randomUUID();
const DAY = 24 * 60 * 60 * 1000;
const FIELDS = { title: 'Judo de Hugo', date: '2026-10-19', allDay: false, start: '18:30', end: '19:30', place: 'Gymnase Jean-Moulin', note: 'Kimono', repeat: 'week', reminders: ['b60'] };

async function household(t) {
  const app = await startTestApp(t);
  const gabriel = await setupAdmin(app);
  const people = { gabriel: { client: gabriel, id: 1 } };
  for (const [key, name] of [['lea', 'Léa'], ['marc', 'Marc'], ['zoe', 'Zoé'], ['paul', 'Paul']]) {
    const id = await addUser(app.db, { username: key, password: `MotDePasse-${key}`, displayName: name });
    const client = app.client();
    await login(client, key, `MotDePasse-${key}`);
    people[key] = { client, id };
  }
  // Max : un invité, case « Agenda » cochée par l'Admin (allumée aussitôt)
  const created = await gabriel.post('/api/admin/users', { username: 'max', displayName: 'Max', role: 'guest', password: 'MotDePasse-max', allowed: { agenda: true } });
  assert.equal(created.status, 201, created.text);
  app.db.prepare('UPDATE users SET must_change_password = 0 WHERE id = ?').run(created.body.user.id);
  const max = app.client();
  await login(max, 'max', 'MotDePasse-max');
  people.max = { client: max, id: created.body.user.id };
  const ops = async (who, list) => (await people[who].client.post('/api/ops', { ops: list.map((op) => ({ id: uuid(), ...op })) })).body.results;
  const one = async (who, op) => (await ops(who, [op]))[0];
  const sync = async (who, since) => (await people[who].client.get(since ? `/api/sync?since=${encodeURIComponent(since)}` : '/api/sync')).body;
  const share = (id, access, who = 'lea') => people[who].client.request('PUT', `/api/appointments/${id}/members`, {
    userIds: Object.keys(access).map((k) => people[k].id),
    access: Object.fromEntries(Object.entries(access).map(([k, v]) => [people[k].id, v])),
  });
  const row = (id) => app.db.prepare('SELECT * FROM appointments WHERE id = ?').get(id);
  return { app, people, ops, one, sync, share, row };
}

// Un rendez-vous de Léa qui se répète, partagé avec Marc (modifier) et Zoé (lecture)
async function shared(t, fields = FIELDS) {
  const h = await household(t);
  const id = uuid();
  assert.equal((await h.one('lea', { type: 'appointment.create', appointmentId: id, fields })).status, 200);
  const res = await h.share(id, { marc: 'modification', zoe: 'lecture' });
  assert.equal(res.status, 200, res.text);
  return { ...h, id };
}

const OUTSIDERS = ['paul', 'gabriel', 'max'];

// --- Migration 55 ---

test('migration 55 : tables des rendez-vous, contraintes, case « Agenda » à 0 pour un invité existant, page Notifications ; base existante migrée sans rien perdre', (t) => {
  assert.equal(MIGRATIONS.length, 67);
  const fresh = openDatabase(':memory:');
  assert.equal(schemaVersion(fresh), 67);
  fresh.prepare("INSERT INTO users (id, username, display_name, password_hash) VALUES (1, 'a', 'A', 'x')").run();
  const insert = fresh.prepare(`INSERT INTO appointments (id, owner_id, title, date, all_day, start_time, end_time, repeat, repeat_until, repeat_count, reminders, created_at, updated_at, changed_at)
    VALUES (?, 1, ?, '2026-11-23', ?, ?, ?, ?, ?, ?, ?, 'x', 'x', 'x')`);
  insert.run('ok', 'Dentiste', 0, '14:30', '15:00', 'week', null, 4, 'b15');
  for (const [id, title, allDay, start, end, repeat, until, count, remind] of [
    ['a', '', 0, '14:30', null, null, null, null, null],
    ['b', 'x', 1, '14:30', null, null, null, null, null],
    ['c', 'x', 0, null, null, null, null, null, null],
    ['d', 'x', 0, '14:30', null, 'hour', null, null, null],
    ['e', 'x', 0, '14:30', null, null, '2026-12-01', null, null],
    ['f', 'x', 0, '14:30', null, 'week', '2026-12-01', 3, null],
    ['g', 'x', 0, '14:30', null, 'week', null, 1, null],
    ['h', 'x', 0, '14:30', null, null, null, null, 'x30'],
  ]) assert.throws(() => insert.run(id, title, allDay, start, end, repeat, until, count, remind), /CHECK/, id);
  assert.throws(() => fresh.prepare("INSERT INTO appointment_members (appointment_id, user_id, access, added_at) VALUES ('ok', 1, 'admin', 'x')").run(), /CHECK/);
  fresh.prepare("INSERT INTO inbox (user_id, num, category, text_key, target_type, target_id, created_at, updated_at) VALUES (1, 1, 'changes', 'appointment.changes', 'appointment', 'ok', 'x', 'x')").run();
  // Cascade : effacé avec ses personnes, exceptions, réglages, rappels
  fresh.prepare("INSERT INTO appointment_exceptions (appointment_id, date, deleted, updated_at) VALUES ('ok', '2026-11-30', 1, 'x')").run();
  fresh.prepare("INSERT INTO appointment_user_state (appointment_id, user_id) VALUES ('ok', 1)").run();
  fresh.prepare("INSERT INTO appointment_reminders (appointment_id, user_id, occurrence, moment, sent_at) VALUES ('ok', 1, '2026-11-23', '2026-11-23T14:15', 'x')").run();
  fresh.prepare("DELETE FROM appointments WHERE id = 'ok'").run();
  for (const table of ['appointment_exceptions', 'appointment_user_state', 'appointment_reminders']) assert.equal(fresh.prepare(`SELECT COUNT(*) FROM ${table}`).pluck().get(), 0, table);

  // Base d'avant (version 54) : un invité, un Utilisateur, une ligne de la page Notifications
  const file = path.join(tempDir(t), 'listo.db');
  const old = databaseAt(file, 54);
  old.prepare("INSERT INTO users (id, username, display_name, password_hash, role, guest) VALUES (1, 'a', 'A', 'x', 'user', 0), (2, 'b', 'B', 'y', 'user', 1)").run();
  old.prepare("INSERT INTO inbox (user_id, num, category, text_key, params, target_type, target_id, created_at, updated_at) VALUES (1, 7, 'sharing', 'note.shared', '{}', 'note', 'n1', 'c', 'u')").run();
  const users = old.prepare('SELECT * FROM users ORDER BY id').all();
  const inbox = old.prepare('SELECT * FROM inbox').all();
  old.close();
  const db = new Database(file);
  db.pragma('foreign_keys = ON');
  migrate(db);
  t.after(() => db.close());
  assert.equal(schemaVersion(db), 67);
  assert.deepEqual(db.prepare('SELECT * FROM users ORDER BY id').all().map(({ agenda_allowed, home_options, changelog_seen, changelog_dismissed, home_layouts, ...rest }) => rest), users);
  assert.deepEqual(db.prepare('SELECT agenda_allowed FROM users ORDER BY id').pluck().all(), [1, 0], 'invité existant : pas autorisé');
  assert.deepEqual(db.prepare('SELECT * FROM inbox').all(), inbox, 'lignes de la page Notifications gardées, numéros compris');
  assert.throws(() => db.prepare('UPDATE users SET agenda_allowed = 2').run(), /CHECK/);
});

// --- Droits ---

test('appointmentAccess : propriétaire (corbeille comprise), membres, personne ; un invité ne voit que les siens, et les siens ne sont vus que de lui', () => {
  const row = { owner_id: 1, deleted_at: null, member_access: null };
  const owner = { id: 1, role: 'user', guest: 0 };
  const user = { id: 2, role: 'user', guest: 0 };
  assert.equal(appointmentAccess({ id: 1, role: 'user', guest: 0 }, { ...row, deleted_at: 'x' }, owner), 'owner');
  assert.equal(appointmentAccess(user, { ...row, member_access: 'modification' }, owner), 'edit');
  assert.equal(appointmentAccess(user, { ...row, member_access: 'lecture' }, owner), 'read');
  assert.equal(appointmentAccess(user, { ...row, member_access: 'lecture', deleted_at: 'x' }, owner), null, 'corbeille : le propriétaire seulement');
  assert.equal(appointmentAccess(user, row, owner), null);
  assert.equal(appointmentAccess({ id: 1, role: 'admin', guest: 0 }, { ...row, owner_id: 9 }, owner), null, 'Admin non membre : rien');
  assert.equal(appointmentAccess({ id: 2, role: 'user', guest: 1 }, { ...row, member_access: 'modification' }, owner), null, 'un invité membre : rien');
  assert.equal(appointmentAccess({ id: 1, role: 'user', guest: 1 }, row, { id: 1, role: 'user', guest: 1 }), 'owner', 'un invité : les siens');
  // Propriétaire devenu invité : ses anciens membres n'ont plus rien (la
  // ligne de partage est gardée) ; propriétaire inconnu : rien non plus
  const guestOwner = { id: 1, role: 'user', guest: 1 };
  assert.equal(appointmentAccess(user, { ...row, member_access: 'modification' }, guestOwner), null, 'membre d\'un invité : rien');
  assert.equal(appointmentAccess({ id: 3, role: 'admin', guest: 0 }, { ...row, member_access: 'lecture' }, guestOwner), null);
  assert.equal(appointmentAccess(user, { ...row, member_access: 'lecture' }), null, 'sans la ligne du propriétaire : rien');
  assert.equal(appointmentAccess(user, { ...row, member_access: 'lecture' }, { id: 1, role: 'admin', guest: 0 }), 'read');
});

test('opérations : modifier (propriétaire, « Peut modifier »), supprimer (propriétaire) ; « Lecture seule » 403 ; non-membre, Admin et invité 404 comme un rendez-vous inconnu', async (t) => {
  const h = await shared(t);
  const unknown = uuid();
  const edit = (who, id = h.id, extra = {}) => h.one(who, { type: 'appointment.update', appointmentId: id, scope: 'all', fields: { place: `Par ${who}` }, ...extra });
  assert.equal((await edit('lea')).status, 200);
  assert.equal((await edit('marc')).status, 200);
  assert.equal(h.row(h.id).place, 'Par marc');
  assert.deepEqual(await edit('zoe').then((r) => [r.status, r.code]), [403, 'ops.rdvLectureSeule']);
  for (const who of OUTSIDERS) {
    const res = await edit(who);
    const ghost = await edit(who, unknown);
    assert.deepEqual([res.status, res.code], [404, 'ops.rdvIntrouvable'], who);
    assert.deepEqual([res.status, res.code, res.error], [ghost.status, ghost.code, ghost.error], `${who} : la réponse d'un rendez-vous inconnu`);
  }
  for (const [who, code] of [['zoe', 'ops.rdvLectureSeule'], ['marc', 'ops.rdvProprietaireSeulement']]) {
    const res = await h.one(who, { type: 'appointment.delete', appointmentId: h.id, scope: 'all' });
    assert.deepEqual([res.status, res.code], [403, code], who);
  }
  for (const who of OUTSIDERS) assert.equal((await h.one(who, { type: 'appointment.delete', appointmentId: h.id })).status, 404, who);
  for (const who of OUTSIDERS) assert.equal((await h.one(who, { type: 'appointment.state', appointmentId: h.id, mutedPush: true })).status, 404, who);
  for (const who of OUTSIDERS) assert.equal((await h.one(who, { type: 'appointment.leave', appointmentId: h.id })).status, 404, who);
  assert.equal(h.row(h.id).deleted_at, null, 'rien n\'a été supprimé');
  // Créer un rendez-vous déjà existant (identifiant d'un autre) : refusé
  assert.equal((await h.one('paul', { type: 'appointment.create', appointmentId: h.id, fields: FIELDS })).status, 409);
  // Un invité (Agenda coché) a les siens
  const own = uuid();
  assert.equal((await h.one('max', { type: 'appointment.create', appointmentId: own, fields: { ...FIELDS, repeat: null } })).status, 200);
  assert.equal((await edit('max', own)).status, 200);
});

test('partage (route) : propriétaire seulement ; jamais avec un invité ; un compte qu\'on ne voit pas = compte inconnu ; un invité ne partage jamais', async (t) => {
  const h = await shared(t);
  const put = (who, userIds, id = h.id) => h.people[who].client.request('PUT', `/api/appointments/${id}/members`, { userIds, access: {} });
  assert.equal((await put('marc', [h.people.paul.id])).status, 403);
  assert.equal((await put('zoe', [h.people.paul.id])).status, 403);
  for (const who of ['paul', 'gabriel']) assert.equal((await put(who, [h.people.paul.id])).status, 404, who);
  // Famille → invité : exactement la réponse d'un compte qui n'existe pas
  const guest = await put('lea', [h.people.marc.id, h.people.zoe.id, h.people.max.id]);
  const ghost = await put('lea', [h.people.marc.id, h.people.zoe.id, 999]);
  assert.deepEqual([guest.status, guest.body], [ghost.status, ghost.body]);
  // L'Admin le voit dans son annuaire : refus nommé
  const gid = uuid();
  await h.one('gabriel', { type: 'appointment.create', appointmentId: gid, fields: FIELDS });
  const named = await put('gabriel', [h.people.max.id], gid);
  assert.equal(named.status, 400);
  assert.match(named.body.error, /Max/);
  // Un invité ne partage jamais ce qu'il possède
  const own = uuid();
  await h.one('max', { type: 'appointment.create', appointmentId: own, fields: FIELDS });
  assert.equal((await put('max', [], own)).status, 403);
  // Droits changés, personne retirée : ses réglages à elle partent
  await h.one('zoe', { type: 'appointment.state', appointmentId: h.id, mutedNews: true });
  assert.equal((await h.share(h.id, { marc: 'lecture' })).status, 200);
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM appointment_user_state WHERE appointment_id = ? AND user_id = ?').pluck().get(h.id, h.people.zoe.id), 0);
  assert.equal((await h.one('marc', { type: 'appointment.update', appointmentId: h.id, fields: { title: 'x' } })).code, 'ops.rdvLectureSeule');
  assert.equal((await h.one('zoe', { type: 'appointment.update', appointmentId: h.id, fields: { title: 'x' } })).status, 404);
  // Journal : qui, quoi, jamais le titre
  const journal = h.app.logs.join('\n');
  assert.match(journal, /appointment_shared user="lea" appointment="[0-9a-f-]+" member="marc" change="added" access="edit"/);
  assert.match(journal, /appointment_shared user="lea" appointment="[0-9a-f-]+" member="zoe" change="removed"/);
  assert.match(journal, /appointment_shared user="lea" appointment="[0-9a-f-]+" member="marc" change="access" access="read"/);
  assert.doesNotMatch(journal, /Judo|Gymnase|Kimono/);
});

test('portées : « Ce rendez-vous seulement » (exception), « Celui-ci et les suivants » (série coupée, nouvelle série avec les mêmes personnes), « Tous » ; supprimer une fois, les suivantes', async (t) => {
  const h = await shared(t, { ...FIELDS, repeatCount: 10 });
  // Une fois qui n'existe pas
  const bad = await h.one('marc', { type: 'appointment.update', appointmentId: h.id, scope: 'this', occurrence: '2026-10-20', fields: { title: 'x' } });
  assert.deepEqual([bad.status, bad.code], [404, 'ops.rdvFoisIntrouvable']);
  // Ce rendez-vous seulement : déplacé et à une autre heure
  assert.equal((await h.one('marc', { type: 'appointment.update', appointmentId: h.id, scope: 'this', occurrence: '2026-10-26', fields: { date: '2026-10-28', start: '10:00', end: '11:00' } })).status, 200);
  let mine = (await h.sync('lea')).appointments.find((a) => a.id === h.id);
  assert.deepEqual(mine.exceptions, [{ date: '2026-10-26', deleted: false, newDate: '2026-10-28', start: '10:00', end: '11:00' }]);
  assert.equal(mine.start, '18:30', 'la série ne change pas');
  // Supprimer une fois (propriétaire) : une exception, pas la corbeille
  assert.equal((await h.one('lea', { type: 'appointment.delete', appointmentId: h.id, scope: 'this', occurrence: '2026-11-02' })).status, 200);
  // Celui-ci et les suivants, depuis le 16 novembre (5e fois) : la série
  // s'arrête la veille, une nouvelle série reprend les 6 fois restantes
  const next = uuid();
  const split = await h.one('marc', { type: 'appointment.update', appointmentId: h.id, scope: 'following', occurrence: '2026-11-16', newAppointmentId: next, fields: { place: 'Dojo' } });
  assert.equal(split.status, 200, JSON.stringify(split));
  assert.equal(split.newAppointmentId, next);
  const list = (await h.sync('zoe')).appointments;
  const old = list.find((a) => a.id === h.id);
  const fresh = list.find((a) => a.id === next);
  assert.deepEqual([old.repeatUntil, old.repeatCount, old.place], ['2026-11-15', null, 'Gymnase Jean-Moulin']);
  assert.deepEqual([fresh.date, fresh.repeatCount, fresh.place, fresh.ownerId, fresh.access], ['2026-11-16', 6, 'Dojo', h.people.lea.id, 'read']);
  assert.deepEqual(fresh.members.map((m) => [m.displayName, m.access]), [['Léa', 'modification'], ['Marc', 'modification'], ['Zoé', 'lecture']]);
  assert.equal(old.exceptions.length, 2, 'les exceptions d\'avant restent');
  // « Celui-ci et les suivants » depuis la première fois : tous
  assert.equal((await h.one('lea', { type: 'appointment.update', appointmentId: next, scope: 'following', occurrence: '2026-11-16', newAppointmentId: uuid(), fields: { title: 'Judo (dojo)' } })).status, 200);
  assert.equal(h.row(next).title, 'Judo (dojo)');
  // Tous : la date de la première fois change ; les exceptions dont la date
  // n'est plus une fois de la série partent
  assert.equal((await h.one('lea', { type: 'appointment.update', appointmentId: h.id, scope: 'all', fields: { date: '2026-10-20' } })).status, 200);
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM appointment_exceptions WHERE appointment_id = ?').pluck().get(h.id), 0);
  // Supprimer celui-ci et les suivants (propriétaire)
  assert.equal((await h.one('lea', { type: 'appointment.delete', appointmentId: next, scope: 'following', occurrence: '2026-11-30' })).status, 200);
  assert.equal(h.row(next).repeat_until, '2026-11-29');
  assert.equal(h.row(next).deleted_at, null);
  // Une portée inconnue : refusée
  assert.equal((await h.one('lea', { type: 'appointment.update', appointmentId: h.id, scope: 'some', occurrence: '2026-10-20', fields: { title: 'x' } })).code, 'ops.rdvPorteeInvalide');
  // « Ce rendez-vous seulement » ne change pas la répétition (champ écarté)
  assert.equal((await h.one('lea', { type: 'appointment.update', appointmentId: h.id, scope: 'this', occurrence: '2026-10-27', fields: { repeat: null } })).code, 'ops.rienAModifier');
});

test('corbeille : supprimé, il disparaît pour ses membres ; restauré, il revient pour eux ; effacé pour de bon ; 30 jours ; journal', async (t) => {
  const h = await shared(t);
  assert.equal((await h.one('lea', { type: 'appointment.delete', appointmentId: h.id, scope: 'all' })).status, 200);
  assert.ok(!(await h.sync('marc')).appointmentIds.includes(h.id), 'disparu pour Marc');
  const owner = (await h.sync('lea')).appointments.find((a) => a.id === h.id);
  assert.ok(owner.deletedAt, 'dans la corbeille de Léa');
  assert.equal((await h.one('marc', { type: 'appointment.restore', appointmentId: h.id })).status, 404);
  assert.equal((await h.one('lea', { type: 'appointment.update', appointmentId: h.id, fields: { title: 'x' } })).status, 404, 'une suppression l\'emporte sur une modification');
  assert.equal((await h.one('lea', { type: 'appointment.restore', appointmentId: h.id })).status, 200);
  assert.ok((await h.sync('marc')).appointmentIds.includes(h.id), 'revenu pour Marc, avec son droit');
  // Effacer : seulement le sien, seulement dans la corbeille
  await h.one('lea', { type: 'appointment.delete', appointmentId: h.id });
  assert.deepEqual((await h.one('marc', { type: 'appointment.purge', appointmentIds: [h.id] })).purged, 0);
  assert.deepEqual((await h.one('lea', { type: 'appointment.purge', appointmentIds: [h.id] })).purged, 1);
  assert.equal(h.row(h.id), undefined);
  // Ménage : 30 jours dans la corbeille, puis effacé ; trop tard pour restaurer
  const late = uuid();
  await h.one('lea', { type: 'appointment.create', appointmentId: late, fields: FIELDS });
  await h.one('lea', { type: 'appointment.delete', appointmentId: late });
  h.app.db.prepare('UPDATE appointments SET deleted_at = ? WHERE id = ?').run(new Date(h.app.clock.now - 31 * DAY).toISOString(), late);
  assert.equal((await h.one('lea', { type: 'appointment.restore', appointmentId: late })).status, 404);
  assert.deepEqual(h.app.ctx.appointments.purgeDeleted(), { appointments: 1 });
  const journal = h.app.logs.join('\n');
  for (const event of ['appointment_deleted', 'appointment_restored', 'appointment_purged']) assert.match(journal, new RegExp(`${event} user="lea" appointment="`), event);
  assert.doesNotMatch(journal, /Judo|Gymnase|Kimono/);
});

test('quitter (membres seulement) ; réglages à soi (deux sourdines, vu) jamais envoyés aux autres', async (t) => {
  const h = await shared(t);
  assert.equal((await h.one('lea', { type: 'appointment.leave', appointmentId: h.id })).code, 'ops.rdvProprietaireNePeutPasQuitter');
  assert.equal((await h.one('zoe', { type: 'appointment.state', appointmentId: h.id, mutedNews: true, mutedPush: true })).status, 200);
  assert.deepEqual((await h.sync('zoe')).appointmentMine[h.id], { mutedNews: true, mutedPush: true, unread: false });
  assert.deepEqual((await h.sync('lea')).appointmentMine[h.id], { mutedNews: false, mutedPush: false, unread: false }, 'jamais ceux de Zoé');
  assert.ok(!JSON.stringify(await h.sync('lea')).includes('mutedNews":true'));
  assert.equal((await h.one('zoe', { type: 'appointment.state', appointmentId: h.id, mutedNews: 'oui' })).code, 'ops.rdvReglageInvalide');
  assert.equal((await h.one('zoe', { type: 'appointment.leave', appointmentId: h.id })).status, 200);
  assert.ok(!(await h.sync('zoe')).appointmentIds.includes(h.id));
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM appointment_user_state WHERE user_id = ?').pluck().get(h.people.zoe.id), 0, 'ses réglages partent avec');
  assert.match(h.app.logs.join('\n'), /appointment_left user="zoe" appointment="/);
});

test('synchronisation : champs un par un, droit de chacun, nouveautés (point bleu) ; « depuis » ; Agenda désactivé : rien, tout refusé ; un invité sans la case : rien', async (t) => {
  const h = await shared(t);
  const first = await h.sync('marc');
  const a = first.appointments.find((x) => x.id === h.id);
  assert.deepEqual(Object.keys(a).sort(), ['access', 'allDay', 'createdAt', 'date', 'days', 'deletedAt', 'end', 'exceptions', 'id', 'members', 'note', 'ownerId', 'place', 'reminders',
    'repeat', 'repeatCount', 'repeatInterval', 'repeatUntil', 'start', 'title', 'updatedAt', 'updatedBy', 'updatedByName', 'version']);
  assert.deepEqual(a.members.map((m) => Object.keys(m).sort()), Array(3).fill(['access', 'active', 'displayName', 'id', 'isOwner']));
  assert.ok(!JSON.stringify(first).includes('"username"'), 'jamais un identifiant de connexion');
  for (const who of OUTSIDERS) assert.ok(!(await h.sync(who)).appointmentIds.includes(h.id), who);
  // Nouveautés : changé par Léa, nouveau pour Marc et Zoé jusqu'à ce qu'ils le voient
  await h.one('lea', { type: 'appointment.update', appointmentId: h.id, fields: { note: 'Ceinture' } });
  assert.equal((await h.sync('marc')).appointmentMine[h.id].unread, true);
  assert.equal((await h.sync('lea')).appointmentMine[h.id].unread, false, 'jamais pour l\'auteur');
  const version = h.row(h.id).version;
  assert.equal((await h.one('marc', { type: 'appointment.state', appointmentId: h.id, seen: version + 5 })).status, 200);
  assert.equal((await h.sync('marc')).appointmentMine[h.id].unread, false);
  assert.equal(h.app.db.prepare('SELECT last_seen_version FROM appointment_user_state WHERE appointment_id = ? AND user_id = ?').pluck().get(h.id, h.people.marc.id), version, 'jamais au-delà');
  // « Depuis » : seulement ce qui a changé
  h.app.clock.now += 1000;
  const since = (await h.sync('zoe')).serverTime;
  h.app.clock.now += 1000;
  assert.deepEqual((await h.sync('zoe', since)).appointments, []);
  h.app.clock.now += 1000;
  await h.one('marc', { type: 'appointment.update', appointmentId: h.id, fields: { title: 'Judo !' } });
  assert.deepEqual((await h.sync('zoe', since)).appointments.map((x) => x.title), ['Judo !']);
  // Marc désactive l'Agenda (Réglages › Fonctions) : rien envoyé, tout refusé, rien d'effacé
  assert.equal((await h.one('marc', { type: 'account.features', deadlines: false })).status, 200);
  assert.deepEqual([(await h.sync('marc')).appointments, (await h.sync('marc')).appointmentIds], [[], []]);
  assert.equal((await h.one('marc', { type: 'appointment.update', appointmentId: h.id, fields: { title: 'x' } })).code, 'ops.agendaCoupe');
  assert.equal((await h.one('marc', { type: 'appointment.create', appointmentId: uuid(), fields: FIELDS })).code, 'ops.agendaCoupe');
  assert.equal((await h.people.marc.client.request('PUT', `/api/appointments/${h.id}/members`, { userIds: [] })).status, 403);
  await h.one('marc', { type: 'account.features', deadlines: true });
  assert.ok((await h.sync('marc')).appointmentIds.includes(h.id), 'revenu');
  // Un invité sans la case « Agenda » : rien, tout refusé (même son interrupteur allumé)
  assert.equal((await h.people.gabriel.client.request('PATCH', `/api/admin/users/${h.people.max.id}`, { allowed: { agenda: false } })).status, 200);
  assert.deepEqual((await h.sync('max')).appointmentIds, []);
  assert.equal((await h.one('max', { type: 'appointment.create', appointmentId: uuid(), fields: FIELDS })).code, 'ops.agendaNonAutorise');
  // Un Utilisateur n'a pas de case « Agenda »
  assert.equal((await h.people.gabriel.client.request('PATCH', `/api/admin/users/${h.people.marc.id}`, { allowed: { agenda: false } })).status, 400);
});

test('file d\'attente : une opération renvoyée deux fois (coupure réseau) n\'est appliquée qu\'une fois ; champs invalides refusés sans rien écrire', async (t) => {
  const h = await household(t);
  const id = uuid();
  const op = { id: uuid(), type: 'appointment.create', appointmentId: id, fields: FIELDS };
  const update = { id: uuid(), type: 'appointment.update', appointmentId: id, scope: 'following', occurrence: '2026-11-02', newAppointmentId: uuid(), fields: { place: 'Dojo' } };
  const first = (await h.people.lea.client.post('/api/ops', { ops: [op, update] })).body.results;
  const again = (await h.people.lea.client.post('/api/ops', { ops: [op, update] })).body.results;
  assert.deepEqual(first.map((r) => r.status), [200, 200]);
  assert.deepEqual(again.map((r) => r.duplicate), [true, true]);
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM appointments WHERE owner_id = ?').pluck().get(h.people.lea.id), 2, 'deux séries, pas quatre');
  for (const fields of [{ ...FIELDS, title: '' }, { ...FIELDS, end: '10:00' }, { ...FIELDS, reminders: ['b60', 'b60'] }, { ...FIELDS, reminders: ['b7'] }, { ...FIELDS, reminders: ['b60', 'b0', 'b15'] }, { ...FIELDS, date: '2026-13-01' }]) {
    const res = await h.one('lea', { type: 'appointment.create', appointmentId: uuid(), fields });
    assert.equal(res.status, 400, JSON.stringify(fields));
  }
  assert.equal((await h.one('lea', { type: 'appointment.create', appointmentId: 'pas-un-uuid', fields: FIELDS })).status, 400);
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM appointments').pluck().get(), 2);
  // « Toute la journée » : l'ancien champ remindBefore (opération gardée
  // hors ligne avant le 4 décembre 2026) : 1440 = la veille à 18:00
  const day = uuid();
  assert.equal((await h.one('lea', { type: 'appointment.create', appointmentId: day, fields: { title: 'Anniversaire', date: '2026-11-28', allDay: true, remindBefore: 1440 } })).status, 200);
  assert.deepEqual([h.row(day).all_day, h.row(day).start_time, h.row(day).reminders], [1, null, 'd1@18:00']);
  // Deux rappels « Toute la journée » ; « avant le début » refusé sans heure
  const two = uuid();
  assert.equal((await h.one('lea', { type: 'appointment.create', appointmentId: two, fields: { title: 'Fête', date: '2026-11-28', allDay: true, reminders: ['d0@08:00', 'd1@18:00'] } })).status, 200);
  assert.equal(h.row(two).reminders, 'd1@18:00,d0@08:00', 'du plus tôt au plus tard');
  assert.equal((await h.one('lea', { type: 'appointment.create', appointmentId: uuid(), fields: { title: 'Fête', date: '2026-11-28', allDay: true, reminders: ['b60'] } })).code, 'ops.rappelSansHeure');
});

test('temps réel : « event: appointment » aux seules personnes du rendez-vous qui utilisent l\'Agenda, jamais aux autres', async (t) => {
  const h = await shared(t);
  const seen = [];
  const original = h.app.ctx.events.notifyAppointments;
  h.app.ctx.events.notifyAppointments = (ids) => {
    seen.push(...ids);
    return original(ids);
  };
  await h.one('marc', { type: 'appointment.update', appointmentId: h.id, fields: { title: 'x' } });
  assert.deepEqual([...new Set(seen)].sort(), [h.people.lea.id, h.people.marc.id, h.people.zoe.id].sort());
  seen.length = 0;
  await h.one('lea', { type: 'appointment.update', appointmentId: h.id, fields: { title: 'y' }, scope: 'all', occurrence: 'x' });
  assert.ok(!seen.includes(h.people.paul.id) && !seen.includes(h.people.gabriel.id));
  // Refus : personne n'est prévenu
  seen.length = 0;
  await h.one('zoe', { type: 'appointment.update', appointmentId: h.id, fields: { title: 'z' } });
  assert.deepEqual(seen, []);
});

// --- Changement de rôle (décision du 1er décembre 2026) ---

// Le rendez-vous d'un invité n'est vu que de lui, même partagé quand il
// était Utilisateur ; rien n'est effacé : redevenu Utilisateur, ses
// partages reviennent
test('propriétaire devenu invité : ses anciens membres n\'y ont plus accès (synchronisation, opérations, temps réel) ; « Celui-ci et les suivants » ne recopie personne ; rien d\'effacé', async (t) => {
  const h = await household(t);
  const id = uuid();
  assert.equal((await h.one('marc', { type: 'appointment.create', appointmentId: id, fields: { ...FIELDS, title: 'Dentiste de Marc' } })).status, 200);
  assert.equal((await h.share(id, { lea: 'modification', zoe: 'lecture' }, 'marc')).status, 200);
  assert.equal((await h.one('lea', { type: 'appointment.update', appointmentId: id, fields: { note: 'Par Léa' } })).status, 200);
  assert.equal((await h.one('zoe', { type: 'appointment.state', appointmentId: id, mutedNews: true })).status, 200);
  const admin = h.people.gabriel.client;
  assert.equal((await admin.request('PATCH', `/api/admin/users/${h.people.marc.id}`, { role: 'guest' })).status, 200);

  // Léa et Zoé : plus rien, tout refusé comme un rendez-vous inconnu
  for (const who of ['lea', 'zoe']) {
    const sync = await h.sync(who);
    assert.ok(!sync.appointmentIds.includes(id), who);
    assert.ok(!JSON.stringify(sync).includes('Dentiste'), who);
    for (const op of [
      { type: 'appointment.update', appointmentId: id, fields: { title: 'x' } },
      { type: 'appointment.state', appointmentId: id, mutedPush: true },
      { type: 'appointment.leave', appointmentId: id },
    ]) {
      const res = await h.one(who, op);
      assert.deepEqual([res.status, res.code], [404, 'ops.rdvIntrouvable'], `${who} ${op.type}`);
    }
  }
  // Marc : son rendez-vous, lui seul parmi les personnes ; pas le prénom de
  // Léa (dernière modification) ; toujours pas de partage
  const mine = (await h.sync('marc')).appointments.find((a) => a.id === id);
  assert.deepEqual(mine.members.map((m) => m.displayName), ['Marc']);
  assert.deepEqual([mine.access, mine.updatedBy, mine.updatedByName], ['owner', null, null]);
  assert.equal((await h.share(id, { lea: 'lecture' }, 'marc')).status, 403);

  // Temps réel : Marc seulement
  const seen = [];
  const original = h.app.ctx.events.notifyAppointments;
  h.app.ctx.events.notifyAppointments = (ids) => {
    seen.push(...ids);
    return original(ids);
  };
  assert.equal((await h.one('marc', { type: 'appointment.update', appointmentId: id, fields: { place: 'Cabinet' } })).status, 200);
  assert.deepEqual([...new Set(seen)], [h.people.marc.id]);

  // « Celui-ci et les suivants » : la nouvelle série n'a ni personnes ni
  // leurs réglages ; l'ancienne garde ses lignes de partage
  const next = uuid();
  const split = await h.one('marc', { type: 'appointment.update', appointmentId: id, scope: 'following', occurrence: '2026-11-02', newAppointmentId: next, fields: { place: 'Autre cabinet' } });
  assert.equal(split.status, 200, JSON.stringify(split));
  assert.deepEqual([...new Set(seen)], [h.people.marc.id]);
  const membersOfSeries = (series) => h.app.db.prepare('SELECT user_id FROM appointment_members WHERE appointment_id = ? ORDER BY user_id').pluck().all(series);
  const statesOf = (series) => h.app.db.prepare('SELECT user_id FROM appointment_user_state WHERE appointment_id = ? ORDER BY user_id').pluck().all(series);
  assert.deepEqual(membersOfSeries(next), []);
  assert.deepEqual(statesOf(next), [h.people.marc.id]);
  assert.deepEqual(membersOfSeries(id), [h.people.lea.id, h.people.zoe.id], 'rien d\'effacé');
  for (const who of ['lea', 'zoe']) assert.ok(!(await h.sync(who)).appointmentIds.includes(next), who);

  // Redevenu Utilisateur : ses partages d'avant reviennent (l'ancienne série)
  h.app.ctx.events.notifyAppointments = original;
  assert.equal((await admin.request('PATCH', `/api/admin/users/${h.people.marc.id}`, { role: 'user' })).status, 200);
  const back = (await h.sync('zoe')).appointments.find((a) => a.id === id);
  assert.deepEqual([back.access, back.members.map((m) => m.displayName)], ['read', ['Marc', 'Léa', 'Zoé']]);
  assert.equal((await h.sync('zoe')).appointmentMine[id].mutedNews, true, 'ses réglages à elle gardés');
  assert.ok(!(await h.sync('lea')).appointmentIds.includes(next));
});

test('membre devenu invité : plus rien du rendez-vous (synchronisation, opérations), ni « event: appointment »', async (t) => {
  const h = await shared(t);
  assert.equal((await h.people.gabriel.client.request('PATCH', `/api/admin/users/${h.people.zoe.id}`, { role: 'guest', allowed: { agenda: true } })).status, 200);
  assert.ok(!(await h.sync('zoe')).appointmentIds.includes(h.id));
  assert.equal((await h.one('zoe', { type: 'appointment.state', appointmentId: h.id, mutedPush: true })).code, 'ops.rdvIntrouvable');
  const seen = [];
  const original = h.app.ctx.events.notifyAppointments;
  h.app.ctx.events.notifyAppointments = (ids) => {
    seen.push(...ids);
    return original(ids);
  };
  assert.equal((await h.one('lea', { type: 'appointment.update', appointmentId: h.id, fields: { title: 'x' } })).status, 200);
  assert.equal((await h.one('lea', { type: 'appointment.delete', appointmentId: h.id, scope: 'this', occurrence: '2026-10-26' })).status, 200);
  assert.deepEqual([...new Set(seen)].sort(), [h.people.lea.id, h.people.marc.id].sort());
  // Rien d'effacé : sa ligne de partage reste
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM appointment_members WHERE appointment_id = ? AND user_id = ?').pluck().get(h.id, h.people.zoe.id), 1);
});
