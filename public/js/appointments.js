// Rendez-vous de l'Agenda (décisions du propriétaire du 1er décembre 2026,
// docs/cadrage-agenda.md, étape 2) : règles communes au téléphone et au
// serveur. Ce module ne touche ni à l'écran ni au réseau : le serveur
// (server/appointments.js, server/notify.js) et le téléphone
// (appointment-store.js, deadlines.js, écrans de l'Agenda) appliquent ainsi
// exactement les mêmes règles, testées automatiquement
// (test/appointments.test.js).
//
// Un rendez-vous n'est lié à aucune liste et ne se coche jamais. Il a :
// - un titre (1 à 200 caractères), une date « AAAA-MM-JJ » (la première
//   fois pour une répétition) ;
// - un nombre de jours (days, 1 au départ : le même jour ; jusqu'à 366 ;
//   décisions du 14 décembre 2026, design/plusieurs-jours) : « Du » est la
//   date, « Au » la date + days - 1. Le rendez-vous compte chaque jour où
//   il est présent (pastille, tuile, résumé du matin, calendrier) ;
// - « Toute la journée », ou une heure de début « HH:MM » (le premier
//   jour) et une heure de fin facultative (le dernier jour ; après le
//   début quand c'est le même jour) ;
// - un lieu et une note facultatifs (texte simple, jamais un lien appelé) ;
// - une répétition facultative : « tous les N » (repeatInterval, 1 :
//   chaque ; décision du 3 décembre 2026) 'day' (jours, 1 à 365), 'week'
//   (semaines, le même jour, 1 à 52), 'month' (mois, le même jour ; le
//   31 : le dernier jour des mois plus courts ; 1 à 24), 'year' (ans ; le
//   29 février : le 28 les autres années ; 1 à 10), avec une fin : jamais,
//   le … (une date comprise) ou après N fois (2 à 500). '2week' (« toutes
//   les 2 semaines », d'avant le 3 décembre 2026, changé par la migration
//   57) se lit encore 'week' tous les 2 ;
// - jusqu'à deux rappels (décisions du 4 décembre 2026,
//   docs/cadrage-rappels.md) : des règles de la liste commune
//   (public/js/reminders.js, la même que les tâches et les cartes) ; pour
//   « Toute la journée », seulement des rappels « à une heure précise »
//   (la veille à 18:00, le jour même à 8:00, ou personnalisé).
//
// Fois d'une répétition (« occurrences ») : calculées ici seulement, par
// leur rang depuis la première fois (jamais de pas à pas d'un jour sur
// l'autre), en dates sans heure ni fuseau (Date.UTC) : un changement
// d'heure ne décale jamais un jour. Une fois peut avoir une EXCEPTION
// (« Ce rendez-vous seulement ») : supprimée, ou modifiée (titre, heures,
// lieu, note, et même sa date : déplacée). Une exception est rangée sous la
// date d'origine de la fois.
//
// Droits (comme les listes) : 'owner' (propriétaire : tout, partager et
// supprimer compris), 'edit' (« Peut modifier » : les champs et la
// répétition, jamais partager ni supprimer), 'read' (« Lecture seule » :
// lire). Toute autre personne, l'Admin compris : rien (404 côté serveur).

import { cleanReminders, legacyReminders, reminderMoments, withoutTimeRules } from './reminders.js';

export const APPOINTMENT_TITLE_MAX = 200;
export const APPOINTMENT_PLACE_MAX = 200;
export const APPOINTMENT_NOTE_MAX = 2000;
export const APPOINTMENTS_MAX = 1000;        // par propriétaire, corbeille comprise
export const APPOINTMENT_MEMBERS_MAX = 50;   // personnes avec qui il est partagé, au plus
export const APPOINTMENT_TRASH_DAYS = 30;    // ensuite, effacé par le ménage
export const APPOINTMENT_DAYS_MAX = 366;     // jours d'un rendez-vous sur plusieurs jours, au plus
export const EXCEPTIONS_MAX = 500;           // fois modifiées ou supprimées d'une série, au plus
export const REPEAT_COUNT_MIN = 2;
export const REPEAT_COUNT_MAX = 500;
// Opérations des rendez-vous écrites, au plus, par heure et par compte
// (route POST /api/ops ; un téléphone n'en envoie que quelques-unes)
export const APPOINTMENT_WRITES_PER_HOUR = 600;

