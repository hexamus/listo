// Rappels (4 décembre 2026, docs/cadrage-rappels.md) : jusqu'à deux rappels
// sur les tâches, les cartes et les rendez-vous, une seule liste de choix
// (public/js/reminders.js). Ici, le module partagé : formes des règles,
// tri, égalité de moment, moments (fin de mois, 29 février, changement
// d'heure, sans heure), libellés en français et en anglais, vocabulaire
// des assistants IA ; et le garde-fou « une seule liste ».

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  parseReminder, isReminderRule, cleanReminders, sortReminders, sameMoment, readReminders, remindersText, legacyReminders,
  withoutTimeRules, requestedRemindersOf, remindersAfterChange, reminderMoments, momentKey, nextReminderAt, choicesFor,
  rulesFromAssistant, remindersForAssistant, nextReminderForAssistant, reminderLabel, remindersSummary, durationText,
  REMINDER_WORDS, TIMED_CHOICES, DAY_CHOICES,
} from '../public/js/reminders.js';

// Heure de Paris (changements d'heure fin mars et fin octobre) : chaque
// fichier de test tourne dans son propre processus
process.env.TZ = 'Europe/Paris';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const local = (y, m, d, hh, mm) => new Date(y, m - 1, d, hh, mm).getTime();

test('formes : « avant l\'heure » de 0 à 7 jours, de 5 en 5 ; « heure précise » de 0 à 7 jours avant ; rien d\'autre', () => {
  for (const ok of ['b0', 'b5', 'b15', 'b90', 'b1440', 'b10080', 'd0@00:00', 'd0@08:00', 'd1@18:00', 'd7@23:59']) assert.ok(isReminderRule(ok), ok);
  for (const bad of ['b7', 'b10085', 'b-5', 'b05', 'B5', 'b', 'b5 ', 'd8@09:00', 'd1@24:00', 'd1@9:00', 'd1@09:60', 'd-1@09:00', 'x', '', null, undefined, 60, ['b5']]) {
    assert.equal(isReminderRule(bad), false, String(bad));
  }
  assert.deepEqual(parseReminder('b90'), { kind: 'before', minutes: 90 });
  assert.deepEqual(parseReminder('d3@09:15'), { kind: 'day', days: 3, time: '09:15' });
  // La liste commune, dans l'ordre (3.2)
  assert.deepEqual(choicesFor(true), ['b0', 'b15', 'b30', 'b60', 'b120', 'b1440']);
  assert.deepEqual(choicesFor(false), ['d1@18:00', 'd0@08:00']);
  assert.deepEqual([TIMED_CHOICES, DAY_CHOICES], [choicesFor(true), choicesFor(false)]);
});

test('cleanReminders : deux au plus, distincts, « avant l\'heure » seulement avec une heure, rangés du plus tôt au plus tard', () => {
  const timed = { hasTime: true, time: '18:00' };
  assert.deepEqual(cleanReminders(null, timed), { rules: [] });
  assert.deepEqual(cleanReminders([], timed), { rules: [] });
  assert.deepEqual(cleanReminders('', timed), { error: 'ops.rappelInvalide' }, 'une liste, jamais un texte');
  assert.deepEqual(cleanReminders(['b0', 'b1440'], timed), { rules: ['b1440', 'b0'] });
  assert.deepEqual(cleanReminders(['b60', 'b120'], timed), { rules: ['b120', 'b60'] });
  assert.deepEqual(cleanReminders('b60', timed), { error: 'ops.rappelInvalide' });
  assert.deepEqual(cleanReminders(['b30', 'd0@08:00'], timed), { rules: ['d0@08:00', 'b30'] });
  assert.deepEqual(cleanReminders(['d0@08:00', 'd1@18:00'], { hasTime: false }), { rules: ['d1@18:00', 'd0@08:00'] });
  // Refus
  assert.deepEqual(cleanReminders(['b0', 'b15', 'b30'], timed), { error: 'ops.rappelInvalide' }, 'trois règles');
  assert.deepEqual(cleanReminders(['b7'], timed), { error: 'ops.rappelInvalide' });
  assert.deepEqual(cleanReminders(['d8@09:00'], timed), { error: 'ops.rappelInvalide' });
  assert.deepEqual(cleanReminders({ rules: ['b0'] }, timed), { error: 'ops.rappelInvalide' });
  assert.deepEqual(cleanReminders(['b60', 'b60'], timed), { error: 'ops.rappelsIdentiques' }, 'deux fois la même');
  assert.deepEqual(cleanReminders(['b1440', 'd1@18:00'], timed), { error: 'ops.rappelsIdentiques' }, 'même moment pour une échéance à 18:00');
  assert.deepEqual(cleanReminders(['b1440', 'd1@18:00'], { hasTime: true, time: '17:00' }), { rules: ['b1440', 'd1@18:00'] }, 'à 17:00 : deux moments');
  assert.deepEqual(cleanReminders(['b0', 'd0@18:00'], timed), { error: 'ops.rappelsIdentiques' });
  assert.deepEqual(cleanReminders(['b60'], { hasTime: false }), { error: 'ops.rappelSansHeure' });
  // Égalité et tri
  assert.equal(sameMoment('b120', 'd0@16:00', { time: '18:00' }), true);
  assert.equal(sameMoment('b120', 'd0@16:00', { time: '19:00' }), false);
  assert.deepEqual(sortReminders(['b0', 'd2@09:00', 'b1440'], { time: '18:00' }), ['d2@09:00', 'b1440', 'b0']);
});

