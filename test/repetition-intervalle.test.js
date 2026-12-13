// Répétition « Tous les X jours, semaines, mois ou ans » (décision du
// propriétaire du 3 décembre 2026) : un seul réglage, « Jamais » ou « Tous
// les [N] [unité] », pour les tâches et les rendez-vous.
// - Tâches : sans migration, préfixe numérique de la règle (« 6month:15 »,
//   « 3week:1,4 ») ; les règles d'avant gardent leur sens (« 2week:1 »
//   compris) ; dates suivantes calculées directement, ancrées sur
//   l'échéance.
// - Rendez-vous : migration 57 (colonne repeat_interval ; '2week' devient
//   des semaines tous les 2), suivie partout : copie locale, serveur,
//   portées « Tous » et « Celui-ci et les suivants », rappels, calendrier.
// - Assistant IA : interval pour add_items et create_event.
// - Écran : contrôle « − N + » et unité (repeat-every.js, kit 16.63).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import {
  parseRepeat, makeRepeat, isRepeatRule, isOccurrence, occurrenceAfter, firstOccurrence, nextDue, withoutInterval, repeatSentence, repeatChip,
  appointmentRepeatText, clampInterval, REPEAT_INTERVAL_MAX, REPEAT_RULE_MAX, REPEAT_UNIT_CHOICES,
} from '../public/js/repeat.js';
import {
  occurrencesBetween, dateAtIndex, indexOfDate, occurrenceCount, lastDate, nextOccurrence, occurrenceReminderMoments, appointmentProblem, withChanges, cleanFields,
} from '../public/js/appointments.js';
import { emptyState, loadSync, applyOp } from '../public/js/store.js';
import { appointmentEntries } from '../public/js/deadlines.js';
import { setLocale, translate } from '../public/js/i18n.js';
import { startTestApp, setupAdmin, addUser, login, tempDir, databaseAt } from './helpers.js';
import { schemaVersion, migrate } from '../server/db.js';
import { household as mcpHousehold, connect, claude, data, PASSWORD } from './mcp-helpers.js';

setLocale('fr');
const uuid = () => crypto.randomUUID();
const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const DAY_MS = 24 * 60 * 60 * 1000;
const plus = (key, n) => new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

// --- Règles des tâches ---

test('règle : préfixe numérique, forme canonique (jamais « 1 »), règles d\'avant inchangées, 20 caractères au plus, bornes de chaque unité', () => {
  assert.deepEqual(parseRepeat('6month:15'), { kind: 'month', every: 6, monthDay: 15 });
  assert.deepEqual(parseRepeat('3week:1,4'), { kind: 'week', every: 3, days: [1, 4] });
  assert.deepEqual(parseRepeat('10day'), { kind: 'day', every: 10 });
  assert.deepEqual(parseRepeat('2year'), { kind: 'year', every: 2 });
  assert.deepEqual(parseRepeat('3monthw:-1:5'), { kind: 'month', every: 3, nth: -1, weekday: 5 });
  // Les règles d'avant le 3 décembre 2026 gardent leur sens
  assert.deepEqual(parseRepeat('day'), { kind: 'day', every: 1 });
  assert.deepEqual(parseRepeat('week:1,3'), { kind: 'week', every: 1, days: [1, 3] });
  assert.deepEqual(parseRepeat('2week:1'), { kind: 'week', every: 2, days: [1] }, '« toutes les 2 semaines » d\'avant');
  assert.deepEqual(parseRepeat('month:5'), { kind: 'month', every: 1, monthDay: 5 });
  assert.deepEqual(parseRepeat('monthw:1:1'), { kind: 'month', every: 1, nth: 1, weekday: 1 });
  // Forme canonique : pas de « 1 », pas de zéro devant
  for (const bad of ['1day', '1week:1', '1month:5', '1year', '0day', '01day', '03week:1', '-2day', '2 day', '2DAY', '2monthw', 'week', '2week']) assert.equal(isRepeatRule(bad), false, bad);
  assert.equal(makeRepeat('day', { every: 1 }), 'day');
  assert.equal(makeRepeat('month', { every: 6, monthDay: 15 }), '6month:15');
  assert.equal(makeRepeat('month', { every: 3, nth: 1, weekday: 1 }), '3monthw:1:1');
  assert.equal(makeRepeat('week', { every: 3, days: [4, 1, 4] }), '3week:1,4', 'jours triés, sans doublon');
  assert.equal(makeRepeat('year', { every: 10 }), '10year');
  // Bornes : jours 1 à 365, semaines 1 à 52, mois 1 à 24, ans 1 à 10
  assert.deepEqual(REPEAT_INTERVAL_MAX, { day: 365, week: 52, month: 24, year: 10 });
  const rule = { day: (n) => `${n}day`, week: (n) => `${n}week:1`, month: (n) => `${n}month:15`, year: (n) => `${n}year` };
  for (const [unit, max] of Object.entries(REPEAT_INTERVAL_MAX)) {
    assert.equal(isRepeatRule(rule[unit](2)), true, `${unit} 2`);
    assert.equal(isRepeatRule(rule[unit](max)), true, `${unit} ${max}`);
    assert.equal(isRepeatRule(rule[unit](max + 1)), false, `${unit} ${max + 1}`);
    assert.equal(makeRepeat(unit, { every: max + 1, days: [1], monthDay: 15 }), null);
    assert.equal(makeRepeat(unit, { every: 0, days: [1], monthDay: 15 }), null);
    assert.equal(clampInterval(unit, max + 50), max);
    assert.equal(clampInterval(unit, 0), 1);
  }
  // La plus longue règle tient dans la colonne (20 caractères)
  assert.equal(REPEAT_RULE_MAX, 20);
  assert.ok('52week:1,2,3,4,5,6,7'.length <= REPEAT_RULE_MAX);
  assert.equal(isRepeatRule('52week:1,2,3,4,5,6,7'), true);
  assert.equal(isRepeatRule('x'.repeat(21)), false);
  // Sans le préfixe : la règle de « chaque … » (pour poser la première date)
  assert.equal(withoutInterval('6month:15'), 'month:15');
  assert.equal(withoutInterval('3week:1,4'), 'week:1,4');
  assert.equal(withoutInterval('day'), 'day');
});

