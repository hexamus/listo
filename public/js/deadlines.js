// Écran « Agenda » (« Échéances » jusqu'au 1er décembre 2026, renommé par
// le propriétaire ; docs/cadrage-agenda.md) : les tâches à faire qui ont une
// échéance, toutes listes confondues, rangées par moment (décision du 11
// novembre 2026). Les noms internes (deadlines, echeances.* des textes,
// users.deadlines_enabled) gardent l'ancien nom : seul ce qu'on lit change.
//
// Ce module ne fait que des calculs sur la copie locale (aucune page, aucun
// réseau) : il est testé automatiquement (test/deadlines.test.js).
//
// Tâches retenues :
// - dans une liste de TÂCHES dont l'option « Échéance » est activée (jamais
//   une liste de courses ni une liste d'envies, pour personne) ;
// - non cochées, avec une échéance ;
// - seulement les listes de la copie locale, c'est-à-dire celles dont on est
//   membre (le serveur n'envoie que celles-là).
//
// Groupes : « En retard », « Aujourd'hui », « Demain », « Cette semaine »
// (jusqu'au dimanche), « Plus tard ». Dans un groupe : la date la plus
// proche d'abord, puis la priorité élevée, puis l'ordre alphabétique.
//
// Pastilles du bouton « Échéances » (24 novembre 2026) : une rouge pour les
// tâches en retard, une verte pour celles du jour (ensemble, comme le résumé
// de 8 h des notifications), sans celles attribuées à quelqu'un d'autre.
//
// Attribution (décisions du 11 novembre 2026) : « Les miennes » ne garde que
// les tâches qui me sont attribuées ; « Toutes » montre tout. Une
// attribution ne compte que si l'option est activée pour la liste.
//
// Cartes des projets (étape 4 du cadrage docs/cadrage-projets.md, section
// 8, décisions du 25 novembre 2026) : un projet où J'AI allumé « Afficher
// dans Échéances » (réglage à moi, projectMine.inDeadlines) ajoute ses
// cartes datées et pas faites (case « Fait ») aux mêmes groupes, mêlées
// aux tâches. « Les miennes » garde les cartes attribuées à moi ET celles
// attribuées à personne ; les pastilles, la tuile de l'Accueil et le
// résumé du matin (server/notify.js) les comptent de même, pour que les
// nombres soient toujours égaux. Projets coupés (Réglages › Fonctions) :
// aucune carte, nulle part ; de même pour un projet dont l'option
// « Échéances » est coupée (décision du 25 novembre 2026, après l'essai ;
// projects.js, deadlinesOn). Une entrée est { item, list } (tâche) ou
// { card, project, column } (carte).
//
// Rendez-vous (étape 2 du cadrage docs/cadrage-agenda.md, 1er décembre
// 2026) : mêlés aux tâches et aux cartes, une entrée { appointment,
// occurrence } par fois (appointments.js). Vue « Liste » : les fois
// d'aujourd'hui (même passées : « Terminé » jusqu'à minuit), sinon la
// prochaine fois seulement (une répétition ne remplit jamais « Plus
// tard ») ; jamais « En retard ». Dans une journée : « Toute la journée »
// d'abord, puis l'heure (rendez-vous, tâches et cartes à heure mêlés), puis
// ce qui n'a pas d'heure. « Les miennes » : tous les rendez-vous que je
// vois (les miens et ceux qu'on m'a partagés). Les rendez-vous du jour
// comptent dans la pastille verte « Aujourd'hui », la tuile et le résumé du
// matin (countOn : la même règle partout).

import { assigneesOf } from './assign.js';
import { typeOf } from './list-types.js';
import { listOptions } from './store.js';
import { nestsSubtasks, nestItems, countsInDeadlines } from './subtasks.js';
import { projectsOn, deadlinesFeatureOn } from './features.js';
import { occurrencesBetween, nextOccurrence, timeKey, countOn, isFinished, compareOccurrences, daysOfOccurrence } from './appointments.js';
import { liveAppointments } from './appointment-store.js';
import { cardDone, deadlinesOn } from './projects.js';
import { addDays, todayKey } from './format.js';
import { compareNames } from './sorting.js';
import { matches } from './search.js';
import { isLate, nowTime } from './due-time.js';
import { t } from './i18n.js';

