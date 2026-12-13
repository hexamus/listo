// Vérification des champs d'une liste ou d'un élément (sortie de
// server/lists.js le 13 décembre 2026, suite de l'audit QUAL-03, sans rien
// changer à son comportement) : refus (noms des textes), erreur « métier »
// OpError, droit d'écriture canEdit, liste archivée, et contrôle de chaque
// champ envoyé par le téléphone ou par un assistant IA (nom, quantité, note,
// lien, prix, icône, priorité, échéance, rappels).
//
// server/lists.js réexporte ce qui l'était déjà : les autres fichiers
// continuent d'importer depuis server/lists.js.
import { translate } from '../public/js/i18n.js';
import { isListIcon } from '../public/js/list-icons.js';
import { isWishList, usesPriority, usesDue } from '../public/js/list-types.js';
import { cleanLink, FOR_NAME_MAX, PRICE_MAX_CENTS } from '../public/js/wishes.js';
import { isRepeatRule } from '../public/js/repeat.js';
import { isDueTime } from '../public/js/due-time.js';
import { cleanReminders, remindersAfterChange, requestedRemindersOf } from '../public/js/reminders.js';
import { cleanName } from './validate.js';

// Priorité et échéance d'un élément (listes autres que les courses)
export const PRIORITIES = ['low', 'normal', 'high'];
export const FIRST_DAY = '2000-01-01';
export const LAST_DAY = '2100-12-31';

// Vrai si value est une vraie date AAAA-MM-JJ (pas de 30 février, pas
// d'heure ni de fuseau), entre le 1er janvier 2000 et le 31 décembre 2100
export function isDueDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  if (value < FIRST_DAY || value > LAST_DAY) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
export const PURGE_AFTER_DAYS = 30;
// « Vider la corbeille » : au plus tant de listes par demande
export const MAX_TRASH_PURGE = 500;
export const MAX_OPS_PER_BATCH = 100;

// Identifiant UUID (forme 8-4-4-4-12 en hexadécimal)
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value) => typeof value === 'string' && UUID.test(value);

// Erreur « métier » d'une opération : code (400, 403, 404, 409), nom du
// texte de refus (public/js/i18n/fr/ops.js…) et ses valeurs. message : ce
// texte en français (journal, connexion Claude) ; la réponse HTTP le
// traduit dans la langue de la requête : req.t(err.key, err.params).
export class OpError extends Error {
  constructor(status, key, params = {}) {
    super(translate('fr', key, params));
    this.status = status;
    this.key = key;
    this.params = params;
  }
}

// Refus : noms des textes (public/js/i18n/fr/ops.js). Ceux qui sont
// exportés servent aussi à la connexion Claude (en français) et aux tests.
export const LIST_NOT_FOUND = 'ops.listeIntrouvable';
// Messages sans le mot « article » : selon la liste, on dit « article »
// (courses) ou « élément » (autres listes), et ici la liste n'est pas connue
// (l'élément n'existe plus, ou la requête est mal formée).
export const ITEM_NOT_FOUND = 'ops.introuvable';
export const OWNER_ONLY = 'ops.proprietaireSeulement';
// Écriture refusée sur une liste archivée (pour tout le monde)
export const ARCHIVED = 'ops.listeArchivee';
export const READ_ONLY = 'ops.lectureSeule';
export const OWNER_CANNOT_LEAVE = 'ops.proprietaireNePeutPasQuitter';
// Priorité ou échéance désactivée par le propriétaire pour cette liste
// (migration 13) : refus avant toute écriture
export const PRIORITY_OFF = 'ops.prioriteDesactivee';
export const DUE_OFF = 'ops.echeanceDesactivee';
// Rayon demandé dans une liste « multi » (un magasin par article, pas de rayon)
export const MULTI_NO_AISLE = 'ops.multiSansRayon';
export const PRIORITY_NOT_HERE = 'ops.prioritePasIci';
export const DUE_NOT_HERE = 'ops.echeancePasIci';
export const BAD_PRIORITY = 'ops.prioriteInconnue';
export const BAD_DUE = 'ops.echeanceInvalide';
// Tâches qui se répètent (public/js/repeat.js)
export const REPEAT_NOT_HERE = 'ops.repetitionPasIci';
export const REPEAT_OFF = 'ops.repetitionDesactivee';
export const BAD_REPEAT = 'ops.repetitionInvalide';
export const REPEAT_NEEDS_DUE = 'ops.repetitionSansEcheance';
export const BAD_NEXT_DUE = 'ops.dateSuivanteInvalide';
// Heure d'échéance (public/js/due-time.js) et rappels (public/js/reminders.js)
export const BAD_TIME = 'ops.heureInvalide';
export const BAD_REMINDER = 'ops.rappelInvalide';
export const TIME_NEEDS_DUE = 'ops.heureSansDate';
export const REMIND_NEEDS_TIME = 'ops.rappelSansHeure';
export const SAME_REMINDERS = 'ops.rappelsIdentiques';
// Attribuer une tâche (décisions du 11 novembre 2026)
export const ASSIGN_NOT_HERE = 'ops.attributionPasIci';
export const ASSIGN_OFF = 'ops.attributionDesactivee';
export const BAD_ASSIGNEE = 'ops.personneNonAttribuable';
export const BAD_ASSIGN_MODE = 'ops.facondAttribuerInconnue';
export const BAD_PEOPLE = 'ops.personnesInvalides';
export const TURN_NEEDS_REPEAT = 'ops.tourSansRepetition';