// Répétitions (mêmes noms et mêmes bornes de « tous les N » que celles
// des tâches, repeat.js)
export const APPOINTMENT_REPEATS = ['day', 'week', 'month', 'year'];
export const REPEAT_INTERVAL_MAX = { day: 365, week: 52, month: 24, year: 10 };
// Droits donnés au partage, comme les listes (appointment_members.access)
export const APPOINTMENT_ACCESS = ['modification', 'lecture'];
// Portées d'une modification ou d'une suppression d'un rendez-vous qui se
// répète : « Ce rendez-vous seulement », « Celui-ci et les suivants », « Tous »
export const APPOINTMENT_SCOPES = ['this', 'following', 'all'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value) => typeof value === 'string' && UUID.test(value);

// --- Dates « AAAA-MM-JJ » (temps universel : aucun fuseau) ---

const pad = (n) => String(n).padStart(2, '0');
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const isTime = (value) => typeof value === 'string' && TIME_RE.test(value);
// Une vraie date (« 2026-02-30 » : non), entre 1900 et 2200
export function isDate(value) {
  const match = typeof value === 'string' ? DAY_RE.exec(value) : null;
  if (!match) return false;
  const [y, m, d] = match.slice(1).map(Number);
  if (y < 1900 || y > 2200) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}
const utc = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const keyOfUtc = (ms) => {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
};
const DAY_MS = 24 * 60 * 60 * 1000;
export const plusDays = (key, n) => keyOfUtc(utc(key) + n * DAY_MS);
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / DAY_MS);
const daysIn = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate(); // month : 1 à 12
// Jour de la semaine, 1 = lundi … 7 = dimanche
export const weekdayOf = (key) => ((new Date(utc(key)).getUTCDay() + 6) % 7) + 1;

// Unité et pas d'une répétition : { unit, step } (step : N de « tous les
// N », 1 au moins). '2week' (d'avant la migration 57) : des semaines,
// deux fois le pas. Un pas absent ou faux : 1.
export function stepOf(repeat, interval = 1) {
  const n = Number.isInteger(interval) && interval >= 1 ? interval : 1;
  return repeat === '2week' ? { unit: 'week', step: 2 * n } : { unit: repeat, step: n };
}
// Le pas d'un rendez-vous (1 sans répétition)
const intervalOf = (appointment) => appointment?.repeatInterval ?? 1;

// Date de la fois de rang index (0 : la première), sans tenir compte de la
// fin ni des exceptions ; interval : N de « tous les N ». Tous les N mois :
// le même jour que la première fois, ou le dernier jour d'un mois plus
// court ; tous les N ans : de même (29 février → 28 février).
export function dateAtIndex(start, repeat, index, interval = 1) {
  if (!repeat || index === 0) return start;
  const [y, m, d] = start.split('-').map(Number);
  const { unit, step } = stepOf(repeat, interval);
  const n = index * step;
  switch (unit) {
    case 'day': return plusDays(start, n);
    case 'week': return plusDays(start, 7 * n);
    case 'month': {
      const months = (m - 1) + n;
      const year = y + Math.floor(months / 12);
      const month = (months % 12) + 1;
      return `${year}-${pad(month)}-${pad(Math.min(d, daysIn(year, month)))}`;
    }
    case 'year': return `${y + n}-${pad(m)}-${pad(Math.min(d, daysIn(y + n, m)))}`;
    default: return start;
  }
}

// Rang de la date dans la série (sans la fin), ou -1 si elle n'en est pas
export function indexOfDate(start, repeat, key, interval = 1) {
  if (!isDate(key) || key < start) return -1;
  if (!repeat) return key === start ? 0 : -1;
  const { unit, step } = stepOf(repeat, interval);
  const days = daysBetween(start, key);
  let units;
  switch (unit) {
    case 'day': units = days; break;
    case 'week': units = days % 7 === 0 ? days / 7 : -1; break;
    case 'month': {
      const [y, m] = key.split('-').map(Number);
      const [sy, sm] = start.split('-').map(Number);
      units = (y - sy) * 12 + (m - sm);
      break;
    }
    case 'year': units = Number(key.slice(0, 4)) - Number(start.slice(0, 4)); break;
    default: return -1;
  }
  if (units < 0 || units % step !== 0) return -1;
  const index = units / step;
  return dateAtIndex(start, repeat, index, interval) === key ? index : -1;
}

