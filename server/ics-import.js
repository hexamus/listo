// Importer un fichier .ics dans l'Agenda (carte « Importer un fichier .ics
// dans l'Agenda », décisions du propriétaire du 14 décembre 2026,
// maquettes design/import-ics/). Ce fichier ne fait que LIRE : il
// transforme le texte d'un calendrier en rendez-vous de Listo, sans rien
// écrire. Les écritures passent par les opérations de l'application
// (server/routes/calendar.js, applyOps), avec les mêmes contrôles.
//
// Lecture (RFC 5545, sans dépendance) : lignes repliées, propriétés et
// paramètres, composants VEVENT (et leurs VALARM) ; le reste (VTODO,
// VTIMEZONE…) est ignoré. Pris dans un événement : SUMMARY (titre),
// DTSTART, DTEND ou DURATION, LOCATION (lieu), DESCRIPTION (note), RRULE
// (répétition), EXDATE (fois supprimées), RECURRENCE-ID (une fois
// modifiée), STATUS:CANCELLED, VALARM (rappels). Jamais : les personnes
// invitées (ATTENDEE, ORGANIZER), les adresses (URL, ATTACH) : rien n'est
// appelé.
//
// Décisions :
// - un rendez-vous déjà là (même titre, même date, même heure de début)
//   n'est pas recopié ;
// - les rendez-vous passés (plus aucune fois à partir d'aujourd'hui) ne
//   sont pas importés, sauf si la personne le demande ;
// - une répétition que Listo ne sait pas faire (plusieurs jours de la
//   semaine, « le 2e mardi »…) : un seul rendez-vous, à sa première date ;
// - plusieurs jours : repris tels quels (days, migration 67) ;
// - rappels : toujours repris, deux au plus, au besoin en « Personnalisé »
//   (arrondis à 5 minutes, 7 jours avant au plus) ;
// - heures converties dans le fuseau du téléphone (TZID connu du
//   navigateur, ou heure UTC) ; une heure « flottante » ou un fuseau
//   inconnu (noms de Windows) : l'heure écrite.

import {
  APPOINTMENT_TITLE_MAX, APPOINTMENT_PLACE_MAX, APPOINTMENT_NOTE_MAX, APPOINTMENT_DAYS_MAX, EXCEPTIONS_MAX,
  REPEAT_INTERVAL_MAX, REPEAT_COUNT_MIN, REPEAT_COUNT_MAX,
  isDate, plusDays, daysBetween, appointmentProblem, occurrenceProblem, isSeriesDate, occurrenceAt, nextOccurrence, withChanges, cleanFields,
  SERIES_FIELDS, OCCURRENCE_FIELDS,
} from '../public/js/appointments.js';
import { BEFORE_MAX, BEFORE_STEP, DAYS_BEFORE_MAX, REMINDERS_MAX, cleanReminders, sameMoment } from '../public/js/reminders.js';

export const IMPORT_BYTES_MAX = 1024 * 1024; // 1 Mo
export const IMPORT_EVENTS_MAX = 500;        // événements dans le fichier, au plus
export const IMPORT_PREVIEW = 4;             // rendez-vous montrés dans l'aperçu

// Refus de lecture : le nom du texte (public/js/i18n/*/agenda.js)
export class IcsError extends Error {
  constructor(key) {
    super(key);
    this.key = key;
  }
}

const pad = (n) => String(n).padStart(2, '0');

// --- Lecture du texte ---

// Lignes « dépliées » : une ligne qui commence par une espace ou une
// tabulation continue la précédente
function unfold(text) {
  const lines = [];
  for (const raw of text.split(/\r\n|\n|\r/)) {
    if ((raw.startsWith(' ') || raw.startsWith('\t')) && lines.length) lines[lines.length - 1] += raw.slice(1);
    else if (raw.length) lines.push(raw);
  }
  return lines;
}