// Rappels demandés par une opération (reminders, ou l'ancien
// remindBefore d'une file d'attente) : public/js/reminders.js
export const requestedReminders = requestedRemindersOf;

// LA règle des rappels d'une tâche après une création ou une modification
// (opérations item.create et item.update, copie du téléphone, connexion des
// assistants IA) : remindersAfterChange, public/js/reminders.js
export const itemRemindersAfter = remindersAfterChange;

// Date du jour sur le serveur (AAAA-MM-JJ, fuseau du serveur : variable TZ)
export const serverToday = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

// LA règle de la priorité et de l'échéance d'un élément, partagée par
// l'application (opérations item.create et item.update) et par la connexion
// Claude (add_items et update_items, qui s'en servent pour refuser un
// appel entier AVANT toute écriture). Renvoie le nom du texte de refus
// (public/js/i18n/fr/ops.js ; Claude le reçoit en français), ou null.
// type : type de la liste ; enabled : { priorityEnabled, dueEnabled }
// (réglages enregistrés de la liste) ; fields : { priority, dueDate, repeat }
// (undefined : non demandé ; dueDate null : effacer l'échéance ; repeat
// null : ne plus répéter). La répétition suit l'échéance : listes de
// tâches, échéance activée.
// Ordre : le type de liste s'en sert-il, le réglage est-il activé, la
// valeur est-elle permise (vraie date du calendrier, entre 2000 et 2100).
export function itemOptionsError(type, { priorityEnabled, dueEnabled }, { priority, dueDate, repeat, dueTime, remindBefore, reminders }) {
  // L'heure et les rappels suivent l'échéance (même type de liste, même réglage)
  const dueLike = [dueDate, dueTime, remindBefore, reminders].some((value) => value !== undefined);
  if (priority !== undefined && !usesPriority(type)) return PRIORITY_NOT_HERE;
  if (dueLike && !usesDue(type)) return DUE_NOT_HERE;
  if (repeat !== undefined && !usesDue(type)) return REPEAT_NOT_HERE;
  if (priority !== undefined && !priorityEnabled) return PRIORITY_OFF;
  if (dueLike && !dueEnabled) return DUE_OFF;
  if (repeat !== undefined && !dueEnabled) return REPEAT_OFF;
  if (priority !== undefined && !PRIORITIES.includes(priority)) return BAD_PRIORITY;
  if (dueDate !== undefined && dueDate !== null && !isDueDate(dueDate)) return BAD_DUE;
  if (repeat !== undefined && repeat !== null && !isRepeatRule(repeat)) return BAD_REPEAT;
  if (dueTime !== undefined && dueTime !== null && !isDueTime(dueTime)) return BAD_TIME;
  // Forme des rappels (au plus deux règles permises) ; l'heure et
  // l'égalité de deux moments sont vérifiées avec l'échéance
  // (itemRemindersAfter)
  const wanted = requestedReminders({ reminders, remindBefore });
  if (wanted !== undefined && cleanReminders(wanted, { hasTime: true, time: '12:00' }).error === BAD_REMINDER) return BAD_REMINDER;
  return null;
}
export const ACCESS = ['modification', 'lecture'];
// Droit écrit dans le journal de sécurité, toujours en anglais
export const JOURNAL_ACCESS = { modification: 'edit', lecture: 'read' };
export const journalAccess = (access) => JOURNAL_ACCESS[access] ?? access;

// Droit d'écriture d'un compte sur une liste : LE seul contrôle, utilisé par
// toutes les écritures (opérations, photos, mode scan) et par la description
// de la liste envoyée au téléphone. row : ce que la base dit de la liste et
// de l'appartenance du compte (owner_id ou list_owner_id, member_access).
// Le propriétaire a toujours tous les droits ; un membre, seulement en
// « modification » (contributeur). Jamais d'après ce que dit le téléphone.
// Liste archivée (archived_at, ou list_archived_at pour un élément) :
// personne n'écrit, propriétaire compris.
export function canEdit(user, row) {
  if (isArchived(row)) return false;
  const ownerId = row.owner_id ?? row.list_owner_id;
  return ownerId === user.id || row.member_access === 'modification';
}

// --- Vérification des champs envoyés par le téléphone ---

// key : refus « Identifiant de liste invalide. » ('ops.identifiantListeInvalide'),
// ou rien (élément d'une liste : mot neutre)
// Opérations des listes (types qui commencent ainsi) : listes, articles,
// « Acheté » (« À offrir »), « Souvent ajoutés »
export const LIST_OPS = ['list.', 'item.', 'gift.', 'habitual.'];

