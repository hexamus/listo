// L'Agenda dans le calendrier du téléphone (server/routes/calendar.js,
// carte « Agenda au format iCal », maquettes design/ical/) : contenu du
// fichier .ics (rendez-vous à venir, série, fois changée, alarmes tirées
// des rappels), droits (propriétaire, « Peut modifier », « Lecture seule »,
// non-membre, Admin non membre, invité), Agenda non utilisé, corbeille,
// limite par heure, et jamais les personnes du partage.
//
// Foyer : Léa (propriétaire), Marc (« Peut modifier »), Zoé (« Lecture
// seule »), Paul (n'a rien), Gabriel (Admin, n'a rien), Max (invité, case
// « Agenda » cochée). Horloge des tests : vendredi 16 octobre 2026.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startTestApp, setupAdmin, addUser, login } from './helpers.js';
import { appointmentsIcs } from '../server/export.js';
import { CALENDAR_FILES_PER_HOUR } from '../server/routes/calendar.js';
import { upcomingAppointments } from '../public/js/appointments.js';
import { reminderOffset } from '../public/js/reminders.js';

const uuid = () => crypto.randomUUID();
const JUDO = { title: 'Judo de Hugo', date: '2026-10-19', allDay: false, start: '18:30', end: '19:30', place: 'Gymnase Jean-Moulin', note: 'Kimono', repeat: 'week', reminders: ['b60'] };
const FETE = { title: 'Fête de l\'école', date: '2026-10-30', allDay: true, reminders: ['d1@18:00', 'd0@08:00'] };
const PASSE = { title: 'Vaccin', date: '2026-10-01', allDay: false, start: '09:00', end: '09:30', reminders: [] };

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
  const created = await gabriel.post('/api/admin/users', { username: 'max', displayName: 'Max', role: 'guest', password: 'MotDePasse-max', allowed: { agenda: true } });
  assert.equal(created.status, 201, created.text);
  app.db.prepare('UPDATE users SET must_change_password = 0 WHERE id = ?').run(created.body.user.id);
  const max = app.client();
  await login(max, 'max', 'MotDePasse-max');
  people.max = { client: max, id: created.body.user.id };
  const one = async (who, op) => (await people[who].client.post('/api/ops', { ops: [{ id: uuid(), ...op }] })).body.results[0];
  const create = async (who, fields) => {
    const appointmentId = uuid();
    assert.equal((await one(who, { type: 'appointment.create', appointmentId, fields })).status, 200);
    return appointmentId;
  };
  const share = (id, access) => people.lea.client.request('PUT', `/api/appointments/${id}/members`, {
    userIds: Object.keys(access).map((k) => people[k].id),
    access: Object.fromEntries(Object.entries(access).map(([k, v]) => [people[k].id, v])),
  });
  const agenda = (who, query = '') => people[who].client.get(`/api/agenda.ics${query}`);
  const single = (who, id) => people[who].client.get(`/api/appointments/${id}/calendar.ics`);
  return { app, people, one, create, share, agenda, single };
}

// Le bloc VEVENT qui porte ce titre (le premier)
const eventOf = (text, title) => text.split('BEGIN:VEVENT').slice(1).find((e) => e.includes(`SUMMARY:${title}`)) ?? '';
const unfold = (text) => text.replace(/\r\n /g, '');

test('rappels -> alarmes : place de chaque règle par rapport au début', () => {
  assert.equal(reminderOffset('b60', '18:30'), -60);
  assert.equal(reminderOffset('b0', '18:30'), 0);
  assert.equal(reminderOffset('d1@18:00', '18:30'), -1470);
  // « Toute la journée » : la fois commence à minuit
  assert.equal(reminderOffset('d1@18:00', null), -360);
  assert.equal(reminderOffset('d0@08:00', null), 480);
  assert.equal(reminderOffset('n importe quoi', null), null);
});

