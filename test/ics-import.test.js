// Importer un fichier .ics dans l'Agenda (server/ics-import.js,
// server/routes/calendar.js, carte « Importer un fichier .ics dans
// l'Agenda », maquettes design/import-ics/) : lecture du fichier (lignes
// repliées, fuseaux, heure UTC, « Toute la journée », DURATION, répétitions,
// fois supprimées ou changées, annulés, rappels), limites, puis les routes :
// lecture sans rien écrire, import au compte (partagé avec personne),
// doublons, passés, place, limites par heure, Agenda non utilisé, annuler
// (cet import seulement, 15 minutes), journal, et jamais les personnes
// invitées ni les adresses du fichier.
//
// Foyer : Léa, Marc, Max (invité, case « Agenda » cochée). Horloge des
// tests : vendredi 16 octobre 2026, 12:00 UTC.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startTestApp, setupAdmin, addUser, login, ORIGIN } from './helpers.js';
import {
  parseIcs, planImport, importSummary, repeatOf, IcsError,
  IMPORT_BYTES_MAX, IMPORT_EVENTS_MAX,
} from '../server/ics-import.js';
import { IMPORTS_PER_HOUR, IMPORT_READS_PER_HOUR, IMPORT_UNDO_MS } from '../server/routes/calendar.js';

const uuid = () => crypto.randomUUID();
const PARIS = 'Europe/Paris';
const TODAY = '2026-10-16';

