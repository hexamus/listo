// Rappels des tâches, des cartes et des rendez-vous : LA liste de choix et
// LES règles, lues partout (décisions du propriétaire du 4 décembre 2026,
// docs/cadrage-rappels.md). Module partagé par le téléphone (fiche d'une
// tâche, feuille « Échéance » d'une carte, feuille d'un rendez-vous,
// screens/reminders-field.js) et le serveur (opérations, envoi des rappels
// dans server/notify.js, server/projects.js, server/appointments.js,
// assistants IA) : les mêmes règles partout, testées automatiquement
// (test/reminders.test.js).
//
// Jusqu'à DEUX rappels par tâche, carte ou rendez-vous. Chaque rappel est
// une règle écrite en texte court :
// - « b<minutes> » : minutes AVANT L'HEURE de l'échéance (ou du début),
//   de 0 (à l'heure) à 10 080 (7 jours), de 5 en 5 ; demande une heure.
//   b0 à l'heure, b90 1 h 30 avant, b1440 la veille (24 h avant) ;
// - « d<jours>@HH:MM » : le JOUR de l'échéance moins N jours (0 à 7), à
//   cette heure de l'horloge ; avec ou sans heure. d1@18:00 la veille à
//   18:00, d0@08:00 le jour même à 8:00.
// En base : une colonne texte « reminders » (règles séparées par une
// virgule, du plus tôt au plus tard ; NULL : aucun) ; dans la
// synchronisation et les opérations : une liste de règles.
// Les règles sont relatives à l'échéance (ou à chaque fois d'un rendez-vous
// qui se répète) : elles suivent une échéance déplacée.
//
// Textes : public/js/i18n/fr/rappels.js (et en/rappels.js).

import { translate, getLocale, formatTime, lowerFirst, formatList } from './i18n.js';

export const REMINDERS_MAX = 2;          // rappels au plus
export const BEFORE_MAX = 10080;         // « avant l'heure » : 7 jours au plus (minutes)
export const BEFORE_STEP = 5;            // minutes de 5 en 5
export const DAYS_BEFORE_MAX = 7;        // « heure précise » : 0 à 7 jours avant
export const REMINDERS_TEXT_MAX = 20;    // longueur de la colonne en base

// La liste commune, dans l'ordre (« Aucun » et « Personnalisé… » sont
// ajoutés par l'écran) : avec une heure, puis sans heure (« Toute la
// journée », tâche ou carte avec une date seulement)
export const TIMED_CHOICES = ['b0', 'b15', 'b30', 'b60', 'b120', 'b1440'];
export const DAY_CHOICES = ['d1@18:00', 'd0@08:00'];
export const choicesFor = (hasTime) => (hasTime ? TIMED_CHOICES : DAY_CHOICES);

// Mots des assistants IA (MCP) pour les choix de la liste commune ;
// day_before dépend de l'heure (avec une heure : 24 h avant ; sans heure :
// la veille à 18:00)
export const REMINDER_WORDS = ['at_time', '15min', '30min', '1h', '2h', 'day_before', 'same_day'];
const WORD_RULES = {
  at_time: { timed: 'b0' },
  '15min': { timed: 'b15' },
  '30min': { timed: 'b30' },
  '1h': { timed: 'b60' },
  '2h': { timed: 'b120' },
  day_before: { timed: 'b1440', day: 'd1@18:00' },
  same_day: { day: 'd0@08:00' },
};

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const BEFORE_RE = /^b(0|[1-9]\d{0,4})$/;
const DAY_RE = /^d([0-7])@(([01]\d|2[0-3]):[0-5]\d)$/;
const pad = (n) => String(n).padStart(2, '0');