test('« à venir » : une série commencée avant compte, une fois passée non, la corbeille non', () => {
  const list = [
    { id: 'a', ...JUDO, date: '2026-09-01' },
    { id: 'b', ...PASSE },
    { id: 'c', ...FETE },
    { id: 'd', ...FETE, deletedAt: '2026-10-10T00:00:00Z' },
  ];
  assert.deepEqual(upcomingAppointments(list, '2026-10-16').map((a) => a.id), ['a', 'c']);
  assert.deepEqual(upcomingAppointments(list, '2026-11-01').map((a) => a.id), ['a']);
});

test('« Exporter l\'agenda » : rendez-vous à venir, série, alarmes, fichier .ics à télécharger, jamais les personnes', async (t) => {
  const h = await household(t);
  const judo = await h.create('lea', JUDO);
  await h.create('lea', FETE);
  await h.create('lea', PASSE);
  assert.equal((await h.share(judo, { marc: 'modification', zoe: 'lecture' })).status, 200);
  // Une fois changée (« Ce rendez-vous seulement ») : gardée avec ses alarmes
  assert.equal((await h.one('lea', { type: 'appointment.update', appointmentId: judo, fields: { place: 'Dojo' }, scope: 'this', occurrence: '2026-10-26' })).status, 200);

  const res = await h.agenda('lea');
  assert.equal(res.status, 200, res.text);
  assert.match(res.headers.get('content-type'), /^text\/calendar; charset=utf-8/);
  assert.equal(res.headers.get('content-disposition'), 'attachment; filename="listo-agenda-2026-10-16.ics"');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const text = unfold(res.text);
  assert.match(text, /^BEGIN:VCALENDAR\r\n/);
  assert.ok(text.endsWith('END:VCALENDAR\r\n'));
  // Le passé n'y est pas ; la série et la fête, oui
  assert.ok(!text.includes('SUMMARY:Vaccin'));
  const series = eventOf(text, 'Judo de Hugo');
  assert.match(series, /RRULE:FREQ=WEEKLY;INTERVAL=1/);
  assert.match(series, /DTSTART:20261019T183000/);
  assert.match(series, /BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Judo de Hugo\r\nTRIGGER:-PT60M\r\nEND:VALARM/);
  assert.match(text, new RegExp(`UID:${judo}@listo`));
  // La fois changée : rattachée à sa date, mêmes alarmes
  const changed = text.split('BEGIN:VEVENT').find((e) => e.includes('RECURRENCE-ID:20261026T183000'));
  assert.match(changed, /LOCATION:Dojo/);
  assert.match(changed, /TRIGGER:-PT60M/);
  // Toute la journée : la veille à 18:00 et le jour même à 8:00
  const fete = eventOf(text, FETE.title);
  assert.match(fete, /DTSTART;VALUE=DATE:20261030/);
  assert.match(fete, /TRIGGER:-PT360M/);
  assert.match(fete, /TRIGGER:PT480M/);
  // Jamais les personnes du partage, ni un numéro de compte
  for (const name of ['Marc', 'Zoé', 'Léa', 'ATTENDEE', 'ORGANIZER']) assert.ok(!text.includes(name), name);

  // Marc et Zoé : les rendez-vous qu'on partage avec eux sont inclus
  for (const who of ['marc', 'zoe']) {
    const theirs = unfold((await h.agenda(who)).text);
    assert.ok(theirs.includes('SUMMARY:Judo de Hugo'), who);
    assert.ok(!theirs.includes('Fête'), who);
  }
  // Paul et l'Admin : rien de Léa
  for (const who of ['paul', 'gabriel']) {
    const theirs = (await h.agenda(who));
    assert.equal(theirs.status, 200);
    assert.ok(!theirs.text.includes('VEVENT'), who);
  }
});