test('dates suivantes : N jours, N semaines sur plusieurs jours, N mois le 31, N-ième jour du mois, N ans le 29 février ; faite en retard', () => {
  // Tous les 3 jours, à partir du 1er décembre
  assert.equal(nextDue('3day', '2026-12-01', '2026-12-01'), '2026-12-04');
  assert.equal(nextDue('3day', '2026-12-01', '2026-12-09'), '2026-12-10', 'en retard : la prochaine à venir, toujours sur le rythme');
  // Toutes les 3 semaines, lundi et jeudi (2 novembre 2026 : un lundi)
  assert.equal(nextDue('3week:1,4', '2026-11-02', '2026-11-02'), '2026-11-05');
  assert.equal(nextDue('3week:1,4', '2026-11-05', '2026-11-05'), '2026-11-23');
  assert.equal(nextDue('3week:1,4', '2026-11-23', '2026-11-23'), '2026-11-26');
  assert.equal(nextDue('3week:1,4', '2026-11-26', '2026-12-01'), '2026-12-14', 'en retard : la semaine du rythme suivante');
  // Tous les 6 mois le 31 : le dernier jour des mois plus courts
  assert.equal(nextDue('6month:31', '2026-01-31', '2026-01-31'), '2026-07-31');
  assert.equal(nextDue('6month:31', '2026-03-31', '2026-03-31'), '2026-09-30');
  assert.equal(nextDue('2month:31', '2026-12-31', '2026-12-31'), '2027-02-28');
  // Tous les 3 mois, le 1er lundi
  assert.equal(nextDue('3monthw:1:1', '2026-11-02', '2026-11-02'), '2027-02-01');
  assert.equal(nextDue('3monthw:-1:5', '2026-11-27', '2026-11-27'), '2027-02-26', 'dernier vendredi');
  // Tous les 4 ans, le 29 février ; tous les 3 ans : le 28 les autres années
  assert.equal(nextDue('4year', '2028-02-29', '2028-02-29'), '2032-02-29');
  assert.equal(nextDue('3year', '2028-02-29', '2028-02-29'), '2031-02-28');
  assert.equal(nextDue('2year', '2026-06-15', '2029-01-01'), '2030-06-15', 'en retard de plusieurs années : sur le rythme');
  // Ancrage : l'échéance ; une date hors du rythme n'est pas une fois
  assert.equal(isOccurrence('6month:15', '2027-05-15', '2026-11-15'), true);
  assert.equal(isOccurrence('6month:15', '2027-02-15', '2026-11-15'), false);
  assert.equal(isOccurrence('3week:1,4', '2026-11-09', '2026-11-02'), false);
  assert.equal(isOccurrence('3week:1,4', '2026-11-23', '2026-11-02'), true);
  // Première date posée : le prochain jour de la règle sans le préfixe
  assert.equal(firstOccurrence(withoutInterval('6month:15'), '2026-12-03'), '2026-12-15');
  // Sans préfixe : exactement comme avant
  assert.equal(nextDue('week:1,3', '2030-01-07', '2030-01-07'), '2030-01-09');
  assert.equal(nextDue('2week:1', '2026-11-02', '2026-11-02'), '2026-11-16');
});