// « NOM;PARAM=valeur;PARAM="a:b":valeur » -> { name, params, value }
// (null : ligne illisible, ignorée)
function contentLine(line) {
  let i = 0;
  let quoted = false;
  for (; i < line.length; i += 1) {
    const c = line[i];
    if (c === '"') quoted = !quoted;
    else if (c === ':' && !quoted) break;
  }
  if (i >= line.length) return null;
  const head = line.slice(0, i);
  const value = line.slice(i + 1);
  const parts = [];
  let current = '';
  quoted = false;
  for (const c of head) {
    if (c === '"') quoted = !quoted;
    if (c === ';' && !quoted) {
      parts.push(current);
      current = '';
    } else current += c;
  }
  parts.push(current);
  const name = parts.shift().trim().toUpperCase();
  if (!/^[A-Z0-9-]+$/.test(name)) return null;
  const params = {};
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq < 1) continue;
    params[part.slice(0, eq).trim().toUpperCase()] = part.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name, params, value };
}

// Texte d'une propriété (\n, \, \; \\), sans caractères de contrôle
const unescapeText = (value) => value
  .replace(/\\([nN,;\\])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c))
  // eslint-disable-next-line no-control-regex -- caractères de contrôle retirés exprès
  .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
  .trim();

// Le texte d'un calendrier -> ses événements bruts. Refus : IcsError
// ('agenda.import.illisible' : pas un calendrier ; 'agenda.import.vide' :
// aucun rendez-vous ; 'agenda.import.tropDeRdv' : plus de 500)
export function parseIcs(text) {
  if (typeof text !== 'string' || !text.length) throw new IcsError('agenda.import.illisible');
  if (Buffer.byteLength(text, 'utf8') > IMPORT_BYTES_MAX) throw new IcsError('agenda.import.tropGros');
  const lines = unfold(text.replace(/^﻿/, ''));
  if (!lines.length || !/^BEGIN:VCALENDAR$/i.test(lines[0].trim())) throw new IcsError('agenda.import.illisible');
  const events = [];
  const stack = [];
  let event = null;
  let alarm = null;
  for (const line of lines) {
    const prop = contentLine(line);
    if (!prop) continue;
    if (prop.name === 'BEGIN') {
      const kind = prop.value.trim().toUpperCase();
      stack.push(kind);
      if (kind === 'VEVENT' && stack.length === 2) {
        if (events.length >= IMPORT_EVENTS_MAX) throw new IcsError('agenda.import.tropDeRdv');
        event = { exdates: [], alarms: [] };
      } else if (kind === 'VALARM' && event && stack.length === 3) alarm = {};
      continue;
    }
    if (prop.name === 'END') {
      const kind = stack.pop();
      if (kind === 'VEVENT' && event && stack.length === 1) {
        events.push(event);
        event = null;
      } else if (kind === 'VALARM' && alarm && event) {
        if (alarm.trigger) event.alarms.push(alarm);
        alarm = null;
      }
      continue;
    }
    if (alarm) {
      if (prop.name === 'TRIGGER') alarm.trigger = prop;
      continue;
    }
    if (!event || stack.length !== 2) continue;
    switch (prop.name) {
      case 'UID': event.uid = prop.value.trim().slice(0, 500); break;
      case 'SUMMARY': event.summary = unescapeText(prop.value); break;
      case 'LOCATION': event.location = unescapeText(prop.value); break;
      case 'DESCRIPTION': event.description = unescapeText(prop.value); break;
      case 'STATUS': event.status = prop.value.trim().toUpperCase(); break;
      case 'DTSTART': event.dtstart = prop; break;
      case 'DTEND': event.dtend = prop; break;
      case 'DURATION': event.duration = prop.value.trim(); break;
      case 'RRULE': event.rrule = prop.value.trim(); break;
      case 'RECURRENCE-ID': event.recurrenceId = prop; break;
      case 'EXDATE':
        for (const value of prop.value.split(',')) event.exdates.push({ ...prop, value: value.trim() });
        break;
      default: break;
    }
  }
  if (!events.length) throw new IcsError('agenda.import.vide');
  return events;
}

// --- Dates, heures et fuseaux ---

// Fuseau connu du moteur JavaScript ? (« Europe/Paris » : oui ;
// « Romance Standard Time » (Windows) : non)
const zoneFormats = new Map();
function zoneFormat(zone) {
  if (!zone || typeof zone !== 'string' || zone.length > 64) return null;
  if (!zoneFormats.has(zone)) {
    let format;
    try {
      format = new Intl.DateTimeFormat('en-US', { // technique : nombres lus, jamais montrés
        timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
      });
    } catch {
      format = null;
    }
    if (zoneFormats.size < 100) zoneFormats.set(zone, format);
    else return format;
  }
  return zoneFormats.get(zone);
}
export const isZone = (zone) => zoneFormat(zone) !== null;