// Nombre de jours d'un pas, au plus court et au plus long (recherche d'un
// rang à partir d'une date : jamais de pas à pas d'un jour sur l'autre)
function stepDays(repeat, interval, { longest }) {
  const { unit, step } = stepOf(repeat, interval);
  const per = { day: 1, week: 7, month: longest ? 31 : 28, year: longest ? 366 : 365 }[unit] ?? 1;
  return per * step;
}

// Nombre de jours au plus d'un rendez-vous qui se répète : moins que
// l'écart entre deux fois (deux fois ne partagent jamais un jour). Tous
// les jours : 1 jour par pas ; toutes les semaines : 7 ; tous les mois :
// 28 (le mois le plus court) ; tous les ans : 365.
export const repeatDaysMax = (repeat, interval = 1) => stepDays(repeat, interval, { longest: false });

// Nombre de jours d'un rendez-vous ou d'une exception (1 : le même jour ;
// une valeur absente ou fausse : 1)
const daysOf = (thing) => (Number.isInteger(thing?.days) && thing.days >= 1 ? thing.days : 1);

// Rang au-delà duquel la série s'arrête (exclu), ou Infinity : « après N
// fois » (count), « le … » (until, compris), ou jamais
function endIndexOf(appointment) {
  const { date, repeat, repeatCount, repeatUntil } = appointment;
  const interval = intervalOf(appointment);
  if (!repeat) return 1;
  if (Number.isInteger(repeatCount) && repeatCount > 0) return repeatCount;
  if (isDate(repeatUntil)) {
    if (repeatUntil < date) return 1;
    // Premier rang dont la date passe la fin (recherche simple, bornée)
    let index = Math.floor(daysBetween(date, repeatUntil) / stepDays(repeat, interval, { longest: false })) + 1;
    while (index > 0 && dateAtIndex(date, repeat, index - 1, interval) > repeatUntil) index -= 1;
    while (dateAtIndex(date, repeat, index, interval) <= repeatUntil) index += 1;
    return index;
  }
  return Infinity;
}

// La date est-elle une fois (d'origine) de la série, fin comprise ?
export function isSeriesDate(appointment, key) {
  const index = indexOfDate(appointment.date, appointment.repeat ?? null, key, intervalOf(appointment));
  return index >= 0 && index < endIndexOf(appointment);
}

// Nombre de fois d'une série qui se termine (« après N fois » ou « le … »),
// ou null pour une série sans fin (et 1 sans répétition)
export function occurrenceCount(appointment) {
  const end = endIndexOf(appointment);
  return Number.isFinite(end) ? end : null;
}

// Dernière date d'une série qui se termine, ou null
export function lastDate(appointment) {
  const end = endIndexOf(appointment);
  return Number.isFinite(end) ? dateAtIndex(appointment.date, appointment.repeat ?? null, end - 1, intervalOf(appointment)) : null;
}

// Les champs d'une fois : ceux de la série, remplacés par ceux de son
// exception. exception : { date, deleted, title?, newDate?, days?,
// allDay?, start?, end?, place?, note? } (absents ou null : ceux de la
// série ; une chaîne vide pour end, place ou note : retiré pour cette
// fois). Une fois sur plusieurs jours a endDate, son dernier jour (null :
// le même jour).
function occurrenceOf(appointment, original, exception) {
  const pick = (field, value) => (exception && exception[field] !== undefined && exception[field] !== null ? exception[field] : value);
  const allDay = Boolean(pick('allDay', appointment.allDay));
  const start = allDay ? null : pick('start', appointment.start) || null;
  const end = allDay ? null : pick('end', appointment.end) || null;
  const date = pick('newDate', original);
  const days = daysOf({ days: pick('days', daysOf(appointment)) });
  return {
    appointmentId: appointment.id,
    original,
    date,
    days,
    endDate: days > 1 ? plusDays(date, days - 1) : null,
    title: pick('title', appointment.title),
    allDay,
    start,
    // Le même jour : une fin après le début ; sur plusieurs jours, la fin
    // est le dernier jour, à n'importe quelle heure
    end: start && end && (days > 1 || end > start) ? end : null,
    place: pick('place', appointment.place ?? '') || '',
    note: pick('note', appointment.note ?? '') || '',
    changed: Boolean(exception && !exception.deleted),
  };
}