test('dates suivantes : le calcul direct donne la même date qu\'une recherche jour par jour, et vite', () => {
  // Recherche lente, jour par jour, pour comparer
  const scan = (rule, after, anchor) => {
    for (let key = plus(after, 1), i = 0; i < 4000; i++, key = plus(key, 1)) if (isOccurrence(rule, key, anchor)) return key;
    return null;
  };
  const rules = ['day', '5day', '365day', 'week:3', '2week:1', '3week:1,4', '52week:7', '7week:1,2,3,4,5,6,7', 'month:31', '6month:15', '24month:29', '5month:31',
    'monthw:-1:5', '3monthw:2:3', '24monthw:4:7', 'year', '2year', '10year'];
  const anchors = ['2026-01-31', '2026-02-28', '2028-02-29', '2026-11-02', '2026-12-31'];
  let checked = 0;
  for (const rule of rules) {
    for (const anchor of anchors) {
      // Une échéance de départ qui tombe sur la règle (comme dans l'application)
      const start = firstOccurrence(withoutInterval(rule), anchor);
      for (const offset of [0, 1, 17, 200, 700]) {
        const after = plus(start, offset);
        assert.equal(occurrenceAfter(rule, after, start), scan(rule, after, start), `${rule} ancre ${start} après ${after}`);
        checked++;
      }
    }
  }
  assert.equal(checked, rules.length * anchors.length * 5);
  // Vite : 10 000 calculs bien en dessous d'une seconde
  const begin = Date.now();
  for (let i = 0; i < 10000; i++) occurrenceAfter('10year', '2099-03-01', '2028-02-29');
  assert.ok(Date.now() - begin < 1000, `${Date.now() - begin} ms`);
});

test('phrases et pastilles, en français et en anglais : N = 1 comme avant', () => {
  const say = (rule) => [repeatSentence(rule, { locale: 'fr' }), repeatSentence(rule, { locale: 'en' })];
  assert.deepEqual(say('3day'), ['Tous les 3 jours', 'Every 3 days']);
  assert.deepEqual(say('day'), ['Chaque jour', 'Every day']);
  assert.deepEqual(say('6month:15'), ['Tous les 6 mois, le 15', 'Every 6 months, on the 15th']);
  assert.deepEqual(say('2month:1'), ['Tous les 2 mois, le 1er', 'Every 2 months, on the 1st']);
  assert.deepEqual(say('6month:31'), ['Tous les 6 mois, le 31 (ou le dernier jour du mois)', 'Every 6 months, on the 31st (or the last day of the month)']);
  assert.deepEqual(say('3week:1,4'), ['Toutes les 3 semaines, le lundi et le jeudi', 'Every 3 weeks, on Monday and Thursday']);
  assert.deepEqual(say('2week:1,2,3,4,5,6,7'), ['Toutes les 2 semaines, tous les jours', 'Every 2 weeks, every day']);
  assert.deepEqual(say('3monthw:-1:5'), ['Tous les 3 mois, le dernier vendredi', 'Every 3 months, on the last Friday']);
  assert.deepEqual(say('2year'), ['Tous les 2 ans', 'Every 2 years']);
  assert.deepEqual(say('year'), ['Chaque année', 'Every year']);
  assert.deepEqual(say('week:1'), ['Chaque lundi', 'Every Monday']);
  assert.deepEqual(say('month:5'), ['Le 5 de chaque mois', 'The 5th of every month']);
  // Pastilles de la ligne
  assert.equal(repeatChip('6month:15'), '6 mois · Le 15');
  assert.equal(repeatChip('3week:1,4'), '3 sem. · Lu, Je');
  assert.equal(repeatChip('2week:1,2,3,4,5,6,7'), '2 sem. · Tous les jours');
  assert.equal(repeatChip('3day'), 'Tous les 3 jours');
  assert.equal(repeatChip('2year'), 'Tous les 2 ans');
  assert.equal(repeatChip('3monthw:1:1'), '3 mois · 1er Lu');
  assert.equal(repeatChip('week:1,3'), 'Lu, Me');
  assert.equal(repeatChip('month:5'), 'Le 5');
  // Rendez-vous : la phrase avec le jour de la première fois
  const appt = (date, repeat, repeatInterval) => [appointmentRepeatText({ date, repeat, repeatInterval }, { locale: 'fr' }), appointmentRepeatText({ date, repeat, repeatInterval }, { locale: 'en' })];
  assert.deepEqual(appt('2026-11-02', 'week', 3), ['Toutes les 3 semaines (le lundi)', 'Every 3 weeks (on Monday)']);
  assert.deepEqual(appt('2026-11-15', 'month', 6), ['Tous les 6 mois (le 15)', 'Every 6 months (on day 15)']);
  assert.deepEqual(appt('2026-11-01', 'month', 6), ['Tous les 6 mois (le 1er)', 'Every 6 months (on day 1)']);
  assert.deepEqual(appt('2028-02-29', 'year', 4), ['Tous les 4 ans (le 29 février)', 'Every 4 years (on February 29)']);
  assert.deepEqual(appt('2026-11-02', 'day', 10), ['Tous les 10 jours', 'Every 10 days']);
  assert.deepEqual(appt('2026-11-02', 'month', 1), ['Chaque mois (le 2)', 'Every month (on day 2)']);
  assert.deepEqual(appt('2026-11-02', '2week'), ['Toutes les 2 semaines (le lundi)', 'Every 2 weeks (on Monday)'], 'copie locale d\'avant la migration 57');
  // Réglage : « Jamais » d'abord, puis les unités accordées avec N
  assert.deepEqual(REPEAT_UNIT_CHOICES.map(([value]) => value), ['', 'day', 'week', 'month', 'year']);
  assert.deepEqual(REPEAT_UNIT_CHOICES.slice(1).map(([, key]) => [translate('fr', key, { count: 1 }), translate('fr', key, { count: 3 })]),
    [['jour', 'jours'], ['semaine', 'semaines'], ['mois', 'mois'], ['an', 'ans']]);
  assert.deepEqual(REPEAT_UNIT_CHOICES.slice(1).map(([, key]) => translate('en', key, { count: 3 })), ['days', 'weeks', 'months', 'years']);
  assert.equal(translate('fr', 'repetition.reglage.avant.semaine'), 'Toutes les');
  assert.equal(translate('fr', 'repetition.reglage.avant.mois'), 'Tous les');
});

