// Rendez-vous de l'Agenda, notifications (server/notify.js, server/inbox.js ;
// docs/cadrage-agenda.md, étape 2) : « Partage » à la personne ajoutée ;
// « Modifications » regroupées (une par rendez-vous et par quart d'heure),
// jamais à l'auteur, déjà vues ou en sourdine : rien ; annulation d'une
// fois et de tout le rendez-vous ; rappels à tous ceux qui le voient, une
// fois par fois et par signature ; résumé du matin ; jamais le titre, le
// lieu ni la note dans la page Notifications (base) ni dans le journal.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startTestApp, setupAdmin, addUser, login } from './helpers.js';
import { NOTE_QUIET_MS } from '../server/notify.js';

const uuid = () => crypto.randomUUID();
const MIN = 60 * 1000;

async function household(t) {
  const app = await startTestApp(t);
  // Lundi 19 octobre 2026, 9:00, heure locale du serveur
  app.clock.now = new Date(2026, 9, 19, 9, 0).getTime();
  const gabriel = await setupAdmin(app);
  const people = { gabriel: { client: gabriel, id: 1 } };
  for (const [key, name] of [['lea', 'Léa'], ['marc', 'Marc'], ['zoe', 'Zoé']]) {
    const id = await addUser(app.db, { username: key, password: `MotDePasse-${key}`, displayName: name });
    const client = app.client();
    await login(client, key, `MotDePasse-${key}`);
    people[key] = { client, id };
  }
  const one = async (who, op) => (await people[who].client.post('/api/ops', { ops: [{ id: uuid(), ...op }] })).body.results[0];
  const inbox = async (who) => (await people[who].client.get('/api/inbox')).body.rows;
  const flush = async (minutes = 2) => {
    app.clock.now += minutes * MIN;
    await app.ctx.notify.flushDue();
  };
  const id = uuid();
  const created = await one('lea', { type: 'appointment.create', appointmentId: id, fields: { title: 'Judo de Hugo', date: '2026-10-19', allDay: false, start: '18:30', end: '19:30', place: 'Gymnase', note: 'Kimono', repeat: 'week', remindBefore: 60 } });
  assert.equal(created.status, 200);
  const res = await people.lea.client.request('PUT', `/api/appointments/${id}/members`, { userIds: [people.marc.id, people.zoe.id], access: { [people.marc.id]: 'modification', [people.zoe.id]: 'lecture' } });
  assert.equal(res.status, 200, res.text);
  return { app, people, one, inbox, flush, id };
}

const stored = (app) => JSON.stringify(app.db.prepare('SELECT text_key, params, target_type, target_id FROM inbox').all());

test('« Partage » : la personne ajoutée est prévenue (titre relu à l\'affichage), jamais l\'auteur ; la ligne ouvre le rendez-vous', async (t) => {
  const h = await household(t);
  const zoe = await h.inbox('zoe');
  assert.equal(zoe.length, 1);
  assert.deepEqual([zoe[0].category, zoe[0].kind, zoe[0].targetType], ['sharing', 'sharing', 'appointment']);
  assert.equal(zoe[0].text, 'Léa a partagé le rendez-vous « Judo de Hugo » avec vous');
  assert.deepEqual(zoe[0].target, { type: 'appointment', appointmentId: h.id });
  assert.deepEqual(await h.inbox('lea'), []);
  assert.deepEqual(await h.inbox('gabriel'), []);
  // Zoé quitte : la ligne reste (historique), sans titre, et n'ouvre plus rien
  await h.one('zoe', { type: 'appointment.leave', appointmentId: h.id });
  const after = await h.inbox('zoe');
  assert.equal(after[0].text, 'Léa a partagé un rendez-vous avec vous');
  assert.equal(after[0].target, null);
  assert.doesNotMatch(stored(h.app), /Judo|Gymnase|Kimono/);
});