// Un instant (ms) -> { date, time } dans ce fuseau
function wallIn(ms, zone) {
  const parts = Object.fromEntries(zoneFormat(zone).formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}
const wallMs = (date, time) => {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = (time ?? '00:00').split(':').map(Number);
  return Date.UTC(y, m - 1, d, hh, mm);
};
// Une heure écrite dans un fuseau -> l'instant (ms)
function instantOf(date, time, zone) {
  const guess = wallMs(date, time);
  const offset = (ms) => {
    const wall = wallIn(ms, zone);
    return wallMs(wall.date, wall.time) - ms;
  };
  let at = guess - offset(guess);
  const second = offset(at);
  if (guess - second !== at) at = guess - second;
  return at;
}
// Valeur DATE ou DATE-TIME -> { date, time (null : toute la journée), utc, zone }
function readDateTime(prop) {
  if (!prop) return null;
  const value = prop.value.trim();
  const day = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (day || prop.params.VALUE === 'DATE') {
    if (!day) return null;
    const date = `${day[1]}-${day[2]}-${day[3]}`;
    return isDate(date) ? { date, time: null } : null;
  }
  const at = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(value);
  if (!at) return null;
  const date = `${at[1]}-${at[2]}-${at[3]}`;
  if (!isDate(date) || Number(at[4]) > 23 || Number(at[5]) > 59) return null;
  return { date, time: `${at[4]}:${at[5]}`, utc: at[7] === 'Z', zone: prop.params.TZID?.replace(/^\//, '') ?? null };
}
// Dans le fuseau du téléphone (target) : { date, time } ; toute la
// journée, heure flottante ou fuseau inconnu : tel qu'écrit
function toTarget(value, target) {
  if (!value || value.time === null) return value;
  if (value.utc) return wallIn(wallMs(value.date, value.time), target);
  if (value.zone && isZone(value.zone)) return wallIn(instantOf(value.date, value.time, value.zone), target);
  return { date: value.date, time: value.time };
}

// Durée (« P1D », « PT1H30M », « -PT15M », « P1W ») -> minutes, ou null
function durationMinutes(text) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(text?.trim() ?? '');
  if (!m || text.trim() === 'P' || /T$/.test(text.trim())) return null;
  const minutes = ((Number(m[2] ?? 0) * 7 + Number(m[3] ?? 0)) * 24 + Number(m[4] ?? 0)) * 60 + Number(m[5] ?? 0) + Math.floor(Number(m[6] ?? 0) / 60);
  return m[1] === '-' ? -minutes : minutes;
}
// Heure murale + minutes -> { date, time }
function addMinutes(date, time, minutes) {
  const at = new Date(wallMs(date, time) + minutes * 60000);
  return { date: `${at.getUTCFullYear()}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`, time: `${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())}` };
}
const minutesBetween = (a, b) => Math.round((wallMs(b.date, b.time) - wallMs(a.date, a.time)) / 60000);

// --- Un événement -> les champs d'un rendez-vous ---

// Début, fin et nombre de jours (plusieurs jours : repris tels quels)
function timing(raw, target) {
  const start = readDateTime(raw.dtstart);
  if (!start) return null;
  if (start.time === null) {
    // Toute la journée : DTEND est le lendemain du dernier jour (exclu)
    let days = 1;
    const end = readDateTime(raw.dtend);
    if (end && end.time === null) days = daysBetween(start.date, end.date);
    else if (raw.duration) days = Math.floor((durationMinutes(raw.duration) ?? 0) / 1440);
    return { date: start.date, allDay: true, start: null, end: null, days: Math.min(Math.max(days, 1), APPOINTMENT_DAYS_MAX) };
  }
  const first = toTarget(start, target);
  let last = null;
  const end = readDateTime(raw.dtend);
  if (end && end.time !== null) last = toTarget(end, target);
  else if (raw.duration && durationMinutes(raw.duration) > 0) last = addMinutes(first.date, first.time, durationMinutes(raw.duration));
  let days = 1;
  let endTime = null;
  if (last && minutesBetween(first, last) > 0) {
    // Fin à minuit : la fin du jour d'avant, sans heure de fin
    if (last.time === '00:00') last = { date: plusDays(last.date, -1), time: null };
    days = daysBetween(first.date, last.date) + 1;
    endTime = last.time;
    if (days < 1) {
      days = 1;
      endTime = null;
    }
    if (days === 1 && endTime !== null && endTime <= first.time) endTime = null;
  }
  return { date: first.date, allDay: false, start: first.time, end: endTime, days: Math.min(days, APPOINTMENT_DAYS_MAX) };
}

// Fin de répétition « UNTIL » -> une date du téléphone
function untilDate(value, target) {
  const read = readDateTime({ value, params: {} });
  if (!read) return null;
  return read.time === null ? read.date : toTarget(read, target).date;
}

const FREQS = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' };
const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const weekdayOf = (date) => WEEKDAYS[new Date(wallMs(date, '00:00')).getUTCDay()];

// RRULE -> répétition de Listo : { repeat, repeatInterval, repeatUntil,
// repeatCount }, null (une seule fois), ou 'unsupported' (Listo ne sait
// pas la faire : plusieurs jours de la semaine, « le 2e mardi »…)
export function repeatOf(rule, date, target) {
  if (!rule) return null;
  const parts = {};
  for (const piece of rule.split(';')) {
    const eq = piece.indexOf('=');
    if (eq > 0) parts[piece.slice(0, eq).trim().toUpperCase()] = piece.slice(eq + 1).trim().toUpperCase();
  }
  const unit = FREQS[parts.FREQ];
  if (!unit) return 'unsupported';
  const known = ['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'WKST', 'BYDAY', 'BYMONTHDAY', 'BYMONTH'];
  if (Object.keys(parts).some((key) => !known.includes(key))) return 'unsupported';
  const interval = parts.INTERVAL === undefined ? 1 : Number(parts.INTERVAL);
  if (!Number.isInteger(interval) || interval < 1 || interval > REPEAT_INTERVAL_MAX[unit]) return 'unsupported';
  // BYDAY : seulement le jour de la semaine de la première fois, chaque
  // semaine ; BYMONTHDAY : le jour de la première fois ; BYMONTH : son mois
  if (parts.BYDAY !== undefined && !(unit === 'week' && parts.BYDAY === weekdayOf(date))) return 'unsupported';
  if (parts.BYMONTHDAY !== undefined && !(['month', 'year'].includes(unit) && Number(parts.BYMONTHDAY) === Number(date.slice(8)))) return 'unsupported';
  if (parts.BYMONTH !== undefined && !(unit === 'year' && Number(parts.BYMONTH) === Number(date.slice(5, 7)))) return 'unsupported';
  let repeatCount = null;
  let repeatUntil = null;
  if (parts.COUNT !== undefined) {
    const count = Number(parts.COUNT);
    if (!Number.isInteger(count) || count < 1) return 'unsupported';
    if (count === 1) return null;
    repeatCount = Math.min(Math.max(count, REPEAT_COUNT_MIN), REPEAT_COUNT_MAX);
  } else if (parts.UNTIL !== undefined) {
    repeatUntil = untilDate(parts.UNTIL, target);
    if (!repeatUntil) return 'unsupported';
    if (repeatUntil <= date) return null;
  }
  return { repeat: unit, repeatInterval: interval, repeatUntil, repeatCount };
}

// Rappels (VALARM) -> règles de Listo, deux au plus, rangées ; au besoin
// en « Personnalisé » : avant le début, arrondis à 5 minutes, 7 jours au
// plus ; toute la journée : « heure précise », 0 à 7 jours avant
function remindersOf(raw, fields, target) {
  const rules = [];
  const startAt = fields.allDay ? { date: fields.date, time: '00:00' } : { date: fields.date, time: fields.start };
  const lastDay = plusDays(fields.date, fields.days - 1);
  const endAt = fields.allDay
    ? { date: plusDays(lastDay, 1), time: '00:00' }
    : fields.end ? { date: lastDay, time: fields.end } : startAt;
  for (const alarm of raw.alarms) {
    let offset = null; // minutes depuis le début (négatif : avant)
    const trigger = alarm.trigger;
    if (trigger.params.VALUE === 'DATE-TIME' || /^\d{8}T/.test(trigger.value.trim())) {
      const at = toTarget(readDateTime(trigger), target);
      if (at?.time) offset = minutesBetween(startAt, at);
    } else {
      const minutes = durationMinutes(trigger.value);
      if (minutes !== null) offset = (trigger.params.RELATED?.toUpperCase() === 'END' ? minutesBetween(startAt, endAt) : 0) + minutes;
    }
    if (offset === null) continue;
    let rule;
    if (fields.allDay) {
      const daysBefore = offset >= 0 ? 0 : Math.ceil(-offset / 1440);
      const inDay = Math.min(offset + daysBefore * 1440, 1435);
      rule = `d${Math.min(daysBefore, DAYS_BEFORE_MAX)}@${pad(Math.floor(inDay / 60))}:${pad(inDay % 60)}`;
    } else {
      const before = Math.min(Math.max(Math.round(-offset / BEFORE_STEP) * BEFORE_STEP, 0), BEFORE_MAX);
      rule = `b${before}`;
    }
    const time = fields.allDay ? null : fields.start;
    if (!rules.some((other) => other === rule || sameMoment(other, rule, { time }))) rules.push(rule);
    if (rules.length === REMINDERS_MAX) break;
  }
  if (!rules.length) return [];
  const cleaned = cleanReminders(rules, { hasTime: !fields.allDay, time: fields.allDay ? null : fields.start });
  return cleaned.rules ?? [];
}

const clip = (text, max) => (text ?? '').slice(0, max);

// Champs d'un rendez-vous (et ce qui a été adapté), ou null (illisible)
function fieldsOf(raw, target, untitled) {
  const when = timing(raw, target);
  if (!when) return null;
  const title = clip(raw.summary?.replace(/\s+/g, ' ').trim() || untitled, APPOINTMENT_TITLE_MAX);
  const fields = {
    title, ...when,
    place: clip(raw.location?.replace(/\s+/g, ' ').trim(), APPOINTMENT_PLACE_MAX),
    note: clip(raw.description, APPOINTMENT_NOTE_MAX),
    repeat: null, repeatInterval: 1, repeatUntil: null, repeatCount: null, reminders: [],
  };
  let unsupported = false;
  const repeat = repeatOf(raw.rrule, fields.date, target);
  if (repeat === 'unsupported') unsupported = true;
  else if (repeat) Object.assign(fields, repeat);
  fields.reminders = remindersOf(raw, fields, target);
  // Mêmes règles que l'application ; une répétition refusée (par exemple
  // plus longue que l'écart entre deux fois) : une seule fois
  if (fields.repeat && appointmentProblem(withChanges(fields, {}))) {
    Object.assign(fields, { repeat: null, repeatInterval: 1, repeatUntil: null, repeatCount: null });
    unsupported = true;
  }
  if (appointmentProblem(withChanges(fields, {}))) return null;
  return { fields: cleanFields(fields, SERIES_FIELDS), unsupported };
}

// Clé « déjà là » : même titre (sans majuscules ni espaces en trop), même
// date, même heure de début
export const duplicateKey = (a) => `${(a.title ?? '').normalize('NFC').trim().toLowerCase()}|${a.date}|${a.allDay ? '' : a.start ?? ''}`;

// --- Le plan d'import ---

// text : le fichier ; existing : les rendez-vous que la personne voit
// déjà (series de l'application) ; today : la date du téléphone ; target :
// son fuseau ; untitled : « Sans titre » dans sa langue.
// Renvoie { items, already, ignored } ; chaque item : { fields, deletes
// (fois supprimées), overrides ({ occurrence, fields }), past,
// unsupported, multiDay }
export function planImport(text, { existing = [], today, target, untitled }) {
  const raws = parseIcs(text);
  const known = new Set(existing.filter((a) => a && !a.deletedAt).map(duplicateKey));
  const masters = new Map();
  const items = [];
  let already = 0;
  let ignored = 0;
  const seen = new Set();
  // D'abord les événements (les fois modifiées seules ensuite)
  // Séries pas reprises (annulées, déjà là) : leurs fois changées non plus
  const skipped = new Set();
  for (const raw of raws.filter((r) => !r.recurrenceId)) {
    if (raw.status === 'CANCELLED') {
      if (raw.uid) skipped.add(raw.uid);
      continue;
    }
    const read = fieldsOf(raw, target, untitled);
    if (!read) {
      ignored += 1;
      continue;
    }
    const key = duplicateKey(read.fields);
    if (known.has(key) || seen.has(key)) {
      already += 1;
      if (raw.uid) skipped.add(raw.uid);
      continue;
    }
    seen.add(key);
    const item = { fields: read.fields, deletes: [], overrides: [], unsupported: read.unsupported, multiDay: read.fields.days > 1 };
    if (read.fields.repeat) {
      for (const ex of raw.exdates) {
        const value = readDateTime(ex);
        const day = value ? toTarget(value, target).date : null;
        if (day && !item.deletes.includes(day) && isSeriesDate(read.fields, day) && item.deletes.length < EXCEPTIONS_MAX) item.deletes.push(day);
      }
    }
    if (raw.uid) masters.set(raw.uid, item);
    items.push(item);
  }
  // Fois modifiées seules (RECURRENCE-ID) : rattachées à leur série quand
  // Listo la répète, sinon un rendez-vous à part
  for (const raw of raws.filter((r) => r.recurrenceId)) {
    if (raw.uid && skipped.has(raw.uid) && !masters.has(raw.uid)) continue;
    const master = raw.uid ? masters.get(raw.uid) : null;
    const original = toTarget(readDateTime(raw.recurrenceId), target)?.date;
    const series = master?.fields.repeat ? { ...master.fields, exceptions: [] } : null;
    if (series && original && isSeriesDate(series, original)) {
      const exceptions = master.deletes.length + master.overrides.length;
      if (exceptions >= EXCEPTIONS_MAX || master.deletes.includes(original) || master.overrides.some((o) => o.occurrence === original)) continue;
      if (raw.status === 'CANCELLED') {
        master.deletes.push(original);
        continue;
      }
      const read = fieldsOf({ ...raw, rrule: null, alarms: [] }, target, untitled);
      const current = occurrenceAt(series, original);
      if (!read || !current) continue;
      const changes = {};
      for (const field of OCCURRENCE_FIELDS) {
        if (read.fields[field] !== undefined && read.fields[field] !== current[field]) changes[field] = read.fields[field];
      }
      if (!Object.keys(changes).length) continue;
      if (occurrenceProblem(withChanges({ ...current, repeat: null, reminders: [] }, changes))) continue;
      master.overrides.push({ occurrence: original, fields: changes });
      continue;
    }
    if (raw.status === 'CANCELLED') continue;
    const read = fieldsOf({ ...raw, rrule: null }, target, untitled);
    if (!read) {
      ignored += 1;
      continue;
    }
    const key = duplicateKey(read.fields);
    if (known.has(key) || seen.has(key)) {
      already += 1;
      continue;
    }
    seen.add(key);
    items.push({ fields: read.fields, deletes: [], overrides: [], unsupported: false, multiDay: read.fields.days > 1 });
  }
  // Passé : plus aucune fois à partir d'aujourd'hui
  for (const item of items) {
    const series = { ...item.fields, exceptions: item.deletes.map((date) => ({ date, deleted: true })) };
    item.past = !nextOccurrence(series, today);
    item.next = nextOccurrence(series, today)?.date ?? item.fields.date;
  }
  items.sort((a, b) => (a.past === b.past ? 0 : a.past ? 1 : -1) || a.next.localeCompare(b.next) || a.fields.title.localeCompare(b.fields.title));
  return { items, already, ignored };
}

// Résumé de ce qui sera fait (rien n'est écrit), avec ou sans les passés
export function importSummary(plan, { withPast }) {
  const chosen = plan.items.filter((item) => withPast || !item.past);
  return {
    toAdd: chosen.length,
    repeating: chosen.filter((item) => item.fields.repeat).length,
    unsupported: chosen.filter((item) => item.unsupported).length,
    multiDay: chosen.filter((item) => item.multiDay).length,
    reminders: chosen.filter((item) => item.fields.reminders.length).length,
    // Aperçu : les premiers, champ par champ (jamais la note)
    preview: chosen.slice(0, IMPORT_PREVIEW).map(({ fields }) => ({
      title: fields.title, date: fields.date, days: fields.days, allDay: fields.allDay, start: fields.start, end: fields.end,
      repeat: fields.repeat, repeatInterval: fields.repeatInterval, repeatUntil: fields.repeatUntil, repeatCount: fields.repeatCount,
    })),
  };
}