// --- Tâches, serveur ---

test('serveur : « Tous les 6 mois, le 15 » enregistré, cocher la fait revenir 6 mois plus tard ; date proposée hors du rythme ignorée ; règles hors bornes refusées sans rien écrire', async (t) => {
  const app = await startTestApp(t);
  const g = await setupAdmin(app);
  const send = async (op) => (await g.post('/api/ops', { ops: [{ id: uuid(), ...op }] })).body.results[0];
  const list = uuid();
  const dentist = uuid();
  const bins = uuid();
  const row = (id) => app.db.prepare('SELECT due_date, repeat, checked FROM items WHERE id = ?').get(id);
  await send({ type: 'list.create', listId: list, name: 'Maison', listType: 'tasks', dueEnabled: true });
  assert.equal((await send({ type: 'item.create', listId: list, itemId: dentist, name: 'Détartrage', dueDate: '2030-01-15', repeat: '6month:15' })).status, 200);
  assert.equal((await send({ type: 'item.check', itemId: dentist, checked: true })).repeated, '2030-07-15');
  assert.deepEqual(row(dentist), { due_date: '2030-07-15', repeat: '6month:15', checked: 0 });
  // Le téléphone propose une date hors du rythme : le serveur calcule la bonne
  assert.equal((await send({ type: 'item.check', itemId: dentist, checked: true, nextDue: '2030-08-15' })).repeated, '2031-01-15');
  // Toutes les 3 semaines, lundi et jeudi ; la date proposée sur le rythme est gardée
  assert.equal((await send({ type: 'item.create', listId: list, itemId: bins, name: 'Poubelles', dueDate: '2030-01-07', repeat: '3week:1,4' })).status, 200);
  assert.equal((await send({ type: 'item.check', itemId: bins, checked: true, nextDue: '2030-01-10' })).repeated, '2030-01-10');
  assert.equal((await send({ type: 'item.check', itemId: bins, checked: true })).repeated, '2030-01-28');
  // La plus longue règle passe ; hors bornes ou « 1 » devant : refusé, rien d'écrit
  assert.equal((await send({ type: 'item.update', itemId: bins, repeat: '52week:1,2,3,4,5,6,7' })).status, 200);
  for (const bad of ['366day', '53week:1', '25month:1', '11year', '1day', '0day']) {
    const res = await send({ type: 'item.update', itemId: dentist, repeat: bad });
    assert.equal(res.status, 400, bad);
  }
  assert.equal(row(dentist).repeat, '6month:15');
  const before = app.db.prepare('SELECT COUNT(*) FROM items').pluck().get();
  assert.equal((await send({ type: 'item.create', listId: list, itemId: uuid(), name: 'Essai', dueDate: '2030-01-07', repeat: '366day' })).status, 400);
  assert.equal(app.db.prepare('SELECT COUNT(*) FROM items').pluck().get(), before);
});

// --- Rendez-vous ---

const appointment = (extra = {}) => ({
  id: 'a', title: 'Judo', date: '2026-11-02', allDay: false, start: '18:30', end: '19:30', place: '', note: '',
  repeat: null, repeatInterval: 1, repeatUntil: null, repeatCount: null, reminders: [], exceptions: [], ...extra,
});
const dates = (a, from, to) => occurrencesBetween(a, from, to).map((o) => o.date);