// Dernier jour d'une fois (son jour, ou le dernier d'une fois sur
// plusieurs jours)
export const lastDayOf = (occurrence) => occurrence.endDate ?? occurrence.date;
// La fois est-elle présente un jour entre from et to (compris) ?
const overlaps = (occurrence, from, to) => occurrence.date <= to && lastDayOf(occurrence) >= from;
// Rang d'un jour dans une fois sur plusieurs jours (« Jour 3 sur 5 ») :
// { day, total }, ou null pour une fois d'un seul jour ou un jour hors de la fois
export function dayOfOccurrence(occurrence, key) {
  if (!occurrence || occurrence.days <= 1 || !isDate(key) || !overlaps(occurrence, key, key)) return null;
  return { day: daysBetween(occurrence.date, key) + 1, total: occurrence.days };
}
// Les jours où une fois est présente, entre from et to (compris)
export function daysOfOccurrence(occurrence, from, to) {
  const out = [];
  const first = occurrence.date > from ? occurrence.date : from;
  const last = lastDayOf(occurrence) < to ? lastDayOf(occurrence) : to;
  for (let key = first; key <= last; key = plusDays(key, 1)) out.push(key);
  return out;
}

const exceptionsOf = (appointment) => new Map((appointment.exceptions ?? []).map((e) => [e.date, e]));

// Fois du rendez-vous présentes entre from et to (compris) : celles qui
// commencent dans la période, et celles sur plusieurs jours commencées
// avant qui y sont encore. Dans l'ordre des dates de début. Une fois
// supprimée n'y est pas ; une fois déplacée y est à sa nouvelle date (même
// si sa date d'origine est hors de la période). Au plus max fois.
export function occurrencesBetween(appointment, from, to, { max = 1000 } = {}) {
  if (!appointment || !isDate(appointment.date) || !isDate(from) || !isDate(to) || to < from) return [];
  const repeat = appointment.repeat ?? null;
  const interval = intervalOf(appointment);
  const exceptions = exceptionsOf(appointment);
  const end = endIndexOf(appointment);
  const out = [];
  const seen = new Set();
  // Une fois sur plusieurs jours commencée avant from peut y être encore :
  // les dates d'origine sont cherchées depuis from - (jours au plus - 1)
  let longest = daysOf(appointment);
  for (const exception of exceptions.values()) longest = Math.max(longest, daysOf(exception));
  const since = longest > 1 ? plusDays(from, -(longest - 1)) : from;
  // Rangs dont la date d'origine est dans la période
  let index = 0;
  if (repeat && since > appointment.date) {
    index = Math.max(0, Math.floor(daysBetween(appointment.date, since) / stepDays(repeat, interval, { longest: true })) - 1);
  }
  for (; index < end && out.length < max; index += 1) {
    const original = dateAtIndex(appointment.date, repeat, index, interval);
    if (original > to) break;
    if (original < since) continue;
    seen.add(original);
    const exception = exceptions.get(original);
    if (exception?.deleted) continue;
    const occurrence = occurrenceOf(appointment, original, exception);
    if (overlaps(occurrence, from, to)) out.push(occurrence);
    if (!repeat) break;
  }
  // Fois déplacées dans la période depuis une date d'origine hors de la période
  for (const exception of exceptions.values()) {
    if (exception.deleted || !exception.newDate || seen.has(exception.date)) continue;
    if (!isSeriesDate(appointment, exception.date)) continue;
    const occurrence = occurrenceOf(appointment, exception.date, exception);
    if (overlaps(occurrence, from, to)) out.push(occurrence);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || timeKey(a).localeCompare(timeKey(b)));
}

// Une fois précise (par sa date d'origine), ou null (pas une fois de la
// série, ou supprimée)
export function occurrenceAt(appointment, original) {
  if (!appointment || !isSeriesDate(appointment, original)) return null;
  const exception = exceptionsOf(appointment).get(original);
  if (exception?.deleted) return null;
  return occurrenceOf(appointment, original, exception);
}

// Nombre de jours où chercher les prochaines fois : 3 ans, ou trois pas
// pour un pas plus long (tous les 10 ans : 30 ans)
export function searchDays(appointment) {
  const span = 3 * 366;
  return appointment?.repeat ? Math.max(span, 3 * stepDays(appointment.repeat, intervalOf(appointment), { longest: true })) : span;
}