// Un calendrier avec ces événements (lignes séparées par CRLF)
const calendar = (...events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Test//FR', ...events.flat(), 'END:VCALENDAR', ''].join('\r\n');
const event = (...lines) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'];
const plan = (text, existing = []) => planImport(text, { existing, today: TODAY, target: PARIS, untitled: 'Sans titre' });
const only = (text) => {
  const { items } = plan(text);
  assert.equal(items.length, 1);
  return items[0];
};
const refused = (text, key) => assert.throws(() => parseIcs(text), (err) => err instanceof IcsError && err.key === key);

// --- Lecture du fichier ---

test('lignes repliées, texte échappé, caractères de contrôle retirés', () => {
  const item = only(calendar(event(
    'UID:1', 'DTSTART;TZID=Europe/Paris:20261020T180000', 'DTEND;TZID=Europe/Paris:20261020T193000',
    'SUMMARY:Judo de ', ' Léo', 'LOCATION:Gymnase\\, salle 2', 'DESCRIPTION:Kimono\\nGourde\u0007',
  )));
  assert.equal(item.fields.title, 'Judo de Léo');
  assert.equal(item.fields.place, 'Gymnase, salle 2');
  assert.equal(item.fields.note, 'Kimono\nGourde');
  assert.equal(item.fields.date, '2026-10-20');
  assert.equal(item.fields.start, '18:00');
  assert.equal(item.fields.end, '19:30');
  assert.equal(item.fields.allDay, false);
});

test('heures : fuseau du fichier, UTC et heure flottante converties dans le fuseau du téléphone', () => {
  // 11:30 UTC = 12:30 à Paris en hiver (fin octobre : heure d'hiver le 25)
  const utc = only(calendar(event('DTSTART:20261220T113000Z', 'DTEND:20261220T133000Z', 'SUMMARY:Repas')));
  assert.deepEqual([utc.fields.date, utc.fields.start, utc.fields.end], ['2026-12-20', '12:30', '14:30']);
  // New York -> Paris : 9:00 à New York = 15:00 à Paris
  const ny = only(calendar(event('DTSTART;TZID=America/New_York:20261210T090000', 'DURATION:PT1H', 'SUMMARY:Appel')));
  assert.deepEqual([ny.fields.start, ny.fields.end], ['15:00', '16:00']);
  // Heure flottante (sans fuseau) et fuseau inconnu : gardées telles quelles
  const floating = only(calendar(event('DTSTART:20261215T180000', 'SUMMARY:Piscine')));
  assert.deepEqual([floating.fields.start, floating.fields.end], ['18:00', null]);
  const windows = only(calendar(event('DTSTART;TZID=Romance Standard Time:20261215T081500', 'SUMMARY:Bureau')));
  assert.equal(windows.fields.start, '08:15');
});

test('« Toute la journée » et plusieurs jours (fin exclusive), fin à minuit', () => {
  const day = only(calendar(event('DTSTART;VALUE=DATE:20261030', 'DTEND;VALUE=DATE:20261031', 'SUMMARY:Fête')));
  assert.equal(day.fields.allDay, true);
  assert.equal(day.fields.days, 1);
  const holidays = only(calendar(event('DTSTART;VALUE=DATE:20261219', 'DTEND;VALUE=DATE:20270104', 'SUMMARY:Vacances')));
  assert.equal(holidays.fields.days, 16);
  assert.equal(holidays.multiDay, true);
  // Du vendredi 18:00 au dimanche minuit : sur trois jours, sans heure de fin
  const weekend = only(calendar(event('DTSTART;TZID=Europe/Paris:20261023T180000', 'DTEND;TZID=Europe/Paris:20261026T000000', 'SUMMARY:Week-end')));
  assert.deepEqual([weekend.fields.date, weekend.fields.days, weekend.fields.start, weekend.fields.end], ['2026-10-23', 3, '18:00', null]);
  // Sans titre : le titre donné par l'écran
  assert.equal(only(calendar(event('DTSTART;VALUE=DATE:20261101'))).fields.title, 'Sans titre');
});

test('répétitions : ce que Listo sait faire, sinon un seul rendez-vous signalé', () => {
  const start = { date: '2026-10-21', allDay: false, start: '17:00', end: '18:00' };
  assert.deepEqual(repeatOf('FREQ=WEEKLY;BYDAY=WE', start.date, PARIS), { repeat: 'week', repeatInterval: 1, repeatUntil: null, repeatCount: null });
  assert.deepEqual(repeatOf('FREQ=DAILY;INTERVAL=3;COUNT=10', start.date, PARIS), { repeat: 'day', repeatInterval: 3, repeatUntil: null, repeatCount: 10 });
  assert.equal(repeatOf('FREQ=MONTHLY;BYMONTHDAY=21;UNTIL=20270621T000000Z', start.date, PARIS).repeatUntil, '2027-06-21');
  assert.equal(repeatOf('FREQ=YEARLY', start.date, PARIS).repeat, 'year');
  assert.equal(repeatOf('FREQ=WEEKLY;COUNT=1', start.date, PARIS), null);
  // Deux jours par semaine, le 2e mardi du mois, toutes les heures : inconnues
  for (const rule of ['FREQ=WEEKLY;BYDAY=TU,TH', 'FREQ=MONTHLY;BYDAY=2TU', 'FREQ=HOURLY', 'FREQ=WEEKLY;BYDAY=FR', 'FREQ=MONTHLY;BYMONTHDAY=1', 'n importe quoi']) {
    assert.equal(repeatOf(rule, start.date, PARIS), 'unsupported', rule);
  }
  const piscine = only(calendar(event('DTSTART:20261020T180000', 'RRULE:FREQ=WEEKLY;BYDAY=TU,TH', 'SUMMARY:Piscine')));
  assert.equal(piscine.fields.repeat, null);
  assert.equal(piscine.unsupported, true);
});

test('fois supprimées (EXDATE), fois changées (RECURRENCE-ID), annulés ignorés', () => {
  const text = calendar(
    event('UID:judo', 'DTSTART;TZID=Europe/Paris:20261021T170000', 'DTEND;TZID=Europe/Paris:20261021T180000', 'RRULE:FREQ=WEEKLY', 'SUMMARY:Judo',
      'EXDATE;TZID=Europe/Paris:20261028T170000,20261104T170000'),
    event('UID:judo', 'RECURRENCE-ID;TZID=Europe/Paris:20261111T170000', 'DTSTART;TZID=Europe/Paris:20261111T140000', 'DTEND;TZID=Europe/Paris:20261111T160000', 'SUMMARY:Judo (stage)'),
    event('UID:judo', 'RECURRENCE-ID;TZID=Europe/Paris:20261118T170000', 'DTSTART;TZID=Europe/Paris:20261118T170000', 'STATUS:CANCELLED'),
    event('UID:annule', 'DTSTART;VALUE=DATE:20261031', 'SUMMARY:Annulé', 'STATUS:CANCELLED'),
  );
  const { items } = plan(text);
  assert.equal(items.length, 1);
  const [judo] = items;
  assert.deepEqual(judo.deletes.sort(), ['2026-10-28', '2026-11-04', '2026-11-18']);
  assert.equal(judo.overrides.length, 1);
  assert.equal(judo.overrides[0].occurrence, '2026-11-11');
  assert.equal(judo.overrides[0].fields.title, 'Judo (stage)');
  assert.equal(judo.overrides[0].fields.start, '14:00');
  // Série déjà dans l'agenda : sa fois changée n'est pas ajoutée à part
  const again = plan(text, [{ title: 'Judo', date: '2026-10-21', start: '17:00', allDay: false }]);
  assert.equal(again.items.length, 0);
  assert.equal(again.already, 1);
  // Série inconnue du fichier : la fois changée devient un rendez-vous à part
  const alone = plan(calendar(event('UID:x', 'RECURRENCE-ID:20261111T170000', 'DTSTART:20261111T140000', 'SUMMARY:Stage seul')));
  assert.deepEqual(alone.items.map((item) => item.fields.title), ['Stage seul']);
});

test('rappels : relatifs, absolus, depuis la fin, arrondis, deux au plus, « Toute la journée »', () => {
  const alarm = (trigger) => ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Rappel', trigger, 'END:VALARM'];
  const timed = only(calendar(event('DTSTART;TZID=Europe/Paris:20261021T170000', 'DTEND;TZID=Europe/Paris:20261021T180000', 'SUMMARY:Judo',
    ...alarm('TRIGGER:-PT1H'), ...alarm('TRIGGER:-PT13M'), ...alarm('TRIGGER:-P2D'))));
  assert.deepEqual(timed.fields.reminders, ['b60', 'b15']);
  const absolute = only(calendar(event('DTSTART:20261021T150000Z', 'SUMMARY:Dentiste', ...alarm('TRIGGER;VALUE=DATE-TIME:20261021T143000Z'))));
  assert.deepEqual(absolute.fields.reminders, ['b30']);
  const fromEnd = only(calendar(event('DTSTART:20261021T150000Z', 'DTEND:20261021T160000Z', 'SUMMARY:Cours', ...alarm('TRIGGER;RELATED=END:-PT90M'))));
  assert.deepEqual(fromEnd.fields.reminders, ['b30']);
  // Toute la journée : la veille à 18:00 ; trop tôt : ramené à 7 jours avant
  const day = only(calendar(event('DTSTART;VALUE=DATE:20261219', 'SUMMARY:Vacances', ...alarm('TRIGGER:-PT6H'), ...alarm('TRIGGER:-P20D'))));
  assert.deepEqual(day.fields.reminders, ['d7@00:00', 'd1@18:00']);
  // Après le début : ramené à « À l'heure » (le rappel le plus proche)
  const after = only(calendar(event('DTSTART:20261021T150000Z', 'SUMMARY:Après', ...alarm('TRIGGER:PT10M'))));
  assert.deepEqual(after.fields.reminders, ['b0']);
  // Sans déclencheur lisible : ignoré
  const broken = only(calendar(event('DTSTART:20261021T150000Z', 'SUMMARY:Abîmé', ...alarm('TRIGGER:demain'))));
  assert.deepEqual(broken.fields.reminders, []);
});

test('fichier refusé : pas un calendrier, vide, trop de rendez-vous ; ATTENDEE et URL jamais lus', () => {
  refused('pas un calendrier', 'agenda.import.illisible');
  refused('BEGIN:VEVENT\r\nSUMMARY:x\r\nEND:VEVENT', 'agenda.import.illisible');
  refused(calendar(), 'agenda.import.vide');
  // Un événement jamais fermé n'est pas lu
  refused('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:x', 'agenda.import.vide');
  const many = Array.from({ length: IMPORT_EVENTS_MAX + 1 }, (_, i) => event(`UID:${i}`, 'DTSTART;VALUE=DATE:20261101', `SUMMARY:R${i}`));
  refused(calendar(...many), 'agenda.import.tropDeRdv');
  // Sans date valable : compté parmi les illisibles
  const bad = plan(calendar(event('SUMMARY:Sans date'), event('DTSTART:2026-13-45', 'SUMMARY:Abîmé'), event('DTSTART;VALUE=DATE:20261101', 'SUMMARY:Bon')));
  assert.equal(bad.ignored, 2);
  assert.equal(bad.items.length, 1);
  const people = only(calendar(event('DTSTART;VALUE=DATE:20261101', 'SUMMARY:Réunion', 'ATTENDEE;CN=Paul:mailto:paul@example.com',
    'ORGANIZER:mailto:chef@example.com', 'URL:https://example.com/r', 'ATTACH:https://example.com/f.pdf')));
  assert.doesNotMatch(JSON.stringify(people), /example\.com|Paul|mailto/);
});

test('doublons (même titre, date, heure de début), dans le fichier et dans l\'agenda ; passés', () => {
  const text = calendar(
    event('DTSTART:20261020T180000', 'SUMMARY:Piscine'),
    event('DTSTART:20261020T180000', 'SUMMARY:piscine'),
    event('DTSTART:20261022T180000', 'SUMMARY:Piscine'),
    event('DTSTART;VALUE=DATE:20250101', 'SUMMARY:Vieux'),
    event('DTSTART;VALUE=DATE:20250101', 'RRULE:FREQ=YEARLY', 'SUMMARY:Anniversaire'),
  );
  const existing = [{ title: 'PISCINE', date: '2026-10-22', start: '18:00', allDay: false }];
  const result = plan(text, existing);
  assert.equal(result.already, 2);
  const titles = result.items.map((item) => `${item.fields.title}${item.past ? ' (passé)' : ''}`);
  // Les passés en dernier ; une série qui continue n'est jamais « passée »
  assert.deepEqual(titles, ['Piscine', 'Anniversaire', 'Vieux (passé)']);
  const summary = importSummary(result, { withPast: false });
  assert.equal(summary.toAdd, 2);
  assert.equal(summary.repeating, 1);
  assert.equal(importSummary(result, { withPast: true }).toAdd, 3);
  // Aperçu : jamais la note
  assert.deepEqual(Object.keys(summary.preview[0]).sort(), ['allDay', 'date', 'days', 'end', 'repeat', 'repeatCount', 'repeatInterval', 'repeatUntil', 'start', 'title']);
});

// --- Routes ---

async function household(t) {
  const app = await startTestApp(t);
  const gabriel = await setupAdmin(app);
  const people = { gabriel: { client: gabriel, id: 1 } };
  for (const [key, name] of [['lea', 'Léa'], ['marc', 'Marc']]) {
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
  // Envoi du fichier tel quel (corps brut, comme le téléphone)
  const send = async (who, text, query = '') => {
    const headers = { origin: ORIGIN, 'content-type': 'text/calendar; charset=utf-8' };
    if (who) headers.cookie = [...people[who].client.jar].map(([n, v]) => `${n}=${v}`).join('; ');
    const res = await fetch(`${app.base}/api/agenda/import?jour=${TODAY}&fuseau=${PARIS}${query}`, { method: 'POST', headers, body: text });
    const body = await res.text();
    let json;
    try { json = JSON.parse(body); } catch { json = null; }
    return { status: res.status, body: json };
  };
  const preview = (who, text) => send(who, text, '&apercu=1');
  const undo = (who, id) => people[who].client.post('/api/agenda/annuler-import', { import: id });
  const rows = (who) => app.db.prepare('SELECT * FROM appointments WHERE owner_id = ? AND deleted_at IS NULL ORDER BY date').all(people[who].id);
  return { app, people, send, preview, undo, rows };
}

const FAMILY = calendar(
  event('UID:judo', 'DTSTART;TZID=Europe/Paris:20261021T170000', 'DTEND;TZID=Europe/Paris:20261021T180000', 'RRULE:FREQ=WEEKLY', 'SUMMARY:Judo de Léo',
    'EXDATE;TZID=Europe/Paris:20261028T170000', 'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'END:VALARM'),
  event('UID:judo', 'RECURRENCE-ID;TZID=Europe/Paris:20261104T170000', 'DTSTART;TZID=Europe/Paris:20261104T140000', 'DTEND;TZID=Europe/Paris:20261104T160000', 'SUMMARY:Judo (stage)'),
  event('UID:vacances', 'DTSTART;VALUE=DATE:20261219', 'DTEND;VALUE=DATE:20270104', 'SUMMARY:Vacances de Noël'),
  event('UID:repas', 'DTSTART:20261220T113000Z', 'DTEND:20261220T133000Z', 'SUMMARY:Repas chez Mamie', 'LOCATION:Chez Mamie', 'ATTENDEE:mailto:mamie@example.com'),
  event('UID:vieux', 'DTSTART;VALUE=DATE:20250101', 'SUMMARY:Vieux rendez-vous'),
);

test('lecture : rien n\'est écrit ; import : au compte, partagé avec personne, fois supprimées et changées', async (t) => {
  const h = await household(t);
  const read = await h.preview('lea', FAMILY);
  assert.equal(read.status, 200, JSON.stringify(read.body));
  assert.equal(read.body.past, 1);
  assert.equal(read.body.already, 0);
  assert.equal(read.body.withoutPast.toAdd, 3);
  assert.equal(read.body.withPast.toAdd, 4);
  assert.equal(read.body.withoutPast.multiDay, 1);
  assert.equal(read.body.withoutPast.reminders, 1);
  assert.equal(read.body.room, 1000);
  assert.equal(h.rows('lea').length, 0);
  assert.doesNotMatch(JSON.stringify(read.body), /mamie@|Chez Mamie/);

  const done = await h.send('lea', FAMILY);
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal(done.body.created, 3);
  const rows = h.rows('lea');
  assert.deepEqual(rows.map((r) => r.title), ['Judo de Léo', 'Vacances de Noël', 'Repas chez Mamie']);
  assert.equal(rows[1].days, 16);
  assert.equal(rows[2].start_time, '12:30');
  // Partagés avec personne
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM appointment_members').pluck().get(), 0);
  // La fois du 28 supprimée, celle du 4 novembre changée
  const exceptions = h.app.db.prepare('SELECT date, deleted, title, start_time FROM appointment_exceptions WHERE appointment_id = ? ORDER BY date').all(rows[0].id);
  assert.deepEqual(exceptions.map((e) => [e.date, e.deleted, e.title, e.start_time]), [['2026-10-28', 1, null, null], ['2026-11-04', 0, 'Judo (stage)', '14:00']]);
  // Marc ne voit rien de tout ça
  const sync = await h.people.marc.client.get('/api/sync');
  assert.equal(sync.body.appointments?.length ?? 0, 0);
  // Journal : le nombre, jamais un titre
  const line = h.app.logs.find((l) => l.includes('agenda_imported'));
  assert.match(line, /count=3/);
  assert.doesNotMatch(h.app.logs.join('\n'), /Judo|Vacances|Mamie/);

  // Deuxième fois : déjà là, rien à importer
  const again = await h.preview('lea', FAMILY);
  assert.equal(again.body.already, 3);
  assert.equal(again.body.withoutPast.toAdd, 0, JSON.stringify(again.body));
  const nothing = await h.send('lea', FAMILY);
  assert.equal(nothing.status, 400);
  assert.equal(nothing.body.code, 'agenda.import.rien');
  // Avec les passés : seulement le vieux
  const past = await h.send('lea', FAMILY, '&passes=1');
  assert.equal(past.body.created, 1);
});

test('annuler : cet import seulement, à la corbeille, pendant 15 minutes', async (t) => {
  const h = await household(t);
  const first = await h.send('lea', calendar(event('DTSTART;VALUE=DATE:20261101', 'SUMMARY:Premier')));
  const second = await h.send('lea', FAMILY);
  // Un autre compte ne peut pas annuler l'import de Léa
  assert.equal((await h.undo('marc', second.body.import)).status, 404);
  // Seul le dernier import s'annule
  assert.equal((await h.undo('lea', first.body.import)).status, 404);
  const undone = await h.undo('lea', second.body.import);
  assert.equal(undone.status, 200);
  assert.equal(undone.body.trashed, 3);
  assert.deepEqual(h.rows('lea').map((r) => r.title), ['Premier']);
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM appointments WHERE owner_id = ? AND deleted_at IS NOT NULL').pluck().get(h.people.lea.id), 3);
  assert.ok(h.app.logs.some((l) => l.includes('agenda_import_cancelled') && l.includes('count=3')));
  // Une seule fois
  assert.equal((await h.undo('lea', second.body.import)).status, 404);
  // Trop tard
  const third = await h.send('lea', calendar(event('DTSTART;VALUE=DATE:20261102', 'SUMMARY:Troisième')));
  h.app.clock.now += IMPORT_UNDO_MS + 1000;
  const late = await h.undo('lea', third.body.import);
  assert.equal(late.status, 404);
  assert.match(late.body.error, /trop tard/);
});

test('refus : sans session avant de lire le fichier, Agenda non utilisé, fichier illisible ou trop gros', async (t) => {
  const h = await household(t);
  assert.equal((await h.send(null, FAMILY)).status, 401);
  const unreadable = await h.preview('lea', 'pas un calendrier');
  assert.equal(unreadable.status, 400);
  assert.equal(unreadable.body.code, 'agenda.import.illisible');
  assert.equal((await h.preview('lea', 'x'.repeat(IMPORT_BYTES_MAX + 10))).status, 413);
  // Invité : ses propres rendez-vous seulement, et refusé sans la case de l'Admin
  assert.equal((await h.send('max', FAMILY)).body.created, 3);
  h.app.db.prepare('UPDATE users SET agenda_allowed = 0 WHERE id = ?').run(h.people.max.id);
  assert.equal((await h.preview('max', FAMILY)).status, 403);
  // Agenda désactivé par la personne
  h.app.db.prepare('UPDATE users SET deadlines_enabled = 0 WHERE id = ?').run(h.people.lea.id);
  assert.equal((await h.preview('lea', FAMILY)).status, 403);
  assert.equal((await h.send('lea', FAMILY)).status, 403);
  assert.equal(h.rows('lea').length, 0);
});

test('place : 1 000 rendez-vous au plus, corbeille comprise ; limites par heure', async (t) => {
  const h = await household(t);
  // 998 rendez-vous déjà là (posés directement en base pour aller vite)
  const insert = h.app.db.prepare('INSERT INTO appointments (id, owner_id, title, date, all_day, created_at, updated_at, changed_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?)');
  const at = new Date(h.app.clock.now).toISOString();
  h.app.db.transaction(() => {
    for (let i = 0; i < 998; i += 1) insert.run(uuid(), h.people.lea.id, `R${i}`, '2027-01-01', at, at, at);
  })();
  const read = await h.preview('lea', FAMILY);
  assert.equal(read.body.room, 2);
  const full = await h.send('lea', FAMILY);
  assert.equal(full.status, 400);
  assert.equal(full.body.code, 'agenda.import.place');
  assert.match(full.body.error, /2 rendez-vous/);

  // Limites : 5 imports et 30 lectures par heure et par compte
  for (let i = 0; i < IMPORT_READS_PER_HOUR; i += 1) assert.equal((await h.preview('marc', 'x')).status, 400);
  assert.equal((await h.preview('marc', 'x')).status, 429);
  for (let i = 0; i < IMPORTS_PER_HOUR; i += 1) {
    const res = await h.send('marc', calendar(event('DTSTART;VALUE=DATE:20261101', `SUMMARY:Import ${i}`)));
    assert.equal(res.status, 200, JSON.stringify(res.body));
  }
  assert.equal((await h.send('marc', FAMILY)).status, 429);
  h.app.clock.now += 61 * 60 * 1000;
  assert.equal((await h.send('marc', FAMILY)).status, 200);
});