// Groupes, dans l'ordre : [clé, titre] (fonction : les titres sont lus dans
// la langue choisie)
export const deadlineGroups = () => [
  ['late', t('echeances.groupe.retard')],
  ['today', t('echeances.groupe.aujourdhui')],
  ['tomorrow', t('echeances.groupe.demain')],
  ['week', t('echeances.groupe.semaine')],
  ['later', t('echeances.groupe.plusTard')],
];

// Dimanche de la semaine de « today » (semaine du lundi au dimanche)
export function endOfWeek(today) {
  const [y, m, d] = today.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = dimanche
  return addDays(today, day === 0 ? 0 : 7 - day);
}

// Groupe d'une échéance (« AAAA-MM-JJ », heure « HH:MM » facultative) par
// rapport au jour et à l'heure donnés : une tâche du jour dont l'heure est
// dépassée est « En retard »
export function deadlineGroup(dueDate, today, dueTime = null, now = nowTime()) {
  if (isLate(dueDate, dueTime, today, now)) return 'late';
  if (dueDate === today) return 'today';
  const tomorrow = addDays(today, 1);
  if (dueDate === tomorrow) return 'tomorrow';
  return dueDate <= endOfWeek(today) ? 'week' : 'later';
}

// La liste compte-t-elle pour « Échéances » ?
// Une liste archivée n'est jamais dans l'Agenda (migration 65)
export function listHasDeadlines(list) {
  return Boolean(list) && !list.archivedAt && typeOf(list) === 'tasks' && listOptions(list).due;
}

// Personnes à qui la tâche est en ce moment ([] : personne, ou attribution
// désactivée pour sa liste) : une, plusieurs, ou celle de cette fois
// (chacun son tour) ; assign.js
export const assigneesFor = (item, list) => (listOptions(list).assign ? assigneesOf(item) : []);

// Projets dont les cartes datées vont dans Échéances : ceux que je vois
// (pas dans la corbeille) où j'ai allumé « Afficher dans Échéances » et
// dont l'option « Échéances » est allumée ; aucun quand j'ai coupé les
// projets (même si la copie locale en garde encore)
export function deadlineProjects(state) {
  if (!projectsOn(state.features) || !state.projects) return new Map();
  const mine = state.projectMine ?? {};
  return new Map([...state.projects.values()]
    .filter((project) => !project.deletedAt && state.projectIds?.has(project.id) && deadlinesOn(project) && mine[project.id]?.inDeadlines === true)
    .map((project) => [project.id, project]));
}

// La carte est-elle pour moi ? Attribuée à moi, ou à personne (« Les
// miennes », décision du 25 novembre 2026)
export const cardForMe = (card, me) => { const who = card.assigneeIds ?? []; return who.length === 0 || who.includes(me); };

// Ce qui sert au tri et aux groupes, pour une tâche, une carte ou un
// rendez-vous
const dueOf = (entry) => entry.item ?? entry.card;
const nameOf = (entry) => (entry.appointment ? entry.occurrence.title : entry.item ? entry.item.name : entry.card.title);
// Date de l'entrée, et clé de son heure dans la journée : « Toute la
// journée » d'abord (''), puis l'heure, puis ce qui n'a pas d'heure ('99:99')
// Jour d'une entrée : celui de la tâche ou de la carte ; pour un rendez-vous,
// le jour où il est montré (entry.day : un jour d'une fois sur plusieurs
// jours ; sinon sa date)
const dateOf = (entry) => (entry.appointment ? entry.day ?? entry.occurrence.date : dueOf(entry).dueDate);
// Jour où montrer une fois dans la vue « Liste » et la tuile : une fois sur
// plusieurs jours commencée avant aujourd'hui est rangée aujourd'hui
export const shownDay = (occurrence, today) => (occurrence.date < today ? today : occurrence.date);
// Un rendez-vous sur plusieurs jours, un autre jour que son premier : en
// tête de la journée, comme « Toute la journée »
const timeOf = (entry) => (entry.appointment ? (dateOf(entry) !== entry.occurrence.date ? '' : timeKey(entry.occurrence)) : dueOf(entry).dueTime || '99:99');
const PRIORITY_RANK = { high: 0, normal: 1, low: 2 };
const priorityOf = (entry) => {
  if (entry.appointment) return 1;
  if (entry.item) return listOptions(entry.list).priority ? PRIORITY_RANK[entry.item.priority] ?? 1 : 1;
  return entry.project.priorityEnabled ? PRIORITY_RANK[entry.card.priority] ?? 1 : 1;
};
export const compareEntries = (a, b) => dateOf(a).localeCompare(dateOf(b))
  || timeOf(a).localeCompare(timeOf(b))
  || Number(Boolean(b.appointment)) - Number(Boolean(a.appointment))
  || priorityOf(a) - priorityOf(b)
  || compareNames(nameOf(a), nameOf(b));