test('rendez-vous : fois par le rang avec un intervalle (semaines, mois le 31, ans le 29 février), fin « le … » et « après N fois », prochaine fois loin après', () => {
  assert.deepEqual(dateAtIndex('2026-11-02', 'week', 2, 3), '2026-12-14');
  assert.equal(indexOfDate('2026-11-02', 'week', '2026-12-14', 3), 2);
  assert.equal(indexOfDate('2026-11-02', 'week', '2026-11-09', 3), -1, 'pas une fois de la série');
  assert.deepEqual(dates(appointment({ repeat: 'week', repeatInterval: 3 }), '2026-11-01', '2026-12-31'), ['2026-11-02', '2026-11-23', '2026-12-14']);
  assert.deepEqual(dates(appointment({ repeat: 'day', repeatInterval: 10 }), '2026-11-01', '2026-11-30'), ['2026-11-02', '2026-11-12', '2026-11-22']);
  assert.deepEqual(dates(appointment({ date: '2026-01-31', repeat: 'month', repeatInterval: 6 }), '2026-01-01', '2027-12-31'), ['2026-01-31', '2026-07-31', '2027-01-31', '2027-07-31']);
  assert.deepEqual(dates(appointment({ date: '2026-08-31', repeat: 'month', repeatInterval: 3 }), '2026-08-01', '2027-06-30'), ['2026-08-31', '2026-11-30', '2027-02-28', '2027-05-31']);
  assert.deepEqual(dates(appointment({ date: '2028-02-29', repeat: 'year', repeatInterval: 3 }), '2028-01-01', '2035-12-31'), ['2028-02-29', '2031-02-28', '2034-02-28']);
  // Fin : « après 4 fois » et « jusqu'au … »
  const counted = appointment({ repeat: 'week', repeatInterval: 2, repeatCount: 4 });
  assert.equal(occurrenceCount(counted), 4);
  assert.equal(lastDate(counted), '2026-12-14');
  assert.deepEqual(dates(counted, '2026-11-01', '2027-03-31'), ['2026-11-02', '2026-11-16', '2026-11-30', '2026-12-14']);
  const until = appointment({ repeat: 'month', repeatInterval: 2, repeatUntil: '2027-05-01' });
  assert.deepEqual(dates(until, '2026-11-01', '2027-12-31'), ['2026-11-02', '2027-01-02', '2027-03-02']);
  // Prochaine fois : même loin après la première, même tous les 10 ans
  assert.equal(nextOccurrence(appointment({ date: '2026-06-15', repeat: 'year', repeatInterval: 10, allDay: true, start: null, end: null }), '2027-01-01').date, '2036-06-15');
  assert.equal(nextOccurrence(appointment({ repeat: 'week', repeatInterval: 52 }), '2026-11-03').date, '2027-11-01');
  // Rappels : sur les seules fois de la série
  const reminded = occurrencesBetween(appointment({ repeat: 'week', repeatInterval: 3, reminders: ['b60'] }), '2026-11-01', '2026-11-30').map((o) => new Date(occurrenceReminderMoments(o, ['b60'])[0]).getDate());
  assert.deepEqual(reminded, [2, 23]);
});

test('rendez-vous : intervalle vérifié (1 sans répétition, bornes de l\'unité), \'2week\' d\'avant converti, unité changée : intervalle ramené dans ses bornes', () => {
  assert.equal(appointmentProblem(appointment({ repeat: 'week', repeatInterval: 52 })), null);
  assert.equal(appointmentProblem(appointment({ repeat: 'week', repeatInterval: 53 })), 'ops.rdv.intervalleInvalide');
  assert.equal(appointmentProblem(appointment({ repeat: 'day', repeatInterval: 365 })), null);
  assert.equal(appointmentProblem(appointment({ repeat: 'day', repeatInterval: 366 })), 'ops.rdv.intervalleInvalide');
  assert.equal(appointmentProblem(appointment({ repeat: 'year', repeatInterval: 11 })), 'ops.rdv.intervalleInvalide');
  assert.equal(appointmentProblem(appointment({ repeat: 'month', repeatInterval: 0 })), 'ops.rdv.intervalleInvalide');
  assert.equal(appointmentProblem(appointment({ repeat: 'month', repeatInterval: 2.5 })), 'ops.rdv.intervalleInvalide');
  assert.equal(appointmentProblem(appointment({ repeat: null, repeatInterval: 2 })), 'ops.rdv.intervalleInvalide');
  assert.equal(appointmentProblem(appointment({ repeat: '2week' })), 'ops.rdv.repetitionInvalide', 'plus écrit par l\'application');
  // Une opération d'avant (file d'attente) : '2week' devient des semaines tous les 2
  assert.deepEqual(cleanFields({ repeat: '2week' }), { repeat: 'week', repeatInterval: 2 });
  // Unité changée sans nombre (deux téléphones) : ramené dans les bornes ; sans répétition : 1
  assert.equal(withChanges(appointment({ repeat: 'day', repeatInterval: 200 }), { repeat: 'year' }).repeatInterval, 10);
  assert.equal(withChanges(appointment({ repeat: 'day', repeatInterval: 200 }), { repeat: null }).repeatInterval, 1);
  assert.equal(withChanges(appointment({ repeat: 'week', repeatInterval: 3 }), { title: 'Judo (dojo)' }).repeatInterval, 3);
});

