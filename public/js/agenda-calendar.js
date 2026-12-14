// Vue « Calendrier » de l'Agenda (décision du propriétaire du 1er décembre
// 2026, docs/cadrage-agenda.md ; maquettes design/agenda/) : le mois en
// grille, la semaine commence le lundi ; sous chaque jour, trois repères au
// plus ; l'agenda du jour choisi dessous.
//
// Ce module ne fait que des calculs (aucune page, aucun réseau) : il est
// testé automatiquement (test/agenda-calendar.test.js). Les dates sont des
// clés « AAAA-MM-JJ » calculées en temps universel (Date.UTC) : un
// changement d'heure (fin mars, fin octobre) ne décale jamais un jour.
//
// Repères (« marks ») d'un jour : { date, kind, late }
// - kind 'appointment' : une fois d'un rendez-vous (point rond, couleur
//   d'accent ; étape 2 du cadrage : chaque fois d'une répétition a le sien) ;
// - kind 'task' : une tâche ou une carte datée (petit carré gris) ;
// - late : une tâche ou une carte en retard (petit carré rouge) ; même
//   règle que l'écran (deadlineGroup : jour passé, ou aujourd'hui avec une
//   heure dépassée).
// Un jour montre trois repères au plus : les rendez-vous d'abord (deux au
// plus quand il y a aussi des tâches, pour qu'une tâche se voie toujours),
// puis les tâches, celles en retard d'abord. Le jour dit tout en toutes
// lettres à un lecteur d'écran (dayLabel) : jamais la couleur seule.

import { addDays } from './format.js';
import { deadlineGroup } from './deadlines.js';
import { formatDate, getLocale, intlTag, t } from './i18n.js';
import { nowTime } from './due-time.js';

const pad = (n) => String(n).padStart(2, '0');
const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

