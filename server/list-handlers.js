// Opérations des listes et des éléments (list.*, item.*, gift.*,
// habitual.*) : sorties de server/lists.js le 13 décembre 2026 (suite de
// l'audit QUAL-03), sans rien changer à leur comportement.
//
// Chacune reçoit le compte connecté et l'opération envoyée, vérifie les
// droits et les champs, puis modifie la base. Elle renvoie ce qu'il faut
// répondre au téléphone, ou lève une OpError.
//
// deps : ce que createListService (server/lists.js) prépare pour elles
// (requêtes, lectures avec contrôle des droits, règles des sous-tâches, de
// la répétition et de l'attribution, journal des changements). Le contrôle
// « listes utilisées » (requireLists) est posé sur chacune par lists.js.

import { moveUse, hideHabitual } from '../public/js/history.js';
import { isShoppingList, isWishList, typeOf, WISHES_FIXED, NOT_TO_WISHES } from '../public/js/list-types.js';
import { formatPeople, assigneesOf } from '../public/js/assign.js';
import { remindersText, readReminders } from '../public/js/reminders.js';
import { SUBTASK_NO_REPEAT, NOT_A_SUBTASK, BAD_PLACE, reorderedIds } from '../public/js/subtasks.js';
import { parseId } from './validate.js';
import {
  isDueDate, isUuid, OpError, LIST_NOT_FOUND, ITEM_NOT_FOUND, REPEAT_NEEDS_DUE, BAD_NEXT_DUE, TIME_NEEDS_DUE,
  requestedReminders, itemRemindersAfter, itemOptionsError, isArchived, requireUuid, listName, itemName,
  addModeOf, linkOf, priceOf, forNameOf, listIconOf, quantity, note, checkWishFields,
} from './list-fields.js';