test('« Modifications » : regroupées par rendez-vous et par personne, jamais à l\'auteur, une par quart d\'heure ; sourdine et « déjà vu » : rien', async (t) => {
  const h = await household(t);
  for (const title of ['Judo', 'Judo (gala)']) await h.one('marc', { type: 'appointment.update', appointmentId: h.id, fields: { title } });
  await h.flush();
  const lea = (await h.inbox('lea')).filter((r) => r.category === 'changes');
  assert.equal(lea.length, 1);
  assert.equal(lea[0].text, 'Marc a modifié « Judo (gala) »');
  assert.equal((await h.inbox('marc')).filter((r) => r.category === 'changes').length, 0, 'jamais l\'auteur');
  assert.equal((await h.inbox('zoe')).filter((r) => r.category === 'changes').length, 1);
  // Moins d'un quart d'heure après : attend ; Zoé a coupé les notifications de ce rendez-vous
  await h.one('zoe', { type: 'appointment.state', appointmentId: h.id, mutedPush: true });
  await h.one('marc', { type: 'appointment.update', appointmentId: h.id, fields: { place: 'Dojo' } });
  await h.flush();
  assert.equal(h.app.ctx.notify.pending() > 0, true, 'en attente du quart d\'heure');
  await h.flush(NOTE_QUIET_MS / MIN);
  assert.equal((await h.inbox('lea')).find((r) => r.category === 'changes').count, 2, 'ligne regroupée');
  assert.equal((await h.inbox('zoe')).filter((r) => r.category === 'changes').length, 1, 'sourdine : rien de plus');
  // Déjà vu (fiche ouverte) avant l'envoi : rien
  const total = async () => (await h.inbox('lea')).filter((r) => r.category === 'changes').reduce((sum, r) => sum + r.count, 0);
  await h.one('marc', { type: 'appointment.update', appointmentId: h.id, fields: { note: 'Gala' } });
  const version = h.app.db.prepare('SELECT version FROM appointments WHERE id = ?').pluck().get(h.id);
  await h.one('lea', { type: 'appointment.state', appointmentId: h.id, seen: version });
  await h.flush(20);
  assert.equal(await total(), 2);
  // Nouveautés masquées n'arrêtent pas les notifications (deux sourdines séparées)
  await h.one('lea', { type: 'appointment.state', appointmentId: h.id, mutedNews: true });
  await h.one('marc', { type: 'appointment.update', appointmentId: h.id, fields: { note: 'Gala 2' } });
  await h.flush(20);
  assert.equal(await total(), 3);
  assert.doesNotMatch(stored(h.app), /Judo|Gymnase|Kimono|Dojo|Gala/, 'jamais le contenu dans la base');
});

test('annulations : une fois (sa date), tout le rendez-vous (corbeille : la ligne dit la date, n\'ouvre rien) ; jamais à l\'auteur', async (t) => {
  const h = await household(t);
  await h.one('lea', { type: 'appointment.delete', appointmentId: h.id, scope: 'this', occurrence: '2026-10-26' });
  await h.flush();
  const marc = (await h.inbox('marc')).find((r) => r.category === 'changes');
  assert.equal(marc.text, 'Léa a annulé « Judo de Hugo » du lundi 26 octobre');
  await h.flush(20);
  await h.one('lea', { type: 'appointment.delete', appointmentId: h.id, scope: 'all' });
  await h.flush(20);
  const rows = (await h.inbox('zoe')).filter((r) => r.category === 'changes');
  assert.equal(rows[0].text, 'Léa a annulé le rendez-vous du lundi 19 octobre');
  assert.equal(rows[0].target, null);
  assert.equal((await h.inbox('lea')).filter((r) => r.category === 'changes').length, 0);
  assert.doesNotMatch(stored(h.app), /Judo|Gymnase|Kimono/);
});

