// Actions de l'utilisateur sur les listes et les articles (étape 9 : écriture
// d'abord locale).
//
// Chaque action :
// 1. entre dans la file d'attente (queue.js), enregistrée sur le téléphone ;
// 2. s'applique aussitôt à la copie locale (applyOp, même effet que le
//    serveur) : l'écran change immédiatement, avec ou sans réseau ;
// 3. la file part vers le serveur dès que possible.
// Les écrans n'attendent donc jamais le serveur. Si le serveur refuse une
// modification, l'application revient à son état et prévient (app.js).
//
// Les règles partagées (rayon et magasin automatiques, historique) sont
// appliquées ici aussi : elles marchent hors ligne.

import { isShoppingList } from './list-types.js';
import { app, dataChanged, queueEntry, flushSoon, refreshData, queuedEntries, replaceQueuedOp, isQueuedSending } from './app.js';
import { uuid, photoUrl, post, patch, del } from './api.js';
import { cleanNoteTitle, cleanNoteBody, applyOp, rememberItem, historyStoreFor, moveItemStore, usualAisleFor, usualStoreFor, remembersNames, listOptions, checkedToRemove, inboxShownRows } from './store.js';
import { nextDue } from './repeat.js';
import { modeOf, turnAfterCheck } from './assign.js';
import { todayKey } from './format.js';
import { isMultiList } from './sorting.js';
import { nestsSubtasks, parentOf, nestItems } from './subtasks.js';
import { noteTitle, NOTE_TITLE_MAX } from './notes.js';
import { copyName } from './format.js';
import { t } from './i18n.js';

const now = () => new Date().toISOString();

// Met une opération en file (enregistrée sur le téléphone d'abord : fermer
// l'application juste après ne perd rien), puis l'applique ici
export async function perform(operation, { hint } = {}) {
  const op = { id: uuid(), ...operation };
  await queueEntry({ kind: 'op', op, hint });
  applyOp(app.data, op, { user: app.user, now: now(), hint });
  dataChanged();
  flushSoon();
  return op;
}

// --- Articles ---

// Ajoute un article. aisleId / storeId : choix explicite (y compris null,
// « Sans rayon » / « Sans magasin ») ; absent, le serveur choisira le rayon ou
// le magasin habituel, et le téléphone affiche en attendant sa prévision.
export async function addItem({ listId, name, quantity, note, aisleId, storeId, ean, link, priceCents, parentId }) {
  const list = app.data.lists.get(listId);
  if (!list) return null;
  const itemId = uuid();
  const fields = { listId, itemId, name };
  if (quantity !== undefined) fields.quantity = quantity;
  if (note !== undefined) fields.note = note;
  if (aisleId !== undefined) fields.aisleId = aisleId;
  if (storeId !== undefined) fields.storeId = storeId;
  if (ean !== undefined) fields.ean = ean; // code-barres normalisé (listes de courses)
  if (link !== undefined) fields.link = link; // lien et prix (listes d'envies)
  if (priceCents !== undefined) fields.priceCents = priceCents;
  if (parentId) fields.parentId = parentId; // sous-tâche de cette tâche (subtasks.js)
  const multi = isMultiList(list);
  const hint = {};
  if (multi && storeId === undefined) hint.storeId = usualStoreFor(app.data, list, name);
  if (!multi && isShoppingList(list) && aisleId === undefined) hint.aisleId = usualAisleFor(app.data, list, name);
  await perform({ type: 'item.create', ...fields }, { hint });
  const item = app.data.items.get(itemId);
  // Historique local (même règle que le serveur, listes de courses
  // seulement) : autocomplétion hors ligne
  if (remembersNames(list)) rememberItem(app.data, name, { aisleId: multi ? null : item.aisleId, storeId: historyStoreFor(list, item) });
  dataChanged();
  return item;
}

// Tâche qui se répète, en ce moment ? (règle et échéance, dans une liste de
// tâches dont l'échéance est activée : sinon la règle est gardée, cachée)
export function repeatsNow(item) {
  return Boolean(item?.repeat && item.dueDate) && listOptions(app.data.lists.get(item.listId)).due;
}
// Date suivante d'une tâche qui se répète (cochée ou « passée »), avec la
// date du téléphone ; null si elle ne se répète pas (repeat.js)
export const nextDueOf = (item) => (repeatsNow(item) ? nextDue(item.repeat, item.dueDate, todayKey()) : null);