// Rendez-vous que je vois (aucun quand l'Agenda est désactivé : le serveur
// n'en envoie pas, et la copie locale peut en garder pendant une coupure)
export const agendaAppointments = (state) => (deadlinesFeatureOn(state.features) ? liveAppointments(state) : []);

// Fois de la vue « Liste » : celles d'aujourd'hui (une fois sur plusieurs
// jours en cours comprise), sinon la prochaine
function listOccurrences(appointment, today) {
  const todays = occurrencesBetween(appointment, today, today);
  if (todays.length) return todays;
  const next = nextOccurrence(appointment, today);
  return next ? [next] : [];
}

// Le rendez-vous correspond-il au texte cherché ? (titre ou lieu)
const appointmentMatches = (occurrence, query) => !query || matches(occurrence.title, query) || (occurrence.place ? matches(occurrence.place, query) : false);

// Tâches, cartes et rendez-vous retenus : [{ item, list }], [{ card,
// project, column }] et [{ appointment, occurrence }], triés ensemble.
// keepTask(item, list), keepCard(card, project) : filtres de plus,
// facultatifs. today : le jour des fois des rendez-vous (vue « Liste »).
function collect(state, { keepTask = () => true, keepCard = () => true, today = todayKey(), appointments = true } = {}) {
  const found = [];
  for (const item of state.items.values()) {
    if (item.checked || !item.dueDate) continue;
    const list = state.lists.get(item.listId);
    if (!listHasDeadlines(list) || !keepTask(item, list)) continue;
    found.push({ item, list });
  }
  const projects = deadlineProjects(state);
  if (projects.size) {
    for (const card of state.cards.values()) {
      const project = projects.get(card.projectId);
      if (!project || card.deletedAt || !card.dueDate || cardDone(card, project) || !keepCard(card, project)) continue;
      const column = (project.columns ?? []).find((c) => c.id === card.columnId) ?? null;
      found.push({ card, project, column });
    }
  }
  if (appointments) {
    for (const appointment of agendaAppointments(state)) {
      for (const occurrence of listOccurrences(appointment, today)) found.push({ appointment, occurrence, day: shownDay(occurrence, today) });
    }
  }
  return found.sort(compareEntries);
}

// Tâches et cartes retenues, triées, sans groupes (vue « Calendrier » de
// l'Agenda, agenda-calendar.js : les mêmes que la vue « Liste »). query et
// mine : comme computeDeadlines, ci-dessous. Rendez-vous : seulement avec
// withAppointments (vue « Liste ») ; le calendrier prend chaque fois avec
// appointmentEntries.
export function deadlineEntries(state, { query = '', mine = false, me = null, today = todayKey(), withAppointments = true } = {}) {
  const keep = mine ? { keepTask: (item, list) => assigneesFor(item, list).includes(me), keepCard: (card) => cardForMe(card, me) } : {};
  return collect(state, { ...keep, today, appointments: withAppointments })
    .filter((entry) => (entry.appointment ? appointmentMatches(entry.occurrence, query) : !query || matches(nameOf(entry), query)));
}

// Chaque jour de chaque fois des rendez-vous entre from et to (compris) :
// vue « Calendrier » (un point par jour où un rendez-vous est présent : une
// fois sur plusieurs jours en a un chaque jour) et agenda du jour choisi.
// Une entrée par jour : { appointment, occurrence, day }. « Les miennes » :
// tous (ce sont tous ceux que je vois).
export function appointmentEntries(state, { from, to, query = '' } = {}) {
  const found = [];
  for (const appointment of agendaAppointments(state)) {
    for (const occurrence of occurrencesBetween(appointment, from, to)) {
      if (!appointmentMatches(occurrence, query)) continue;
      for (const day of daysOfOccurrence(occurrence, from, to)) found.push({ appointment, occurrence, day });
    }
  }
  return found.sort(compareEntries);
}