// Liste archivée ? row : une liste (archived_at) ou un élément lu avec sa
// liste (list_archived_at)
export const isArchived = (row) => Boolean(row.archived_at ?? row.list_archived_at);

export function requireUuid(value, key = 'ops.identifiantInvalide') {
  if (!isUuid(value)) throw new OpError(400, key);
  return value.toLowerCase();
}

export function listName(value) {
  const name = cleanName(value);
  if (!name) throw new OpError(400, 'ops.nomListeInvalide');
  return name;
}

export function itemName(value) {
  const name = cleanName(value);
  if (!name) throw new OpError(400, 'ops.nomInvalide');
  return name;
}

// Texte facultatif (quantité, note) : absent ou null = vide. invalid,
// tooLong : noms des deux refus (texte invalide, trop long)
export function optionalText(value, max, invalid, tooLong) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new OpError(400, invalid);
  const text = value.normalize('NFC').trim();
  if (text.length > max) throw new OpError(400, tooLong, { max });
  return text;
}

// Icône choisie pour une liste : identifiant de la liste blanche
// (public/js/list-icons.js), « » pour revenir à l'icône de la catégorie, ou
// undefined si elle n'est pas envoyée (rien ne change)
// « Après l'ajout » : 'quick' (rester sur la liste) ou 'detail' (ouvrir la
// fiche), rien d'autre ; undefined : pas fourni
export const ADD_MODES = ['quick', 'detail'];
export function addModeOf(value) {
  if (value === undefined) return undefined;
  if (!ADD_MODES.includes(value)) throw new OpError(400, 'ops.reglageApresAjoutInvalide');
  return value;
}

// Lien d'un souhait : http ou https seulement (public/js/wishes.js) ; null
// ou « » l'efface ; undefined : pas fourni
export function linkOf(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const link = cleanLink(value);
  if (!link) throw new OpError(400, 'ops.lienInvalide');
  return link;
}

// Prix indicatif d'un souhait, en centimes (entier de 0 à 100 000 €) ; null
// l'efface ; undefined : pas fourni
export function priceOf(value) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (!Number.isInteger(value) || value < 0 || value > PRICE_MAX_CENTS) throw new OpError(400, 'ops.prixInvalide');
  return value;
}

// Prénom d'une personne sans compte (liste d'envies) : texte simple, 80 caractères au plus
export function forNameOf(value) {
  const name = typeof value === 'string' ? value.normalize('NFC').replace(/\s+/g, ' ').trim() : '';
  // eslint-disable-next-line no-control-regex -- caractères de contrôle refusés exprès
  if (!name || [...name].length > FOR_NAME_MAX || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new OpError(400, 'ops.prenomInvalide', { max: FOR_NAME_MAX });
  }
  return name;
}

export function listIconOf(value) {
  if (value === undefined) return undefined;
  if (value === '' || isListIcon(value)) return value;
  throw new OpError(400, 'ops.iconeInconnue');
}

export const quantity = (value) => optionalText(value, 30, 'ops.quantiteInvalide', 'ops.quantiteTropLongue');
export const note = (value) => optionalText(value, 500, 'ops.noteInvalide', 'ops.noteTropLongue');

// Lien et prix : listes d'envies seulement ; une liste d'envies n'a pas
// de quantité. Vérifié avant toute écriture.
export function checkWishFields(wishes, op) {
  if (!wishes && (op.link !== undefined || op.priceCents !== undefined)) {
    throw new OpError(400, 'ops.lienPrixPasIci');
  }
  if (wishes && typeof op.quantity === 'string' && op.quantity.trim() !== '') {
    throw new OpError(400, 'ops.quantitePasIci');
  }
}

// Modification d'un élément par la connexion Claude (update_items) : les
// MÊMES règles que l'opération item.update de l'application (nom, quantité,
// note, quantité refusée dans une liste d'envies, priorité et échéance avec
// itemOptionsError), pour tout vérifier AVANT d'écrire. Renvoie { error }
// (message de l'application, en français : connexion Claude) ou { fields } : les valeurs telles que
// l'application les enregistrera (nom et textes nettoyés), seulement pour
// les champs demandés. type : type de la liste ; enabled : ses réglages.
export function checkItemEdit(type, enabled, op) {
  try {
    const fields = {};
    if (op.name !== undefined) fields.name = itemName(op.name);
    if (op.quantity !== undefined) fields.quantity = quantity(op.quantity);
    if (op.note !== undefined) fields.note = note(op.note);
    checkWishFields(isWishList(type), op);
    const error = itemOptionsError(type, enabled, op);
    if (error) return { error: translate('fr', error) };
    if (op.priority !== undefined) fields.priority = op.priority;
    if (op.dueDate !== undefined) fields.dueDate = op.dueDate;
    if (op.repeat !== undefined) fields.repeat = op.repeat;
    if (op.dueTime !== undefined) fields.dueTime = op.dueTime;
    if (op.reminders !== undefined) fields.reminders = op.reminders;
    return { fields };
  } catch (err) {
    if (err instanceof OpError) return { error: err.message };
    throw err;
  }
}
