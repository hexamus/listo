// Rendez-vous sur plusieurs jours (décisions du propriétaire du
// 14 décembre 2026, design/plusieurs-jours, migration 67) : règles communes
// (public/js/appointments.js) et serveur (server/appointments.js).
// « Du » est la date, « Au » la date + days - 1 ; le rendez-vous compte
// chaque jour où il est présent ; une répétition dure moins longtemps que
// l'écart entre deux fois ; les rappels partent du début.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startTestApp, setupAdmin, addUser, login } from './helpers.js';
import { openDatabase, schemaVersion } from '../server/db.js';
import { appointmentsIcs, planExport } from '../server/export.js';
import { connect, claude, data } from './mcp-helpers.js';
import {
  occurrencesBetween, occurrenceAt, nextOccurrence, isFinished, countOn, appointmentProblem, occurrenceProblem, withChanges, cleanFields,
  dayOfOccurrence, daysOfOccurrence, lastDayOf, repeatDaysMax, occurrenceReminderMoments, upcomingAppointments,
  SERIES_FIELDS, OCCURRENCE_FIELDS, APPOINTMENT_DAYS_MAX,
} from '../public/js/appointments.js';

const base = (extra = {}) => ({
  id: 'a', title: 'Vacances', date: '2026-12-19', days: 16, allDay: true, start: null, end: null, place: '', note: '',
  repeat: null, repeatInterval: 1, repeatUntil: null, repeatCount: null, reminders: [], exceptions: [], ...extra,
});
const dates = (a, from, to) => occurrencesBetween(a, from, to).map((o) => o.date);

