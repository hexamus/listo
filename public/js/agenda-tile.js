// Tuile « Agenda » de l'Accueil à la carte (décision du propriétaire du
// 1er décembre 2026, docs/cadrage-accueil-perso.md ; Réglages › Accueil,
// feuille « Tuile Agenda ») : ce qu'elle compte et ce qu'elle montre
// dessous, selon le choix de la personne (home-tiles.js, agendaTile) :
// - « Afficher » : « Rendez-vous » et « Tâches et cartes » (au moins un) ;
// - « Les trois nombres » : « En retard · Aujourd'hui · Plus tard » ; avec
//   les rendez-vous seulement, « Aujourd'hui · Demain · Plus tard » (un
//   rendez-vous n'est jamais en retard) ;
// - « En dessous » : rien, les rendez-vous du jour (les tâches du jour
//   sans les rendez-vous), ou les 2, 3 ou 5 prochains, mêlés, par date et
//   heure.
// Au départ (les deux cochés, les nombres, les rendez-vous du jour) : la
// tuile d'avant, exactement.
//
// UNE règle, celle de l'écran Agenda : les nombres viennent des mêmes
// entrées que sa vue « Liste » (deadlines.js, deadlineEntries et
// entryGroup ; même choix « Toutes / Les miennes »), comme deadlineCounts ;
// les rendez-vous du jour, de todayAppointments ; les prochains, des fois
// des rendez-vous (appointments.js, occurrencesBetween, isFinished) et des
// mêmes tâches et cartes, triés par compareEntries (« Toute la journée »
// d'abord, puis l'heure, puis ce qui n'a pas d'heure). Le bouton du
// bandeau du bas (ses pastilles), le résumé du matin et l'écran Agenda ne
// changent pas : seule la tuile suit ce choix.
//
// Rendez-vous non utilisés (Agenda d'un invité sans la case de l'Admin,
// features.js, appointmentsOn) : les choix « Rendez-vous » ne font rien
// (les tâches et cartes à la place ; « Les rendez-vous du jour » : rien).
//
// Fonctions « pures » : ni écran, ni réseau, ni texte ; testées
// automatiquement (test/accueil-perso.test.js).

import { deadlineEntries, entryGroup, compareEntries, todayAppointments, agendaAppointments, countedInDeadlines, shownDay } from './deadlines.js';
import { occurrencesBetween, isFinished, plusDays } from './appointments.js';
import { TILE_APPOINTMENTS } from './agenda-calendar.js';
import { filledCount } from './tile-columns.js';
import { normalizeAgendaTile } from './home-tiles.js';
import { todayKey } from './format.js';
import { nowTime } from './due-time.js';

// « Les prochains » : jusqu'à un an plus loin
export const NEXT_DAYS = 366;

// Les trois nombres : [ligne, groupes de l'écran Agenda qu'elle réunit]
export const COUNT_ROWS = {
  mixed: [['late', ['late']], ['today', ['today']], ['later', ['tomorrow', 'week', 'later']]],
  appointments: [['today', ['today']], ['tomorrow', ['tomorrow']], ['later', ['week', 'later']]],
};

// Ce que la tuile montre vraiment : le choix complet, plus kinds ('both',
// 'appointments' ou 'tasks' : ce qui est compté et listé) et todayOf
// (« du jour » : 'appointments' ou 'tasks', d'après le choix coché, même
// quand les rendez-vous ne sont pas utilisés : rien alors, comme avant).
export function agendaTileShown(choice, { appointmentsUsed = true } = {}) {
  const value = normalizeAgendaTile(choice);
  const appointments = value.appointments && appointmentsUsed;
  const tasks = value.tasks || !appointments;
  return {
    ...value,
    appointments,
    tasks,
    kinds: appointments && tasks ? 'both' : appointments ? 'appointments' : 'tasks',
    todayOf: value.appointments ? 'appointments' : 'tasks',
  };
}

// Entrées comptées (celles de la vue « Liste » de l'Agenda, avec ou sans
// les rendez-vous, avec ou sans les tâches et cartes)
export function agendaTileEntries(state, shown, { today = todayKey(), mine = false, me = null } = {}) {
  return deadlineEntries(state, { mine, me, today, withAppointments: shown.appointments })
    .filter((entry) => shown.tasks || entry.appointment);
}