// Chacun son tour : la personne de la fois suivante si JE coche cette tâche
// (assign.js) ; null si la tâche n'est pas à tour de rôle
export function nextTurnOf(item) {
  const list = app.data.lists.get(item.listId);
  if (modeOf(item) !== 'turn' || list?.assignEnabled !== true || !repeatsNow(item)) return null;
  return turnAfterCheck(item.assignPeople ?? [], item.assignedTo ?? null, app.user?.id);
}

// Ce que « Annuler » remet après le coché d'une tâche qui se répète : la
// date, et, à tour de rôle, la personne de cette fois
export const undoOfRepeat = (item) => ({ dueDate: item.dueDate, ...(nextTurnOf(item) !== null ? { assignedTo: item.assignedTo ?? null } : {}) });

// Cocher ou décocher. Une tâche qui se répète, cochée, revient décochée à la
// date suivante : la date est calculée ici (hors ligne compris) et vérifiée
// par le serveur.
export function checkItem(item, checked) {
  const next = checked ? nextDueOf(item) : null;
  return perform({ type: 'item.check', itemId: item.id, checked, ...(next ? { nextDue: next } : {}), ...(checked ? parentNextDueOf(item) : {}) });
}

// Principale d'une sous-tâche (liste qui regroupe), sinon null (subtasks.js)
export function mainOfItem(item) {
  if (!item || !nestsSubtasks(app.data.lists.get(item.listId))) return null;
  const byId = new Map([...app.data.items.values()].filter((it) => it.listId === item.listId).map((it) => [it.id, it]));
  return parentOf(item, byId) ?? null;
}
// Sous-tâches présentes d'une principale (copie locale)
export function subtasksOfItem(main) {
  if (!main || !nestsSubtasks(app.data.lists.get(main.listId))) return [];
  const items = [...app.data.items.values()].filter((it) => it.listId === main.listId);
  return nestItems(items, true).childrenOf.get(main.id) ?? [];
}

// Sous-tâches (décisions du 7 décembre 2026) : la principale que ce geste
// sur une sous-tâche (la cocher, ou la supprimer : deleting) cochera toute
// seule, parce que toutes les autres sont cochées ; sinon null. Renvoie
// { main } ou, pour une principale qui se répète (elle passe à sa date
// suivante, ses sous-tâches décochées), { main, next, nextPerson, undo }
// (undo : ce que « Annuler » remet, undoRepeatSettle de undo.js).
export function settleOf(item, { deleting = false } = {}) {
  const main = mainOfItem(item);
  if (!main || main.checked) return null;
  const others = subtasksOfItem(main).filter((child) => child.id !== item.id);
  if ((deleting && !others.length) || !others.every((child) => child.checked)) return null;
  const next = nextDueOf(main);
  if (!next) return { main };
  const nextPerson = nextTurnOf(main);
  return {
    main, next, nextPerson,
    undo: { itemId: main.id, before: undoOfRepeat(main), after: { dueDate: next, ...(nextPerson !== null ? { assignedTo: nextPerson } : {}) }, recheck: others.map((child) => child.id) },
  };
}

// Ce que « Annuler » d'un message fait (undo.js) : les mêmes actions que le geste
export const undoActs = {
  restore: (itemId) => restoreItem(itemId),
  check: (item, checked) => checkItem(item, checked),
  update: (item, changes) => updateItem(item, changes),
};

// Sous-tâche dont la principale se répète : la date suivante de la
// principale, au cas où ce geste la coche toute seule (décisions du
// 7 décembre 2026 ; vérifiée par le serveur, qui l'ignore sinon)
function parentNextDueOf(item) {
  const main = mainOfItem(item);
  const next = main ? nextDueOf(main) : null;
  return next ? { parentNextDue: next } : {};
}

// Retire un article de « Souvent ajoutés » de cette liste de courses (pour
// toute la famille, dans son magasin) ; il revient s'il est racheté
export function hideHabitual(list, name) {
  return perform({ type: 'habitual.hide', listId: list.id, name });
}