test('une fois sur plusieurs jours : présente chaque jour, « Au » = date + jours - 1, rang du jour', () => {
  const a = base();
  const [o] = occurrencesBetween(a, '2026-12-19', '2026-12-19');
  assert.equal(o.days, 16);
  assert.equal(o.endDate, '2027-01-03');
  assert.equal(lastDayOf(o), '2027-01-03');
  // Présente au milieu et le dernier jour, plus le lendemain ni la veille
  assert.deepEqual(dates(a, '2026-12-25', '2026-12-25'), ['2026-12-19']);
  assert.deepEqual(dates(a, '2027-01-03', '2027-01-10'), ['2026-12-19']);
  assert.deepEqual(dates(a, '2027-01-04', '2027-01-10'), []);
  assert.deepEqual(dates(a, '2026-12-01', '2026-12-18'), []);
  assert.deepEqual(dayOfOccurrence(o, '2026-12-21'), { day: 3, total: 16 });
  assert.equal(dayOfOccurrence(o, '2027-01-04'), null);
  assert.deepEqual(daysOfOccurrence(o, '2026-12-30', '2027-01-31'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  // Un seul jour : pas de « Au », pas de rang
  const [one] = occurrencesBetween(base({ days: 1 }), '2026-12-19', '2026-12-19');
  assert.equal(one.endDate, null);
  assert.equal(dayOfOccurrence(one, '2026-12-19'), null);
  // Champ absent (copie d'avant la migration 67) : un jour
  const [old] = occurrencesBetween(base({ days: undefined }), '2026-12-19', '2026-12-19');
  assert.equal(old.days, 1);
});

test('compté chaque jour où il est présent (pastille, tuile, résumé du matin)', () => {
  const list = [base(), base({ id: 'b', date: '2026-12-24', days: 1 })];
  assert.equal(countOn(list, '2026-12-18'), 0);
  assert.equal(countOn(list, '2026-12-19'), 1);
  assert.equal(countOn(list, '2026-12-24'), 2);
  assert.equal(countOn(list, '2027-01-03'), 1);
  assert.equal(countOn(list, '2027-01-04'), 0);
});

test('prochaine fois : une fois en cours compte ; terminée seulement après son dernier jour', () => {
  const a = base({ date: '2026-11-21', days: 5 });
  assert.equal(nextOccurrence(a, '2026-11-23')?.date, '2026-11-21', 'en cours aujourd\'hui');
  assert.equal(nextOccurrence(a, '2026-11-26'), null);
  assert.equal(upcomingAppointments([a], '2026-11-25').length, 1);
  const [o] = occurrencesBetween(a, '2026-11-23', '2026-11-23');
  assert.equal(isFinished(o, '2026-11-23', '23:59'), false);
  assert.equal(isFinished(o, '2026-11-25', '23:59'), false, 'toute la journée : jamais avant minuit');
  assert.equal(isFinished(o, '2026-11-26', '00:00'), true);
  // Avec des heures : début le premier jour, fin le dernier jour
  const w = base({ date: '2026-12-18', days: 3, allDay: false, start: '18:00', end: '16:00' });
  const [wo] = occurrencesBetween(w, '2026-12-18', '2026-12-18');
  assert.equal(wo.end, '16:00', 'une fin avant l\'heure de début : permise sur plusieurs jours');
  assert.equal(isFinished(wo, '2026-12-18', '20:00'), false);
  assert.equal(isFinished(wo, '2026-12-19', '20:00'), false);
  assert.equal(isFinished(wo, '2026-12-20', '15:59'), false);
  assert.equal(isFinished(wo, '2026-12-20', '16:00'), true);
  // Sans heure de fin : jusqu'à minuit du dernier jour
  const [open] = occurrencesBetween(base({ date: '2026-12-18', days: 3, allDay: false, start: '18:00', end: null }), '2026-12-20', '2026-12-20');
  assert.equal(isFinished(open, '2026-12-20', '23:00'), false);
  // Rappels : comptés depuis le début
  const moments = occurrenceReminderMoments(wo, ['b60']);
  assert.equal(new Date(moments[0]).getHours(), 17);
  assert.equal(new Date(moments[0]).getDate(), 18);
});

test('répétition : chaque fois sur plusieurs jours, cherchée aussi quand elle a commencé avant la période', () => {
  const a = base({ date: '2026-11-06', days: 3, repeat: 'week', allDay: true });
  // Du vendredi au dimanche, chaque semaine
  assert.deepEqual(dates(a, '2026-11-15', '2026-11-15'), ['2026-11-13']);
  assert.deepEqual(dates(a, '2026-11-16', '2026-11-19'), []);
  assert.deepEqual(dates(a, '2026-11-08', '2026-11-20'), ['2026-11-06', '2026-11-13', '2026-11-20']);
  assert.equal(countOn([a], '2027-03-07'), 1, 'loin après la première fois (un dimanche)');
  // Une fois déplacée et allongée seule (« Ce rendez-vous seulement »)
  const moved = { ...a, exceptions: [{ date: '2026-11-13', deleted: false, newDate: '2026-11-11', days: 2 }] };
  assert.deepEqual(dates(moved, '2026-11-12', '2026-11-12'), ['2026-11-11']);
  assert.deepEqual(dates(moved, '2026-11-13', '2026-11-13'), []);
  assert.equal(occurrenceAt(moved, '2026-11-13').endDate, '2026-11-12');
  // Une fois raccourcie à un jour
  const short = { ...a, exceptions: [{ date: '2026-11-13', deleted: false, days: 1 }] };
  assert.deepEqual(dates(short, '2026-11-14', '2026-11-14'), []);
});

test('champs : 1 à 366 jours, « Au » valable ; fin le même jour après le début ; répétition moins longue que son écart', () => {
  const ok = (extra) => appointmentProblem(base(extra));
  assert.equal(APPOINTMENT_DAYS_MAX, 366);
  assert.equal(ok({}), null);
  assert.equal(ok({ days: 366 }), null);
  assert.equal(ok({ days: 367 }), 'ops.rdv.joursInvalides');
  assert.equal(ok({ days: 0 }), 'ops.rdv.joursInvalides');
  assert.equal(ok({ days: 2.5 }), 'ops.rdv.joursInvalides');
  assert.equal(ok({ days: '3' }), 'ops.rdv.joursInvalides');
  assert.equal(ok({ date: '2200-12-31', days: 2 }), 'ops.rdv.joursInvalides', '« Au » au-delà de 2200');
  assert.equal(ok({ days: undefined }), null, 'absent : un jour');
  // Heures : le même jour, la fin après le début ; sur plusieurs jours, n'importe quelle heure
  assert.equal(ok({ days: 1, allDay: false, start: '18:00', end: '16:00' }), 'ops.rdv.finInvalide');
  assert.equal(ok({ days: 2, allDay: false, start: '18:00', end: '16:00' }), null);
  assert.equal(ok({ days: 2, allDay: false, start: '18:00', end: 'midi' }), 'ops.rdv.finInvalide');
  // Répétition
  assert.equal(repeatDaysMax('day', 1), 1);
  assert.equal(repeatDaysMax('week', 2), 14);
  assert.equal(repeatDaysMax('month', 1), 28);
  assert.equal(repeatDaysMax('year', 1), 365);
  assert.equal(ok({ days: 2, repeat: 'day' }), 'ops.rdv.joursRepetition');
  assert.equal(ok({ days: 2, repeat: 'day', repeatInterval: 2 }), null);
  assert.equal(ok({ days: 7, repeat: 'week' }), null);
  assert.equal(ok({ days: 8, repeat: 'week' }), 'ops.rdv.joursRepetition');
  assert.equal(ok({ days: 29, repeat: 'month' }), 'ops.rdv.joursRepetition');
  assert.equal(ok({ days: 16, repeat: 'year' }), null);
  // Champs connus, nettoyés ; une valeur vide : un jour
  assert.ok(SERIES_FIELDS.includes('days') && OCCURRENCE_FIELDS.includes('days'));
  assert.deepEqual(cleanFields({ days: '' }), { days: 1 });
  assert.deepEqual(cleanFields({ days: null }), { days: 1 });
  assert.equal(withChanges(base({ days: undefined }), {}).days, 1);
  // Déplacer la date garde le nombre de jours
  assert.equal(withChanges(base(), { date: '2027-02-01' }).days, 16);
  // « Ce rendez-vous seulement » : mêmes règles
  assert.equal(occurrenceProblem({ ...occurrencesBetween(base(), '2026-12-19', '2026-12-19')[0], days: 400 }), 'ops.rdv.joursInvalides');
});

// --- Serveur (migration 67, opérations, synchronisation) ---


const uuid = () => crypto.randomUUID();

test('migration 67 : appointments.days (1 au départ, 1 à 366) et appointment_exceptions.days (NULL : celui de la série)', () => {
  const db = openDatabase(':memory:');
  assert.equal(schemaVersion(db), 67);
  const columns = (table) => db.prepare(`PRAGMA table_info(${table})`).all().find((c) => c.name === 'days');
  assert.equal(columns('appointments').dflt_value, '1');
  assert.equal(columns('appointments').notnull, 1);
  assert.equal(columns('appointment_exceptions').notnull, 0);
  db.prepare("INSERT INTO users (id, username, display_name, password_hash, role, created_at) VALUES (1, 'lea', 'Léa', 'x', 'user', 'x')").run();
  const insert = (days) => db.prepare(`INSERT INTO appointments (id, owner_id, title, date, days, all_day, created_at, updated_at, changed_at)
    VALUES (?, 1, 'Vacances', '2026-12-19', ?, 1, 'x', 'x', 'x')`).run(uuid(), days);
  insert(366);
  assert.throws(() => insert(0), /CHECK/);
  assert.throws(() => insert(367), /CHECK/);
});

test('opérations : créer sur plusieurs jours, synchronisation, « Ce rendez-vous seulement », « Celui-ci et les suivants », refus', async (t) => {
  const app = await startTestApp(t);
  await setupAdmin(app);
  await addUser(app.db, { username: 'lea', password: 'MotDePasse-lea', displayName: 'Léa' });
  const lea = app.client();
  await login(lea, 'lea', 'MotDePasse-lea');
  const one = async (op) => (await lea.post('/api/ops', { ops: [{ id: uuid(), ...op }] })).body.results[0];
  const mine = async (id) => (await lea.get('/api/sync')).body.appointments.find((a) => a.id === id);

  const id = uuid();
  const fields = { title: 'Week-end', date: '2026-11-06', days: 3, allDay: false, start: '18:00', end: '16:00', repeat: 'week', repeatCount: 4 };
  assert.equal((await one({ type: 'appointment.create', appointmentId: id, fields })).status, 200);
  assert.equal(app.db.prepare('SELECT days FROM appointments WHERE id = ?').pluck().get(id), 3);
  assert.equal((await mine(id)).days, 3);
  // Refus : trop long pour une semaine, trop de jours
  assert.equal((await one({ type: 'appointment.update', appointmentId: id, scope: 'all', fields: { days: 8 } })).code, 'ops.rdv.joursRepetition');
  assert.equal((await one({ type: 'appointment.create', appointmentId: uuid(), fields: { ...fields, repeat: null, repeatCount: null, days: 400 } })).code, 'ops.rdv.joursInvalides');
  // « Ce rendez-vous seulement » : cette fois sur un jour
  assert.equal((await one({ type: 'appointment.update', appointmentId: id, scope: 'this', occurrence: '2026-11-13', fields: { days: 1, end: '20:00' } })).status, 200);
  const exception = (await mine(id)).exceptions.find((e) => e.date === '2026-11-13');
  assert.equal(exception.days, 1);
  // Un autre champ seul ne change pas les jours gardés pour cette fois
  assert.equal((await one({ type: 'appointment.update', appointmentId: id, scope: 'this', occurrence: '2026-11-13', fields: { title: 'Court' } })).status, 200);
  assert.equal((await mine(id)).exceptions.find((e) => e.date === '2026-11-13').days, 1);
  // « Celui-ci et les suivants » : la nouvelle série garde ses jours et l'exception suit
  const fresh = uuid();
  assert.equal((await one({ type: 'appointment.update', appointmentId: id, scope: 'following', occurrence: '2026-11-13', newAppointmentId: fresh, fields: { place: 'Gîte' } })).status, 200);
  const next = await mine(fresh);
  assert.equal(next.days, 3);
  assert.equal(next.exceptions.find((e) => e.date === '2026-11-13')?.days, 1);
  // « Tous » : deux jours
  assert.equal((await one({ type: 'appointment.update', appointmentId: fresh, scope: 'all', fields: { days: 2 } })).status, 200);
  assert.equal((await mine(fresh)).days, 2);
});

// Lignes d'un événement .ics (sans l'en-tête du calendrier)
const icsLines = (text) => text.split('\r\n').filter((l) => /^(DTSTART|DTEND|RRULE|RECURRENCE-ID|TRIGGER)/.test(l));

test('.ics : la fin est le lendemain du dernier jour (toute la journée), ou le dernier jour à l\'heure de fin ; fois changée avec sa durée', () => {
  const now = new Date('2026-11-23T09:30:00Z');
  // Toute la journée, 16 jours : DTEND exclu, le lendemain du 3 janvier
  assert.deepEqual(icsLines(appointmentsIcs([base()], now)), ['DTSTART;VALUE=DATE:20261219', 'DTEND;VALUE=DATE:20270104']);
  // Un seul jour : inchangé
  assert.deepEqual(icsLines(appointmentsIcs([base({ days: 1 })], now)), ['DTSTART;VALUE=DATE:20261219', 'DTEND;VALUE=DATE:20261220']);
  // Avec heures : du vendredi 18:00 au dimanche 16:00
  const lyon = base({ title: 'Lyon', date: '2026-12-18', days: 3, allDay: false, start: '18:00', end: '16:00', reminders: ['d1@18:00'] });
  const lines = icsLines(appointmentsIcs([lyon], now, { withAlarms: true }));
  assert.ok(lines[0].startsWith('DTSTART') && lines[0].endsWith('20261218T180000'), lines[0]);
  assert.ok(lines[1].startsWith('DTEND') && lines[1].endsWith('20261220T160000'), lines[1]);
  assert.ok(lines.some((l) => l.startsWith('TRIGGER')), 'rappels comptés depuis le début');
  // Sans heure de fin : jusqu'à minuit après le dernier jour
  const open = icsLines(appointmentsIcs([{ ...lyon, end: null }], now));
  assert.ok(open[1].startsWith('DTEND') && open[1].endsWith('20261221T000000'), open[1]);
  // Chaque semaine sur deux jours, une fois raccourcie à un jour
  const weekly = base({ date: '2026-11-07', days: 2, repeat: 'week', exceptions: [{ date: '2026-11-14', days: 1 }] });
  assert.deepEqual(icsLines(appointmentsIcs([weekly], now)), [
    'RRULE:FREQ=WEEKLY;INTERVAL=1', 'DTSTART;VALUE=DATE:20261107', 'DTEND;VALUE=DATE:20261109',
    'RECURRENCE-ID;VALUE=DATE:20261114', 'DTSTART;VALUE=DATE:20261114', 'DTEND;VALUE=DATE:20261115',
  ]);
});

test('assistants IA : end_date en lecture et en écriture (création, déplacement qui garde la durée, retour au même jour, refus)', async (t) => {
  const app = await startTestApp(t, { config: { mcp: true } });
  await setupAdmin(app);
  await addUser(app.db, { username: 'lea', password: 'MotDePasse-lea', displayName: 'Léa' });
  const lea = app.client();
  await login(lea, 'lea', 'MotDePasse-lea');
  const h = { app };
  const { access_token: token } = await connect(h, lea, 'MotDePasse-lea', { scope: 'write' });
  const c = claude(h, token);
  const error = (res) => (res.body.result?.isError ? res.body.result.content[0].text : null);

  const created = data(await c.tool('create_event', { title: 'Vacances', date: '2026-12-19', end_date: '2027-01-03', all_day: true }));
  assert.equal(created.event.end_date, '2027-01-03');
  const row = () => app.db.prepare('SELECT date, days FROM appointments WHERE id = ?').get(created.event_id);
  assert.deepEqual(row(), { date: '2026-12-19', days: 16 });
  // list_events : une fois commencée avant from est comprise, avec son dernier jour
  const listed = data(await c.tool('list_events', { from: '2026-12-25', to: '2026-12-26' }));
  assert.deepEqual(listed.occurrences.map((o) => [o.date, o.end_date]), [['2026-12-19', '2027-01-03']]);
  // Déplacée sans end_date : la durée est gardée
  const moved = data(await c.tool('update_event', { event_id: created.event_id, date: '2026-12-20' }));
  assert.equal(moved.event.end_date, '2027-01-04');
  assert.deepEqual(row(), { date: '2026-12-20', days: 16 });
  // end_date seul : compté depuis la date actuelle
  assert.equal(data(await c.tool('update_event', { event_id: created.event_id, end_date: '2026-12-22' })).event.end_date, '2026-12-22');
  assert.equal(row().days, 3);
  // null : le même jour
  assert.equal(data(await c.tool('update_event', { event_id: created.event_id, end_date: null })).event.end_date, null);
  assert.equal(row().days, 1);
  // Refus, rien d'écrit : avant le début, plus de 366 jours, mauvaise forme, répétition trop longue
  const before = JSON.stringify(app.db.prepare('SELECT * FROM appointments').all());
  for (const end_date of ['2026-12-19', '2028-01-01', '20-12-2026']) {
    assert.match(error(await c.tool('update_event', { event_id: created.event_id, end_date })), /date de fin.*Rien n'a été écrit/, end_date);
  }
  assert.match(error(await c.tool('update_event', { event_id: created.event_id, end_date: '2026-12-28', repeat: { every: 'week' } })), /écart entre deux fois/);
  const wrongType = await c.tool('create_event', { title: 'X', date: '2026-12-19', end_date: 12, all_day: true });
  assert.match(error(wrongType) ?? wrongType.body.error?.message ?? '', /end_date/);
  assert.equal(JSON.stringify(app.db.prepare('SELECT * FROM appointments').all()), before);
  // Heures sur plusieurs jours : la fin est l'heure du dernier jour
  const lyon = data(await c.tool('create_event', { title: 'Lyon', date: '2026-12-18', end_date: '2026-12-20', start: '18:00', end: '16:00' }));
  assert.deepEqual([lyon.event.start, lyon.event.end, lyon.event.end_date], ['18:00', '16:00', '2026-12-20']);
  // Exporter mes données : « Du … au … » dans agenda.md, endDate dans listo.json
  const user = app.db.prepare("SELECT * FROM users WHERE username = 'lea'").get();
  const plan = planExport(app.ctx, user);
  const md = plan.find((p) => p.name === 'agenda.md').text;
  assert.match(md, /Du vendredi 18 décembre 2026 à 18:00 au dimanche 20 décembre 2026 à 16:00/);
  const json = JSON.parse(plan.find((p) => p.name === 'listo.json').text);
  assert.deepEqual(json.agenda.map((a) => [a.title, a.endDate]).sort(), [['Lyon', '2026-12-20'], ['Vacances', null]]);
});