test('« Ajouter à mon calendrier » : un rendez-vous, même passé ; 404 identique pour qui ne le voit pas', async (t) => {
  const h = await household(t);
  const judo = await h.create('lea', JUDO);
  const passe = await h.create('lea', PASSE);
  await h.share(judo, { marc: 'modification', zoe: 'lecture' });

  const res = await h.single('lea', passe);
  assert.equal(res.status, 200, res.text);
  assert.equal(res.headers.get('content-disposition'), 'attachment; filename="listo-rendez-vous.ics"');
  assert.match(res.text, /SUMMARY:Vaccin/);
  assert.equal(res.text.split('BEGIN:VEVENT').length, 2);
  for (const who of ['marc', 'zoe']) assert.match((await h.single(who, judo)).text, /SUMMARY:Judo de Hugo/);

  const unknown = await h.single('lea', uuid());
  assert.equal(unknown.status, 404);
  for (const who of ['paul', 'gabriel', 'max']) {
    const other = await h.single(who, judo);
    assert.equal(other.status, 404, who);
    assert.equal(other.text, unknown.text, who);
  }
  assert.equal((await h.single('lea', 'pas-un-numero')).status, 404);

  // Dans la corbeille : 404, et absent de l'agenda
  assert.equal((await h.one('lea', { type: 'appointment.delete', appointmentId: judo, scope: 'all' })).status, 200);
  assert.equal((await h.single('lea', judo)).status, 404);
  assert.ok(!(await h.agenda('lea')).text.includes('Judo'));

  // Sans session : 401
  assert.equal((await h.app.client().get(`/api/appointments/${passe}/calendar.ics`)).status, 401);
  assert.equal((await h.app.client().get('/api/agenda.ics')).status, 401);
});

test('invité : seulement les siens ; Agenda désactivé ou case retirée : refusé', async (t) => {
  const h = await household(t);
  await h.create('lea', FETE);
  const own = await h.create('max', { ...FETE, title: 'Rendez-vous de Max' });
  const theirs = unfold((await h.agenda('max')).text);
  assert.ok(theirs.includes('Rendez-vous de Max'));
  assert.ok(!theirs.includes('Fête'));
  assert.equal((await h.single('max', own)).status, 200);

  // L'Admin décoche « Agenda » pour l'invité : refusé
  h.app.db.prepare('UPDATE users SET agenda_allowed = 0 WHERE id = ?').run(h.people.max.id);
  assert.equal((await h.agenda('max')).status, 403);
  assert.equal((await h.single('max', own)).status, 403);
  // Léa désactive l'Agenda (Réglages › Fonctions) : refusé
  h.app.db.prepare('UPDATE users SET deadlines_enabled = 0 WHERE id = ?').run(h.people.lea.id);
  assert.equal((await h.agenda('lea')).status, 403);
});

test('date du téléphone gardée à un jour près ; limite par heure', async (t) => {
  const h = await household(t);
  await h.create('lea', PASSE);
  const near = await h.agenda('lea', '?jour=2026-10-17');
  assert.equal(near.headers.get('content-disposition'), 'attachment; filename="listo-agenda-2026-10-17.ics"');
  for (const far of ['2026-12-25', 'demain', '2026-02-30']) {
    const res = await h.agenda('lea', `?jour=${far}`);
    assert.equal(res.status, 200, far);
    assert.equal(res.headers.get('content-disposition'), 'attachment; filename="listo-agenda-2026-10-16.ics"', far);
  }
  // 60 fichiers par heure et par compte (4 déjà faits)
  for (let i = 4; i < CALENDAR_FILES_PER_HOUR; i += 1) assert.equal((await h.agenda('lea')).status, 200);
  assert.equal((await h.agenda('lea')).status, 429);
  assert.equal((await h.agenda('marc')).status, 200);
  h.app.clock.now += 61 * 60 * 1000;
  assert.equal((await h.agenda('lea')).status, 200);
});

test('« Exporter mes données » : la copie .ics reste sans alarmes ; texte des alarmes protégé', () => {
  const a = { id: 'x', ...JUDO, title: 'Judo\r\nBEGIN:VALARM' };
  const plain = appointmentsIcs([a], new Date(Date.UTC(2026, 9, 16)));
  assert.ok(!plain.split('\r\n').includes('BEGIN:VALARM'));
  const withAlarms = unfold(appointmentsIcs([a], new Date(Date.UTC(2026, 9, 16)), { withAlarms: true }));
  assert.equal(withAlarms.split('\r\n').filter((line) => line === 'BEGIN:VALARM').length, 1);
  assert.match(withAlarms, /DESCRIPTION:Judo\\nBEGIN:VALARM\r\n/);
});