// Modifie un article (seulement les champs changés)
export async function updateItem(item, changes) {
  const list = app.data.lists.get(item.listId);
  // Sous-tâche sortie de sa principale : celle-ci peut se cocher toute seule
  const parentDue = changes.parentId !== undefined ? parentNextDueOf(item) : {};
  await perform({ type: 'item.update', itemId: item.id, ...changes, ...parentDue });
  const updated = app.data.items.get(item.id);
  if (!list || !updated) return;
  // Historique local, même règle que le serveur : listes de courses
  // seulement (une liste « multi » en est toujours une)
  if (isMultiList(list)) {
    if (changes.name) rememberItem(app.data, updated.name, { storeId: updated.storeId, count: 0 });
    else if ('storeId' in changes) moveItemStore(app.data, item.name, item.storeId ?? null, updated.storeId);
  } else if (remembersNames(list) && (changes.name || 'aisleId' in changes)) {
    rememberItem(app.data, updated.name, { aisleId: updated.aisleId, storeId: historyStoreFor(list, updated), count: 0 });
  }
  dataChanged();
}

// Ordre manuel des sous-tâches : place item juste après afterId (une autre
// sous-tâche de la même principale), ou en premier (afterId null)
export const moveItem = (item, afterId) => perform({ type: 'item.move', itemId: item.id, afterId });

// Supprimer la dernière sous-tâche à faire coche sa principale : sa date
// suivante si elle se répète
export const deleteItem = (item) => perform({ type: 'item.delete', itemId: item.id, ...parentNextDueOf(item) });
export function restoreItem(itemId) {
  const old = app.data.trash.get(itemId);
  return perform({ type: 'item.restore', itemId, ...(old?.checked ? parentNextDueOf(old) : {}) });
}

// Articles cochés d'une liste (copie locale)
const checkedCount = (listId) => [...app.data.items.values()].filter((item) => item.listId === listId && item.checked).length;

// Retire (supprime) les articles cochés d'une liste : « Retirer du panier » /
// « Retirer les terminés ». Une seule opération, quel que soit leur nombre.
// Renvoie le nombre d'articles retirés.
export async function removeChecked(listId) {
  // Sous-tâches : une sous-tâche cochée sous une principale à faire reste
  const count = checkedToRemove(app.data, listId).length;
  if (count) await perform({ type: 'list.removeChecked', listId });
  return count;
}

// Décoche tous les articles cochés d'une liste : « Tout remettre à acheter » /
// « Tout rouvrir ». Une seule opération, rejouée sans doublon hors ligne.
// Renvoie le nombre d'articles décochés.
export async function uncheckAll(listId) {
  const count = checkedCount(listId);
  if (count) await perform({ type: 'list.uncheckAll', listId });
  return count;
}

// --- Listes ---

export async function createList({ name, listType, storeId, priorityEnabled = false, dueEnabled = false, assignEnabled = false, subtasksEnabled = false, addMode, icon, forUserId, forName }) {
  const listId = uuid();
  // listType : 'shopping' ou 'tasks' (« type » est le nom de l'opération) ;
  // icon : envoyée seulement si une icône a été choisie ; addMode (« Après
  // l'ajout ») : sans valeur, le serveur choisit selon le type
  // forUserId / forName : « Pour qui ? » d'une liste d'envies (rien : « Moi »)
  await perform({
    type: 'list.create', listId, name, listType, storeId, priorityEnabled, dueEnabled, assignEnabled, subtasksEnabled,
    ...(addMode ? { addMode } : {}), ...(icon ? { icon } : {}),
    ...(forUserId ? { forUserId } : {}), ...(forName ? { forName } : {}),
  });
  return listId;
}

export const updateList = (listId, fields) => perform({ type: 'list.update', listId, ...fields });

// --- Nouveautés (propres à chaque personne, tout membre de la liste) ---
// Passent par la file d'attente comme le reste : hors ligne compris