// Prochaine fois à partir de today (compris : une fois d'aujourd'hui reste
// jusqu'à minuit, même passée ; une fois sur plusieurs jours en cours
// aujourd'hui aussi), ou null. Cherche sur searchDays.
export function nextOccurrence(appointment, today) {
  if (!appointment || !isDate(today)) return null;
  const to = plusDays(today, searchDays(appointment));
  return occurrencesBetween(appointment, today, to, { max: 1 + (appointment.exceptions?.length ?? 0) })[0] ?? null;
}

// Rendez-vous « à venir » (fichier .ics de l'Agenda) : ceux qui ont encore
// une fois aujourd'hui ou plus tard (une série entière, même commencée
// avant). Une seule règle, pour le nombre montré et le fichier.
export function upcomingAppointments(appointments, today) {
  return (appointments ?? []).filter((a) => a && !a.deletedAt && nextOccurrence(a, today));
}

// Clé de tri d'une fois dans sa journée : « Toute la journée » d'abord
// (''), puis l'heure de début
export const timeKey = (occurrence) => (occurrence.allDay ? '' : occurrence.start ?? '');

// Une fois est-elle terminée ? Son dernier jour passé : oui ; avant son
// dernier jour : non ; son dernier jour : heure de fin dépassée (sinon,
// pour une fois d'un seul jour, l'heure de début) ; « Toute la journée »,
// ou plusieurs jours sans heure de fin : jamais avant minuit.
export function isFinished(occurrence, today, now) {
  if (!occurrence) return false;
  const last = lastDayOf(occurrence);
  if (last < today) return true;
  if (last > today || occurrence.allDay) return false;
  const until = occurrence.end ?? (occurrence.days > 1 ? null : occurrence.start);
  return isTime(until) && isTime(now) && until <= now;
}

// Nombre de fois présentes ce jour-là parmi des rendez-vous (pastille
// verte « Aujourd'hui », tuile de l'Accueil, résumé du matin : la même
// règle partout ; terminées comprises ; une fois sur plusieurs jours
// compte chaque jour où elle est présente)
export function countOn(appointments, day) {
  let count = 0;
  for (const appointment of appointments) count += occurrencesBetween(appointment, day, day).length;
  return count;
}

// --- Rappels ---

// Moments des rappels d'une fois (millisecondes, heure locale de la machine
// qui calcule), avec les règles de la série (public/js/reminders.js) : une
// fois déplacée (« Ce rendez-vous seulement ») les calcule sur sa nouvelle
// date et sa nouvelle heure ; « Toute la journée » : seulement les rappels
// « à une heure précise »
export const occurrenceReminderMoments = (occurrence, rules) => (occurrence
  ? reminderMoments(rules, occurrence.date, occurrence.allDay ? null : occurrence.start) : []);

// --- Droits ---

// Ce que permet un droit ('owner', 'edit', 'read', ou null)
export function appointmentRights(access) {
  const owner = access === 'owner';
  const edit = owner || access === 'edit';
  return {
    see: Boolean(access),
    edit,                     // champs, répétition, une fois, les suivantes, toutes
    delete: owner,            // corbeille, une fois, les suivantes
    share: owner,             // personnes et droits (en ligne)
    restore: owner,           // corbeille : restaurer, supprimer définitivement
    leave: Boolean(access) && !owner,
  };
}

// --- Champs (vérifiés par le serveur, préparés par le téléphone) ---