// La clé est-elle une vraie date (« 2026-02-30 » : non) ?
export function isDayKey(value) {
  const match = typeof value === 'string' ? DAY_KEY.exec(value) : null;
  if (!match) return false;
  const [y, m, d] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

// Objet Date (minuit, temps universel) d'une clé
const utc = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const keyOf = (year, month, day) => `${year}-${pad(month)}-${pad(day)}`;

// Mois d'une clé : { year, month } (month de 1 à 12)
export function monthOf(key) {
  const [year, month] = key.split('-').map(Number);
  return { year, month };
}

// Mois décalé de delta mois (delta négatif : en arrière)
export function shiftMonth({ year, month }, delta) {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

// Nombre de jours du mois (29 en février d'une année bissextile)
export const daysInMonth = ({ year, month }) => new Date(Date.UTC(year, month, 0)).getUTCDate();

// La clé est-elle dans ce mois ?
export const inMonth = (key, { year, month }) => key.slice(0, 7) === `${year}-${pad(month)}`;

// Grille du mois : les semaines (lundi d'abord) qui contiennent un de ses
// jours, de quatre à six. Chaque case : { key, day, inMonth } ; les jours
// du mois d'avant et d'après complètent la première et la dernière semaine.
export function monthGrid({ year, month }) {
  const first = keyOf(year, month, 1);
  const offset = (utc(first).getUTCDay() + 6) % 7; // lundi = 0, dimanche = 6
  const count = Math.ceil((offset + daysInMonth({ year, month })) / 7);
  const start = addDays(first, -offset);
  const weeks = [];
  for (let w = 0; w < count; w++) {
    const week = [];
    for (let d = 0; d < 7; d++) {
      const key = addDays(start, w * 7 + d);
      week.push({ key, day: Number(key.slice(8)), inMonth: inMonth(key, { year, month }) });
    }
    weeks.push(week);
  }
  return weeks;
}

// Jour choisi après un changement de mois (flèches « < » et « > ») :
// aujourd'hui s'il est dans ce mois, sinon le premier du mois
export function dayForMonth({ year, month }, today) {
  return inMonth(today, { year, month }) ? today : keyOf(year, month, 1);
}

// Jour atteint au clavier depuis key (grille role="grid") : flèches gauche
// et droite (un jour), haut et bas (une semaine), Début et Fin (lundi et
// dimanche de la semaine), Page précédente et suivante (même jour du mois
// d'avant ou d'après, le dernier jour du mois s'il n'existe pas). null :
// touche sans effet.
export function dayAfterKey(key, pressed) {
  const weekday = (utc(key).getUTCDay() + 6) % 7;
  switch (pressed) {
    case 'ArrowLeft': return addDays(key, -1);
    case 'ArrowRight': return addDays(key, 1);
    case 'ArrowUp': return addDays(key, -7);
    case 'ArrowDown': return addDays(key, 7);
    case 'Home': return addDays(key, -weekday);
    case 'End': return addDays(key, 6 - weekday);
    case 'PageUp':
    case 'PageDown': {
      const month = shiftMonth(monthOf(key), pressed === 'PageUp' ? -1 : 1);
      return keyOf(month.year, month.month, Math.min(Number(key.slice(8)), daysInMonth(month)));
    }
    default: return null;
  }
}

// --- Repères des jours ---

// Repère d'une entrée de l'écran (deadlines.js : { item, list },
// { card, project, column } ou { appointment, occurrence }) : { date,
// kind: 'task', late }, ou { date, kind: 'appointment' } (jamais en retard)
export function markOfEntry(entry, today, now = nowTime()) {
  if (entry.appointment) return { date: entry.day ?? entry.occurrence.date, kind: 'appointment', late: false };
  const thing = entry.item ?? entry.card;
  return { date: thing.dueDate, kind: 'task', late: deadlineGroup(thing.dueDate, today, thing.dueTime ?? null, now) === 'late' };
}

// Ce que contient chaque jour : Map clé → { appointments, tasks, late }
// (tasks compte toutes les tâches et cartes, en retard comprises ; late,
// celles en retard seulement)
export function marksByDay(marks) {
  const days = new Map();
  for (const mark of marks) {
    if (!isDayKey(mark?.date)) continue;
    const info = days.get(mark.date) ?? { appointments: 0, tasks: 0, late: 0 };
    if (mark.kind === 'appointment') info.appointments += 1;
    else {
      info.tasks += 1;
      if (mark.late) info.late += 1;
    }
    days.set(mark.date, info);
  }
  return days;
}

export const EMPTY_DAY = Object.freeze({ appointments: 0, tasks: 0, late: 0 });
export const MAX_DOTS = 3;

// Repères dessinés sous un jour, dans l'ordre : 'appointment', puis 'late',
// puis 'task' ; trois au plus
export function dayDots(info = EMPTY_DAY) {
  const appointments = Math.min(info.appointments, info.tasks ? MAX_DOTS - 1 : MAX_DOTS);
  const tasks = Math.min(info.tasks, MAX_DOTS - appointments);
  const late = Math.min(info.late, tasks);
  return [
    ...Array(appointments).fill('appointment'),
    ...Array(late).fill('late'),
    ...Array(tasks - late).fill('task'),
  ];
}

// --- Textes ---

const capitalize = (text, locale) => (text ? text.charAt(0).toLocaleUpperCase(intlTag(locale)) + text.slice(1) : text);

// « Novembre 2026 » (“November 2026”)
export function monthTitle({ year, month }, { locale = getLocale() } = {}) {
  return capitalize(formatDate(new Date(Date.UTC(year, month - 1, 1)), { month: 'long', year: 'numeric', timeZone: 'UTC' }, { locale }), locale);
}

// « Sept. 2026 » (“Sep 2026”) : le mois abrégé, quand « Septembre 2026 »
// ne tient pas dans l'en-tête du calendrier d'un petit téléphone
export function monthShortTitle({ year, month }, { locale = getLocale() } = {}) {
  return capitalize(formatDate(new Date(Date.UTC(year, month - 1, 1)), { month: 'short', year: 'numeric', timeZone: 'UTC' }, { locale }), locale);
}

// Initiales des jours, du lundi au dimanche : « L M M J V S D »
// (“M T W T F S S”) ; montrées seulement (le nom lu de chaque jour dit tout)
export function weekdayInitials({ locale = getLocale() } = {}) {
  // Lundi 5 janvier 2026, puis les six jours suivants
  return Array.from({ length: 7 }, (_, i) => formatDate(new Date(Date.UTC(2026, 0, 5 + i)), { weekday: 'narrow', timeZone: 'UTC' }, { locale }));
}

// « lundi 23 novembre » (l'année en plus si ce n'est pas celle d'aujourd'hui)
function longDay(key, today, locale) {
  const sameYear = key.slice(0, 4) === today.slice(0, 4);
  return formatDate(utc(key), { weekday: 'long', day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC' }, { locale });
}

// Titre de l'agenda du jour choisi : « Lundi 23 novembre · aujourd'hui »,
// « Jeudi 26 novembre »
export function dayTitle(key, today, { locale = getLocale() } = {}) {
  const day = capitalize(longDay(key, today, locale), locale);
  return key === today ? t('agenda.jour.titre.aujourdhui', { day }) : day;
}

// Nom lu d'un jour de la grille : « lundi 23 novembre, aujourd'hui,
// 2 tâches ou cartes, 1 en retard » ; « …, rien de prévu ». Chaque
// morceau est une phrase entière (ses formes du pluriel), comme les autres
// noms lus de l'écran. cards : des cartes de projets sont montrées (sinon
// « tâche »).
export function dayLabel(key, info = EMPTY_DAY, today, { cards = false, locale = getLocale() } = {}) {
  const parts = [longDay(key, today, locale)];
  if (key === today) parts.push(t('agenda.jour.lu.aujourdhui'));
  if (info.appointments) parts.push(t('agenda.jour.lu.rendezVous', { count: info.appointments }));
  const onTime = info.tasks - info.late;
  if (onTime) parts.push(t(cards ? 'agenda.jour.lu.tachesCartes' : 'agenda.jour.lu.taches', { count: onTime }));
  if (info.late) parts.push(t('agenda.jour.lu.retard', { count: info.late }));
  if (!info.appointments && !info.tasks) parts.push(t('agenda.jour.lu.rien'));
  return parts.join(', ');
}

// Légende sous la grille : [repère, nom du texte] ; « Rendez-vous »
// seulement quand les rendez-vous existent (étape 2), « Tâche ou carte »
// quand des cartes de projets sont montrées
export function legendItems({ appointments = false, cards = false } = {}) {
  return [
    ...(appointments ? [['appointment', 'agenda.legende.rendezVous']] : []),
    ['task', cards ? 'agenda.legende.tacheCarte' : 'agenda.legende.tache'],
    ['late', 'agenda.legende.retard'],
  ];
}

// --- Choix de la vue, retenu sur cet appareil ---

// « Liste » (au départ) ou « Calendrier » ; jamais envoyé au serveur ;
// stockage indisponible : « Liste » pour la visite
export const AGENDA_VIEWS = ['list', 'calendar'];
export const VIEW_KEY = 'listo-agenda-vue';
export function loadAgendaView(storage = () => globalThis.localStorage) {
  try {
    return storage().getItem(VIEW_KEY) === 'calendar' ? 'calendar' : 'list';
  } catch {
    return 'list';
  }
}
export function saveAgendaView(view, storage = () => globalThis.localStorage) {
  try {
    if (view === 'calendar') storage().setItem(VIEW_KEY, 'calendar');
    else storage().removeItem(VIEW_KEY);
  } catch {
    // stockage indisponible : le choix vaut pour la visite
  }
}

// --- Tuile « Agenda » de l'Accueil : rendez-vous du jour (étape 2) ---

// Rendez-vous du jour montrés dans la tuile : deux au plus, « Toute la
// journée » d'abord, puis par heure de début. Chaque rendez-vous :
// { allDay, start, … } (start « HH:MM », vide pour toute la journée).
export const TILE_APPOINTMENTS = 2;
export function tileAppointments(appointments = [], max = TILE_APPOINTMENTS) {
  const at = (a) => (a.allDay ? '' : a.start ?? '');
  return [...appointments].sort((a, b) => at(a).localeCompare(at(b))).slice(0, max);
}