// « Vu » : mon repère monte jusqu'au dernier événement connu de la liste
export const markSeen = (listId, upTo) => perform({ type: 'list.seen', listId, upTo });
// Menu de la liste : « Masquer les nouveautés » / « Afficher les nouveautés »
export const setListMuted = (listId, muted) => perform({ type: 'list.mute', listId, muted });
// Réglages du compte : « Nouveautés », « Signaler les éléments cochés »
export const setNewsSettings = (settings) => perform({ type: 'account.news', ...settings });
// Réglage « Accueil » (Réglages › Accueil, home-tiles.js) : { enabled },
// { start }, { order } ou { hidden } ; même file d'attente, hors ligne compris
export const setHome = (change) => perform({ type: 'account.home', ...change });
// Réglage « Fonctions » (Réglages › Fonctions, features.js) : { notes }, { projects } ;
// même file d'attente, hors ligne compris
export const setFeatures = (change) => perform({ type: 'account.features', ...change });
// « Quoi de neuf » (changelog.js) : page ouverte ({ seen }) ou bandeau de
// l'Accueil fermé ({ dismissed }), jusqu'à la mise à jour « latest »
export const setChangelog = (change) => perform({ type: 'account.changelog', ...change });
export const deleteList = (listId) => perform({ type: 'list.delete', listId });
// Archiver (archived: true) ou désarchiver une liste (propriétaire, Réglages › Archives)
export const archiveList = (listId, archived) => perform({ type: 'list.archive', listId, archived });

// --- Réservations (listes d'envies) ---
// En ligne seulement, jamais par la file d'attente : la réponse dit tout de
// suite si quelqu'un a réservé entre-temps (« Déjà réservé. »). Ensuite, une
// synchronisation rapporte l'état à jour (les réservations ne sont jamais
// écrites dans la copie locale à la main).
// Liste de courses ou de tâches qui devient une liste d'envies, avec son
// destinataire ({ forUserId } ou { forName }, rien pour « Moi ») : en ligne
// seulement (jamais par la file d'attente), puis synchronisation
export async function convertToWishes(listId, body) {
  await post(`/api/lists/${encodeURIComponent(listId)}/wishes`, body);
  await refreshData({ quiet: true });
}

// « Acheté » dans « À offrir » (gifts.js) : ma case à moi, que je suis seul
// à voir. Contrairement à la réservation, elle passe par la file
// d'attente : elle marche hors ligne (le serveur vérifie à l'envoi que je
// réserve bien ce souhait).
export const setGiftBought = (itemId, bought) => perform({ type: 'gift.bought', itemId, bought });

const reservationUrl = (itemId, rest = '') => `/api/items/${encodeURIComponent(itemId)}/reservation${rest}`;
// Réserver un souhait libre (open : « Ouvert à d'autres »), ou participer à
// une réservation ouverte
export async function reserveWish(itemId, open) {
  await post(reservationUrl(itemId), open === undefined ? {} : { open });
  await refreshData({ quiet: true });
}
// Ouvrir ou fermer la réservation (participants)
export async function setWishOpen(itemId, open) {
  await patch(reservationUrl(itemId), { open });
  await refreshData({ quiet: true });
}
// Quitter ma participation (le dernier qui part libère le souhait)
export async function leaveWish(itemId) {
  await del(reservationUrl(itemId));
  await refreshData({ quiet: true });
}
// Gestionnaire : libérer tout le souhait, ou retirer un participant
export async function releaseWish(itemId) {
  await del(reservationUrl(itemId, '/all'));
  await refreshData({ quiet: true });
}
export async function removeWishParticipant(itemId, userId) {
  await del(reservationUrl(itemId, `/participants/${encodeURIComponent(userId)}`));
  await refreshData({ quiet: true });
}
// Gestionnaire : retirer un visiteur du lien public (identifiant opaque « v<numéro> »)
export async function removeWishVisitor(itemId, visitorId) {
  await del(reservationUrl(itemId, `/visitors/${encodeURIComponent(visitorId)}`));
  await refreshData({ quiet: true });
}

// --- Photos ---
// Une photo prise (même hors ligne) est gardée dans la file d'attente et part
// à sa place, après la création de son article. En attendant, elle s'affiche
// depuis le téléphone (adresse /photo-locale/…, servie par le service worker).

export async function setPhoto(item, jpeg) {
  const entry = await queueEntry({ kind: 'photo', itemId: item.id, blob: jpeg }, { replacesPhotoOf: item.id });
  const current = app.data.items.get(item.id);
  if (current) app.data.items.set(item.id, { ...current, localPhoto: entry.seq });
  dataChanged();
  flushSoon();
}

export async function removePhoto(item) {
  const current = app.data.items.get(item.id);
  await queueEntry({ kind: 'photoDelete', itemId: item.id }, { replacesPhotoOf: item.id, onlyIfSent: Boolean(current?.photoAt) });
  if (current) app.data.items.set(item.id, { ...current, photoAt: null, localPhoto: null });
  dataChanged();
  flushSoon();
}