// Rendez-vous du jour de la tuile « Agenda » de l'Accueil : les fois
// d'aujourd'hui qui ne sont pas terminées, « Toute la journée » d'abord
export function todayAppointments(state, { today = todayKey(), now = nowTime() } = {}) {
  return appointmentEntries(state, { from: today, to: today })
    .filter((entry) => !isFinished(entry.occurrence, today, now))
    .sort((a, b) => compareOccurrences(a.occurrence, b.occurrence));
}

// Date d'une entrée (tâche, carte, ou fois d'un rendez-vous)
export const entryDate = dateOf;

// Groupe d'une entrée : un rendez-vous n'est jamais « En retard » (une fois
// d'aujourd'hui passée reste dans « Aujourd'hui », « Terminé »)
export function entryGroup(entry, today, now = nowTime()) {
  if (entry.appointment) return deadlineGroup(dateOf(entry), today, null, now);
  return deadlineGroup(dueOf(entry).dueDate, today, dueOf(entry).dueTime, now);
}

// Groupes à afficher (vides retirés) : [{ key, title, entries }].
// query : texte cherché (nom de la tâche, titre de la carte), facultatif ;
// mine : seulement les tâches attribuées à moi et les cartes attribuées à
// moi ou à personne (« Les miennes »).
export function computeDeadlines(state, { today = todayKey(), query = '', mine = false, me = null, now = nowTime() } = {}) {
  const entries = deadlineEntries(state, { query, mine, me, today });
  return deadlineGroups()
    .map(([key, title]) => ({ key, title, entries: entries.filter((entry) => entryGroup(entry, today, now) === key) }))
    .filter((group) => group.entries.length > 0);
}

// --- Choix « Toutes / Les miennes » (écran Échéances et tuile de l'Accueil) ---

// Le choix n'est proposé que si une de mes listes de tâches a l'attribution
// activée, ou si un projet montre ses cartes dans Échéances (une carte peut
// toujours être attribuée) ; sinon, « Toutes » quel que soit le choix gardé
export const scopeOffered = (state) => [...state.lists.values()].some((list) => listOptions(list).assign)
  || deadlineProjects(state).size > 0;

// Choix « Les miennes » retenu sur cet appareil (jamais envoyé au serveur ;
// stockage indisponible : « Toutes » pour la visite)
export const SCOPE_KEY = 'listo-echeances-miennes';
export function loadDeadlineScope(storage = () => globalThis.localStorage) {
  try {
    return storage().getItem(SCOPE_KEY) === '1';
  } catch {
    return false;
  }
}
export function saveDeadlineScope(mine, storage = () => globalThis.localStorage) {
  try {
    if (mine) storage().setItem(SCOPE_KEY, '1');
    else storage().removeItem(SCOPE_KEY);
  } catch {
    // stockage indisponible : le choix vaut pour la visite
  }
}

// « Les miennes » vraiment appliqué : choisi ET proposé
export const effectiveMine = (state, mine) => Boolean(mine) && scopeOffered(state);

// Téléphone (1er décembre 2026, « C ») : le bouton « personne » de la barre
// du haut est montré quand le choix est proposé (même condition que
// « Toutes | Les miennes ») ; il est enfoncé, et le bandeau « Seulement les
// miennes · Tout afficher » montré, quand « Les miennes » est appliqué ;
// sinon, aucune ligne sous la barre
export function mineBar(state, mine) {
  const on = effectiveMine(state, mine);
  return { toggle: scopeOffered(state), pressed: on, banner: on };
}

// --- Tuile « Échéances » de l'Accueil (décision du 23 novembre 2026) ---
// Trois lignes : « En retard », « Aujourd'hui », « Plus tard » (Demain,
// Cette semaine et Plus tard de l'écran, réunis). Les nombres sont ceux de
// l'écran Échéances, avec le même choix « Toutes / Les miennes » : ils sont
// calculés par computeDeadlines, jamais recomptés à part.
export const HOME_DEADLINE_ROWS = [
  ['late', ['late']],
  ['today', ['today']],
  ['later', ['tomorrow', 'week', 'later']],
];