// Les trois nombres : [{ key, count, groups }] (« En retard », « Aujourd'hui »,
// « Plus tard » ; rendez-vous seulement : « Aujourd'hui », « Demain »,
// « Plus tard »)
export function agendaTileCounts(entries, shown, { today = todayKey(), now = nowTime() } = {}) {
  const groups = entries.map((entry) => entryGroup(entry, today, now));
  return COUNT_ROWS[shown.kinds === 'appointments' ? 'appointments' : 'mixed']
    .map(([key, keys]) => ({ key, groups: keys, count: groups.filter((group) => keys.includes(group)).length }));
}

// Section de l'écran Agenda qu'ouvre une ligne des nombres : la première
// de ses groupes qui a quelque chose, ou null
export function agendaTileSection(entries, row, { today = todayKey(), now = nowTime() } = {}) {
  const present = new Set(entries.map((entry) => entryGroup(entry, today, now)));
  return row.groups.find((key) => present.has(key)) ?? null;
}

// « Les prochains » : les fois des rendez-vous pas encore terminées et les
// tâches et cartes pas en retard (celles-là sont dans « En retard »), à
// partir d'aujourd'hui, triées ensemble ; count au plus. Une répétition
// peut y être plusieurs fois (chaque fois a sa date).
export function nextEntries(state, shown, entries, count, { today = todayKey(), now = nowTime() } = {}) {
  const tasks = shown.tasks ? entries.filter((entry) => !entry.appointment && entryGroup(entry, today, now) !== 'late') : [];
  const appointments = shown.appointments
    ? agendaAppointments(state).flatMap((appointment) => occurrencesBetween(appointment, today, plusDays(today, NEXT_DAYS), { max: count + 1 })
      .filter((occurrence) => !isFinished(occurrence, today, now))
      .slice(0, count)
      .map((occurrence) => ({ appointment, occurrence, day: shownDay(occurrence, today) })))
    : [];
  return [...tasks, ...appointments].sort(compareEntries).slice(0, count);
}

// Ce qui est dessous : { kind, entries }
// - 'none' : rien ;
// - 'appointments-today' : les rendez-vous du jour pas encore terminés
//   (todayAppointments ; la tuile en montre deux, tileAppointments) ;
// - 'tasks-today' : les tâches et cartes du jour pas en retard (deux au
//   plus, comme les rendez-vous du jour) ;
// - 'next' : les prochains (nextEntries).
// columns : colonnes de contenu de la tuile (tile-columns.js) ; sur 2 ou 3
// colonnes de l'ordinateur, le nombre est arrondi pour finir la dernière
// rangée (filledCount ; les rendez-vous du jour : home.js, tileAppointments)
export function agendaTileBelow(state, shown, entries, { today = todayKey(), now = nowTime(), columns = 1 } = {}) {
  if (shown.below === 'none') return { kind: 'none', entries: [] };
  if (shown.below === 'next') return { kind: 'next', entries: nextEntries(state, shown, entries, filledCount(shown.next, columns), { today, now }) };
  if (shown.todayOf === 'appointments') {
    return { kind: 'appointments-today', entries: shown.appointments ? todayAppointments(state, { today, now }) : [] };
  }
  return {
    kind: 'tasks-today',
    entries: entries.filter((entry) => !entry.appointment && entryGroup(entry, today, now) === 'today').slice(0, filledCount(TILE_APPOINTMENTS, columns)),
  };
}

// Tout ce que montre la tuile : { shown, entries, counts, below }
export function agendaTileView(state, choice, { today = todayKey(), now = nowTime(), mine = false, me = null, appointmentsUsed = true, columns = 1 } = {}) {
  const shown = agendaTileShown(choice, { appointmentsUsed });
  const entries = agendaTileEntries(state, shown, { today, mine, me });
  return {
    shown,
    entries,
    // (une principale dont une sous-tâche à faire a une échéance : montrée,
    // pas comptée ; deadlines.js, countedInDeadlines)
    counts: shown.counts ? agendaTileCounts(entries.filter(countedInDeadlines(state)), shown, { today, now }) : [],
    below: agendaTileBelow(state, shown, entries, { today, now, columns }),
  };
}

// Jour d'une entrée par rapport à aujourd'hui, pour la ligne « Les
// prochains » (« Aujourd'hui », « Demain », ou la date) : 'today',
// 'tomorrow' ou 'date'
export function dayOf(date, today = todayKey()) {
  if (date === today) return 'today';
  if (date === plusDays(today, 1)) return 'tomorrow';
  return 'date';
}