// Adresse de la photo à afficher : celle du téléphone si elle n'est pas
// encore envoyée, sinon celle du serveur
export function photoSrc(item) {
  if (item.localPhoto) return `/photo-locale/${app.user.id}/${item.localPhoto}`;
  return photoUrl(item);
}

export const hasPhoto = (item) => Boolean(item.localPhoto || item.photoAt);

// --- Notes (étape 2 ; server/notes.js) ---
// Comme le reste : copie locale d'abord, puis file d'attente (hors ligne
// compris). Chaque note a son numéro de version ; un enregistrement porte
// celui sur lequel le texte a été écrit (baseVersion).

// Nouvelle note (saisie rapide, « + », « Garder les deux », « Dupliquer ») ;
// renvoie son identifiant
export async function createNote({ title = '', body = '', pinned = false, noteId = uuid() } = {}) {
  await perform({ type: 'note.create', noteId, title, body, ...(pinned ? { pinned: true } : {}) });
  return noteId;
}

// Dernier enregistrement (création ou texte) de cette note encore en file
function lastQueuedSave(noteId) {
  return queuedEntries().filter((entry) => entry.kind === 'op' && entry.op.noteId === noteId
    && (entry.op.type === 'note.create' || entry.op.type === 'note.update')).at(-1) ?? null;
}

// Vrai si un enregistrement de cette note attend encore d'être envoyé
export const notePending = (noteId) => Boolean(lastQueuedSave(noteId));

// Enregistre le titre et le texte d'une note. baseVersion : la version sur
// laquelle l'écran a écrit. Renvoie 'queued' (parti dans la file) ou
// 'conflict' (la note a changé entre-temps, ou était déjà « À vérifier » :
// mon texte est gardé sur ce téléphone jusqu'à mon choix, rien n'est envoyé).
// Enregistrements rapprochés : tant que le précédent n'est pas parti, il
// est remplacé (un seul envoi, le dernier texte) ; sinon le nouveau le suit
// (afterOp : refusé si le précédent l'est, voir server/notes.js).
export async function saveNote(noteId, { title, body, baseVersion }) {
  const note = app.data.notes.get(noteId);
  if (!note) return 'gone';
  const kept = app.data.noteConflicts.get(noteId);
  if (kept || note.version !== baseVersion) {
    app.data.noteConflicts.set(noteId, { ...(kept ?? {}), title, body, at: now() });
    dataChanged();
    return 'conflict';
  }
  const previous = lastQueuedSave(noteId);
  if (previous && !isQueuedSending(previous.seq) && await replaceQueuedOp(previous.seq, { ...previous.op, title, body })) {
    app.data.notes.set(noteId, { ...note, title: cleanNoteTitle(title), body: cleanNoteBody(body), updatedAt: now() });
    dataChanged();
    flushSoon();
    return 'queued';
  }
  await perform({ type: 'note.update', noteId, title, body, baseVersion: note.version, ...(previous ? { afterOp: previous.op.id } : {}) });
  return 'queued';
}

export const pinNote = (noteId, pinned) => perform({ type: 'note.pin', noteId, pinned });
export const deleteNote = (noteId) => perform({ type: 'note.delete', noteId });
export const restoreNote = (noteId) => perform({ type: 'note.restore', noteId });
// Supprimer définitivement (une note, ou toute la corbeille) : une seule opération
export const purgeNotes = (noteIds) => perform({ type: 'note.purge', noteIds });

// Titre d'une copie : « Vacances (copie) » (« Note sans titre (copie) »)
const copyTitle = (source) => copyName(noteTitle(source) || t('notes.sansTitre'), NOTE_TITLE_MAX);

// Dupliquer : une note à moi, même texte, titre « (copie) »
export function duplicateNote(note) {
  return createNote({ title: copyTitle(note), body: note.body });
}

// --- Notes partagées (étape 3) ---

// Nouveautés : la note ouverte est lue jusqu'à sa version (sur tous mes
// appareils, par le serveur). Rien à envoyer si elle n'a rien de nouveau.
export function markNoteSeen(noteId) {
  const note = app.data.notes.get(noteId);
  if (!note || !app.data.noteNews.unread.has(noteId)) return null;
  return perform({ type: 'note.seen', noteId, upTo: note.version });
}