test('migration 57 : colonne repeat_interval (1 à 365), \'2week\' devient des semaines tous les 2, mêmes dates, exceptions gardées', (t) => {
  const file = path.join(tempDir(t), 'listo.db');
  const old = databaseAt(file, 56);
  old.prepare("INSERT INTO users (id, username, display_name, password_hash, role, guest) VALUES (1, 'a', 'A', 'x', 'user', 0)").run();
  const insert = old.prepare(`INSERT INTO appointments (id, owner_id, title, date, all_day, start_time, end_time, place, note, repeat, repeat_until, repeat_count, remind_before, version, created_at, updated_at, updated_by, changed_at)
    VALUES (?, 1, ?, '2026-11-02', 0, '18:00', '19:00', '', '', ?, NULL, NULL, NULL, 1, 'c', 'u', 1, 'c')`);
  insert.run('piscine', 'Piscine', '2week');
  insert.run('judo', 'Judo', 'week');
  insert.run('dentiste', 'Dentiste', null);
  old.prepare("INSERT INTO appointment_exceptions (appointment_id, date, deleted, updated_at) VALUES ('piscine', '2026-11-16', 1, 'x')").run();
  old.close();
  const db = new Database(file);
  db.pragma('foreign_keys = ON');
  migrate(db);
  t.after(() => db.close());
  assert.equal(schemaVersion(db), 66);
  const rows = Object.fromEntries(db.prepare('SELECT id, repeat, repeat_interval, changed_at FROM appointments').all().map((r) => [r.id, r]));
  assert.deepEqual([rows.piscine.repeat, rows.piscine.repeat_interval], ['week', 2]);
  assert.notEqual(rows.piscine.changed_at, 'c', 'envoyé de nouveau aux téléphones');
  assert.deepEqual([rows.judo.repeat, rows.judo.repeat_interval, rows.judo.changed_at], ['week', 1, 'c']);
  assert.deepEqual([rows.dentiste.repeat, rows.dentiste.repeat_interval], [null, 1]);
  assert.equal(db.prepare('SELECT COUNT(*) FROM appointment_exceptions').pluck().get(), 1);
  // Mêmes dates qu'avant ('2week')
  const before = dates(appointment({ repeat: '2week' }), '2026-11-01', '2027-01-31');
  assert.deepEqual(dates(appointment({ repeat: 'week', repeatInterval: 2 }), '2026-11-01', '2027-01-31'), before);
  for (const bad of [0, 366]) assert.throws(() => db.prepare('UPDATE appointments SET repeat_interval = ? WHERE id = ?').run(bad, 'judo'), /CHECK/, String(bad));
});