// Une règle lue : { kind: 'before', minutes } ou { kind: 'day', days,
// time } ; null si elle n'est pas permise
export function parseReminder(rule) {
  if (typeof rule !== 'string') return null;
  const before = BEFORE_RE.exec(rule);
  if (before) {
    const minutes = Number(before[1]);
    return minutes <= BEFORE_MAX && minutes % BEFORE_STEP === 0 ? { kind: 'before', minutes } : null;
  }
  const day = DAY_RE.exec(rule);
  if (day) return { kind: 'day', days: Number(day[1]), time: day[2] };
  return null;
}
export const isReminderRule = (rule) => parseReminder(rule) !== null;
export const beforeRule = (minutes) => `b${minutes}`;
export const dayRule = (days, time) => `d${days}@${time}`;
// La règle demande-t-elle une heure ? (« avant l'heure »)
export const needsTime = (rule) => parseReminder(rule)?.kind === 'before';

// Place d'une règle par rapport à l'échéance, en minutes de l'horloge
// (négatif : avant) ; sans heure, l'échéance compte pour minuit. Sert au
// tri et à l'égalité de deux règles (« au même moment »).
function offsetOf(rule, time) {
  const r = parseReminder(rule);
  if (!r) return null;
  const [th, tm] = (TIME_RE.test(time ?? '') ? time : '00:00').split(':').map(Number);
  if (r.kind === 'before') return -r.minutes;
  const [hh, mm] = r.time.split(':').map(Number);
  return -r.days * 1440 + hh * 60 + mm - (th * 60 + tm);
}

// La même place, pour un agenda du téléphone (fichier .ics : une alarme
// à tant de minutes du début du rendez-vous, négatif : avant)
export function reminderOffset(rule, time = null) {
  const offset = offsetOf(rule, time);
  return offset === null ? null : offset + 0; // (jamais « -0 »)
}

// Règles rangées du plus tôt au plus tard (time : l'heure de l'échéance,
// ou null) ; à égalité, l'ordre reçu
export function sortReminders(rules, { time = null } = {}) {
  return [...rules].map((rule, index) => ({ rule, index, at: offsetOf(rule, time) ?? 0 }))
    .sort((a, b) => a.at - b.at || a.index - b.index)
    .map(({ rule }) => rule);
}

// Deux règles tombent-elles au même moment pour cette échéance ?
export const sameMoment = (a, b, { time = null } = {}) => offsetOf(a, time) === offsetOf(b, time);

// LA vérification, utilisée par le téléphone, les opérations du serveur et
// les assistants IA. value : une liste de règles, ou null (aucun rappel).
// hasTime : l'échéance a une heure (time : cette heure, pour le tri et
// l'égalité). Renvoie { rules } (rangées du
// plus tôt au plus tard), ou { error } : le nom du texte de refus
// (public/js/i18n/fr/ops.js).
export function cleanReminders(value, { hasTime = false, time = null } = {}) {
  // Une liste seulement (jamais un texte : la base se lit par readReminders)
  let list;
  if (value === null || value === undefined) list = [];
  else if (Array.isArray(value)) list = value;
  else return { error: 'ops.rappelInvalide' };
  if (list.length > REMINDERS_MAX) return { error: 'ops.rappelInvalide' };
  for (const rule of list) if (!isReminderRule(rule)) return { error: 'ops.rappelInvalide' };
  if (!hasTime && list.some(needsTime)) return { error: 'ops.rappelSansHeure' };
  const when = hasTime ? time : null;
  if (list.length === 2 && (list[0] === list[1] || sameMoment(list[0], list[1], { time: when }))) return { error: 'ops.rappelsIdentiques' };
  return { rules: sortReminders(list, { time: when }) };
}

// Texte de la colonne en base (NULL : aucun) et sa lecture (une règle
// abîmée est ignorée : jamais d'erreur à la lecture)
export const remindersText = (rules) => (rules?.length ? rules.join(',') : null);
export function readReminders(text) {
  if (typeof text !== 'string' || !text) return [];
  return text.split(',').filter(isReminderRule).slice(0, REMINDERS_MAX);
}