// Sous-tâches (décisions du 7 décembre 2026) : une principale dont une
// sous-tâche à faire a une échéance est montrée dans l'Agenda, mais pas
// comptée (pastilles, nombres de la tuile, résumé du matin : ce sont ses
// sous-tâches qu'on compte ; subtasks.js, countsInDeadlines). Renvoie le
// filtre des entrées comptées.
export function countedInDeadlines(state) {
  const byList = new Map();
  for (const item of state.items.values()) {
    if (!byList.has(item.listId)) byList.set(item.listId, []);
    byList.get(item.listId).push(item);
  }
  const groups = new Map();
  for (const [listId, items] of byList) {
    if (!nestsSubtasks(state.lists.get(listId))) continue;
    for (const [id, children] of nestItems(items, true).childrenOf) groups.set(id, children);
  }
  return (entry) => !entry.item || countsInDeadlines(entry.item, groups);
}

// { late, today, later } : nombre de tâches de chaque ligne de la tuile
export function deadlineCounts(state, { today = todayKey(), mine = false, me = null, now = nowTime() } = {}) {
  const counted = countedInDeadlines(state);
  const groups = computeDeadlines(state, { today, mine, me, now });
  const size = (key) => groups.find((group) => group.key === key)?.entries.filter(counted).length ?? 0;
  return Object.fromEntries(HOME_DEADLINE_ROWS.map(([row, keys]) => [row, keys.reduce((sum, key) => sum + size(key), 0)]));
}

// Section de l'écran Échéances à montrer pour une ligne de la tuile : la
// première qui a des tâches (« Plus tard » : Demain, sinon Cette semaine,
// sinon Plus tard), ou null
export function deadlineSectionFor(state, row, { today = todayKey(), mine = false, me = null, now = nowTime() } = {}) {
  const keys = HOME_DEADLINE_ROWS.find(([name]) => name === row)?.[1] ?? [];
  const present = new Set(computeDeadlines(state, { today, mine, me, now }).map((group) => group.key));
  return keys.find((key) => present.has(key)) ?? null;
}

// Pastilles du bouton « Échéances » (décision du 24 novembre 2026 : deux
// pastilles au lieu d'une) : { late, today }, le nombre de tâches en retard
// (rouge) et le nombre de tâches du jour (verte), les miennes et celles de
// personne (pas celles attribuées à quelqu'un d'autre). Mêmes groupes que
// l'écran : une tâche du jour dont l'heure est passée est « En retard »
// (deadlineGroup) ; ensemble, ce sont toujours les tâches dont l'échéance
// est aujourd'hui ou avant. Les cartes des projets montrés dans Échéances
// comptent de même (les miennes et celles de personne).
export function deadlineBadges(state, today = todayKey(), me = null, now = nowTime()) {
  const keepTask = (item, list) => { const who = assigneesFor(item, list); return who.length === 0 || who.includes(me); };
  const counts = { late: 0, today: 0 };
  for (const entry of collect(state, { keepTask, keepCard: (card) => cardForMe(card, me), appointments: false }).filter(countedInDeadlines(state))) {
    const { dueDate, dueTime } = dueOf(entry);
    const group = deadlineGroup(dueDate, today, dueTime, now);
    if (group === 'late' || group === 'today') counts[group] += 1;
  }
  // Rendez-vous du jour (terminés compris) : la même règle que le résumé du
  // matin (server/notify.js, countOn)
  counts.today += countOn(agendaAppointments(state), today);
  return counts;
}

// Texte d'une pastille : le nombre, « 99+ » au-delà de 99
export const badgeText = (count) => (count > 99 ? '99+' : String(count));

// Nom lu du bouton (ou de l'entrée du menu) « Échéances » : seulement les
// nombres qui ne sont pas nuls (« Échéances, 2 en retard, 1 aujourd'hui »),
// sinon « Échéances ». Une phrase entière par cas (jamais de morceaux
// assemblés) ; les pastilles elles-mêmes sont cachées aux lecteurs d'écran.
export function deadlinesLabel({ late = 0, today = 0 } = {}) {
  if (late && today) return t('navigation.echeances.pastilles', { late, today });
  if (late) return t('navigation.echeances.pastille.retard', { count: late });
  if (today) return t('navigation.echeances.pastille.aujourdhui', { count: today });
  return t('navigation.echeances');
}