test('base, ancien champ, heure retirée : lecture sans erreur, « Toute la journée » 1440 = la veille à 18:00', () => {
  assert.equal(remindersText(['b1440', 'b0']), 'b1440,b0');
  assert.equal(remindersText([]), null);
  assert.deepEqual(readReminders('b1440,b0'), ['b1440', 'b0']);
  assert.deepEqual(readReminders('b7,b60'), ['b60'], 'une règle abîmée est ignorée');
  assert.deepEqual(readReminders('b5,b10,b15'), ['b5', 'b10'], 'jamais plus de deux');
  assert.deepEqual(readReminders(null), []);
  assert.deepEqual(legacyReminders(60), ['b60']);
  assert.deepEqual(legacyReminders(null), []);
  assert.deepEqual(legacyReminders(1440, { allDay: true }), ['d1@18:00']);
  assert.equal(cleanReminders(legacyReminders('60'), { hasTime: true, time: '18:00' }).error, 'ops.rappelInvalide');
  assert.deepEqual(requestedRemindersOf({ remindBefore: 15 }), ['b15']);
  assert.deepEqual(requestedRemindersOf({ reminders: ['b0'], remindBefore: 15 }), ['b0'], 'le nouveau champ d\'abord');
  assert.equal(requestedRemindersOf({}), undefined);
  assert.deepEqual(withoutTimeRules(['b60', 'd1@18:00']), ['d1@18:00']);
  // Après une modification : heure effacée, date effacée, rappels inchangés
  assert.deepEqual(remindersAfterChange({ current: ['b60', 'd1@18:00'], dueDate: '2026-12-10', dueTime: null }), { rules: ['d1@18:00'] });
  assert.deepEqual(remindersAfterChange({ current: ['b60'], dueDate: null, dueTime: null }), { rules: [] });
  assert.deepEqual(remindersAfterChange({ requested: ['d1@18:00'], dueDate: null, dueTime: null }), { error: 'ops.rappelInvalide' });
  assert.deepEqual(remindersAfterChange({ requested: ['b0', 'b1440'], dueDate: '2026-12-10', dueTime: '09:00' }), { rules: ['b1440', 'b0'] });
});