// Ancien champ « remindBefore » (minutes avant l'heure) d'une opération
// gardée hors ligne par une version d'avant le 4 décembre 2026 : une seule
// règle ; « Toute la journée » : la veille à 18:00 (ce qu'il voulait dire)
export function legacyReminders(minutes, { allDay = false } = {}) {
  if (minutes === null || minutes === undefined || minutes === '') return [];
  if (!Number.isInteger(minutes)) return ['?'];
  if (allDay) return minutes === 1440 ? ['d1@18:00'] : ['?'];
  return [beforeRule(minutes)];
}

// Règles à garder quand l'heure part (« Toute la journée », heure
// effacée) : les « avant l'heure » s'en vont, les « heure précise » restent
export const withoutTimeRules = (rules) => (rules ?? []).filter((rule) => !needsTime(rule));

// Rappels demandés par une opération d'une tâche : reminders (liste de
// règles), ou l'ancien remindBefore (minutes avant l'heure) d'une
// opération gardée hors ligne par une version d'avant le 4 décembre 2026
// (une seule règle) ; undefined : non demandés
export function requestedRemindersOf(op) {
  if (op.reminders !== undefined) return op.reminders;
  if (op.remindBefore !== undefined) return legacyReminders(op.remindBefore);
  return undefined;
}

// Rappels d'une tâche ou d'une carte après une création ou une
// modification (serveur et copie du téléphone : la même règle) :
// requested (undefined : inchangés), current (les règles enregistrées),
// dueDate et dueTime (tels qu'ils seront). Sans date : aucun rappel ; sans
// heure, les rappels « avant l'heure » s'en vont, ceux « à une heure
// précise » restent (docs/cadrage-rappels.md, 5.2). Renvoie { rules } ou
// { error } (nom du texte de refus).
export function remindersAfterChange({ requested, current = [], dueDate, dueTime }) {
  if (requested === undefined) {
    if (!dueDate) return { rules: [] };
    return { rules: sortReminders(dueTime ? current : withoutTimeRules(current), { time: dueTime ?? null }) };
  }
  const checked = cleanReminders(requested, { hasTime: Boolean(dueTime), time: dueTime ?? null });
  if (checked.error) return checked;
  if (checked.rules.length && !dueDate) return { error: 'ops.rappelInvalide' };
  return checked;
}

// --- Moments ---

// Moment de chaque règle (millisecondes, heure locale de la machine qui
// calcule) pour une échéance date « AAAA-MM-JJ » et une heure (ou null) ;
// une règle « avant l'heure » sans heure est ignorée. « avant l'heure »
// compte des minutes réelles (un changement d'heure entre les deux décale
// l'horloge) ; « heure précise » vise l'heure de l'horloge.
export function reminderMoments(rules, date, time = null) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  const [y, m, d] = date.split('-').map(Number);
  const out = [];
  for (const rule of rules ?? []) {
    const r = parseReminder(rule);
    if (!r) continue;
    if (r.kind === 'before') {
      if (!TIME_RE.test(time ?? '')) continue;
      const [hh, mm] = time.split(':').map(Number);
      out.push(new Date(y, m - 1, d, hh, mm, 0, 0).getTime() - r.minutes * 60 * 1000);
    } else {
      const [hh, mm] = r.time.split(':').map(Number);
      out.push(new Date(y, m - 1, d - r.days, hh, mm, 0, 0).getTime());
    }
  }
  return out;
}