test('rendez-vous, serveur et téléphone hors ligne : même effet (créer avec un intervalle, l\'ancien \'2week\', « Tous » change l\'intervalle et retire les exceptions hors rythme, « Celui-ci et les suivants » garde l\'intervalle et le reste des fois) ; rappel et calendrier', async (t) => {
  const app = await startTestApp(t);
  await setupAdmin(app);
  const id = await addUser(app.db, { username: 'lea', password: 'MotDePasse-lea', displayName: 'Léa' });
  const lea = app.client();
  await login(lea, 'lea', 'MotDePasse-lea');
  const user = { id, displayName: 'Léa', role: 'user', guest: 0 };
  const NOW = '2026-11-01T10:00:00.000Z';
  const [judo, next, piscine, bad] = [uuid(), uuid(), uuid(), uuid()];
  const ops = [
    { type: 'appointment.create', appointmentId: judo, fields: { title: 'Judo', date: '2026-11-02', allDay: false, start: '18:30', end: '19:30', repeat: 'week', repeatInterval: 3, repeatCount: 6, reminders: ['b60'] } },
    { type: 'appointment.update', appointmentId: judo, scope: 'this', occurrence: '2026-11-23', fields: { start: '17:00', end: '18:00' } },
    { type: 'appointment.delete', appointmentId: judo, scope: 'this', occurrence: '2026-12-14' },
    // Celui-ci et les suivants : à partir de la 3e fois (14 décembre), 4 fois restent
    { type: 'appointment.update', appointmentId: judo, scope: 'following', occurrence: '2026-12-14', newAppointmentId: next, fields: { place: 'Dojo' } },
    // Tous : toutes les 2 semaines ; l'exception du 23 novembre n'est plus une fois de la série
    { type: 'appointment.update', appointmentId: judo, scope: 'all', fields: { repeatInterval: 2 } },
    // Une opération d'avant la migration 57, restée dans la file d'attente
    { type: 'appointment.create', appointmentId: piscine, fields: { title: 'Piscine', date: '2026-11-04', allDay: false, start: '18:00', end: '19:00', repeat: '2week' } },
    // Hors bornes : refusé des deux côtés
    { type: 'appointment.create', appointmentId: bad, fields: { title: 'Trop', date: '2026-11-04', allDay: true, repeat: 'year', repeatInterval: 11 } },
  ].map((op) => ({ id: uuid(), ...op }));
  // Le téléphone, hors ligne
  const phone = emptyState();
  loadSync(phone, { serverTime: NOW, lists: [], listIds: [], items: [], stores: [], aisles: [], history: [], features: { deadlines: true }, appointments: [], appointmentIds: [], appointmentMine: {} });
  for (const op of ops) applyOp(phone, op, { user, now: NOW });
  // Le serveur
  const results = (await lea.post('/api/ops', { ops })).body.results;
  assert.deepEqual(results.map((r) => r.status), [200, 200, 200, 200, 200, 200, 400], JSON.stringify(results));
  assert.equal(results[6].code, 'ops.rdv.intervalleInvalide');
  const server = new Map((await lea.get('/api/sync')).body.appointments.map((a) => [a.id, a]));
  const fields = (x) => ({ date: x.date, start: x.start, place: x.place, repeat: x.repeat, repeatInterval: x.repeatInterval, repeatUntil: x.repeatUntil, repeatCount: x.repeatCount, exceptions: x.exceptions });
  for (const key of [judo, next, piscine]) assert.deepEqual(fields(phone.appointments.get(key)), fields(server.get(key)), key);
  assert.ok(!phone.appointments.has(bad) && !server.has(bad));
  // Ce que vaut chaque série
  const s = (key) => server.get(key);
  assert.deepEqual([s(judo).repeat, s(judo).repeatInterval, s(judo).repeatUntil], ['week', 2, '2026-12-13']);
  assert.deepEqual(s(judo).exceptions, [], 'exception du 23 novembre retirée : plus une fois de la série');
  assert.deepEqual([s(next).date, s(next).repeatInterval, s(next).repeatCount, s(next).place], ['2026-12-14', 3, 4, 'Dojo']);
  assert.deepEqual(s(next).exceptions, [{ date: '2026-12-14', deleted: true }], 'suit la nouvelle série');
  assert.deepEqual([s(piscine).repeat, s(piscine).repeatInterval], ['week', 2]);
  assert.equal(app.db.prepare('SELECT repeat_interval FROM appointments WHERE id = ?').pluck().get(piscine), 2);
  // Calendrier (vue « Liste » et mois) : les fois de la série seulement
  const nextDates = appointmentEntries(phone, { from: '2026-11-01', to: '2027-03-31' }).filter((e) => e.appointment.id === next).map((e) => e.occurrence.date);
  assert.deepEqual(nextDates, ['2027-01-04', '2027-01-25', '2027-02-15'], 'le 14 décembre supprimé ; ensuite toutes les 3 semaines, 4 fois en tout');
  const judoDates = appointmentEntries(phone, { from: '2026-11-01', to: '2027-03-31' }).filter((e) => e.appointment.id === judo).map((e) => e.occurrence.date);
  assert.deepEqual(judoDates, ['2026-11-02', '2026-11-16', '2026-11-30'], 'toutes les 2 semaines, jusqu\'au 13 décembre');
  // Rappel : envoyé pour une fois de la série (4 janvier 2027, 17 h 30), jamais une semaine hors rythme
  const at = (y, m, d, h, min) => new Date(y, m - 1, d, h, min).getTime();
  assert.equal(app.ctx.appointments.takeReminders(at(2026, 12, 28, 17, 45)).filter((r) => r.appointmentId === next).length, 0, 'semaine hors rythme');
  assert.deepEqual(app.ctx.appointments.takeReminders(at(2027, 1, 4, 17, 45)).filter((r) => r.appointmentId === next).map((r) => r.date), ['2027-01-04']);
});

// --- Assistant IA ---

test('assistant IA, tâches : interval accepté (phrase dans la réponse), 2weeks gardé ; interval avec 2weeks ou hors bornes refusé, rien d\'écrit', async (t) => {
  const h = await mcpHousehold(t);
  const c = claude(h, (await connect(h, h.gabriel, PASSWORD, { scope: 'write' })).access_token);
  const added = data(await c.tool('add_items', { list_id: h.ids.maison, items: [
    { name: 'Détartrage', due_date: '2030-01-15', repeat: { every: 'month', interval: 6, month_day: 15 } },
    { name: 'Poubelles', due_date: '2030-01-07', repeat: { every: 'week', interval: 3, weekdays: ['monday', 'thursday'] } },
    { name: 'Filtre', due_date: '2030-01-07', repeat: { every: '2weeks' } },
    { name: 'Chaudière', due_date: '2030-01-07', repeat: { every: 'year', interval: 2 } },
  ] }));
  assert.deepEqual(added.results.map((r) => [r.due_date, r.repeat]), [
    ['2030-01-15', 'Tous les 6 mois, le 15'],
    ['2030-01-07', 'Toutes les 3 semaines, le lundi et le jeudi'],
    ['2030-01-07', 'Toutes les 2 semaines, le lundi'],
    ['2030-01-07', 'Tous les 2 ans'],
  ]);
  const rules = h.app.db.prepare("SELECT name, repeat FROM items WHERE name IN ('Détartrage', 'Poubelles', 'Filtre', 'Chaudière') ORDER BY name").all();
  assert.deepEqual(rules.map((r) => r.repeat), ['2year', '6month:15', '2week:1', '3week:1,4']);
  for (const repeat of [
    { every: '2weeks', interval: 3 },
    { every: 'day', interval: 366 },
    { every: 'week', interval: 53 },
    { every: 'month', interval: 25 },
    { every: 'year', interval: 11 },
    { every: 'month', interval: 0 },
    { every: 'month', interval: '6' },
  ]) {
    assert.equal((await c.tool('add_items', { list_id: h.ids.maison, items: [{ name: 'Essai', due_date: '2030-01-07', repeat }] })).body.error?.code, -32602, JSON.stringify(repeat));
  }
  // « 6months » (nom inventé) : le refus explique la forme attendue
  const wrong = (await c.tool('add_items', { list_id: h.ids.maison, items: [{ name: 'Essai', due_date: '2030-01-07', repeat: { every: '6months' } }] })).body.error;
  assert.equal(wrong?.code, -32602);
  assert.match(wrong.message, /\{ every: "month", interval: 6 \}/);
  assert.equal(h.app.db.prepare("SELECT COUNT(*) FROM items WHERE name = 'Essai'").pluck().get(), 0);
});