// Texte d'une ligne : retours à la ligne remplacés par des espaces, sans
// caractères de contrôle, espaces du bord retirés
export function cleanLine(value) {
  if (typeof value !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  return value.normalize('NFC').replace(/[\r\n\t]+/g, ' ').replace(/[\u0000-\u001f\u007f]/g, '').trim();
}
// Note : retours à la ligne gardés, autres caractères de contrôle retirés
export function cleanNote(value) {
  if (typeof value !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  return value.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim();
}

// Problème d'un rendez-vous complet (après une création ou une
// modification) : le nom du texte de refus (public/js/i18n/fr/ops.js), ou
// null. a : { title, date, days, allDay, start, end, place, note, repeat,
// repeatInterval, repeatUntil, repeatCount, reminders } (days absent : 1).
export function appointmentProblem(a) {
  if (typeof a.title !== 'string' || !a.title.length) return 'ops.rdv.titreManquant';
  if ([...a.title].length > APPOINTMENT_TITLE_MAX) return 'ops.rdv.titreTropLong';
  if (!isDate(a.date)) return 'ops.rdv.dateInvalide';
  // Plusieurs jours : 1 à 366, et « Au » encore une vraie date
  const days = a.days ?? 1;
  if (!Number.isInteger(days) || days < 1 || days > APPOINTMENT_DAYS_MAX || !isDate(plusDays(a.date, days - 1))) return 'ops.rdv.joursInvalides';
  if (typeof a.allDay !== 'boolean') return 'ops.rdv.journeeInvalide';
  if (a.allDay) {
    if (a.start !== null || a.end !== null) return 'ops.rdv.heuresJournee';
  } else {
    if (!isTime(a.start)) return 'ops.rdv.debutInvalide';
    // Le même jour, la fin après le début ; sur plusieurs jours, la fin est
    // le dernier jour, à n'importe quelle heure
    if (a.end !== null && (!isTime(a.end) || (days === 1 && a.end <= a.start))) return 'ops.rdv.finInvalide';
  }
  if (typeof a.place !== 'string' || [...a.place].length > APPOINTMENT_PLACE_MAX) return 'ops.rdv.lieuInvalide';
  if (typeof a.note !== 'string' || [...a.note].length > APPOINTMENT_NOTE_MAX) return 'ops.rdv.noteInvalide';
  if (a.repeat !== null && !APPOINTMENT_REPEATS.includes(a.repeat)) return 'ops.rdv.repetitionInvalide';
  // Tous les N : 1 sans répétition ; sinon dans les bornes de l'unité
  const interval = a.repeatInterval ?? 1;
  if (!Number.isInteger(interval) || interval < 1 || interval > (a.repeat === null ? 1 : REPEAT_INTERVAL_MAX[a.repeat])) return 'ops.rdv.intervalleInvalide';
  if (a.repeat === null && (a.repeatUntil !== null || a.repeatCount !== null)) return 'ops.rdv.finRepetitionInvalide';
  if (a.repeatUntil !== null && a.repeatCount !== null) return 'ops.rdv.finRepetitionInvalide';
  if (a.repeatUntil !== null && (!isDate(a.repeatUntil) || a.repeatUntil < a.date)) return 'ops.rdv.finRepetitionInvalide';
  if (a.repeatCount !== null && (!Number.isInteger(a.repeatCount) || a.repeatCount < REPEAT_COUNT_MIN || a.repeatCount > REPEAT_COUNT_MAX)) return 'ops.rdv.nombreFoisInvalide';
  // Plusieurs jours qui se répètent : moins long que l'écart entre deux fois
  if (a.repeat !== null && days > repeatDaysMax(a.repeat, interval)) return 'ops.rdv.joursRepetition';
  // Rappels : la règle commune (au plus deux, distincts ; « avant le
  // début » seulement avec une heure)
  const reminders = cleanReminders(a.reminders ?? [], { hasTime: !a.allDay, time: a.allDay ? null : a.start });
  if (reminders.error) return reminders.error;
  return null;
}

// Champs d'une modification reçue (création, « Tous », « Celui-ci et les
// suivants ») : seulement les champs connus, nettoyés ; une valeur d'un
// mauvais type est gardée telle quelle (appointmentProblem la refusera)
export const SERIES_FIELDS = ['title', 'date', 'days', 'allDay', 'start', 'end', 'place', 'note', 'repeat', 'repeatInterval', 'repeatUntil', 'repeatCount', 'reminders'];
// « Ce rendez-vous seulement » : pas la répétition ni les rappels
export const OCCURRENCE_FIELDS = ['title', 'date', 'days', 'allDay', 'start', 'end', 'place', 'note'];

export function cleanFields(fields, allowed = SERIES_FIELDS) {
  const out = {};
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return out;
  for (const name of allowed) {
    if (!Object.hasOwn(fields, name)) continue;
    const value = fields[name];
    if (name === 'title' || name === 'place') out[name] = typeof value === 'string' ? cleanLine(value) : value === null && name === 'place' ? '' : value;
    else if (name === 'note') out[name] = typeof value === 'string' ? cleanNote(value) : value === null ? '' : value;
    else if (['start', 'end', 'repeat', 'repeatUntil', 'repeatCount'].includes(name)) out[name] = value === '' ? null : value;
    else if (name === 'reminders') out[name] = value === '' || value === null ? [] : value;
    else if (name === 'repeatInterval' || name === 'days') out[name] = value === '' || value === null ? 1 : value;
    else out[name] = value;
  }
  // Ancien champ « remindBefore » (minutes) d'une version d'avant le
  // 4 décembre 2026 (opération gardée hors ligne) : lu par withChanges, qui
  // sait si le rendez-vous est « Toute la journée »
  if (allowed.includes('reminders') && !Object.hasOwn(fields, 'reminders') && Object.hasOwn(fields, 'remindBefore')) {
    out.remindBefore = fields.remindBefore === '' ? null : fields.remindBefore;
  }
  // « Toutes les 2 semaines » d'une version d'avant le 3 décembre 2026
  // (opération gardée hors ligne) : des semaines, tous les 2
  if (out.repeat === '2week') {
    out.repeat = 'week';
    out.repeatInterval = 2;
  }
  return out;
}

// Rendez-vous après une modification : changes (cleanFields) appliqués,
// puis ce qui en découle (« Toute la journée » : pas d'heures ; plus de
// répétition : plus de fin de répétition, « tous les 1 » ; une autre unité
// sans N donné : N ramené dans ses bornes ; une fin choisie remplace
// l'autre ; « Toute la journée » : les rappels « avant le début » partent)
export function withChanges(appointment, changes) {
  const next = { ...appointment, ...changes };
  if (Object.hasOwn(changes, 'remindBefore')) {
    next.reminders = legacyReminders(changes.remindBefore, { allDay: next.allDay === true });
    delete next.remindBefore;
  }
  if (next.reminders === undefined || next.reminders === null) next.reminders = [];
  if (next.repeatInterval === undefined || next.repeatInterval === null) next.repeatInterval = 1;
  if (next.days === undefined || next.days === null) next.days = 1;
  if (next.repeat === '2week' && !Object.hasOwn(changes, 'repeat')) {
    // Copie locale d'avant la migration 57 : lue comme le serveur l'a changée
    next.repeat = 'week';
    next.repeatInterval = 2 * next.repeatInterval;
  }
  if (Object.hasOwn(changes, 'repeat') && !Object.hasOwn(changes, 'repeatInterval') && REPEAT_INTERVAL_MAX[next.repeat] && Number.isInteger(next.repeatInterval)) {
    next.repeatInterval = Math.min(next.repeatInterval, REPEAT_INTERVAL_MAX[next.repeat]);
  }
  if (next.allDay === true) {
    next.start = null;
    next.end = null;
    if (!Object.hasOwn(changes, 'reminders') && Array.isArray(next.reminders)) next.reminders = withoutTimeRules(next.reminders);
  }
  if (next.end === undefined) next.end = null;
  if (!next.repeat) {
    next.repeat = null;
    next.repeatInterval = 1;
    next.repeatUntil = null;
    next.repeatCount = null;
  } else if (Object.hasOwn(changes, 'repeatUntil') && changes.repeatUntil !== null) next.repeatCount = null;
  else if (Object.hasOwn(changes, 'repeatCount') && changes.repeatCount !== null) next.repeatUntil = null;
  return next;
}

// Problème d'une exception « Ce rendez-vous seulement » (la fois telle
// qu'elle sera) : mêmes règles que le rendez-vous, sans la répétition
export function occurrenceProblem(occurrence) {
  return appointmentProblem({
    ...occurrence, repeat: null, repeatInterval: 1, repeatUntil: null, repeatCount: null, reminders: [],
  });
}

// --- Petites lectures ---

// Le rendez-vous se répète-t-il (plus d'une fois) ?
export const repeats = (appointment) => Boolean(appointment?.repeat) && occurrenceCount(appointment) !== 1;

// Ordre des fois et des rendez-vous d'une journée : « Toute la journée »
// d'abord, puis l'heure, puis le titre
export function compareOccurrences(a, b) {
  return a.date.localeCompare(b.date) || timeKey(a).localeCompare(timeKey(b)) || a.title.localeCompare(b.title);
}