// Clé d'un moment : « AAAA-MM-JJTHH:MM », heure locale (suivi des envois :
// deux règles au même moment donnent la même clé, donc un seul envoi)
export function momentKey(ms) {
  const date = new Date(ms);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Prochain rappel à partir de now (millisecondes), ou null
export function nextReminderAt(rules, date, time, now) {
  const next = reminderMoments(rules, date, time).filter((at) => at >= now).sort((a, b) => a - b);
  return next.length ? next[0] : null;
}

// --- Assistants IA (MCP) : un seul vocabulaire ---

// Une règle -> ce que lit l'assistant : un mot quand c'est un choix de la
// liste commune, sinon { minutes_before } ou { days_before, at }
export function reminderForAssistant(rule, { hasTime = false } = {}) {
  for (const [word, rules] of Object.entries(WORD_RULES)) {
    if ((hasTime ? rules.timed : rules.day) === rule) return word;
  }
  const r = parseReminder(rule);
  if (!r) return null;
  return r.kind === 'before' ? { minutes_before: r.minutes } : { days_before: r.days, at: r.time };
}

// Ce que demande l'assistant -> une règle, ou { error } (texte en français,
// pour lui). Mots, { minutes_before: 5…10080 } (multiple de 5),
// { days_before: 0…7, at: "HH:MM" }.
export function reminderFromAssistant(value, { hasTime = false } = {}) {
  if (typeof value === 'string') {
    const rules = WORD_RULES[value];
    if (!rules) return { error: `mot inconnu « ${value.slice(0, 30)} » (${REMINDER_WORDS.join(', ')})` };
    const rule = hasTime ? rules.timed ?? rules.day : rules.day;
    // « 15min » sans heure : le refus est celui de l'application
    return { rule: rule ?? rules.timed };
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'un mot, { minutes_before } ou { days_before, at } attendu' };
  const keys = Object.keys(value).sort().join(',');
  if (keys === 'minutes_before') {
    const n = value.minutes_before;
    if (!Number.isInteger(n) || n < BEFORE_STEP || n > BEFORE_MAX || n % BEFORE_STEP !== 0) return { error: `minutes_before : de ${BEFORE_STEP} à ${BEFORE_MAX}, multiple de ${BEFORE_STEP}` };
    return { rule: beforeRule(n) };
  }
  if (keys === 'at,days_before') {
    const n = value.days_before;
    if (!Number.isInteger(n) || n < 0 || n > DAYS_BEFORE_MAX) return { error: `days_before : de 0 à ${DAYS_BEFORE_MAX}` };
    if (typeof value.at !== 'string' || !TIME_RE.test(value.at)) return { error: 'at : une heure HH:MM' };
    return { rule: dayRule(n, value.at) };
  }
  return { error: 'un mot, { minutes_before } ou { days_before, at } attendu' };
}

// Une liste demandée par l'assistant (reminders : [] ou null = aucun) ->
// { rules } (vérifiées par cleanReminders, rangées), ou { error } : texte
// en français pour lui (les textes de refus de l'application)
export function rulesFromAssistant(values, { hasTime = false, time = null } = {}) {
  if (values === null) return { rules: [] };
  if (!Array.isArray(values)) return { error: 'reminders : une liste ([] ou null : aucun rappel) attendue.' };
  if (values.length > REMINDERS_MAX) return { error: `${translate('fr', 'ops.rappelInvalide')} Deux rappels au plus.` };
  const rules = [];
  for (const value of values) {
    const one = reminderFromAssistant(value, { hasTime });
    if (one.error) return { error: `reminders : ${one.error}.` };
    rules.push(one.rule);
  }
  const checked = cleanReminders(rules, { hasTime, time });
  return checked.error ? { error: translate('fr', checked.error) } : checked;
}

// Ce que lit l'assistant : la liste (mots ou objets), du plus tôt au plus
// tard
export const remindersForAssistant = (rules, { hasTime = false } = {}) => (rules ?? [])
  .filter(isReminderRule).map((rule) => reminderForAssistant(rule, { hasTime }));

// Prochain rappel pour l'assistant : « AAAA-MM-JJTHH:MM » (heure du
// serveur), ou null
export function nextReminderForAssistant(rules, date, time, now) {
  const at = nextReminderAt(rules, date, time, now);
  return at === null ? null : momentKey(at);
}

// Schéma JSON d'un rappel pour les outils (le même dans les trois)
export const ASSISTANT_REMINDERS_SCHEMA = {
  type: ['array', 'null'],
  maxItems: REMINDERS_MAX,
  items: {
    anyOf: [
      { type: 'string', enum: REMINDER_WORDS },
      { type: 'object', properties: { minutes_before: { type: 'integer', minimum: BEFORE_STEP, maximum: BEFORE_MAX, multipleOf: BEFORE_STEP } }, required: ['minutes_before'], additionalProperties: false },
      { type: 'object', properties: { days_before: { type: 'integer', minimum: 0, maximum: DAYS_BEFORE_MAX }, at: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' } }, required: ['days_before', 'at'], additionalProperties: false },
    ],
  },
};

// --- Textes ---

// Durée lisible : « 45 min », « 2 h », « 1 h 30 », « 3 jours »
export function durationText(minutes, { locale = getLocale() } = {}) {
  if (minutes >= 2880 && minutes % 1440 === 0) return translate(locale, 'rappels.duree.jours', { count: minutes / 1440 });
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return translate(locale, 'rappels.duree.minutes', { count: rest });
  if (!rest) return translate(locale, 'rappels.duree.heures', { count: hours });
  return translate(locale, 'rappels.duree.heuresMinutes', { hours, minutes: pad(rest) });
}

// Libellé d'une règle. Long (liste de choix) : « À l'heure », « 15 min
// avant », « La veille (24 h avant) », « La veille à 18:00 », « Le jour même
// à 8:00 », « 3 jours avant à 9:00 », « 1 h 30 avant ». short : en
// minuscules, « la veille » pour « La veille (24 h avant) ». dayOnly
// (titre d'un rendez-vous « Toute la journée ») : sans l'heure, « la
// veille », « le jour même ». Heures écrites par formatTime.
export function reminderLabel(rule, { short = false, dayOnly = false, locale = getLocale() } = {}) {
  const r = parseReminder(rule);
  const say = (key, params) => translate(locale, key, params);
  if (!r) return say('rappels.aucun');
  let text;
  if (r.kind === 'before') {
    if (r.minutes === 0) text = say('rappels.aLHeure');
    else if (r.minutes === 1440) return short ? say('rappels.court.veille') : say('rappels.veille24');
    else text = say('rappels.avant', { duration: durationText(r.minutes, { locale }) });
  } else {
    const time = formatTime(r.time, { locale });
    // Noms écrits en entier (jamais calculés : test/i18n-textes.test.js)
    const keys = dayOnly
      ? ['rappels.jourMeme.seul', 'rappels.veille.seul', 'rappels.joursAvant.seul']
      : ['rappels.jourMeme', 'rappels.veille', 'rappels.joursAvant'];
    text = say(keys[Math.min(r.days, 2)], { time, count: r.days });
  }
  return short || dayOnly ? lowerFirst(text, { locale }) : text;
}

// Résumé de rappels (fiche d'une tâche, face d'une carte, fiche d'un
// rendez-vous) : « rappel la veille », « rappels la veille et à
// l'heure » ; capital : « Rappels … » ; deux valeurs réunies par
// formatList, jamais deux morceaux collés. '' sans rappel.
export function remindersSummary(rules, { capital = false, dayOnly = false, locale = getLocale() } = {}) {
  const labels = (rules ?? []).filter(isReminderRule).map((rule) => reminderLabel(rule, { short: true, dayOnly, locale }));
  if (!labels.length) return '';
  if (labels.length === 1) return translate(locale, capital ? 'rappels.resume.titre.un' : 'rappels.resume.un', { label: labels[0] });
  // Deux rappels : l'énumération de la langue (formatList, « la veille et à l'heure »)
  return translate(locale, capital ? 'rappels.resume.titre.plusieurs' : 'rappels.resume.plusieurs', { labels: formatList(labels, { locale }) });
}