test('moments : fin de mois, 29 février, changement d\'heure (minutes réelles ou heure de l\'horloge), sans heure', () => {
  assert.deepEqual(reminderMoments(['d1@09:00'], '2026-03-01', null), [local(2026, 2, 28, 9, 0)], 'la veille du 1er mars');
  assert.deepEqual(reminderMoments(['d3@09:00'], '2027-01-02', '10:00'), [local(2026, 12, 30, 9, 0)], 'changement d\'année');
  assert.deepEqual(reminderMoments(['d1@18:00'], '2028-03-01', null), [local(2028, 2, 29, 18, 0)], '29 février');
  assert.deepEqual(reminderMoments(['b1440'], '2028-02-29', '10:00'), [local(2028, 2, 28, 10, 0)]);
  // Heure d'été (29 mars 2026, 2:00 → 3:00) : « 24 h avant » compte 24 h
  // réelles, « la veille à 18:00 » reste à 18:00
  const [before] = reminderMoments(['b1440'], '2026-03-29', '18:00');
  assert.equal(new Date(before).getHours(), 17, '24 h réelles avant 18:00, l\'heure a avancé dans la nuit');
  assert.equal(new Date(before).getDate(), 28);
  assert.deepEqual(reminderMoments(['d1@18:00'], '2026-03-29', '18:00'), [local(2026, 3, 28, 18, 0)]);
  // Heure d'hiver (25 octobre 2026) : l'inverse
  assert.equal(new Date(reminderMoments(['b1440'], '2026-10-25', '18:00')[0]).getHours(), 19);
  // Sans heure : seulement « heure précise »
  assert.deepEqual(reminderMoments(['b60', 'd0@08:00'], '2026-12-10', null), [local(2026, 12, 10, 8, 0)]);
  assert.deepEqual(reminderMoments(['b60'], 'demain', '10:00'), []);
  // Clé d'un moment, prochain rappel
  assert.equal(momentKey(local(2026, 12, 9, 18, 0)), '2026-12-09T18:00');
  assert.equal(nextReminderAt(['b1440', 'b0'], '2026-12-10', '18:00', local(2026, 12, 10, 9, 0)), local(2026, 12, 10, 18, 0));
  assert.equal(nextReminderAt(['b1440'], '2026-12-10', '18:00', local(2026, 12, 10, 9, 0)), null, 'déjà passé');
  assert.equal(nextReminderForAssistant(['b1440', 'b0'], '2026-12-10', '18:00', local(2026, 12, 9, 9, 0)), '2026-12-09T18:00');
});

test('libellés : longs, courts, sans l\'heure, résumés ; français et anglais, pluriels de la langue', () => {
  const fr = (rule, options) => reminderLabel(rule, { locale: 'fr', ...options });
  const en = (rule, options) => reminderLabel(rule, { locale: 'en', ...options });
  assert.deepEqual(['b0', 'b15', 'b30', 'b60', 'b120', 'b1440'].map((rule) => fr(rule)),
    ['À l\'heure', '15 min avant', '30 min avant', '1 h avant', '2 h avant', 'La veille (24 h avant)']);
  assert.deepEqual(['b0', 'b15', 'b60', 'b120', 'b1440'].map((rule) => en(rule)),
    ['At the time', '15 min before', '1 hour before', '2 hours before', 'The day before (24 hours)']);
  assert.equal(fr('b90'), '1 h 30 avant');
  assert.equal(en('b90'), '1 h 30 min before');
  assert.equal(fr('b2880'), '2 jours avant');
  assert.equal(en('b2880'), '2 days before');
  assert.equal(fr('b1445'), '24 h 05 avant');
  assert.equal(fr('d1@18:00'), 'La veille à 18:00');
  assert.equal(en('d1@18:00'), 'The day before at 6:00 PM');
  assert.equal(fr('d0@08:00'), 'Le jour même à 8:00');
  assert.equal(fr('d3@09:00'), '3 jours avant à 9:00');
  assert.equal(en('d3@09:00'), '3 days before at 9:00 AM');
  // Courts (résumés) et sans l'heure (« Toute la journée »)
  assert.equal(fr('b1440', { short: true }), 'la veille');
  assert.equal(fr('b0', { short: true }), 'à l\'heure');
  assert.equal(fr('d1@18:00', { dayOnly: true }), 'la veille');
  assert.equal(fr('d0@08:00', { dayOnly: true }), 'le jour même');
  assert.equal(en('d2@08:00', { dayOnly: true }), '2 days before');
  assert.equal(fr(null), 'Aucun');
  // Résumés : un texte, deux valeurs réunies par la langue (jamais collées)
  assert.equal(remindersSummary(['b1440', 'b0'], { locale: 'fr' }), 'rappels la veille et à l\'heure');
  assert.equal(remindersSummary(['b1440', 'b0'], { locale: 'en' }), 'reminders the day before and at the time');
  assert.equal(remindersSummary(['b60'], { locale: 'fr', capital: true }), 'Rappel 1 h avant');
  assert.equal(remindersSummary(['d1@18:00', 'd0@08:00'], { locale: 'fr', capital: true, dayOnly: true }), 'Rappels la veille et le jour même');
  assert.equal(remindersSummary([], { locale: 'fr' }), '');
  assert.equal(durationText(45, { locale: 'fr' }), '45 min');
  assert.equal(durationText(60, { locale: 'en' }), '1 hour');
});