// Menu de la note : « Masquer les nouveautés » / « Afficher… » (pour moi seulement)
export const setNoteNewsMuted = (noteId, muted) => perform({ type: 'note.mute', noteId, muted });

// --- Étiquettes des notes (24 novembre 2026, labels.js) ---

// Étiquettes d'une note (propriétaire ou « Peut modifier ») : la liste
// complète voulue, par la file d'attente (hors ligne compris)
export const setNoteLabels = (noteId, labelIds) => perform({ type: 'note.labels', noteId, labelIds });

// Nouvelle étiquette (en ligne seulement) : le serveur la crée, ou renvoie
// celle qui porte déjà ce nom (majuscules et accents ignorés). Elle entre
// tout de suite dans la réserve de ce téléphone (la synchronisation suivante
// la confirme). Renvoie { label, existing }.
export async function createLabel({ name, color }) {
  const result = await post('/api/labels', { name, color });
  const { label } = result;
  if (!app.data.labels.some((known) => known.id === label.id)) app.data.labels = [...app.data.labels, label];
  dataChanged();
  refreshData({ quiet: true });
  return result;
}

// Quitter une note qu'on m'a partagée (en ligne seulement) : ce qui attend
// dans la file part d'abord ; la note disparaît ensuite de ce téléphone
export async function leaveNote(noteId) {
  await refreshData({ quiet: true });
  await post(`/api/notes/${encodeURIComponent(noteId)}/leave`);
  await refreshData({ quiet: true, full: true });
}

// --- Conflit (note « À vérifier ») : les trois choix ---

// « Garder la mienne » : mon texte est enregistré sur la version actuelle
export async function keepMyNote(noteId) {
  const kept = app.data.noteConflicts.get(noteId);
  const note = app.data.notes.get(noteId);
  if (!kept || !note) return;
  app.data.noteConflicts.delete(noteId);
  await perform({ type: 'note.update', noteId, title: kept.title, body: kept.body, baseVersion: note.version });
}

// « Prendre la leur » : mon texte est abandonné (après confirmation)
export function takeTheirNote(noteId) {
  app.data.noteConflicts.delete(noteId);
  dataChanged();
}

// « Garder les deux » : mon texte devient une nouvelle note « (copie) »,
// épinglée comme l'originale ; l'originale garde leur texte. Renvoie
// l'identifiant de la copie.
export async function keepBothNotes(noteId) {
  const kept = app.data.noteConflicts.get(noteId);
  if (!kept) return null;
  app.data.noteConflicts.delete(noteId);
  return createNote({ title: copyTitle(kept), body: kept.body, pinned: app.data.pinnedNotes.has(noteId) });
}

// --- Page Notifications (étape 4, server/inbox.js) ---
// Lire et effacer passent par la file d'attente, comme le reste : hors
// ligne, la page change tout de suite et le serveur suit au retour du
// réseau (lu sur un appareil = lu sur tous). « Tout… » ne vise que les
// lignes déjà reçues (upTo : la plus récente d'entre elles, heure du
// serveur) : une notification arrivée entre-temps n'est pas touchée.
const newestInbox = () => (app.data.inbox?.rows ?? []).reduce((max, row) => (row.at > max ? row.at : max), '');

export function markInboxRead(ids) {
  const unread = ids.filter((id) => app.data.inbox?.rows.some((row) => row.id === id && !row.read));
  if (!unread.length) return null;
  return perform({ type: 'inbox.read', ids: unread });
}
// Notes coupées (Réglages › Fonctions) : leurs lignes, cachées, ne sont ni
// lues ni effacées par « Tout… » (seules les lignes montrées sont visées)
export function markAllInboxRead() {
  const shown = inboxShownRows(app.data);
  if (!shown.some((row) => !row.read)) return null;
  if (shown.length < (app.data.inbox?.rows.length ?? 0)) return markInboxRead(shown.map((row) => row.id));
  return perform({ type: 'inbox.read', all: true, upTo: newestInbox() });
}
export const deleteInboxRow = (id) => perform({ type: 'inbox.delete', ids: [id] });
export function clearInbox() {
  const shown = inboxShownRows(app.data);
  if (!shown.length) return null;
  if (shown.length < (app.data.inbox?.rows.length ?? 0)) return perform({ type: 'inbox.delete', ids: shown.map((row) => row.id) });
  return perform({ type: 'inbox.delete', all: true, upTo: newestInbox() });
}