test('assistant IA, agenda : create_event avec interval, read_event le rend (every, interval, phrase), update_event le change ; refus hors bornes ou avec 2weeks', async (t) => {
  const h = await mcpHousehold(t);
  const c = claude(h, (await connect(h, h.gabriel, PASSWORD, { scope: 'write' })).access_token);
  const created = data(await c.tool('create_event', { title: 'Contrôle', date: '2026-11-15', all_day: true, repeat: { every: 'month', interval: 6 } }));
  const id = created.event_id;
  assert.ok(id);
  const event = data(await c.tool('read_event', { event_id: id })).event;
  assert.deepEqual(event.repeat, { every: 'month', interval: 6, until: null, count: null, text: 'Tous les 6 mois (le 15)' });
  const listed = data(await c.tool('list_events', { from: '2026-11-01', to: '2027-10-31' })).occurrences.filter((o) => o.event_id === id).map((o) => o.date);
  assert.deepEqual(listed, ['2026-11-15', '2027-05-15']);
  assert.equal((await c.tool('update_event', { event_id: id, scope: 'all', repeat: { every: 'year', interval: 2 } })).body.result?.isError ?? false, false);
  assert.deepEqual(data(await c.tool('read_event', { event_id: id })).event.repeat.text, 'Tous les 2 ans (le 15 novembre)');
  const before = h.app.db.prepare('SELECT COUNT(*) FROM appointments').pluck().get();
  for (const repeat of [{ every: '2weeks', interval: 2 }, { every: 'day', interval: 366 }, { every: 'year', interval: 11 }, { every: 'week', interval: 0 }]) {
    assert.equal((await c.tool('create_event', { title: 'Essai', date: '2026-11-15', all_day: true, repeat })).body.error?.code, -32602, JSON.stringify(repeat));
  }
  const wrong = (await c.tool('create_event', { title: 'Essai', date: '2026-11-15', all_day: true, repeat: { every: '6months' } })).body.error;
  assert.equal(wrong?.code, -32602);
  assert.match(wrong.message, /\{ every: "month", interval: 6 \}/);
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM appointments').pluck().get(), before);
});

// --- Écran ---

test('écran : contrôle « − N + » et unité (repeat-every.js) sans HTML ni curseur mis tout seul ; noms lus ; kit 16.63 identique ; icône i-minus ; service worker', () => {
  const control = read('public/js/screens/repeat-every.js');
  assert.doesNotMatch(control, /innerHTML|insertAdjacentHTML|\.focus\(|style=/);
  assert.match(control, /'aria-label': t\('repetition\.reglage\.moins'\)/);
  assert.match(control, /'aria-label': t\('repetition\.reglage\.plus'\)/);
  assert.match(control, /aria-disabled/);
  assert.equal(translate('fr', 'repetition.reglage.moins'), 'Diminuer');
  assert.equal(translate('fr', 'repetition.reglage.plus'), 'Augmenter');
  assert.equal(translate('en', 'repetition.reglage.moins'), 'Decrease');
  // Les deux écrans s'en servent
  assert.match((read('public/js/screens/list.js') + read('public/js/screens/item-sheet.js')), /repeatEveryControl\(/);
  assert.match(read('public/js/screens/appointment.js'), /repeatEveryControl\(/);
  // Kit : la même section 16.63 dans les deux copies
  const section = (css) => css.slice(css.indexOf('/* 16.63'), css.indexOf('.app--pc .stepper__input'));
  const kit = read('design/listo.css');
  const app = read('public/css/listo.css');
  assert.ok(section(kit).length > 200);
  assert.equal(section(app), section(kit));
  assert.match(read('design/README.md'), /\*\*16\.63\*\*/);
  for (const file of ['design/icons-sprite.html', 'design/components.html', 'public/index.html']) assert.match(read(file), /<symbol id="i-minus"/, file);
  assert.match(read('public/sw.js'), /'\/js\/screens\/repeat-every\.js'/);
});