export function createListHandlers(deps) {
  const {
    activeStoreOrNull, advanceRepeating, asItem, asOrdered, assignmentFor, assignmentOf, changed,
    changedForMe, changelog, checkBeneficiary, checkEanForList, checkFieldsForList, checkReceived,
    childRows, chosenStore, completeItems, ctx, db, describeItem, describeList, dueDateOf, eanOf,
    features, historyOf, home, itemForEditor, lastPosition, listForActiveOwner, listForEditor,
    listForMember, listForOwner, nests, news, notes, nowIso, offeredAisleOrNull, optionOf,
    parentFor, parentRow, presentItem, priorityOf, projects, q, remember, reopenParent, repeatsNow,
    requestedType, requireEdit, requireLists, reservations, saveHistory, settleParent, storeChoices,
    usualAisle, usualStore,
  } = deps;

  return {
    // Créer une liste : le créateur en est le propriétaire et le premier membre
    'list.create'(user, op) {
      const id = requireUuid(op.listId, 'ops.identifiantListeInvalide');
      if (q.anyList.get(id)) throw new OpError(409, 'ops.listeExisteDeja');
      const name = listName(op.name);
      const type = requestedType(op);
      if (type === undefined) throw new OpError(400, 'ops.typeInconnu');
      const store = activeStoreOrNull(op.storeId);
      if (store && !isShoppingList(type)) {
        throw new OpError(400, 'ops.magasinCoursesSeulement');
      }
      // Liste d'envies : « Pour qui ? », fixé ici pour toujours. Un autre
      // compte actif (forUserId), une personne sans compte (forName), ou ni
      // l'un ni l'autre : « Moi » (le propriétaire est le bénéficiaire).
      let forUserId = null;
      let forName = null;
      if (op.forUserId !== undefined && op.forUserId !== null) {
        if (!isWishList(type)) throw new OpError(400, 'ops.pourQuiPasIci');
        forUserId = parseId(op.forUserId);
        if (!forUserId) throw new OpError(400, 'ops.utilisateurInconnu');
        if (forUserId === user.id) forUserId = null; // « Moi »
        else checkBeneficiary(user, forUserId);
      }
      if (op.forName !== undefined && op.forName !== null) {
        if (!isWishList(type)) throw new OpError(400, 'ops.pourQuiPasIci');
        if (forUserId) throw new OpError(400, 'ops.compteOuPersonne');
        forName = forNameOf(op.forName);
      }
      // Priorité et échéance : désactivées sauf demande explicite, pour tous
      // les types (liste d'envies comprise : le propriétaire l'active ensuite
      // dans « Modifier la liste », comme pour une liste de tâches)
      const priorityOn = optionOf(op.priorityEnabled, 'ops.reglagePrioriteInvalide') ?? false;
      const dueOn = optionOf(op.dueEnabled, 'ops.reglageEcheanceInvalide') ?? false;
      const assignOn = optionOf(op.assignEnabled, 'ops.reglageAttributionInvalide') ?? false;
      const subtasksOn = optionOf(op.subtasksEnabled, 'ops.reglageSousTachesInvalide') ?? false;
      const icon = listIconOf(op.icon) ?? ''; // rien de choisi : icône du type
      // « Après l'ajout » : sans choix, « Rester sur la liste » pour une liste
      // de courses, « Ouvrir la fiche » pour les autres
      const addMode = addModeOf(op.addMode) ?? (isShoppingList(type) ? 'quick' : 'detail');
      const now = nowIso();
      db.prepare('INSERT INTO lists (id, name, type, store_id, owner_id, priority_enabled, due_enabled, assign_enabled, subtasks_enabled, icon, add_mode, for_user_id, for_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, name, type, store?.id ?? null, user.id, Number(priorityOn), Number(dueOn), Number(assignOn), Number(subtasksOn), icon, addMode, forUserId, forName, now, now);
      db.prepare("INSERT INTO list_members (list_id, user_id, access) VALUES (?, ?, 'modification')").run(id, user.id);
      news.startReading(id, user.id);
      // Le compte bénéficiaire est membre d'office, en « Peut modifier » : il
      // ouvre sa liste et y ajoute ses souhaits (il ne verra jamais les réservations)
      if (forUserId) {
        db.prepare("INSERT INTO list_members (list_id, user_id, access) VALUES (?, ?, 'modification')").run(id, forUserId);
        news.startReading(id, forUserId);
      }
      changed(id);
      // Notification « partage » au compte destinataire (ajouté à la liste)
      if (forUserId) ctx.notify?.sharing({ listId: id, userId: forUserId, actorId: user.id, kind: 'added' });
      ctx.audit('list_created', { user: user.username, list: id });
      return { list: describeList(q.myLists.all(user.id).find((l) => l.id === id), user) };
    },

    // Renommer, changer de type, de magasin ou d'icône, activer ou non la
    // priorité et l'échéance, choisir « Après l'ajout » (propriétaire
    // seulement : contributeur et invité 403, non-membre 404 ; changer de
    // type ne change pas ce dernier choix). Un magasin désactivé reste
    // accepté s'il est déjà celui de la liste ; pour en changer, le nouveau
    // doit être actif.
    // Changer de type n'efface RIEN : une liste de courses qui devient une
    // liste de tâches garde son magasin (caché, voir describeList), ses
    // rayons et ses codes-barres ; une liste de tâches qui devient une liste
    // de courses garde ses réglages et ses valeurs de priorité et d'échéance
    // (ignorés). Tout réapparaît au retour au type d'origine.
    // Listes d'envies : ni changement de type (dans un sens ou dans l'autre),
    // ni changement de bénéficiaire (l'ancien bénéficiaire verrait d'un coup
    // toutes les réservations).
    'list.update'(user, op) {
      const list = listForActiveOwner(user, op.listId);
      if (op.forUserId !== undefined || op.forName !== undefined) {
        throw new OpError(400, 'ops.destinataireFixe');
      }
      if ([op.name, op.listType, op.storeId, op.priorityEnabled, op.dueEnabled, op.assignEnabled, op.subtasksEnabled, op.icon, op.addMode].every((value) => value === undefined)) {
        throw new OpError(400, 'ops.rienAModifier');
      }
      const priorityOn = optionOf(op.priorityEnabled, 'ops.reglagePrioriteInvalide') ?? list.priority_enabled === 1;
      const dueOn = optionOf(op.dueEnabled, 'ops.reglageEcheanceInvalide') ?? list.due_enabled === 1;
      const assignOn = optionOf(op.assignEnabled, 'ops.reglageAttributionInvalide') ?? list.assign_enabled === 1;
      // Sous-tâches : couper l'option n'efface rien (les tâches s'affichent
      // à plat, et se regroupent quand elle revient)
      const subtasksOn = optionOf(op.subtasksEnabled, 'ops.reglageSousTachesInvalide') ?? list.subtasks_enabled === 1;
      const name = op.name === undefined ? list.name : listName(op.name);
      const icon = listIconOf(op.icon) ?? list.icon;
      const addMode = addModeOf(op.addMode) ?? list.add_mode;

      const before = typeOf(list);
      let type;
      if (isWishList(before)) {
        // Seul un listType différent est refusé
        if (op.listType !== undefined && op.listType !== 'wishes') throw new OpError(400, WISHES_FIXED);
        type = before;
      } else {
        type = requestedType(op) ?? before;
        if (isWishList(type)) throw new OpError(400, NOT_TO_WISHES);
      }

      let storeId = list.store_id;
      if (isShoppingList(type)) {
        if (op.storeId !== undefined) {
          if (op.storeId !== null && !parseId(op.storeId)) throw new OpError(400, 'ops.magasinInconnu');
          const wanted = op.storeId === null ? null : parseId(op.storeId);
          if (wanted !== list.store_id) storeId = activeStoreOrNull(wanted)?.id ?? null;
        }
      } else if (op.storeId !== undefined && op.storeId !== null) {
        // Pas de magasin à choisir pour une liste qui n'est pas de courses ;
        // « aucun magasin » (envoyé par un ancien téléphone) est ignoré : le
        // magasin conservé n'est pas effacé
        throw new OpError(400, 'ops.magasinCoursesSeulement');
      }

      db.prepare('UPDATE lists SET name = ?, type = ?, store_id = ?, priority_enabled = ?, due_enabled = ?, assign_enabled = ?, subtasks_enabled = ?, icon = ?, add_mode = ?, updated_at = ? WHERE id = ?')
        .run(name, type, storeId, Number(priorityOn), Number(dueOn), Number(assignOn), Number(subtasksOn), icon, addMode, nowIso(), list.id);
      if (isShoppingList(type) && (storeId !== list.store_id || type !== before)) completeItems(list.id);
      if (type !== before) ctx.audit('list_type_changed', { user: user.username, list: list.id, before, after: type });
      changed(list.id);
      return {};
    },

    // Supprimer une liste (propriétaire seulement). Suppression logique : les
    // autres téléphones l'apprendront à leur prochaine synchronisation.
    'list.delete'(user, op) {
      const list = listForOwner(user, op.listId);
      const now = nowIso();
      db.prepare('UPDATE lists SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, list.id);
      news.dropList(list.id); // son journal disparaît avec elle
      changed(list.id);
      ctx.audit('list_deleted', { user: user.username, list: list.id });
      // Son lien public s'arrête avec elle
      const share = ctx.shares?.stopForList(list.id);
      if (share) ctx.audit('public_link_stopped', { user: user.username, list: list.id, share: share.id, reason: 'list deleted' });
      return {};
    },

    // Archiver ou désarchiver une liste (propriétaire seulement ; décisions
    // du 11 décembre 2026, migration 65). { listId, archived: true | false }.
    // Archivée : elle quitte « Listes » chez tous les membres, passe en
    // lecture seule pour tout le monde et ne compte plus nulle part (Agenda,
    // Accueil, pastilles, nouveautés, notifications, rappels) ; son lien
    // public est suspendu (server/shares.js), pas arrêté. Rien n'est effacé.
    // Désarchivée : tout revient ; les rappels dont le moment est passé
    // pendant l'archivage ne partent pas (reminders_set_at remis à
    // maintenant : public/js/reminders.js n'envoie jamais un moment
    // antérieur). Rejouable sans effet (file d'attente hors ligne). Ni
    // nouveauté, ni notification ; journal : identifiants seulement.
    'list.archive'(user, op) {
      const list = listForOwner(user, op.listId);
      if (typeof op.archived !== 'boolean') throw new OpError(400, 'ops.archivageInvalide');
      if (op.archived === isArchived(list)) return {};
      const now = nowIso();
      if (op.archived) {
        db.prepare('UPDATE lists SET archived_at = ?, updated_at = ? WHERE id = ?').run(now, now, list.id);
      } else {
        db.prepare('UPDATE lists SET archived_at = NULL, updated_at = ? WHERE id = ?').run(now, list.id);
        db.prepare('UPDATE items SET reminders_set_at = ? WHERE list_id = ? AND reminders IS NOT NULL AND deleted_at IS NULL').run(now, list.id);
      }
      changed(list.id);
      ctx.audit(op.archived ? 'list_archived' : 'list_unarchived', { user: user.username, list: list.id });
      return {};
    },

    // Retirer les cochés (« Retirer du panier » / « Retirer les terminés ») :
    // supprime les articles cochés de cette liste, au moment où le serveur
    // reçoit l'opération. Tout membre de la liste peut le faire.
    // seulement. L'historique d'autocomplétion n'est pas touché.
    'list.removeChecked'(user, op) {
      const list = listForEditor(user, op.listId);
      const now = nowIso();
      // Sous-tâches (regroupement actif) : une sous-tâche cochée sous une
      // principale à faire reste à sa place (elle n'est pas dans les terminés)
      const kept = nests(list) ? new Set(db.prepare('SELECT * FROM items WHERE list_id = ? AND checked = 1 AND deleted_at IS NULL AND parent_id IS NOT NULL').all(list.id)
        .filter((row) => parentRow(row)?.checked === 0).map((row) => row.id)) : new Set();
      const ids = db.prepare('SELECT id FROM items WHERE list_id = ? AND checked = 1 AND deleted_at IS NULL').pluck().all(list.id).filter((id) => !kept.has(id));
      const remove = db.prepare('UPDATE items SET deleted_at = ?, updated_at = ? WHERE id = ?');
      for (const id of ids) remove.run(now, now, id);
      const changes = ids.length;
      news.log(list.id, user.id, 'delete', ids);
      if (changes) changed(list.id);
      return { removed: changes };
    },

    // Tout décocher (« Tout remettre à acheter » / « Tout rouvrir ») : une
    // seule opération, quel que soit le nombre de cochés. Chaque article
    // décoché reçoit une nouvelle date de modification (synchronisation des
    // autres téléphones). Porte sur les articles cochés au moment où le
    // serveur reçoit l'opération. Tout membre de la liste peut le faire.
    'list.uncheckAll'(user, op) {
      const list = listForEditor(user, op.listId);
      checkReceived(user, list, list.owner_id);
      const ids = db.prepare('SELECT id FROM items WHERE list_id = ? AND checked = 1 AND deleted_at IS NULL').pluck().all(list.id);
      const { changes } = db.prepare('UPDATE items SET checked = 0, checked_at = NULL, updated_at = ? WHERE list_id = ? AND checked = 1 AND deleted_at IS NULL')
        .run(nowIso(), list.id);
      news.log(list.id, user.id, 'uncheck', ids);
      if (changes) changed(list.id);
      return { reopened: changes };
    },

    // Ajouter un article.
    // - liste à magasin simple : sans rayon précisé, un article déjà connu
    //   reprend son rayon habituel (celui de ce magasin, sinon le général) ;
    // - liste « multi » : pas de rayon ; sans magasin précisé, un article
    //   déjà acheté dans un des magasins de la liste reprend son magasin habituel.
    // Retirer un article de « Souvent ajoutés » (décision du 11 novembre
    // 2026) : pour toute la famille, dans le ou les magasins de cette liste de
    // courses (ligne générale si elle n'a pas de magasin). Il revient s'il
    // est de nouveau ajouté (recordUse efface la date). Demande le droit de
    // modifier la liste.
    'habitual.hide'(user, op) {
      const list = listForEditor(user, op.listId);
      if (!isShoppingList(list)) throw new OpError(400, 'ops.souventAjoutesPasIci');
      const name = itemName(op.name);
      const storeIds = !list.store_id ? [] : list.is_multi === 1 ? storeChoices(list.store_id) : [list.store_id];
      if (list.is_multi === 1 && !storeIds.length) return {};
      saveHistory(hideHabitual(historyOf(name), { name, storeIds, now: nowIso() }));
      changed(list.id);
      return {};
    },

    'item.create'(user, op) {
      const list = listForEditor(user, op.listId);
      const id = requireUuid(op.itemId);
      if (q.anyItem.get(id)) throw new OpError(409, 'ops.identifiantDejaUtilise');
      const name = itemName(op.name);
      checkFieldsForList(list.is_multi === 1, op);
      checkEanForList(isShoppingList(list), op);
      checkWishFields(isWishList(list), op);
      // Priorité et échéance dès l'ajout (facultatives ; utilisées par la
      // connexion Claude) : même règle que item.update (itemOptionsError)
      const optionsError = itemOptionsError(typeOf(list), { priorityEnabled: list.priority_enabled === 1, dueEnabled: list.due_enabled === 1 }, op);
      if (optionsError) throw new OpError(400, optionsError);
      const priority = op.priority === undefined ? 'normal' : op.priority;
      const dueDate = op.dueDate ?? null;
      const repeat = op.repeat ?? null;
      if (repeat !== null && dueDate === null) throw new OpError(400, REPEAT_NEEDS_DUE);
      // Sous-tâche (parentId) : vérifiée avant toute écriture ; jamais de
      // répétition
      const parent = parentFor(list, null, op.parentId) ?? null;
      if (parent && repeat !== null) throw new OpError(400, SUBTASK_NO_REPEAT);
      const assignment = assignmentFor(typeOf(list), list.assign_enabled === 1, list.id, op, { mode: 'one', people: [], assignedTo: null }, repeat)
        ?? { mode: 'one', people: [], assignedTo: null };
      const assignedTo = assignment.assignedTo;
      const dueTime = op.dueTime ?? null;
      if (dueTime !== null && dueDate === null) throw new OpError(400, TIME_NEEDS_DUE);
      // Rappels (jusqu'à deux) : avec une date ; « avant l'heure » avec une heure
      const reminders = itemRemindersAfter({ requested: requestedReminders(op), dueDate, dueTime });
      if (reminders.error) throw new OpError(400, reminders.error);
      const ean = op.ean === undefined ? null : eanOf(op.ean);
      const link = linkOf(op.link) ?? null;
      const priceCents = priceOf(op.priceCents) ?? null;
      let aisleId = null;
      let storeId = null;
      if (list.is_multi === 1) {
        storeId = op.storeId === undefined ? usualStore(name, list.store_id) : chosenStore(op.storeId, list.store_id);
      } else if (isShoppingList(list)) {
        aisleId = op.aisleId === undefined ? usualAisle(name, list.store_id) : offeredAisleOrNull(op.aisleId, list.store_id)?.id ?? null;
      }
      const now = nowIso();
      // Sous-tâche : à la fin des sous-tâches de sa principale
      const position = parent ? lastPosition(parent) : null;
      // reminders_set_at : daté par le serveur (un moment antérieur ne part jamais)
      db.prepare(`INSERT INTO items (id, list_id, name, quantity, note, aisle_id, store_id, ean, link, price_cents, priority, due_date, repeat, assigned_to, assign_mode, assign_people, due_time, reminders, reminders_set_at, parent_id, position, created_by, created_at, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, list.id, name, quantity(op.quantity), note(op.note), aisleId, storeId, ean, link, priceCents, priority, dueDate, repeat, assignedTo, assignment.mode, formatPeople(assignment.people), dueTime, remindersText(reminders.rules), now, parent?.id ?? null, position, user.id, now, now);
      // Une nouvelle sous-tâche à faire : sa principale cochée se décoche
      reopenParent(parent, now);
      // Historique (listes de courses seulement) : magasin de l'article
      // (« multi ») ou magasin de la liste (simple)
      if (isShoppingList(list)) remember(name, { storeId: list.is_multi === 1 ? storeId : list.store_id, aisleId, count: 1 });
      news.log(list.id, user.id, 'add', [id]);
      // Notification : « Léa vous a attribué une tâche » (regroupée avec ses
      // autres changements de la minute, server/notify.js)
      for (const userId of assigneesOf(asItem(assignment))) ctx.notify?.assigned({ listId: list.id, itemId: id, userId, actorId: user.id });
      changed(list.id);
      return { item: describeItem(q.item.get(id)) };
    },

    // Modifier un article (nom, quantité, note, rayon ou magasin ; code-barres
    // dans une liste de courses ; priorité et échéance hors listes de
    // courses). Un champ absent de l'opération ne change pas (un téléphone
    // qui ne connaît pas encore la priorité ou le code-barres ne les remet
    // pas à zéro) ; dueDate: null efface l'échéance, ean: null le code. Le nouveau
    // rayon, ou le nouveau nom, est mémorisé pour les prochains ajouts ; dans
    // une liste « multi », un changement de magasin reporte l'achat sur le
    // nouveau magasin (il devient le magasin habituel s'il est le plus fréquent).
    'item.update'(user, op) {
      const item = itemForEditor(user, op.itemId);
      const multi = item.is_multi === 1;
      checkFieldsForList(multi, op);
      // Priorité : listes de tâches et d'envies ; échéance : listes de tâches
      // seulement ; réglage de la liste activé (relu dans la base) ; valeur
      // permise. Vérifiées avant toute écriture (itemOptionsError, la même
      // règle que item.create et la connexion Claude)
      const optionsError = itemOptionsError(item.list_type, { priorityEnabled: item.list_priority_enabled === 1, dueEnabled: item.list_due_enabled === 1 }, op);
      if (optionsError) throw new OpError(400, optionsError);
      checkWishFields(isWishList(item.list_type), op);
      checkEanForList(isShoppingList(item.list_type), op);
      const ean = op.ean === undefined ? item.ean : eanOf(op.ean);
      const priority = op.priority === undefined ? item.priority : priorityOf(op.priority);
      const dueDate = op.dueDate === undefined ? item.due_date : dueDateOf(op.dueDate);
      // Répétition : effacer l'échéance arrête la répétition ; une tâche qui
      // se répète garde toujours une échéance
      const repeat = op.repeat !== undefined ? op.repeat : op.dueDate === null ? null : item.repeat ?? null;
      if (repeat !== null && !dueDate) throw new OpError(400, REPEAT_NEEDS_DUE);
      // Sous-tâche : ranger la tâche sous une autre (parentId) ou l'en
      // sortir (null). Regroupement actif : une sous-tâche ne se répète pas.
      const listRow = { id: item.list_id, type: item.list_type, subtasks_enabled: item.list_subtasks_enabled };
      if (op.parentNextDue !== undefined && !isDueDate(op.parentNextDue)) throw new OpError(400, BAD_NEXT_DUE);
      const oldParent = nests(item) ? parentRow(item) : null;
      const newParent = parentFor(listRow, item.id, op.parentId);
      const parentId = newParent === undefined ? item.parent_id ?? null : newParent?.id ?? null;
      const parent = newParent !== undefined ? newParent : nests(item) ? parentRow(item) : null;
      if (parent && repeat !== null) throw new OpError(400, SUBTASK_NO_REPEAT);
      // Attribution : vérifiée avant toute écriture (absente : inchangée)
      const before = assignmentOf(item);
      let assignment = assignmentFor(item.list_type, item.list_assign_enabled === 1, item.list_id, op, before, repeat) ?? before;
      // Plus de répétition : « chacun son tour » redevient « une personne » (celle de cette fois)
      if (assignment.mode === 'turn' && repeat === null) assignment = { mode: 'one', people: [], assignedTo: assignment.assignedTo };
      const assignedTo = assignment.assignedTo;
      // Heure et rappels : effacer l'échéance efface l'heure et les
      // rappels ; effacer l'heure efface les rappels « avant l'heure » et
      // garde ceux « à une heure précise » (itemRemindersAfter)
      const dueTime = op.dueTime !== undefined ? op.dueTime : op.dueDate === null ? null : item.due_time ?? null;
      if (dueTime !== null && !dueDate) throw new OpError(400, TIME_NEEDS_DUE);
      const savedReminders = readReminders(item.reminders);
      const remindersAfter = itemRemindersAfter({ requested: requestedReminders(op), current: savedReminders, dueDate, dueTime });
      if (remindersAfter.error) throw new OpError(400, remindersAfter.error);
      const reminders = remindersText(remindersAfter.rules);
      const name = op.name === undefined ? item.name : itemName(op.name);
      const qty = op.quantity === undefined ? item.quantity : quantity(op.quantity);
      const text = op.note === undefined ? item.note : note(op.note);
      const link = op.link === undefined ? item.link : linkOf(op.link);
      const priceCents = op.priceCents === undefined ? item.price_cents : priceOf(op.priceCents);
      let aisleId = item.aisle_id;
      if (op.aisleId !== undefined && isShoppingList(item.list_type) && !multi) {
        if (op.aisleId !== null && !parseId(op.aisleId)) throw new OpError(400, 'ops.rayonInconnu');
        // Un rayon désactivé peut être gardé, pas choisi ; seulement un
        // rayon proposé à la liste (commun ou de son magasin)
        const wanted = op.aisleId === null ? null : parseId(op.aisleId);
        if (wanted !== item.aisle_id) aisleId = offeredAisleOrNull(wanted, item.list_store_id)?.id ?? null;
      }
      let storeId = item.store_id;
      if (op.storeId !== undefined && multi) {
        // Un magasin désactivé ou retiré du « multi » peut être gardé, pas choisi
        const wanted = op.storeId === null ? null : parseId(op.storeId);
        if (wanted !== item.store_id) storeId = chosenStore(op.storeId, item.list_store_id);
      }
      if ([op.name, op.quantity, op.note, op.aisleId, op.storeId, op.priority, op.dueDate, op.repeat, op.assignedTo, op.assignMode, op.assignPeople, op.dueTime, op.reminders, op.remindBefore, op.ean, op.link, op.priceCents, op.parentId].every((value) => value === undefined)) {
        throw new OpError(400, 'ops.rienAModifier');
      }
      const now = nowIso();
      // Ordre manuel : rangée sous une autre principale, la tâche va à la fin
      // de ses sous-tâches ; sortie, elle n'a plus de place
      const moved = newParent !== undefined && (newParent?.id ?? null) !== (item.parent_id ?? null);
      const position = !moved ? item.position ?? null : newParent ? lastPosition(newParent) : null;
      // Date, heure, répétition ou rappels changés : les rappels sont
      // datés de nouveau (un moment déjà passé ne part pas)
      const remindersMoved = (item.due_date ?? null) !== (dueDate ?? null) || (item.due_time ?? null) !== dueTime
        || (item.repeat ?? null) !== repeat || (item.reminders ?? null) !== reminders;
      const setAt = remindersMoved ? now : item.reminders_set_at ?? null;
      db.prepare('UPDATE items SET name = ?, quantity = ?, note = ?, aisle_id = ?, store_id = ?, priority = ?, due_date = ?, repeat = ?, assigned_to = ?, assign_mode = ?, assign_people = ?, due_time = ?, reminders = ?, reminders_set_at = ?, ean = ?, link = ?, price_cents = ?, parent_id = ?, position = ?, updated_at = ? WHERE id = ?')
        .run(name, qty, text, aisleId, storeId, priority, dueDate, repeat, assignedTo, assignment.mode, formatPeople(assignment.people), dueTime, reminders, setAt, ean, link, priceCents, parentId, position, now, item.id);
      // Tâche à faire rangée sous une principale cochée : celle-ci se décoche.
      // Sous-tâche sortie (ou rangée ailleurs) : son ancienne principale se
      // coche si toutes celles qui restent le sont ; tâche cochée rangée sous
      // une principale : celle-ci se coche si toutes les siennes le sont
      // (décisions du 7 décembre 2026 ; parentNextDue : la date suivante de
      // l'ancienne principale si elle se répète, calculée par le téléphone).
      if (newParent && item.checked !== 1) reopenParent(newParent, now);
      const settled = [];
      if (moved && oldParent) settled.push(settleParent(oldParent, user, now, op.parentNextDue));
      if (moved && newParent && item.checked === 1) settled.push(settleParent(q.item.get(newParent.id), user, now));
      const settledParent = settled.find(Boolean) ?? null;

      // Historique : listes de courses seulement (une liste « multi » en est une)
      if (multi) {
        if (name !== item.name) remember(name, { storeId, count: 0 });
        else if (storeId !== item.store_id) saveHistory(moveUse(historyOf(name), { name, from: item.store_id, to: storeId, now: nowIso() }));
      } else if (isShoppingList(item.list_type) && (name !== item.name || aisleId !== item.aisle_id)) {
        remember(name, { storeId: item.list_store_id, aisleId, count: 0 });
      }
      news.log(item.list_id, user.id, 'update', [item.id]);
      // Tâche attribuée à quelqu'un d'autre (pas à soi, pas inchangée) :
      // « Léa vous a attribué une tâche » (server/notify.js)
      const already = new Set(assigneesOf(asItem(before)));
      for (const userId of assigneesOf(asItem(assignment))) {
        if (!already.has(userId)) ctx.notify?.assigned({ listId: item.list_id, itemId: item.id, userId, actorId: user.id });
      }
      changed(item.list_id);
      return { item: describeItem(q.item.get(item.id)), ...(settledParent ? { parent: settledParent } : {}) };
    },

    // Cocher ou décocher un article
    'item.check'(user, op) {
      const item = itemForEditor(user, op.itemId);
      if (typeof op.checked !== 'boolean') throw new OpError(400, 'ops.valeurCocheeInvalide');
      checkReceived(user, item, item.list_owner_id);
      // nextDue : la date suivante d'une tâche qui se répète, calculée par le
      // téléphone ; parentNextDue : celle de sa principale, si ce geste la
      // coche toute seule (sous-tâches). Vérifiées par advanceRepeating.
      if (op.nextDue !== undefined && !isDueDate(op.nextDue)) throw new OpError(400, BAD_NEXT_DUE);
      if (op.parentNextDue !== undefined && !isDueDate(op.parentNextDue)) throw new OpError(400, BAD_NEXT_DUE);
      // Tâche qui se répète (liste de tâches, échéance activée) : cochée, elle
      // revient décochée à la date suivante, au lieu d'aller dans « Terminés »
      if (op.checked && repeatsNow(item)) {
        const { next, nextPerson, turn } = advanceRepeating(item, user, op.nextDue);
        news.log(item.list_id, user.id, 'check', [item.id]);
        changed(item.list_id);
        return { item: describeItem(q.item.get(item.id)), repeated: next, ...(turn ? { nextPerson } : {}) };
      }
      // Date du coché : posée au premier coché (un second « cocher » la
      // garde), effacée au décoché
      const now = nowIso();
      const setChecked = db.prepare('UPDATE items SET checked = ?, checked_at = CASE WHEN ? = 1 THEN COALESCE(checked_at, ?) ELSE NULL END, updated_at = ? WHERE id = ?');
      setChecked.run(op.checked ? 1 : 0, op.checked ? 1 : 0, now, now, item.id);
      // Sous-tâches (regroupement actif ; public/js/subtasks.js, décisions
      // du 7 décembre 2026) : une principale est cochée si et seulement si
      // toutes ses sous-tâches le sont.
      // - Cocher une principale coche ses sous-tâches à faire (children :
      //   celles cochées ici, pour « Annuler ») ; la décocher les décoche
      //   toutes (tout est à refaire).
      // - Cocher une sous-tâche coche sa principale quand c'était la
      //   dernière à faire (parent : ce qui lui est arrivé) ; décocher une
      //   sous-tâche décoche sa principale cochée.
      const children = [];
      let parent = null;
      if (nests(item)) {
        const main = parentRow(item);
        for (const child of main ? [] : childRows(item)) {
          if ((child.checked === 1) === op.checked) continue;
          setChecked.run(op.checked ? 1 : 0, op.checked ? 1 : 0, now, now, child.id);
          children.push(child.id);
        }
        if (main && op.checked) parent = settleParent(main, user, now, op.parentNextDue);
        else if (main) reopenParent(main, now);
      }
      news.log(item.list_id, user.id, op.checked ? 'check' : 'uncheck', [item.id]);
      changed(item.list_id);
      return { item: describeItem(q.item.get(item.id)), ...(children.length ? { children } : {}), ...(parent ? { parent } : {}) };
    },

    // Ordre manuel des sous-tâches (décisions du 17 novembre 2026) :
    // déplacer une sous-tâche juste après afterId (une autre sous-tâche de la
    // même principale) ou en premier (afterId null). Les places de la
    // principale sont renumérotées 1, 2, 3… à partir de l'ordre du serveur
    // (deux déplacements en même temps : le dernier arrivé l'emporte, rien
    // ne se perd). Pas de Nouveautés : rien n'est ajouté ni changé.
    'item.move'(user, op) {
      const item = itemForEditor(user, op.itemId);
      const parent = nests(item) ? parentRow(item) : null;
      if (!parent) throw new OpError(400, NOT_A_SUBTASK);
      if (op.afterId !== null && !isUuid(op.afterId)) throw new OpError(400, BAD_PLACE);
      const siblings = childRows(parent).map(asOrdered);
      const order = reorderedIds(siblings, item.id, op.afterId);
      if (!order) throw new OpError(400, BAD_PLACE);
      const now = nowIso();
      const before = new Map(siblings.map((child) => [child.id, child.position]));
      const set = db.prepare('UPDATE items SET position = ?, updated_at = ? WHERE id = ?');
      order.forEach((id, index) => {
        if (before.get(id) !== index + 1) set.run(index + 1, now, id);
      });
      changed(item.list_id);
      return { item: describeItem(q.item.get(item.id)) };
    },

    // Supprimer un article (suppression logique ; l'historique reste). Sa
    // photo est gardée jusqu'au nettoyage (30 jours) : « Annuler » la retrouve.
    // Sous-tâches (regroupement actif) : une principale part avec ses
    // sous-tâches, à la même date (« Annuler » les ramène ensemble).
    // Supprimer la dernière sous-tâche à faire (les autres cochées) coche
    // la principale toute seule (décision du 7 décembre 2026 ; parentNextDue :
    // sa date suivante si elle se répète, calculée par le téléphone).
    'item.delete'(user, op) {
      const item = itemForEditor(user, op.itemId);
      if (op.parentNextDue !== undefined && !isDueDate(op.parentNextDue)) throw new OpError(400, BAD_NEXT_DUE);
      const now = nowIso();
      const main = nests(item) ? parentRow(item) : null;
      const ids = [item.id, ...(nests(item) && !main ? childRows(item).map((child) => child.id) : [])];
      const remove = db.prepare('UPDATE items SET deleted_at = ?, updated_at = ? WHERE id = ?');
      for (const id of ids) remove.run(now, now, id);
      news.log(item.list_id, user.id, 'delete', ids);
      const parent = settleParent(main, user, now, op.parentNextDue);
      changed(item.list_id);
      return parent ? { parent } : {};
    },

    // Remettre un article supprimé (« Annuler »), avec sa photo, tant qu'il
    // n'a pas été effacé par le nettoyage. Membres de la liste seulement.
    'item.restore'(user, op) {
      const item = q.deletedItemForMember.get({ userId: user.id, itemId: requireUuid(op.itemId) });
      if (!item) throw new OpError(404, ITEM_NOT_FOUND);
      requireEdit(user, item);
      if (op.parentNextDue !== undefined && !isDueDate(op.parentNextDue)) throw new OpError(400, BAD_NEXT_DUE);
      // « Annuler » une suppression : rien dans le journal (ni nouveauté, ni
      // suppression ; décision du 30 octobre 2026)
      // Sous-tâches : celles supprimées avec cette tâche (même date) reviennent
      // avec elle. Une sous-tâche dont la principale reste supprimée revient
      // comme une tâche ordinaire.
      const now = nowIso();
      const children = db.prepare('SELECT id FROM items WHERE parent_id = ? AND list_id = ? AND deleted_at = ?').pluck().all(item.id, item.list_id, item.deleted_at);
      const restore = db.prepare('UPDATE items SET deleted_at = NULL, updated_at = ? WHERE id = ?');
      restore.run(now, item.id);
      for (const id of children) restore.run(now, id);
      if (item.parent_id && !presentItem(item.list_id, item.parent_id)) {
        db.prepare('UPDATE items SET parent_id = NULL WHERE id = ?').run(item.id);
      }
      // Une sous-tâche qui revient (décisions du 7 décembre 2026) : à faire,
      // elle décoche sa principale ; cochée, elle peut la cocher
      const back = q.memberItem.get({ userId: user.id, itemId: item.id });
      const main = back && nests(back) ? parentRow(back) : null;
      if (main && back.checked !== 1) reopenParent(main, now);
      const parent = main && back.checked === 1 ? settleParent(main, user, now, op.parentNextDue) : null;
      changed(item.list_id);
      return { item: describeItem(q.item.get(item.id)), ...(children.length ? { children } : {}), ...(parent ? { parent } : {}) };
    },

    // --- Nouveautés (server/news.js) : propres à chaque personne ---
    // Tout membre de la liste, invité en lecture seule compris (ce n'est pas
    // une modification de la liste) ; non-membre : « Liste introuvable ».

    // « Vu » : mon repère de lecture monte jusqu'à upTo (numéro du dernier
    // événement connu du téléphone) ; jamais vers le bas, rejouable sans
    // effet (file d'attente hors ligne)
    'list.seen'(user, op) {
      const list = listForMember(user, op.listId);
      if (!Number.isSafeInteger(op.upTo) || op.upTo < 0) throw new OpError(400, 'ops.repereLectureInvalide');
      if (news.markSeen(list.id, user.id, op.upTo)) changedForMe(list.id);
      return {};
    },

    // « Ne plus me signaler cette liste » (muted: true) / « Signaler cette liste »
    'list.mute'(user, op) {
      const list = listForMember(user, op.listId);
      if (typeof op.muted !== 'boolean') throw new OpError(400, 'ops.reglageSourdineInvalide');
      if (news.setMuted(list.id, user.id, op.muted)) changedForMe(list.id);
      return {};
    },

    // « Acheté » dans « À offrir » (liste automatique de mes réservations,
    // server/reservations.js) : propre à chaque personne et privé ; seuls
    // mes propres appareils sont prévenus. Refus d'un élément inconnu (404)
    // pour tout souhait que je ne réserve pas en ce moment.
    'gift.bought'(user, op) {
      changedForMe(reservations.setBought(user, op));
      return {};
    },

    // Réglages du compte : « Nouveautés » (enabled), « Signaler les éléments
    // cochés » (checks)
    'account.news'(user, op) {
      for (const [value, key] of [[op.enabled, 'ops.reglageNouveautesInvalide'], [op.checks, 'ops.reglageSignalerCochesInvalide']]) {
        if (value !== undefined && typeof value !== 'boolean') throw new OpError(400, key);
      }
      if (op.enabled === undefined && op.checks === undefined) throw new OpError(400, 'ops.rienAModifier');
      if (news.setSettings(user.id, { enabled: op.enabled, checks: op.checks })) changedForMe(null);
      return {};
    },

    // Réglage « Accueil » (Réglages › Accueil) : Accueil affiché (enabled),
    // premier écran quand il est désactivé (start), ordre des tuiles
    // (order), tuiles masquées (hidden), contenu de la tuile « Projets »
    // (projectsTile). Toujours celui de la personne connectée ; tuile
    // inconnue ou en double, « Compte » masqué, premier écran ou contenu
    // inconnu : refusé (400), rien n'est écrit. « Un projet » : un projet
    // que la personne voit (projectFor : projets non autorisés ou
    // désactivés, 403 ; projet inconnu, d'un autre ou dans la corbeille,
    // 404 comme un projet qui n'existe pas). Ses autres appareils sont
    // prévenus (même synchronisation que les nouveautés) ; personne d'autre
    // ne reçoit ce réglage.
    // « Accueil à la carte » (1er décembre 2026, migration 56) : largeurs
    // (widths) et contenu des tuiles Agenda, Listes, Notes et « À offrir ».
    // Listes choisies : la personne utilise les listes (LE contrôle,
    // listsRefusal : 403 sinon) et est membre de chacune (sinon 404 comme
    // une liste qui n'existe pas) ; rien n'est écrit sur un refus.
    // Barre de menu sur l'Accueil (tabbar, 3 décembre 2026) : un booléen
    // (400 sinon) ; l'activer masque « Compte » d'office (home-tiles.js).
    'account.home'(user, op) {
      const change = {
        enabled: op.enabled, start: op.start, order: op.order, hidden: op.hidden, projectsTile: op.projectsTile,
        widths: op.widths, agendaTile: op.agendaTile, listsTile: op.listsTile, notesTile: op.notesTile, giftsTile: op.giftsTile,
        tabbar: op.tabbar, projectsTiles: op.projectsTiles,
        // Deux Accueils, tuiles « Une liste », « Une note », emplacements
        // vides (10 décembre 2026)
        device: op.device, listTiles: op.listTiles, noteTiles: op.noteTiles, gaps: op.gaps,
      };
      const checkLists = (listIds) => {
        requireLists(user);
        for (const listId of listIds) listForMember(user, listId);
      };
      // Tuile « Une liste » : listes utilisées, membre de la liste, et
      // jamais une liste d'envies (cocher n'y a pas le même sens ; la
      // réponse d'une liste inconnue, sans rien dire de plus)
      const checkListTile = (listId) => {
        requireLists(user);
        const list = listForMember(user, listId);
        if (list.type === 'wishes') throw new OpError(404, LIST_NOT_FOUND);
      };
      // Tuile « Une note » : notes autorisées, et une note que la personne
      // voit (sinon la réponse d'une note inconnue, notes.noteFor) ; jamais
      // une note de la corbeille
      const checkNote = (noteId) => {
        const { note } = notes.noteFor(user, noteId);
        if (note.deleted_at) throw new OpError(404, 'ops.noteIntrouvable');
      };
      const { problem, changed } = home.setHome(user.id, change, { checkProject: (projectId) => projects.projectFor(user, projectId), checkLists, checkListTile, checkNote });
      if (problem) throw new OpError(400, problem);
      if (changed) changedForMe(null);
      return {};
    },

    // « Quoi de neuf » (server/changelog.js) : { seen } quand la page est
    // ouverte, { dismissed } quand le bandeau de l'Accueil est fermé. Des
    // entiers (400 sinon) ; les numéros ne font que monter. Toujours le
    // compte de la session ; seuls ses autres appareils sont prévenus.
    'account.changelog'(user, op) {
      const { problem, changed } = changelog.setState(user.id, { seen: op.seen, dismissed: op.dismissed });
      if (problem) throw new OpError(400, problem);
      if (changed) changedForMe(null);
      return {};
    },

    // Réglage « Fonctions » (Réglages › Fonctions) : { notes } (booléen),
    // rien d'autre. Toujours celui de la personne connectée (le compte vient
    // de la session ; un autre champ, « userId » par exemple, est refusé) ;
    // fonction inconnue ou valeur qui n'est pas un booléen : refusé (400),
    // rien n'est écrit. Couper une fonction n'efface rien. Seuls ses autres
    // appareils sont prévenus (même synchronisation que les nouveautés).
    // Une fonction que l'Admin n'a pas autorisée pour ce compte (étape 2
    // de docs/cadrage-comptes.md) : refusée (403), rien n'est écrit.
    'account.features'(user, op) {
      const { id, type, ...change } = op;
      const { problem, status, changed } = features.setFeatures(user.id, change);
      if (problem) throw new OpError(status ?? 400, problem);
      if (changed) changedForMe(null);
      return {};
    },
  };
}