test('rappels : à tous ceux qui le voient, une fois par fois et par signature ; heure changée : de nouveau ; sourdine, catégorie coupée ou Agenda désactivé : rien', async (t) => {
  const h = await household(t);
  const reminders = async (who) => (await h.inbox(who)).filter((r) => r.category === 'due');
  // 17:30 : une heure avant 18:30
  h.app.clock.now = new Date(2026, 9, 19, 17, 31).getTime();
  await h.app.ctx.notify.runReminders();
  for (const who of ['lea', 'marc', 'zoe']) {
    const rows = await reminders(who);
    assert.equal(rows.length, 1, who);
    assert.equal(rows[0].text, 'Judo de Hugo à 18:30', who);
    assert.deepEqual(rows[0].target, { type: 'appointment', appointmentId: h.id });
  }
  assert.deepEqual(await reminders('gabriel'), []);
  await h.app.ctx.notify.runReminders();
  assert.equal((await reminders('lea')).length, 1, 'une seule fois');
  // Heure changée pour cette fois seulement : nouvelle signature, un rappel de plus
  await h.one('marc', { type: 'appointment.update', appointmentId: h.id, scope: 'this', occurrence: '2026-10-19', fields: { start: '18:45', end: '19:45' } });
  h.app.clock.now = new Date(2026, 9, 19, 17, 46).getTime();
  await h.app.ctx.notify.runReminders();
  assert.equal((await reminders('lea')).length, 2);
  // La semaine suivante : Zoé a coupé les notifications du rendez-vous,
  // Marc la catégorie « Échéances », Léa a désactivé l'Agenda
  await h.one('zoe', { type: 'appointment.state', appointmentId: h.id, mutedPush: true });
  await h.people.marc.client.request('PUT', '/api/push/settings', { due: false });
  await h.one('lea', { type: 'account.features', deadlines: false });
  h.app.clock.now = new Date(2026, 9, 26, 17, 31).getTime();
  await h.app.ctx.notify.runReminders();
  assert.equal((await reminders('zoe')).length, 2, 'les deux du 19 octobre, rien le 26');
  assert.equal((await reminders('marc')).length, 2);
  // (Agenda désactivé : ses lignes ne lui sont plus montrées ; rien de nouveau en base)
  assert.equal(h.app.db.prepare("SELECT COUNT(*) FROM inbox WHERE user_id = ? AND category = 'due'").pluck().get(h.people.lea.id), 2);
  assert.deepEqual(await reminders('lea'), []);
  // Une fois supprimée : pas de rappel
  await h.one('lea', { type: 'account.features', deadlines: true });
  assert.equal((await h.one('lea', { type: 'appointment.delete', appointmentId: h.id, scope: 'this', occurrence: '2026-11-02' })).status, 200);
  h.app.clock.now = new Date(2026, 10, 2, 17, 31).getTime();
  await h.app.ctx.notify.runReminders();
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM appointment_reminders WHERE occurrence = ?').pluck().get('2026-11-02'), 0);
  assert.doesNotMatch(stored(h.app), /Judo|Gymnase|Kimono/);
});

test('résumé du matin : les rendez-vous du jour comptent (« 1 rendez-vous aujourd\'hui »), pour chacun de ceux qui le voient', async (t) => {
  const h = await household(t);
  h.app.clock.now = new Date(2026, 9, 19, 8, 5).getTime();
  await h.app.ctx.notify.runDigest();
  for (const who of ['lea', 'marc', 'zoe']) {
    const digest = (await h.inbox(who)).find((r) => r.kind === 'digest');
    assert.equal(digest?.text, '1 rendez-vous aujourd\'hui', who);
  }
  assert.equal((await h.inbox('gabriel')).find((r) => r.kind === 'digest'), undefined, 'rien pour qui n\'a rien');
  assert.equal(h.app.ctx.appointments.countToday(h.people.lea.id, '2026-10-19'), 1);
  assert.equal(h.app.ctx.appointments.countToday(h.people.lea.id, '2026-10-20'), 0);
});

// --- Changement de rôle (décision du 1er décembre 2026) ---

test('annulation de tout le rendez-vous : jamais à un membre devenu invité (choisi au moment de la suppression, relu à l\'envoi)', async (t) => {
  const h = await household(t);
  const admin = h.people.gabriel.client;
  // Marc devient invité (Agenda autorisé) : Léa met son rendez-vous à la corbeille
  assert.equal((await admin.request('PATCH', `/api/admin/users/${h.people.marc.id}`, { role: 'guest', allowed: { agenda: true } })).status, 200);
  assert.equal((await h.one('lea', { type: 'appointment.delete', appointmentId: h.id, scope: 'all' })).status, 200);
  await h.flush();
  assert.equal((await h.inbox('zoe')).filter((r) => r.category === 'changes').length, 1, 'Zoé le voyait : prévenue');
  assert.deepEqual((await h.inbox('marc')).filter((r) => r.category === 'changes'), []);
  assert.equal(h.app.db.prepare("SELECT COUNT(*) FROM inbox WHERE user_id = ? AND category <> 'sharing'").pluck().get(h.people.marc.id), 0, 'rien en base pour Marc (sauf le « Partage » d\'avant)');
  // Zoé devient invitée APRÈS la suppression, avant l'envoi : rien non plus
  const other = uuid();
  assert.equal((await h.one('lea', { type: 'appointment.create', appointmentId: other, fields: { title: 'Piscine', date: '2026-10-21', allDay: true } })).status, 200);
  assert.equal((await h.people.lea.client.request('PUT', `/api/appointments/${other}/members`, { userIds: [h.people.zoe.id] })).status, 200);
  await h.flush(20);
  const before = (await h.inbox('zoe')).length;
  assert.equal((await h.one('lea', { type: 'appointment.delete', appointmentId: other, scope: 'all' })).status, 200);
  assert.equal((await admin.request('PATCH', `/api/admin/users/${h.people.zoe.id}`, { role: 'guest', allowed: { agenda: true } })).status, 200);
  await h.flush(20);
  assert.equal(h.app.db.prepare("SELECT COUNT(*) FROM inbox WHERE user_id = ? AND category = 'changes'").pluck().get(h.people.zoe.id), 1, 'seulement celle d\'avant');
  assert.ok((await h.inbox('zoe')).length <= before);
});