test('assistants IA : un seul vocabulaire (mots, { minutes_before }, { days_before, at }), lu dans reminders.js', () => {
  assert.deepEqual(REMINDER_WORDS, ['at_time', '15min', '30min', '1h', '2h', 'day_before', 'same_day']);
  const timed = { hasTime: true, time: '18:00' };
  assert.deepEqual(rulesFromAssistant(['day_before', 'at_time'], timed), { rules: ['b1440', 'b0'] });
  assert.deepEqual(rulesFromAssistant([{ minutes_before: 90 }], timed), { rules: ['b90'] });
  assert.deepEqual(rulesFromAssistant([{ days_before: 1, at: '09:00' }, 'at_time'], timed), { rules: ['d1@09:00', 'b0'] });
  assert.deepEqual(rulesFromAssistant(null, timed), { rules: [] });
  assert.deepEqual(rulesFromAssistant([], timed), { rules: [] });
  // Sans heure : « day_before » = la veille à 18:00, « same_day » = le jour même à 8:00
  assert.deepEqual(rulesFromAssistant(['day_before', 'same_day'], { hasTime: false }), { rules: ['d1@18:00', 'd0@08:00'] });
  // Refus (texte en français, rien d'écrit)
  assert.match(rulesFromAssistant(['1h', 'at_time', '2h'], timed).error, /Deux rappels au plus/);
  assert.match(rulesFromAssistant(['tomorrow'], timed).error, /mot inconnu/);
  assert.match(rulesFromAssistant('1h', timed).error, /^reminders/);
  assert.match(rulesFromAssistant(['1h'], { hasTime: false }).error, /demande une heure/);
  assert.match(rulesFromAssistant(['day_before', { minutes_before: 1440 }], timed).error, /même moment/);
  // Lecture : mot quand c'est un choix de la liste, objet sinon
  assert.deepEqual(remindersForAssistant(['b1440', 'b0'], { hasTime: true }), ['day_before', 'at_time']);
  assert.deepEqual(remindersForAssistant(['b90', 'd2@09:00'], { hasTime: true }), [{ minutes_before: 90 }, { days_before: 2, at: '09:00' }]);
  assert.deepEqual(remindersForAssistant(['d1@18:00', 'd0@08:00'], { hasTime: false }), ['day_before', 'same_day']);
  assert.deepEqual(remindersForAssistant(['d1@18:00'], { hasTime: true }), [{ days_before: 1, at: '18:00' }], 'avec une heure, « day_before » est 24 h avant');
});

test('garde-fou : une seule liste de rappels (reminders.js) ; tâches, cartes, rendez-vous et assistants IA la lisent', () => {
  for (const file of ['public/js/due-time.js', 'public/js/appointments.js', 'public/js/projects.js', 'public/js/screens/list.js', 'public/js/screens/item-sheet.js', 'public/js/screens/project-card.js', 'public/js/screens/appointment.js']) {
    const code = read(file);
    assert.doesNotMatch(code, /\bREMINDERS\b|APPOINTMENT_REMINDERS|\b1440\b/, `${file} : une liste de rappels à lui`);
  }
  for (const file of ['public/js/screens/item-sheet.js', 'public/js/screens/project-card.js', 'public/js/screens/appointment.js']) {
    assert.match(read(file), /from '\.\/reminders-field\.js'/, `${file} : le même champ « Rappel »`);
  }
  for (const file of ['server/mcp-tools.js', 'server/mcp-projects.js', 'server/mcp-agenda.js']) {
    assert.match(read(file), /import \{ ASSISTANT_REMINDERS_SCHEMA, REMINDER_WORDS, rulesFromAssistant, remindersForAssistant[^}]*\} from '\.\.\/public\/js\/reminders\.js';/, file);
  }
  // Le service worker garde les nouveaux fichiers
  const sw = read('public/sw.js');
  for (const file of ['/js/reminders.js', '/js/screens/reminders-field.js', '/js/i18n/fr/rappels.js', '/js/i18n/en/rappels.js']) assert.ok(sw.includes(`'${file}'`), file);
});