test('propriétaire devenu invité : ses anciens membres ne reçoivent plus rien (modifications, annulations, rappels, résumé du matin) ; les lignes d\'avant n\'ouvrent plus rien', async (t) => {
  const h = await household(t);
  const admin = h.people.gabriel.client;
  const id = uuid();
  assert.equal((await h.one('marc', { type: 'appointment.create', appointmentId: id, fields: { title: 'Dentiste', date: '2026-10-19', allDay: false, start: '20:00', end: '20:30', repeat: 'week', remindBefore: 60 } })).status, 200);
  assert.equal((await h.people.marc.client.request('PUT', `/api/appointments/${id}/members`, { userIds: [h.people.lea.id], access: { [h.people.lea.id]: 'modification' } })).status, 200);
  assert.equal(h.app.ctx.appointments.countToday(h.people.lea.id, '2026-10-19'), 2, 'le sien et celui de Marc');
  await h.one('marc', { type: 'appointment.update', appointmentId: id, fields: { place: 'Cabinet' } });
  await h.flush();
  const earlier = (await h.inbox('lea')).find((r) => r.category === 'changes');
  assert.deepEqual(earlier.target, { type: 'appointment', appointmentId: id });

  assert.equal((await admin.request('PATCH', `/api/admin/users/${h.people.marc.id}`, { role: 'guest' })).status, 200);
  const changes = async () => h.app.db.prepare("SELECT COUNT(*) FROM inbox WHERE user_id = ? AND category = 'changes'").pluck().get(h.people.lea.id);
  // La ligne d'avant ne l'ouvre plus (ni titre relu)
  const again = (await h.inbox('lea')).find((r) => r.category === 'changes');
  assert.equal(again.target, null);
  assert.doesNotMatch(JSON.stringify(again), /Dentiste|Cabinet/);
  // Modifications, annulation d'une fois : rien pour Léa
  await h.flush(20);
  await h.one('marc', { type: 'appointment.update', appointmentId: id, fields: { note: 'Radio' } });
  await h.one('marc', { type: 'appointment.delete', appointmentId: id, scope: 'this', occurrence: '2026-10-26' });
  await h.flush(20);
  assert.equal(await changes(), 1);
  // Résumé du matin et pastille : seulement le sien
  assert.equal(h.app.ctx.appointments.countToday(h.people.lea.id, '2026-10-19'), 1);
  assert.equal(h.app.ctx.appointments.countToday(h.people.marc.id, '2026-10-19'), 1);
  // Rappel de 19:00 : Marc seulement
  h.app.clock.now = new Date(2026, 9, 19, 19, 1).getTime();
  await h.app.ctx.notify.runReminders();
  const reminded = (who) => h.app.db.prepare('SELECT COUNT(*) FROM appointment_reminders WHERE appointment_id = ? AND user_id = ?').pluck().get(id, h.people[who].id);
  assert.deepEqual([reminded('marc'), reminded('lea')], [1, 0]);
  // Tout le rendez-vous à la corbeille : rien pour Léa
  await h.one('marc', { type: 'appointment.delete', appointmentId: id, scope: 'all' });
  await h.flush(20);
  assert.equal(await changes(), 1);
});
