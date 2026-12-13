// Notifications : QUI reçoit QUOI. Toujours actif (étape 4 du cadrage
// docs/cadrage-accueil-notes-notifications.md, page Notifications) : chaque
// notification passe par UNE seule fonction, deliver(), qui l'écrit dans la
// page Notifications de la personne (server/inbox.js), même sans
// LISTO_PUSH et sans appareil, puis, avec LISTO_PUSH=on et au moins un
// appareil inscrit, l'envoie aussi au téléphone (l'envoi chiffré lui-même
// est dans server/push.js). Mêmes filtres pour les deux (décision du 23
// novembre 2026) : catégorie coupée, liste ou note dont on a coupé les
// notifications : ni page, ni téléphone. La page montre toujours le détail
// (on y est connecté) ; le réglage « détail » ne vaut que pour l'écran
// verrouillé du téléphone. Le plafond de 30 par heure ne vaut que pour le
// téléphone (voir server/inbox.js).
//
// Trois catégories ici (la quatrième, le résumé des échéances, est à part) :
// - a) 'changes' (« Modifications ») : ce que les AUTRES ajoutent, modifient
//   ou cochent dans une liste dont je suis membre ; une tâche qu'ils
//   m'attribuent y est dite en titre (« Léa vous a attribué une tâche »). Point d'entrée unique : le journal des
//   Nouveautés (server/news.js, log), donc l'application, la file d'attente
//   hors ligne et Claude (une action de Claude compte pour le compte qui l'a
//   autorisé). Les décochés et les suppressions ne sont pas notifiés.
//   Regroupement : par personne et par liste, pendant 60 secondes à partir
//   du premier changement, puis UNE notification (« Léa a modifié
//   « Courses » », « 3 changements »), avec un tag par liste (une nouvelle
//   remplace la précédente). Déjà vu (liste ouverte, le repère « vu » des
//   Nouveautés a dépassé ces changements) : rien n'est envoyé.
// - c) 'wishes' : une réservation ou une participation à un cadeau. Appelé
//   par server/reservations.js, SEUL lecteur des réservations, qui donne la
//   liste des destinataires (membres qui voient les réservations) ; ce module
//   ne lit jamais les tables de réservation, et refait le contrôle
//   « voit les réservations » d'après la liste seule (public/js/wishes.js).
//   File d'envoi à part (server/push.js) : rien ne peut retarder ce que
//   reçoit le bénéficiaire.
// - d) 'sharing' : on m'ajoute à une liste, ou mon droit change.
// - Notes (étape 3 du cadrage docs/cadrage-accueil-notes-notifications.md) :
//   'changes' : « Léa a modifié la note « Vacances » », au propriétaire et
//   aux membres sauf l'auteur, regroupées : une seule notification par note
//   et par personne par quart d'heure (NOTE_QUIET_MS), la première une
//   minute après la première modification (le temps qu'un texte tapé
//   s'enregistre) ; déjà lue (la note ouverte a dépassé ces versions) :
//   rien. 'sharing' : « Léa a partagé la note « Vacances » avec vous », ou
//   « Votre droit sur la note … a changé ». « Couper les notifications de
//   cette note » (note_user_state.muted_push). Sans le détail, la note n'est
//   nommée que par son titre (jamais la première ligne de son texte) ;
//   avec le détail, le début du texte suit. Toucher la notification ouvre
//   la note. Droits relus à l'envoi avec noteAccess (server/notes.js) :
//   une note dans la corbeille ou quittée ne notifie plus rien, et une
//   personne qui a coupé les notes (Réglages › Fonctions, migration 41) ne
//   reçoit plus rien des notes (page Notifications et téléphone).
// - b) 'due' : un résumé par personne et par jour, vers 8 h (heure du
//   serveur, variable TZ), « 3 tâches à faire aujourd'hui · 1 en retard » ;
//   jamais une notification par tâche. Seulement les listes de TÂCHES dont
//   l'échéance est activée (jamais une liste d'envies, pour personne) ;
//   tâches non cochées, échéance aujourd'hui ou passée ; les miennes et
//   celles de personne, jamais celles attribuées à quelqu'un d'autre (si
//   l'attribution est activée pour la liste). Avec le détail, l'heure suit
//   le nom (« Plombier (14:00) »). Les cartes des projets où la personne a
//   allumé « Afficher dans Échéances » comptent aussi (étape 4 du cadrage
//   des projets : les siennes et celles de personne, pas faites ; jamais
//   projets coupés ni projet dont elle a coupé les notifications), pour
//   que le nombre soit celui de l'écran Échéances et de ses pastilles ;
//   avec des cartes, « 3 échéances aujourd'hui » et le message ouvre
//   l'écran Échéances.
// - e) rappels d'une tâche (même catégorie 'due', décisions du 11 novembre
//   2026 ; deux rappels depuis le 4 décembre 2026, docs/cadrage-rappels.md) :
//   jusqu'à deux règles par tâche (public/js/reminders.js : à l'heure,
//   15 min… la veille, ou personnalisé ; avec une date seulement : « la
//   veille à 18:00 », « le jour même à 8:00 »…). Une notification par
//   moment, à la personne à qui la tâche est attribuée, sinon aux membres
//   de la liste ; le deuxième remplace le premier sur l'appareil (même
//   tag), la page Notifications garde les deux lignes. Chaque moment part
//   une seule fois (item_reminders, noté AVANT l'envoi ; deux règles au
//   même moment : un seul envoi), jamais avant reminders_set_at (une
//   modification n'envoie pas tout de suite un moment déjà passé) ;
//   serveur arrêté au bon moment : envoyé au redémarrage avec moins de
//   30 minutes de retard, sinon abandonné. Une tâche cochée ou supprimée
//   avant ne déclenche rien. (Résumé du matin, d) :) Le jour est noté en
//   base (push_digests) AVANT l'envoi, pour chaque personne examinée : un
//   redémarrage ne renvoie jamais le résumé, une tâche ajoutée plus tard
//   n'en déclenche pas un second. Serveur arrêté à 8 h : envoi au
//   redémarrage s'il a lieu avant midi le même jour, sinon rien ce jour-là.
//
// - Projets (étape 3 du cadrage docs/cadrage-projets.md, section 9.3) :
//   tout passe par deliver, comme le reste. 'changes' : nouvelles cartes
//   (« Léa a ajouté 3 cartes dans « Bricolab Articles » », à tous les
//   membres), cartes qui me sont attribuées, commentaires et modifications
//   (déplacée, échéance, « Fait », description) d'une carte que je SUIS
//   (server/projects.js, followerIds) ; regroupés comme les notes : la
//   première une minute après la première action, puis une seule par
//   projet (ou par carte) et par personne par quart d'heure ; déjà vu (le
//   projet ouvert a dépassé ces changements) : rien. 'due' : le rappel
//   d'une carte (choisi par server/projects.js, takeCardReminders, une fois
//   par signature, jamais pour une carte faite). 'sharing' : on m'ajoute à
//   un projet ; SEULE notification remise à une personne qui a coupé les
//   projets (Réglages › Fonctions), avec l'invitation à les allumer
//   (décision du 25 novembre 2026). « Couper les notifications » d'un projet
//   (project_user_state.muted_push). Jamais le titre d'une carte ni le
//   texte d'un commentaire dans la page Notifications (la carte y est
//   désignée par son identifiant, son titre relu à l'affichage) ; sans le
//   détail, le téléphone ne nomme pas la carte (« une carte »), comme une
//   tâche ; jamais le texte d'un commentaire, même avec le détail.
//
// Règles communes, vérifiées AU MOMENT DE L'ENVOI (relues en base) :
// - jamais la personne qui a fait l'action ;
// - compte actif, toujours membre de la liste, liste non supprimée ;
// - catégorie activée dans ses préférences ; liste non silencée ;
// - liste d'envies : jamais son bénéficiaire (compte destinataire, ou
//   propriétaire pour « Moi ») pour les catégories a) et c) : ni les
//   ajouts des autres dans sa propre liste (la surprise), ni rien qui
//   révèle une réservation ;
// - 30 notifications push au plus par personne et par heure (la page
//   Notifications n'a pas ce plafond : regroupée, 300 lignes au plus) ;
// - texte neutre par défaut (« Léa a modifié « Courses » ») ; le nom des
//   éléments seulement avec « Afficher le détail dans la notification ».
// Les visiteurs du lien public n'ont pas de compte : ils ne reçoivent rien.

import { buildMessage } from './push.js';
import { cutText } from './text.js';
import { wishListOf, beneficiaryId, seesReservations } from '../public/js/wishes.js';
import { timeLabel } from '../public/js/due-time.js';
import { reminderMoments, momentKey, readReminders } from '../public/js/reminders.js';
import { assigneesOf, parsePeople } from '../public/js/assign.js';
import { translate, formatDate, formatList } from '../public/js/i18n.js';
import { reportTaskError } from './safe-task.js';
import { userLocale } from './locale.js';
import { noteAccess } from './notes.js';
import { noteTitle, noteExcerpt } from '../public/js/notes.js';
import { projectAccess } from './projects.js';
import { createFeatures, LISTS_NOT_ALLOWED } from './features.js';
import { occurrenceAt } from '../public/js/appointments.js';

export const CATEGORIES = ['changes', 'due', 'wishes', 'sharing'];
export const DEFAULT_SETTINGS = { changes: true, due: true, wishes: true, sharing: true, detail: false };
export const GROUP_MS = 60 * 1000;      // fenêtre de regroupement (catégorie a)
export const HOURLY_CAP = 30;           // notifications par personne et par heure
export const FLUSH_EVERY_MS = 5 * 1000; // fréquence de la vérification des groupes
const HOUR = 60 * 60 * 1000;
const NAMES_MAX = 8;                    // noms d'éléments cités au plus (détail)
export const DIGEST_HOUR = 8;           // résumé des échéances : à partir de 8 h…
export const DIGEST_LATEST_HOUR = 12;   // …et jusqu'à midi (serveur arrêté à 8 h)
export const DIGEST_EVERY_MS = 60 * 1000;
export const REMIND_LATE_MS = 30 * 60 * 1000; // rappel encore envoyé jusqu'à 30 min après son moment
export const NOTE_QUIET_MS = 15 * 60 * 1000;  // notes : une notification par note et par personne par quart d'heure
// Lien public d'une liste d'envies : un visiteur sans compte ne peut pas
// noyer les membres sous les notifications (réserver, annuler, recommencer ;
// changer d'adresse ou de navigateur). Au plus 10 notifications venues des
// visiteurs par liste et par heure, et une seule par heure pour le même
// visiteur et le même souhait. Au-delà, la réservation reste visible dans
// la liste, mais rien n'est ajouté à la page Notifications ni envoyé au
// téléphone (5 décembre 2026).
export const VISITOR_WISH_NOTIFY_MAX = 10;
const NOTE_EXCERPT_MAX = 100;                  // début du texte d'une note (détail)

// Jour local (heure du serveur, variable TZ) : « 2026-11-12 »
const two = (n) => String(n).padStart(2, '0');
export const localDay = (date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

// Types du journal qui donnent une notification « modifications »
const ACTIVITY = { add: 'added', update: 'updated', check: 'checked' };

// Textes : dans la langue de chaque destinataire (locale), jamais une
// seule fois pour tout le monde (public/js/i18n/fr/alertes.js)

// « Lait, Pain, Œufs » ; trop de noms : « Lait, Pain et 3 autres » (énumération
// dans la grammaire de la langue, formatList)
function nameList(locale, names) {
  const shown = names.slice(0, NAMES_MAX);
  const rest = names.length - shown.length;
  return rest > 0 ? formatList([...shown, translate(locale, 'alertes.noms.autres', { count: rest })], { locale }) : shown.join(', ');
}

// « Léa », « Léa et Marc », « Léa, Marc et Zoé », « Léa, Marc et 2 autres »
function peopleList(locale, names) {
  if (names.length <= 1) return names[0] ?? translate(locale, 'alertes.quelquun');
  if (names.length <= 3) return formatList(names, { locale });
  return formatList([names[0], names[1], translate(locale, 'alertes.noms.autres', { count: names.length - 2 })], { locale });
}

// ctx.push : le service des notifications push (null sans LISTO_PUSH) ;
// ctx.inbox : la page Notifications (server/inbox.js)
export function createNotifier(ctx, { push = ctx.push, inbox = ctx.inbox } = {}) {
  const { db } = ctx;
  // Fonctions de chaque compte (server/features.js) : une notification des
  // notes ou des projets n'est remise que pour une fonction UTILISÉE
  // (autorisée par l'Admin ET allumée), relue à chaque envoi
  const features = ctx.features ?? (ctx.features = createFeatures(db));
  const hasDevices = (userId) => Boolean(push?.hasDevices(userId));
  const origin = new URL(ctx.config.publicUrl).origin;
  const listUrl = (listId) => `${origin}/#/listes/${encodeURIComponent(listId)}`;
  const noteUrl = (noteId) => `${origin}/#/notes/${encodeURIComponent(noteId)}`;
  const projectUrl = (projectId) => `${origin}/#/projets/${encodeURIComponent(projectId)}`;
  const cardUrl = (projectId, cardId) => `${projectUrl(projectId)}/cartes/${encodeURIComponent(cardId)}`;
  const appointmentUrl = (id) => `${origin}/#/agenda/rendez-vous/${encodeURIComponent(id)}`;

  const q = {
    settings: db.prepare('SELECT changes, due, wishes, sharing, detail FROM push_settings WHERE user_id = ?'),
    saveSettings: db.prepare(`INSERT INTO push_settings (user_id, changes, due, wishes, sharing, detail, updated_at)
      VALUES (:userId, :changes, :due, :wishes, :sharing, :detail, :now)
      ON CONFLICT(user_id) DO UPDATE SET changes = :changes, due = :due, wishes = :wishes, sharing = :sharing, detail = :detail, updated_at = :now`),
    muted: db.prepare('SELECT 1 FROM push_list_mutes WHERE list_id = ? AND user_id = ?').pluck(),
    mutedLists: db.prepare(`SELECT push_list_mutes.list_id FROM push_list_mutes
      JOIN list_members ON list_members.list_id = push_list_mutes.list_id AND list_members.user_id = push_list_mutes.user_id
      WHERE push_list_mutes.user_id = ?`).pluck(),
    mute: db.prepare('INSERT OR IGNORE INTO push_list_mutes (list_id, user_id) VALUES (?, ?)'),
    unmute: db.prepare('DELETE FROM push_list_mutes WHERE list_id = ? AND user_id = ?'),
    // Membre actif d'une liste non supprimée : la liste telle qu'il la voit
    memberList: db.prepare(`SELECT lists.id, lists.name, lists.type, lists.owner_id, lists.for_user_id, lists.for_name
      FROM lists
      JOIN list_members ON list_members.list_id = lists.id AND list_members.user_id = :userId
      JOIN users ON users.id = list_members.user_id AND users.active = 1
      WHERE lists.id = :listId AND lists.deleted_at IS NULL AND lists.archived_at IS NULL`),
    access: db.prepare('SELECT access FROM list_members WHERE list_id = ? AND user_id = ?').pluck(),
    members: db.prepare(`SELECT list_members.user_id FROM list_members JOIN users ON users.id = list_members.user_id
      WHERE list_members.list_id = ? AND users.active = 1`).pluck(),
    name: db.prepare('SELECT display_name FROM users WHERE id = ?').pluck(),
    // Langue choisie par le destinataire (« Mon compte »)
    locale: db.prepare('SELECT locale FROM users WHERE id = ?').pluck(),
    itemName: db.prepare('SELECT name FROM items WHERE id = ? AND list_id = ? AND deleted_at IS NULL').pluck(),
    // Tâche encore attribuée à cette personne, non cochée, non supprimée, dans
    // une liste de tâches dont l'attribution est activée
    stillMine: db.prepare(`SELECT 1 FROM items JOIN lists ON lists.id = items.list_id AND lists.type = 'tasks' AND lists.assign_enabled = 1
      WHERE items.id = :itemId AND items.list_id = :listId AND items.deleted_at IS NULL AND items.checked = 0
        AND (items.assigned_to = :userId OR (items.assign_mode = 'all' AND instr(',' || COALESCE(items.assign_people, '') || ',', ',' || CAST(:userId AS INTEGER) || ',') > 0))`).pluck(),
    isMember: db.prepare(`SELECT 1 FROM list_members JOIN lists ON lists.id = list_members.list_id AND lists.deleted_at IS NULL AND lists.archived_at IS NULL
      WHERE list_members.list_id = ? AND list_members.user_id = ?`).pluck(),
    // Résumé des échéances : comptes actifs pas encore examinés aujourd'hui
    digestUsers: db.prepare(`SELECT users.id FROM users WHERE users.active = 1
      AND NOT EXISTS (SELECT 1 FROM push_digests WHERE push_digests.user_id = users.id AND push_digests.last_day = ?)`).pluck(),
    // « Examiné aujourd'hui », noté avant l'envoi ; changes = 0 : déjà fait
    claimDigest: db.prepare(`INSERT INTO push_digests (user_id, last_day) VALUES (:userId, :day)
      ON CONFLICT(user_id) DO UPDATE SET last_day = :day WHERE push_digests.last_day <> :day`),
    // Tâches concernées, relues au moment de l'envoi : membre, liste de
    // tâches non supprimée avec l'échéance activée, non silencée ; tâche non
    // supprimée, non cochée, échéance aujourd'hui ou passée
    dueTasks: db.prepare(`SELECT items.name, items.due_date, items.due_time, lists.id AS list_id, lists.name AS list_name
      FROM items
      JOIN lists ON lists.id = items.list_id AND lists.deleted_at IS NULL AND lists.archived_at IS NULL AND lists.type = 'tasks' AND lists.due_enabled = 1
      JOIN list_members ON list_members.list_id = lists.id AND list_members.user_id = :userId
      WHERE items.deleted_at IS NULL AND items.checked = 0 AND items.due_date IS NOT NULL AND items.due_date <> '' AND items.due_date <= :today
        AND (lists.assign_enabled = 0
          OR (items.assign_mode = 'all' AND instr(',' || COALESCE(items.assign_people, '') || ',', ',' || CAST(:userId AS INTEGER) || ',') > 0)
          OR (items.assign_mode <> 'all' AND (items.assigned_to IS NULL OR items.assigned_to = :userId)))
        AND NOT EXISTS (SELECT 1 FROM push_list_mutes WHERE push_list_mutes.list_id = lists.id AND push_list_mutes.user_id = :userId)
        -- Sous-tâches (décisions du 7 décembre 2026, public/js/subtasks.js,
        -- countsInDeadlines) : une principale dont une sous-tâche à faire a
        -- une échéance n'est pas comptée (ses sous-tâches le sont)
        AND NOT (lists.subtasks_enabled = 1 AND EXISTS (SELECT 1 FROM items AS sub
          WHERE sub.parent_id = items.id AND sub.list_id = items.list_id AND sub.deleted_at IS NULL
            AND sub.checked = 0 AND sub.due_date IS NOT NULL AND sub.due_date <> ''))
      ORDER BY items.due_date, COALESCE(items.due_time, '99:99'), items.name COLLATE NOCASE`),
    // Cartes des projets montrés dans Échéances (étape 4 du cadrage des
    // projets, section 8), relues de même : projets utilisés par ce compte
    // (autorisés et allumés : vérifié avant, server/features.js),
    // projet présent dont il est propriétaire ou membre, « Afficher dans
    // Échéances » allumé par lui, option « Échéances » du projet allumée
    // (migration 46 ; public/js/projects.js, deadlinesOn), notifications du
    // projet non coupées ; carte présente, pas faite, échéance aujourd'hui
    // ou passée, attribuée à lui ou à personne (comme « Les miennes » et
    // les pastilles de l'écran Échéances, public/js/deadlines.js)
    dueCards: db.prepare(`SELECT cards.id, cards.title AS name, cards.due_date, cards.due_time, projects.id AS project_id, projects.name AS project_name
      FROM cards
      JOIN projects ON projects.id = cards.project_id AND projects.deleted_at IS NULL AND projects.deadlines_enabled = 1
      JOIN project_user_state ON project_user_state.project_id = projects.id AND project_user_state.user_id = :userId
        AND project_user_state.in_deadlines = 1 AND project_user_state.muted_push = 0
      WHERE (projects.owner_id = :userId OR EXISTS (SELECT 1 FROM project_members WHERE project_members.project_id = projects.id AND project_members.user_id = :userId))
        AND cards.deleted_at IS NULL AND cards.due_done = 0 AND cards.due_date IS NOT NULL AND cards.due_date <> '' AND cards.due_date <= :today
        AND (NOT EXISTS (SELECT 1 FROM card_assignees WHERE card_assignees.card_id = cards.id)
          OR EXISTS (SELECT 1 FROM card_assignees WHERE card_assignees.card_id = cards.id AND card_assignees.user_id = :userId))
      ORDER BY cards.due_date, COALESCE(cards.due_time, '99:99'), cards.title COLLATE NOCASE`),
    // Rappels : tâches à faire avec une date et des rappels, de la veille à
    // J + 8 (« 7 jours avant » ; les moments exacts sont calculés ensuite,
    // en heure locale du serveur)
    reminderTasks: db.prepare(`SELECT items.id, items.name, items.due_date, items.due_time, items.reminders, items.reminders_set_at, items.assigned_to, items.assign_mode, items.assign_people,
        lists.id AS list_id, lists.assign_enabled
      FROM items
      JOIN lists ON lists.id = items.list_id AND lists.deleted_at IS NULL AND lists.archived_at IS NULL AND lists.type = 'tasks' AND lists.due_enabled = 1
      WHERE items.deleted_at IS NULL AND items.checked = 0 AND items.reminders IS NOT NULL
        AND items.due_date BETWEEN :from AND :to`),
    // « Ce moment envoyé » : noté avant l'envoi ; changes = 0 : déjà fait
    claimReminder: db.prepare(`INSERT INTO item_reminders (item_id, moment, sent_at) VALUES (:itemId, :moment, :now)
      ON CONFLICT (item_id, moment) DO NOTHING`),
    purgeItemReminders: db.prepare('DELETE FROM item_reminders WHERE sent_at < ?'),
    seen: db.prepare('SELECT last_seen FROM list_reads WHERE list_id = ? AND user_id = ?').pluck(),
    // --- Notes ---
    // La note telle que ce compte la voit (droit lu dans note_members),
    // avec l'état de ce compte (actif) et ses réglages pour la note
    note: db.prepare(`SELECT notes.id, notes.title, notes.body, notes.owner_id, notes.version, notes.deleted_at,
        (SELECT access FROM note_members WHERE note_members.note_id = notes.id AND note_members.user_id = :userId) AS member_access,
        (SELECT active FROM users WHERE users.id = :userId) AS user_active,
        COALESCE((SELECT muted_push FROM note_user_state WHERE note_user_state.note_id = notes.id AND note_user_state.user_id = :userId), 0) AS muted_push,
        COALESCE((SELECT last_read_version FROM note_user_state WHERE note_user_state.note_id = notes.id AND note_user_state.user_id = :userId), 0) AS read_version
      FROM notes WHERE notes.id = :noteId`),
    noteAccess: db.prepare('SELECT access FROM note_members WHERE note_id = ? AND user_id = ?').pluck(),
    notePeople: db.prepare('SELECT owner_id FROM notes WHERE id = ? UNION SELECT user_id FROM note_members WHERE note_id = ?').pluck(),
    mutedNotes: db.prepare('SELECT note_id FROM note_user_state WHERE user_id = ? AND muted_push = 1').pluck(),
    setNoteMuted: db.prepare(`INSERT INTO note_user_state (note_id, user_id, muted_push) VALUES (:noteId, :userId, :muted)
      ON CONFLICT (note_id, user_id) DO UPDATE SET muted_push = :muted`),
    // --- Projets ---
    // Le projet tel que ce compte le voit (droit lu dans project_members),
    // avec l'état de ce compte et ses réglages pour ce projet
    project: db.prepare(`SELECT projects.id, projects.name, projects.owner_id, projects.deleted_at,
        (SELECT access FROM project_members WHERE project_members.project_id = projects.id AND project_members.user_id = :userId) AS member_access,
        (SELECT active FROM users WHERE users.id = :userId) AS user_active,
        COALESCE((SELECT muted_push FROM project_user_state WHERE project_user_state.project_id = projects.id AND project_user_state.user_id = :userId), 0) AS muted_push,
        COALESCE((SELECT last_seen_event FROM project_user_state WHERE project_user_state.project_id = projects.id AND project_user_state.user_id = :userId), 0) AS seen
      FROM projects WHERE projects.id = :projectId`),
    projectPeople: db.prepare('SELECT owner_id FROM projects WHERE id = ? UNION SELECT user_id FROM project_members WHERE project_id = ?').pluck(),
    projectAccess: db.prepare('SELECT access FROM project_members WHERE project_id = ? AND user_id = ?').pluck(),
    // Une carte présente d'un projet
    liveCard: db.prepare('SELECT id, title, project_id, due_date, due_time FROM cards WHERE id = ? AND project_id = ? AND deleted_at IS NULL'),
    cardAssigned: db.prepare('SELECT 1 FROM card_assignees WHERE card_id = ? AND user_id = ?').pluck(),
    columnName: db.prepare('SELECT name FROM project_columns WHERE id = ? AND project_id = ?').pluck(),
  };

  // Langue des notifications d'une personne : celle de son compte, sinon
  // celle de l'installation (server/locale.js)
  const localeOf = (userId) => userLocale({ locale: q.locale.get(userId) }, ctx.config);

  // --- Préférences ---
  function settingsOf(userId) {
    const row = q.settings.get(userId);
    if (!row) return { ...DEFAULT_SETTINGS };
    return { changes: row.changes === 1, due: row.due === 1, wishes: row.wishes === 1, sharing: row.sharing === 1, detail: row.detail === 1 };
  }
  // changes : { changes?, due?, wishes?, sharing?, detail? } (vrai ou faux).
  // Renvoie null si une valeur est invalide (rien n'est écrit).
  function setSettings(userId, changes) {
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return null;
    const keys = Object.keys(changes);
    if (!keys.length || keys.some((key) => !Object.hasOwn(DEFAULT_SETTINGS, key) || typeof changes[key] !== 'boolean')) return null;
    const next = { ...settingsOf(userId), ...changes };
    q.saveSettings.run({ userId, ...Object.fromEntries(Object.entries(next).map(([k, v]) => [k, Number(v)])), now: new Date(ctx.now()).toISOString() });
    return next;
  }

  // --- « Silencer cette liste » (membres seulement ; vérifié par l'appelant) ---
  const mutedLists = (userId) => q.mutedLists.all(userId);
  const isMember = (userId, listId) => q.isMember.get(listId, userId) === 1;
  function setMuted(userId, listId, muted) {
    if (muted) q.mute.run(listId, userId);
    else q.unmute.run(listId, userId);
  }

  // --- Plafond : 30 par personne et par heure (en mémoire) ---
  const sentAt = new Map(); // compte -> dates des derniers envois
  const visitorWishAt = new Map(); // liste -> dates des notifications venues des visiteurs
  const visitorWishSeen = new Map(); // `${empreinte du jeton}:${souhait}` -> date (jamais le jeton)
  function underCap(userId) {
    const recent = (sentAt.get(userId) ?? []).filter((time) => time > ctx.now() - HOUR);
    sentAt.set(userId, recent);
    if (recent.length >= HOURLY_CAP) return false;
    recent.push(ctx.now());
    return true;
  }

  // La personne peut-elle recevoir une notification de cette catégorie pour
  // cette liste ? Renvoie la liste (telle qu'elle la voit) ou null. Listes
  // non utilisées (un invité sans « Listes », docs/cadrage-comptes.md, étape
  // 3 ; server/features.js) : rien, ni sur la page Notifications ni sur le
  // téléphone, sauf « Partage » quand l'Admin les autorise et que la
  // personne les a éteintes (l'invitation à les rallumer, comme pour les
  // projets) ; listsOff : ce cas (ajouté à la liste rendue).
  function allowed(userId, listId, category, actorId = null) {
    if (userId === actorId) return null;                       // jamais l'auteur
    const list = q.memberList.get({ userId, listId });
    if (!list) return null;                                     // plus membre, compte inactif, liste supprimée
    const refusal = features.listsRefusal(userId);
    if (refusal === LISTS_NOT_ALLOWED) return null;              // pas autorisées : rien, pas même « Partage »
    if (refusal && category !== 'sharing') return null;          // éteintes : seulement « Partage »
    if (!settingsOf(userId)[category]) return null;             // catégorie coupée
    if (q.muted.get(listId, userId)) return null;               // liste silencée
    if (list.type === 'wishes') {
      const wish = wishListOf(list);
      // Le bénéficiaire ne reçoit rien de sa propre liste d'envies (ajouts des
      // autres, réservations) ; seul le partage (on l'y ajoute) lui parvient
      if ((category === 'changes' || category === 'wishes') && beneficiaryId(wish) === userId) return null;
      if (category === 'wishes' && !seesReservations(userId, wish)) return null;
    }
    if (category === 'wishes' && list.type !== 'wishes') return null;
    return refusal ? { ...list, listsOff: true } : list;
  }

  // --- Notes : réglages ---
  // La note, si cette personne la voit (relue en base, noteAccess), sinon null
  function visibleNote(userId, noteId) {
    const note = q.note.get({ userId, noteId });
    if (!note || note.user_active !== 1 || !noteAccess({ id: userId }, note)) return null;
    return note;
  }
  // Menu d'une note, « Couper les notifications » (sourdines des notes que je vois)
  const mutedNotes = (userId) => q.mutedNotes.all(userId).filter((noteId) => visibleNote(userId, noteId));
  const seesNote = (userId, noteId) => Boolean(visibleNote(userId, noteId));
  function setNoteMuted(userId, noteId, muted) {
    q.setNoteMuted.run({ noteId, userId, muted: muted ? 1 : 0 });
  }
  // La personne peut-elle recevoir cette notification de note ? La note
  // (telle qu'elle la voit) ou null. Notes non utilisées par la personne
  // (pas autorisées par l'Admin, ou coupées dans Réglages › Fonctions ;
  // server/features.js) : rien, ni sur la page Notifications ni sur le
  // téléphone (les deux passent par ici, puis par deliver).
  function allowedNote(userId, noteId, category, actorId = null) {
    if (userId === actorId) return null;
    const note = visibleNote(userId, noteId);
    if (!note) return null;
    if (!features.featuresFor(userId).notes) return null;
    if (!settingsOf(userId)[category]) return null;
    if (note.muted_push === 1) return null;
    return note;
  }

  // --- Projets : la personne peut-elle recevoir cette notification ? ---
  // Le projet (tel qu'elle le voit) ou null : jamais l'auteur ; compte
  // actif, membre (projectAccess), projet hors corbeille ; projets
  // autorisés par l'Admin (docs/cadrage-comptes.md, étape 2 : sinon rien,
  // même pas « Partage ») et allumés (sauf « Partage » : remise même
  // projets coupés, décision du 25 novembre 2026) ; catégorie allumée ;
  // projet dont elle n'a pas coupé les notifications. projects_enabled :
  // projets utilisés (ajouté à la ligne rendue).
  function allowedProject(userId, projectId, category, actorId = null) {
    if (userId === actorId) return null;
    const row = q.project.get({ userId, projectId });
    if (!row || row.user_active !== 1 || row.deleted_at || !projectAccess({ id: userId }, row)) return null;
    if (!features.allowedFor(userId).projects) return null;
    const project = { ...row, projects_enabled: features.featuresFor(userId).projects ? 1 : 0 };
    if (category !== 'sharing' && project.projects_enabled !== 1) return null;
    if (!settingsOf(userId)[category]) return null;
    if (category !== 'sharing' && project.muted_push === 1) return null;
    return project;
  }

  async function send(userId, message, options) {
    if (!underCap(userId)) return;
    await push.sendToUser(userId, message, options);
  }

  // --- LE point de remise de toute notification adressée à une personne ---
  // entry : la ligne de la page Notifications (server/inbox.js : category,
  // textKey, params construits champ par champ, cible, clé de regroupement) ;
  // message() : le message push, fabriqué seulement s'il part ; options :
  // { queue } (file des envies) ou { ttl, cap: false } (résumé du matin,
  // hors plafond comme avant). Les filtres (droits, catégorie, sourdines,
  // bénéficiaire d'une liste d'envies) sont faits AVANT, par l'appelant.
  function deliver(userId, entry, message, { cap = true, ...options } = {}) {
    try {
      inbox?.add(userId, entry);
    } catch {
      // page indisponible (base occupée…) : le téléphone est quand même prévenu
    }
    if (!hasDevices(userId)) return Promise.resolve();
    if (!cap) return push.sendToUser(userId, message(), options);
    return send(userId, message(), options);
  }

  // --- a) Modifications (des autres), regroupées ---
  const groups = new Map(); // `${compte}:${liste}` -> groupe
  // Appelé par le journal des Nouveautés après chaque écriture (lastEventId :
  // numéro du dernier événement écrit)
  function activity(listId, actorId, type, itemIds, lastEventId) {
    const kind = ACTIVITY[type];
    if (!kind || !actorId || !itemIds.length) return;
    for (const userId of q.members.all(listId)) {
      if (userId === actorId) continue;
      const key = `${userId}:${listId}`;
      let group = groups.get(key);
      if (!group) {
        group = newGroup(userId, listId);
        groups.set(key, group);
      }
      if (!group.actors.includes(actorId)) group.actors.push(actorId);
      for (const itemId of itemIds) {
        if (!group.items[kind].includes(itemId)) group.items[kind].push(itemId);
        group.count += 1;
      }
      group.lastEventId = Math.max(group.lastEventId, lastEventId);
    }
  }

  // Une tâche m'est attribuée par quelqu'un d'autre (server/lists.js) : notée
  // dans MON groupe de la liste (même minute de regroupement, même
  // catégorie « Modifications ») ; le titre le dit. L'écriture elle-même
  // passe aussi par le journal (activity), qui compte le changement.
  // turn : « chacun son tour », la tâche revient à cette personne (« C'est
  // votre tour »)
  function assigned({ listId, itemId, userId, actorId, turn = false }) {
    if (!actorId || userId === actorId) return;
    const key = `${userId}:${listId}`;
    let group = groups.get(key);
    if (!group) {
      group = newGroup(userId, listId);
      groups.set(key, group);
    }
    if (!group.actors.includes(actorId)) group.actors.push(actorId);
    const bucket = turn ? group.turns : group.assigned;
    if (!bucket.includes(itemId)) bucket.push(itemId);
  }

  function newGroup(userId, listId) {
    return { userId, listId, firstAt: ctx.now(), actors: [], items: { added: [], updated: [], checked: [] }, assigned: [], turns: [], count: 0, lastEventId: 0 };
  }

  function changesMessage(group, list, detail) {
    const locale = localeOf(group.userId);
    const actors = group.actors.map((id) => q.name.get(id) ?? translate(locale, 'alertes.ancienMembre'));
    // Tâches qui me sont attribuées (toujours à moi, encore à faire)
    const stillMine = (id) => q.stillMine.get({ itemId: id, listId: list.id, userId: group.userId });
    const mine = group.assigned.filter(stillMine);
    // Chacun son tour : la tâche m'est revenue (toujours à moi, encore à faire)
    const turns = group.turns.filter(stillMine);
    const turnNames = turns.map((id) => q.itemName.get(id, list.id)).filter(Boolean);
    const people = peopleList(locale, actors);
    const title = turns.length
      ? (detail && turnNames.length ? translate(locale, 'alertes.tour.detail', { names: nameList(locale, turnNames) }) : translate(locale, 'alertes.tour', { list: list.name }))
      : mine.length
        ? translate(locale, actors.length > 1 ? 'alertes.attribue.plusieurs' : 'alertes.attribue.un', { people, count: mine.length, list: list.name })
        : translate(locale, 'alertes.modifie', { people, count: actors.length, list: list.name });
    let body = translate(locale, 'alertes.changements', { count: group.count });
    if (detail) {
      const parts = [];
      const assignedNames = mine.map((id) => q.itemName.get(id, list.id)).filter(Boolean);
      if (assignedNames.length) parts.push(translate(locale, 'alertes.detail.pourVous', { names: nameList(locale, assignedNames) }));
      for (const [kind, key] of [['added', 'alertes.detail.ajoute'], ['updated', 'alertes.detail.modifie'], ['checked', 'alertes.detail.coche']]) {
        const names = group.items[kind].map((id) => q.itemName.get(id, list.id)).filter(Boolean);
        if (names.length) parts.push(translate(locale, key, { names: nameList(locale, names) }));
      }
      if (parts.length) body = parts.join(' · ');
    }
    return buildMessage({ title, body, navigate: listUrl(list.id), tag: `liste-${list.id}`, locale });
  }

  // Ligne de la page Notifications d'un groupe de modifications : valeurs
  // seulement (noms relus maintenant), la phrase est faite à la lecture
  // (server/inbox.js). Regroupée avec la ligne de la même liste écrite
  // dans la demi-heure.
  function changesEntry(group, list) {
    const stillMine = (id) => q.stillMine.get({ itemId: id, listId: list.id, userId: group.userId });
    const itemNames = (ids) => ids.map((id) => q.itemName.get(id, list.id)).filter(Boolean);
    return {
      category: 'changes',
      textKey: 'changes',
      params: {
        list: list.name,
        listType: list.type,
        actors: group.actors.map((id) => q.name.get(id)).filter(Boolean),
        added: group.items.added.length,
        updated: group.items.updated.length,
        checked: group.items.checked.length,
        assigned: itemNames(group.assigned.filter(stillMine)),
        turns: itemNames(group.turns.filter(stillMine)),
      },
      targetType: 'list',
      targetId: list.id,
      groupKey: `changes:list:${list.id}`,
    };
  }

  // Envoie les groupes dont la fenêtre de 60 s est passée (listes), puis
  // ceux des notes qui sont mûrs.
  // wait : la fenêtre de regroupement ; 0 à l'arrêt de Listo (flushAll),
  // pour qu'un groupe gardé en mémoire ne soit pas perdu par un redémarrage
  // (mise à jour). La règle « une fois par quart d'heure » reste vraie.
  async function flushDue(wait = GROUP_MS) {
    await Promise.all([flushLists(wait), flushNotes(wait), flushProjects(wait), flushAppointments(wait)]);
  }
  async function flushLists(wait) {
    const due = [...groups.values()].filter((group) => ctx.now() - group.firstAt >= wait);
    const work = [];
    for (const group of due) {
      groups.delete(`${group.userId}:${group.listId}`);
      const list = allowed(group.userId, group.listId, 'changes');
      if (!list) continue;
      // Déjà vu (liste ouverte et visible) : rien à annoncer
      if ((q.seen.get(group.listId, group.userId) ?? 0) >= group.lastEventId) continue;
      work.push(deliver(group.userId, changesEntry(group, list), () => changesMessage(group, list, settingsOf(group.userId).detail)));
    }
    await Promise.all(work);
  }

  // --- Notes : modifications des autres, regroupées ---
  // Appelé par server/notes.js après chaque enregistrement réussi
  // (version : celle tout juste écrite). Ce qui est gardé en attendant
  // l'envoi : des numéros seulement, jamais le texte.
  const noteGroups = new Map(); // `${compte}:${note}` -> groupe
  const noteSentAt = new Map(); // `${compte}:${note}` -> heure du dernier envoi
  function noteChanged({ noteId, actorId, version }) {
    if (!actorId) return;
    for (const userId of q.notePeople.all(noteId, noteId)) {
      if (userId === actorId) continue;
      const key = `${userId}:${noteId}`;
      let group = noteGroups.get(key);
      if (!group) {
        group = { userId, noteId, firstAt: ctx.now(), actors: [], version: 0 };
        noteGroups.set(key, group);
      }
      if (!group.actors.includes(actorId)) group.actors.push(actorId);
      group.version = Math.max(group.version, version);
    }
  }

  // Nom d'une note dans un texte : son titre ; avec le détail, sinon la
  // première ligne de son texte. Vide : la phrase « … une note ».
  const noteName = (note, detail) => (detail ? noteTitle(note) : (note.title ?? '').trim());

  function noteChangesMessage(group, note, detail) {
    const locale = localeOf(group.userId);
    const actors = group.actors.map((id) => q.name.get(id) ?? translate(locale, 'alertes.ancienMembre'));
    const people = peopleList(locale, actors);
    const name = noteName(note, detail);
    const title = name
      ? translate(locale, 'alertes.note.modifie', { people, count: actors.length, note: name })
      : translate(locale, 'alertes.note.modifie.sansTitre', { people, count: actors.length });
    const body = detail ? noteExcerpt(note, NOTE_EXCERPT_MAX) : '';
    return buildMessage({ title, body, navigate: noteUrl(note.id), tag: `note-${note.id}`, locale });
  }

  // Envoie les groupes de notes mûrs : une minute après la première
  // modification, et jamais deux fois en un quart d'heure pour la même
  // note et la même personne (le groupe attend la fin du quart d'heure)
  async function flushNotes(wait) {
    const now = ctx.now();
    const work = [];
    for (const [key, group] of [...noteGroups]) {
      if (now - group.firstAt < wait) continue;
      if (now - (noteSentAt.get(key) ?? -Infinity) < NOTE_QUIET_MS) continue;
      noteGroups.delete(key);
      const note = allowedNote(group.userId, group.noteId, 'changes');
      if (!note) continue;
      if (note.read_version >= group.version) continue; // déjà lue
      noteSentAt.set(key, now);
      const detail = settingsOf(group.userId).detail;
      // Page Notifications : la note n'y est désignée que par son
      // identifiant (son titre est relu à l'affichage, jamais gardé)
      const entry = {
        category: 'changes',
        textKey: 'note.changes',
        params: { actors: group.actors.map((id) => q.name.get(id)).filter(Boolean) },
        targetType: 'note',
        targetId: note.id,
        groupKey: `changes:note:${note.id}`,
      };
      work.push(deliver(group.userId, entry, () => noteChangesMessage(group, note, detail)));
    }
    await Promise.all(work);
  }

  // --- Notes : partage (ajouté à une note, ou droit changé) ---
  function noteShared({ noteId, userId, actorId, kind }) {
    const note = allowedNote(userId, noteId, 'sharing', actorId);
    if (!note) return;
    const locale = localeOf(userId);
    const actor = q.name.get(actorId) ?? translate(locale, 'alertes.quelquun');
    const detail = settingsOf(userId).detail;
    const name = noteName(note, detail);
    const canEdit = q.noteAccess.get(noteId, userId) === 'modification';
    const entry = {
      category: 'sharing',
      textKey: kind === 'added' ? 'note.shared' : 'note.access',
      params: { actor: q.name.get(actorId) ?? null, access: canEdit ? 'modification' : 'lecture' },
      targetType: 'note',
      targetId: noteId,
    };
    const message = () => (kind === 'added'
      ? buildMessage({
        title: name ? translate(locale, 'alertes.note.partage', { actor, note: name }) : translate(locale, 'alertes.note.partage.sansTitre', { actor }),
        body: translate(locale, canEdit ? 'alertes.partage.ajoute.modification' : 'alertes.partage.ajoute.lecture'),
        navigate: noteUrl(noteId), tag: `partage-note-${noteId}`, locale,
      })
      : buildMessage({
        title: name ? translate(locale, 'alertes.note.droit', { note: name }) : translate(locale, 'alertes.note.droit.sansTitre'),
        body: translate(locale, canEdit ? 'alertes.partage.droit.modification' : 'alertes.partage.droit.lecture'),
        navigate: noteUrl(noteId), tag: `partage-note-${noteId}`, locale,
      }));
    deliver(userId, entry, message);
  }

  // --- Projets : activité (server/projects.js, après chaque écriture réussie) ---
  // Ce qui est gardé en attendant l'envoi : des identifiants seulement,
  // jamais un titre ni un texte. Deux sortes de groupes :
  // - par personne et par projet : nouvelles cartes (tous les membres) et
  //   cartes qui m'ont été attribuées ;
  // - par personne et par carte suivie : commentaires et modifications.
  const projectGroups = new Map(); // `${compte}:${projet}` -> groupe
  const cardGroups = new Map();    // `${compte}:${carte}` -> groupe
  const projectSentAt = new Map(); // `p:${compte}:${projet}` ou `c:${compte}:${carte}` -> dernier envoi
  // Modifications d'une carte suivie, et leur texte (téléphone)
  const CHANGE_TEXTS = {
    move: 'alertes.carte.change.move', due: 'alertes.carte.change.due', done: 'alertes.carte.change.done',
    undone: 'alertes.carte.change.undone', describe: 'alertes.carte.change.describe',
  };
  const CARD_CHANGES = Object.keys(CHANGE_TEXTS);
  function projectActivity({ kind, projectId, cardId, actorId, eventId = 0, userId = null, columnId = null }) {
    if (!actorId || !projectId || !cardId) return;
    if (kind === 'card' || kind === 'assign') {
      const people = kind === 'card' ? q.projectPeople.all(projectId, projectId) : [userId];
      for (const person of people) {
        if (!person || person === actorId) continue;
        const key = `${person}:${projectId}`;
        let group = projectGroups.get(key);
        if (!group) {
          group = { userId: person, projectId, firstAt: ctx.now(), addedBy: [], assignedBy: [], added: [], assigned: [], lastEventId: 0 };
          projectGroups.set(key, group);
        }
        const actors = kind === 'card' ? group.addedBy : group.assignedBy;
        if (!actors.includes(actorId)) actors.push(actorId);
        const bucket = kind === 'card' ? group.added : group.assigned;
        if (!bucket.includes(cardId)) bucket.push(cardId);
        group.lastEventId = Math.max(group.lastEventId, eventId);
      }
      return;
    }
    if (kind !== 'comment' && !CARD_CHANGES.includes(kind)) return;
    for (const person of ctx.projects?.followerIds(cardId) ?? []) {
      if (person === actorId) continue;
      const key = `${person}:${cardId}`;
      let group = cardGroups.get(key);
      if (!group) {
        group = { userId: person, projectId, cardId, firstAt: ctx.now(), commentedBy: [], changedBy: [], comments: 0, kinds: [], columnId: null, lastEventId: 0 };
        cardGroups.set(key, group);
      }
      const actors = kind === 'comment' ? group.commentedBy : group.changedBy;
      if (!actors.includes(actorId)) actors.push(actorId);
      if (kind === 'comment') group.comments += 1;
      else {
        if (!group.kinds.includes(kind)) group.kinds.push(kind);
        if (kind === 'move') group.columnId = columnId;
      }
      group.lastEventId = Math.max(group.lastEventId, eventId);
    }
  }

  // Prénoms des auteurs (relus maintenant)
  const actorNames = (ids) => ids.map((id) => q.name.get(id)).filter(Boolean);
  const people = (ids, locale) => peopleList(locale, ids.map((id) => q.name.get(id) ?? translate(locale, 'alertes.ancienMembre')));
  // Mûr ? une minute après la première action, et jamais deux fois en un
  // quart d'heure pour le même groupe et la même personne
  const ripe = (group, sentKey, now, wait) => now - group.firstAt >= wait && now - (projectSentAt.get(sentKey) ?? -Infinity) >= NOTE_QUIET_MS;

  async function flushProjects(wait) {
    const now = ctx.now();
    const work = [];
    for (const [key, group] of [...projectGroups]) {
      if (!ripe(group, `p:${key}`, now, wait)) continue;
      projectGroups.delete(key);
      const project = allowedProject(group.userId, group.projectId, 'changes');
      if (!project || project.seen >= group.lastEventId) continue; // déjà vu
      const assigned = group.assigned.filter((id) => q.liveCard.get(id, project.id) && q.cardAssigned.get(id, group.userId));
      // Une carte nouvelle ET attribuée à moi : dite une fois (« vous a attribué »)
      const added = group.added.filter((id) => !assigned.includes(id) && q.liveCard.get(id, project.id));
      if (!added.length && !assigned.length) continue;
      projectSentAt.set(`p:${key}`, now);
      const { detail } = settingsOf(group.userId);
      const locale = localeOf(group.userId);
      const titles = (ids) => ids.map((id) => q.liveCard.get(id, project.id)?.title).filter(Boolean);
      if (added.length) {
        const entry = {
          category: 'changes',
          textKey: 'project.cards',
          params: { actors: actorNames(group.addedBy), added: added.length },
          targetType: 'project',
          targetId: project.id,
          groupKey: `changes:project:${project.id}`,
        };
        work.push(deliver(group.userId, entry, () => buildMessage({
          title: translate(locale, 'alertes.projet.ajoute', { people: people(group.addedBy, locale), count: group.addedBy.length, cards: translate(locale, 'alertes.projet.cartes', { count: added.length }), project: project.name }),
          body: detail ? nameList(locale, titles(added)) : '',
          navigate: projectUrl(project.id), tag: `projet-${project.id}`, locale,
        })));
      }
      if (assigned.length) {
        const entry = {
          category: 'changes',
          textKey: 'project.assigned',
          params: { actors: actorNames(group.assignedBy), cards: assigned, project: project.id },
          targetType: assigned.length === 1 ? 'card' : 'project',
          targetId: assigned.length === 1 ? assigned[0] : project.id,
          groupKey: `assigned:project:${project.id}`,
        };
        const single = assigned.length === 1 ? q.liveCard.get(assigned[0], project.id) : null;
        work.push(deliver(group.userId, entry, () => buildMessage({
          title: detail && single
            ? translate(locale, 'alertes.projet.attribue.nom', { people: people(group.assignedBy, locale), count: group.assignedBy.length, card: single.title, project: project.name })
            : translate(locale, 'alertes.projet.attribue', { people: people(group.assignedBy, locale), count: group.assignedBy.length, cards: translate(locale, 'alertes.projet.cartes', { count: assigned.length }), project: project.name }),
          body: detail && !single ? nameList(locale, titles(assigned)) : '',
          navigate: single ? cardUrl(project.id, single.id) : projectUrl(project.id), tag: `projet-attribue-${project.id}`, locale,
        })));
      }
    }
    for (const [key, group] of [...cardGroups]) {
      if (!ripe(group, `c:${key}`, now, wait)) continue;
      cardGroups.delete(key);
      const project = allowedProject(group.userId, group.projectId, 'changes');
      if (!project || project.seen >= group.lastEventId) continue;
      const card = q.liveCard.get(group.cardId, project.id);
      if (!card || !ctx.projects?.followerIds(card.id).has(group.userId)) continue; // supprimée, ou plus suivie
      projectSentAt.set(`c:${key}`, now);
      const { detail } = settingsOf(group.userId);
      const locale = localeOf(group.userId);
      const values = (actors) => ({ people: people(actors, locale), count: actors.length, card: card.title, project: project.name });
      if (group.comments) {
        const entry = {
          category: 'changes',
          textKey: 'card.comments',
          params: { actors: actorNames(group.commentedBy), count: group.comments },
          targetType: 'card',
          targetId: card.id,
          groupKey: `comments:card:${card.id}`,
        };
        work.push(deliver(group.userId, entry, () => buildMessage({
          title: translate(locale, detail ? 'alertes.carte.commente.nom' : 'alertes.carte.commente', values(group.commentedBy)),
          body: translate(locale, 'alertes.carte.commentaires', { count: group.comments }),
          navigate: cardUrl(project.id, card.id), tag: `carte-commentaires-${card.id}`, locale,
        })));
      }
      if (group.kinds.length) {
        const column = group.columnId ? q.columnName.get(group.columnId, project.id) ?? null : null;
        const entry = {
          category: 'changes',
          textKey: 'card.changes',
          params: { actors: actorNames(group.changedBy), kinds: group.kinds, column: group.columnId },
          targetType: 'card',
          targetId: card.id,
          groupKey: `changes:card:${card.id}`,
        };
        const body = group.kinds.map((kind) => (kind === 'move' && column ? translate(locale, 'alertes.carte.change.deplacee', { column }) : translate(locale, CHANGE_TEXTS[kind])));
        work.push(deliver(group.userId, entry, () => buildMessage({
          title: translate(locale, detail ? 'alertes.carte.modifie.nom' : 'alertes.carte.modifie', values(group.changedBy)),
          body: body.join(' · '),
          navigate: cardUrl(project.id, card.id), tag: `carte-${card.id}`, locale,
        })));
      }
    }
    await Promise.all(work);
  }

  // --- Projets : partage (on m'ajoute à un projet) ---
  // Remise même si la personne a coupé les projets : avec l'invitation à
  // les allumer (la ligne de la page ouvre alors Réglages › Fonctions)
  function projectShared({ projectId, userId, actorId }) {
    const project = allowedProject(userId, projectId, 'sharing', actorId);
    if (!project) return;
    const locale = localeOf(userId);
    const off = project.projects_enabled !== 1;
    const access = q.projectAccess.get(projectId, userId);
    const entry = {
      category: 'sharing',
      textKey: 'project.shared',
      params: { actor: q.name.get(actorId) ?? null },
      targetType: 'project',
      targetId: projectId,
    };
    const role = { modification: 'alertes.projet.droit.modifier', contribution: 'alertes.projet.droit.contribuer' }[access] ?? 'alertes.projet.droit.lire';
    deliver(userId, entry, () => buildMessage({
      title: translate(locale, 'alertes.projet.partage', { actor: q.name.get(actorId) ?? translate(locale, 'alertes.quelquun'), project: project.name }),
      body: translate(locale, off ? 'alertes.projet.activer' : role),
      navigate: off ? `${origin}/#/reglages/fonctions` : projectUrl(projectId), tag: `partage-projet-${projectId}`, locale,
    }));
  }

  // --- Rendez-vous de l'Agenda (docs/cadrage-agenda.md, étape 2) ---
  // « Modifications » : quelqu'un change ou annule un rendez-vous que je
  // vois ; regroupées comme les notes (la première une minute après la
  // première action, puis une seule par rendez-vous et par personne par
  // quart d'heure), jamais à l'auteur ; déjà vu (la fiche ouverte a dépassé
  // cette version) : rien. « Couper les notifications » du rendez-vous
  // (appointment_user_state.muted_push) ; Agenda non utilisé : rien. La
  // page Notifications ne garde ni le titre, ni le lieu, ni la note : le
  // titre est relu à l'affichage (server/inbox.js) ; un rendez-vous annulé
  // en entier y est désigné par sa date.
  // Ce qui est gardé en attendant l'envoi : des identifiants et des dates.
  const appointmentGroups = new Map(); // `${compte}:${rendez-vous}` -> groupe
  const appointmentSentAt = new Map(); // `${compte}:${rendez-vous}` -> dernier envoi
  // entry (server/appointments.js, après une écriture réussie) : { kind
  // ('changed', 'cancelled'), appointmentId, actorId, version, people (qui
  // le voyait à ce moment), date (fois annulée), all (tout le rendez-vous),
  // quiet (rien à dire : l'ancienne série d'un « Celui-ci et les suivants ») }
  function appointmentChanged({ kind, appointmentId, actorId, version = 0, people = [], date = null, all = false, quiet = false }) {
    if (!actorId || quiet) return;
    for (const userId of new Set(people)) {
      if (userId === actorId) continue;
      const key = `${userId}:${appointmentId}`;
      let group = appointmentGroups.get(key);
      if (!group) {
        group = { userId, appointmentId, firstAt: ctx.now(), actors: [], version: 0, cancelled: [], all: null };
        appointmentGroups.set(key, group);
      }
      if (!group.actors.includes(actorId)) group.actors.push(actorId);
      group.version = Math.max(group.version, version);
      if (kind === 'cancelled' && all) group.all = date;
      else if (kind === 'cancelled' && date && !group.cancelled.includes(date)) group.cancelled.push(date);
    }
  }

  // Ligne d'un rendez-vous lue en base pour les règles communes
  // (public/js/appointments.js)
  const seriesFromRow = (row) => ({
    id: row.id, title: row.title, date: row.date, allDay: row.all_day === 1, start: row.start_time, end: row.end_time, place: row.place, note: row.note,
    repeat: row.repeat, repeatInterval: row.repeat_interval ?? 1, repeatUntil: row.repeat_until, repeatCount: row.repeat_count, reminders: readReminders(row.reminders),
    exceptions: db.prepare('SELECT * FROM appointment_exceptions WHERE appointment_id = ?').all(row.id).map((e) => ({
      date: e.date, deleted: e.deleted === 1,
      ...(e.title !== null ? { title: e.title } : {}), ...(e.new_date !== null ? { newDate: e.new_date } : {}),
      ...(e.all_day !== null ? { allDay: e.all_day === 1 } : {}), ...(e.start_time !== null ? { start: e.start_time } : {}),
      ...(e.end_time !== null ? { end: e.end_time } : {}), ...(e.place !== null ? { place: e.place } : {}), ...(e.note !== null ? { note: e.note } : {}),
    })),
  });
  // Date d'une fois dans la langue du destinataire : « lundi 30 novembre »
  const longDate = (key, locale) => {
    const [y, m, d] = key.split('-').map(Number);
    return formatDate(new Date(Date.UTC(y, m - 1, d)), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }, { locale });
  };
  // Annulation du rendez-vous entier : la personne ne le voit plus (il est
  // dans la corbeille de son propriétaire). Destinataires : ceux qui le
  // voyaient juste avant (choisis par server/appointments.js au moment de
  // la suppression), relus à l'envoi par la même règle (seenBeforeTrash :
  // compte actif, Agenda utilisé, droit d'appointmentAccess, jamais un
  // invité sauf le propriétaire), notifications du rendez-vous non coupées.
  const cancelledFor = db.prepare(`SELECT appointments.title, appointments.deleted_at,
      COALESCE((SELECT muted_push FROM appointment_user_state s WHERE s.appointment_id = appointments.id AND s.user_id = :userId), 0) AS muted_push
    FROM appointments WHERE appointments.id = :id`);

  async function flushAppointments(wait) {
    const now = ctx.now();
    const work = [];
    for (const [key, group] of [...appointmentGroups]) {
      if (now - group.firstAt < wait) continue;
      if (now - (appointmentSentAt.get(key) ?? -Infinity) < NOTE_QUIET_MS) continue;
      appointmentGroups.delete(key);
      if (!settingsOf(group.userId).changes || !features.agendaOn(group.userId)) continue;
      const locale = localeOf(group.userId);
      const people = peopleList(locale, group.actors.map((id) => q.name.get(id) ?? translate(locale, 'alertes.ancienMembre')));
      const actors = group.actors.map((id) => q.name.get(id)).filter(Boolean);
      const detail = settingsOf(group.userId).detail;
      if (group.all) {
        // Tout le rendez-vous annulé (corbeille)
        const row = cancelledFor.get({ id: group.appointmentId, userId: group.userId });
        if (!row || !row.deleted_at || row.muted_push === 1 || !ctx.appointments?.seenBeforeTrash(group.userId, group.appointmentId)) continue;
        appointmentSentAt.set(key, now);
        const entry = { category: 'changes', textKey: 'appointment.cancelled', params: { actors, date: group.all }, targetType: 'appointment', targetId: group.appointmentId };
        work.push(deliver(group.userId, entry, () => buildMessage({
          title: translate(locale, 'alertes.rdv.annule', { people, count: group.actors.length, title: row.title }),
          body: detail ? translate(locale, 'alertes.rdv.le', { date: longDate(group.all, locale) }) : '',
          navigate: `${origin}/#/agenda`, tag: `rdv-${group.appointmentId}`, locale,
        })));
        continue;
      }
      const seen = ctx.appointments?.visibleTo(group.userId, group.appointmentId);
      if (!seen || seen.state.muted_push === 1) continue;
      if (seen.state.last_seen_version >= group.version) continue; // déjà vu
      appointmentSentAt.set(key, now);
      const entry = {
        category: 'changes',
        textKey: 'appointment.changes',
        params: { actors, cancelled: group.cancelled.slice(0, 20) },
        targetType: 'appointment',
        targetId: seen.row.id,
        groupKey: `changes:appointment:${seen.row.id}`,
      };
      const one = group.cancelled.length === 1 ? group.cancelled[0] : null;
      work.push(deliver(group.userId, entry, () => buildMessage({
        title: one
          ? translate(locale, 'alertes.rdv.annuleFois', { people, count: group.actors.length, title: seen.row.title, date: longDate(one, locale) })
          : translate(locale, 'alertes.rdv.modifie', { people, count: group.actors.length, title: seen.row.title }),
        body: '',
        navigate: appointmentUrl(seen.row.id), tag: `rdv-${seen.row.id}`, locale,
      })));
    }
    await Promise.all(work);
  }

  // « Partage » : on m'ajoute à un rendez-vous. Remise même si la personne
  // a désactivé l'Agenda (avec l'invitation à l'activer, comme les projets) ;
  // jamais à un compte qui n'a pas l'Agenda autorisé (un invité : ne
  // reçoit jamais de partage de toute façon).
  function appointmentShared({ appointmentId, userId, actorId }) {
    if (userId === actorId || !settingsOf(userId).sharing) return;
    const refusal = features.agendaRefusal(userId);
    if (refusal === 'ops.agendaNonAutorise') return;
    const row = db.prepare(`SELECT appointments.id, appointments.title, appointments.deleted_at,
        (SELECT access FROM appointment_members m WHERE m.appointment_id = appointments.id AND m.user_id = ?) AS member_access
      FROM appointments WHERE id = ?`).get(userId, appointmentId);
    if (!row || row.deleted_at || !row.member_access) return;
    const off = refusal !== null;
    const locale = localeOf(userId);
    const actor = q.name.get(actorId) ?? translate(locale, 'alertes.quelquun');
    const canEdit = row.member_access === 'modification';
    const entry = {
      category: 'sharing',
      textKey: 'appointment.shared',
      params: { actor: q.name.get(actorId) ?? null, access: canEdit ? 'modification' : 'lecture' },
      targetType: 'appointment',
      targetId: appointmentId,
    };
    deliver(userId, entry, () => buildMessage({
      title: translate(locale, 'alertes.rdv.partage', { actor, title: row.title }),
      body: translate(locale, off ? 'alertes.rdv.activer' : canEdit ? 'alertes.rdv.partage.modification' : 'alertes.rdv.partage.lecture'),
      navigate: off ? `${origin}/#/reglages/fonctions` : appointmentUrl(appointmentId), tag: `partage-rdv-${appointmentId}`, locale,
    }));
  }

  // Rappel d'une fois : page Notifications (ni titre ni lieu : relus à
  // l'affichage) ; téléphone : le titre (c'est le rendez-vous lui-même),
  // l'heure, et avec le détail le lieu
  function appointmentReminderEntry(id, occurrence, today) {
    const when = occurrence.date === today ? 'today' : occurrence.date === dayShift(today, 1) ? 'tomorrow' : 'date';
    return {
      category: 'due',
      textKey: 'appointment.reminder',
      params: { time: occurrence.allDay ? null : occurrence.start, date: occurrence.date, when, allDay: occurrence.allDay },
      targetType: 'appointment',
      targetId: id,
    };
  }
  function appointmentReminderMessage(id, occurrence, detail, today, locale) {
    const when = occurrence.date === today ? 'aujourdhui' : occurrence.date === dayShift(today, 1) ? 'demain' : 'date';
    const time = occurrence.allDay ? null : timeLabel(occurrence.start, { locale });
    const values = { title: occurrence.title, time, date: longDate(occurrence.date, locale) };
    const keys = {
      aujourdhui: ['alertes.rdv.rappel.aujourdhui', 'alertes.rdv.rappel.journee.aujourdhui'],
      demain: ['alertes.rdv.rappel.demain', 'alertes.rdv.rappel.journee.demain'],
      date: ['alertes.rdv.rappel.date', 'alertes.rdv.rappel.journee.date'],
    }[when];
    const key = keys[occurrence.allDay ? 1 : 0];
    const body = detail && occurrence.place ? occurrence.place : '';
    return buildMessage({ title: translate(locale, key, values), body, navigate: appointmentUrl(id), tag: `rappel-rdv-${id}-${occurrence.original}`, locale });
  }

  // --- c) Envies : réservation ou participation ---
  // recipients : membres qui voient les réservations (calculés par
  // server/reservations.js) ; actor : { userId } ou { visitorName }
  // Une notification venue d'un visiteur du lien public peut-elle partir ?
  // (VISITOR_WISH_NOTIFY_MAX ; tokenHash : l'empreinte de son jeton, déjà
  // calculée par server/routes/public.js, gardée en mémoire une heure)
  function visitorWishAllowed(listId, itemId, tokenHash) {
    const now = ctx.now();
    const seenKey = `${tokenHash ?? ''}:${itemId}`;
    if ((visitorWishSeen.get(seenKey) ?? -Infinity) > now - HOUR) return false;
    const times = (visitorWishAt.get(listId) ?? []).filter((t) => t > now - HOUR);
    if (times.length >= VISITOR_WISH_NOTIFY_MAX) {
      visitorWishAt.set(listId, times);
      return false;
    }
    visitorWishAt.set(listId, [...times, now]);
    visitorWishSeen.set(seenKey, now);
    return true;
  }

  function wish({ listId, itemId, kind, actor, recipients }) {
    if (!actor.userId && !visitorWishAllowed(listId, itemId, actor.tokenHash)) return;
    for (const userId of new Set(recipients)) {
      const list = allowed(userId, listId, 'wishes', actor.userId ?? null);
      if (!list) continue;
      const locale = localeOf(userId);
      const actorName = actor.userId
        ? (q.name.get(actor.userId) ?? translate(locale, 'alertes.quelquun'))
        : translate(locale, 'alertes.envie.visiteur', { name: actor.visitorName });
      const detail = settingsOf(userId).detail;
      const fullName = q.itemName.get(itemId, listId) ?? null;
      const itemName = detail ? fullName : null;
      // Page Notifications : toujours le nom du souhait (on y est connecté)
      const entry = {
        category: 'wishes',
        textKey: kind === 'join' ? 'wish.join' : 'wish.reserve',
        params: actor.userId
          ? { actor: q.name.get(actor.userId) ?? null, visitor: false, item: fullName, list: list.name }
          : { actor: cutText(actor.visitorName ?? '', 80), visitor: true, // 40 caractères au plus (reservations.js), soit 80 unités : jamais coupé en pratique
            item: fullName, list: list.name },
        targetType: 'item',
        targetId: itemId,
      };
      const title = kind === 'join'
        ? (itemName ? translate(locale, 'alertes.envie.participe.nom', { actor: actorName, item: itemName }) : translate(locale, 'alertes.envie.participe', { actor: actorName }))
        : (itemName ? translate(locale, 'alertes.envie.reserve.nom', { actor: actorName, item: itemName }) : translate(locale, 'alertes.envie.reserve', { actor: actorName }));
      const message = () => buildMessage({ title, body: translate(locale, 'alertes.envie.liste', { list: list.name }), navigate: listUrl(listId), tag: `envies-${listId}`, locale });
      deliver(userId, entry, message, { queue: 'wishes' });
    }
  }

  // --- d) Partage : ajouté à une liste, ou droit changé ---
  function sharing({ listId, userId, actorId, kind }) {
    const list = allowed(userId, listId, 'sharing', actorId);
    if (!list) return;
    const locale = localeOf(userId);
    const actor = q.name.get(actorId) ?? translate(locale, 'alertes.quelquun');
    const canEdit = q.access.get(listId, userId) === 'modification';
    const entry = {
      category: 'sharing',
      textKey: kind === 'added' ? 'list.shared' : 'list.access',
      params: { actor: q.name.get(actorId) ?? null, list: list.name, access: canEdit ? 'modification' : 'lecture' },
      targetType: 'list',
      targetId: listId,
    };
    // Listes éteintes par la personne (invité) : l'invitation à les
    // rallumer, qui ouvre Réglages › Fonctions
    const off = list.listsOff === true;
    const message = () => (kind === 'added'
      ? buildMessage({
        title: translate(locale, 'alertes.partage.ajoute', { actor, list: list.name }),
        body: translate(locale, off ? 'alertes.liste.activer' : canEdit ? 'alertes.partage.ajoute.modification' : 'alertes.partage.ajoute.lecture'),
        navigate: off ? `${origin}/#/reglages/fonctions` : listUrl(listId), tag: `partage-${listId}`, locale,
      })
      : buildMessage({
        title: translate(locale, 'alertes.partage.droit', { list: list.name }),
        body: translate(locale, off ? 'alertes.liste.activer' : canEdit ? 'alertes.partage.droit.modification' : 'alertes.partage.droit.lecture'),
        navigate: off ? `${origin}/#/reglages/fonctions` : listUrl(listId), tag: `partage-${listId}`, locale,
      }));
    deliver(userId, entry, message);
  }

  // --- b) Résumé quotidien des échéances ---
  // tasks : les tâches ; cards : les cartes des projets montrés dans
  // Échéances (étape 4 du cadrage des projets). Sans carte, le message est
  // celui d'avant (« 3 tâches à faire aujourd'hui »).
  function digestMessage(tasks, cards, today, detail, locale, appointments = 0) {
    const all = [...tasks, ...cards];
    const dueToday = all.filter((t) => t.due_date === today).length;
    const late = all.length - dueToday;
    const mixed = cards.length > 0;
    const parts = [];
    // Rendez-vous du jour d'abord : « 2 rendez-vous aujourd'hui »
    if (appointments) parts.push(translate(locale, 'alertes.rdv.aujourdhui', { count: appointments }));
    if (dueToday) parts.push(translate(locale, mixed ? 'alertes.echeances.aujourdhui.cartes' : 'alertes.echeances.aujourdhui', { count: dueToday }));
    if (late) parts.push(translate(locale, dueToday ? 'alertes.echeances.retard' : mixed ? 'alertes.echeances.retard.seules.cartes' : 'alertes.echeances.retard.seules', { count: late }));
    const lists = [...new Map(tasks.map((t) => [t.list_id, t.list_name])).entries()];
    const projects = [...new Map(cards.map((c) => [c.project_id, c.project_name])).entries()];
    // Avec le détail : les noms, les plus en retard d'abord (tâches et cartes mêlées)
    const named = mixed
      ? all.slice().sort((a, b) => a.due_date.localeCompare(b.due_date) || (a.due_time ?? '99:99').localeCompare(b.due_time ?? '99:99'))
      : tasks;
    let body;
    if (detail) body = nameList(locale, named.map((t) => (t.due_time ? translate(locale, 'alertes.echeances.heure', { name: t.name, time: timeLabel(t.due_time, { locale }) }) : t.name)));
    else if (!mixed) body = lists.length === 1 ? translate(locale, 'alertes.dans', { list: lists[0][1] }) : translate(locale, 'alertes.dansListes', { count: lists.length });
    else if (!lists.length && projects.length === 1) body = translate(locale, 'alertes.carte.dansProjet', { project: projects[0][1] });
    else body = translate(locale, 'alertes.echeances.dansListesProjets', { count: lists.length + projects.length });
    // Une seule liste (sans carte) : on l'ouvre ; plusieurs : « Listes » ;
    // avec des cartes : l'écran Agenda (#/agenda, « Échéances » jusqu'au
    // 1er décembre 2026), qui les montre toutes
    const navigate = mixed || appointments ? `${origin}/#/agenda` : lists.length === 1 ? listUrl(lists[0][0]) : `${origin}/#/listes`;
    // Seulement des rendez-vous : pas de phrase « Dans … »
    if (!all.length) return buildMessage({ title: parts.join(' · '), body: '', navigate, tag: 'echeances', locale });
    return buildMessage({ title: parts.join(' · '), body, navigate, tag: 'echeances', locale });
  }

  // Appelé chaque minute (et une fois au démarrage) : entre 8 h et midi,
  // chaque compte pas encore examiné aujourd'hui l'est, une seule fois.
  // Même sans LISTO_PUSH ni appareil : la page Notifications le reçoit.
  async function runDigest() {
    const now = new Date(ctx.now());
    const hour = now.getHours();
    if (hour < DIGEST_HOUR || hour >= DIGEST_LATEST_HOUR) return;
    const today = localDay(now);
    const endOfDay = new Date(now);
    endOfDay.setHours(24, 0, 0, 0);
    const ttl = Math.max(60, Math.floor((endOfDay - now) / 1000)); // utile jusqu'à minuit
    const work = [];
    for (const userId of q.digestUsers.all(today)) {
      // Noté AVANT tout envoi : jamais deux fois, même après un redémarrage
      if (!q.claimDigest.run({ userId, day: today }).changes) continue;
      const settings = settingsOf(userId);
      if (!settings.due) continue;
      // Tâches : seulement listes utilisées (un invité sans « Listes » : aucune)
      const tasks = features.listsUsed(userId) ? q.dueTasks.all({ userId, today }) : [];
      // Cartes : seulement projets utilisés (autorisés et allumés)
      const cards = features.featuresFor(userId).projects ? q.dueCards.all({ userId, today }) : [];
      // Rendez-vous du jour (Agenda utilisé ; la même règle que la pastille
      // verte et la tuile : public/js/appointments.js, countOn)
      const appointments = ctx.appointments?.countToday(userId, today) ?? 0;
      if (!tasks.length && !cards.length && !appointments) continue;
      const dueToday = [...tasks, ...cards].filter((task) => task.due_date === today).length;
      // (les nombres seulement : ni nom de tâche, ni titre de carte en base)
      const params = { today: dueToday, late: tasks.length + cards.length - dueToday, ...(cards.length ? { cards: cards.length } : {}), ...(appointments ? { appointments } : {}) };
      const entry = { category: 'due', textKey: 'digest', params, targetType: 'deadlines' };
      // Hors plafond horaire, comme avant (une fois par jour)
      work.push(deliver(userId, entry, () => digestMessage(tasks, cards, today, settings.detail, localeOf(userId), appointments), { ttl, cap: false }));
    }
    await Promise.all(work);
  }

  // --- e) Rappels d'une tâche à heure précise ---
  const dayShift = (day, n) => {
    const [y, m, d] = day.split('-').map(Number);
    return localDay(new Date(y, m - 1, d + n));
  };
  function reminderMessage(task, list, detail, today, locale) {
    const time = timeLabel(task.due_time, { locale });
    // Quand : aujourd'hui, demain, ou le 12/11/2026 (11/12/2026 en anglais
    // américain : la date dans la langue du destinataire) ; sans heure
    // (rappel « à une heure précise » d'une tâche avec une date seulement) :
    // les textes sans l'heure
    const when = task.due_date === today ? 'aujourdhui' : task.due_date === dayShift(today, 1) ? 'demain' : 'date';
    const [y, m, d] = task.due_date.split('-').map(Number);
    const date = formatDate(new Date(Date.UTC(y, m - 1, d)), { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }, { locale });
    const values = { time, date, list: list.name };
    // Noms écrits en entier (jamais calculés : test/i18n-textes.test.js)
    const keys = (time ? {
      aujourdhui: ['alertes.rappel.aujourdhui', 'alertes.rappel.detail.aujourdhui'],
      demain: ['alertes.rappel.demain', 'alertes.rappel.detail.demain'],
      date: ['alertes.rappel.date', 'alertes.rappel.detail.date'],
    } : {
      aujourdhui: ['alertes.rappel.journee.aujourdhui', 'alertes.rappel.detail.journee.aujourdhui'],
      demain: ['alertes.rappel.journee.demain', 'alertes.rappel.detail.journee.demain'],
      date: ['alertes.rappel.journee.date', 'alertes.rappel.detail.journee.date'],
    })[when];
    const message = detail
      ? { title: translate(locale, 'alertes.rappel.detail', { name: task.name }), body: translate(locale, keys[1], values) }
      : { title: translate(locale, keys[0], values), body: translate(locale, 'alertes.dans', { list: list.name }) };
    return buildMessage({ ...message, navigate: listUrl(list.id), tag: `rappel-${task.id}`, locale });
  }
  // Ligne de la page Notifications d'un rappel : toujours le nom de la
  // tâche ; « aujourd'hui », « demain » ou la date, par rapport au jour du rappel
  function reminderEntry(task, list, today) {
    const when = task.due_date === today ? 'today' : task.due_date === dayShift(today, 1) ? 'tomorrow' : 'date';
    return {
      category: 'due',
      textKey: 'reminder',
      params: { name: task.name, list: list.name, time: task.due_time ?? null, date: task.due_date, when },
      targetType: 'item',
      targetId: task.id,
    };
  }
  // Appelé chaque minute (et une fois au démarrage), même sans LISTO_PUSH
  async function runReminders() {
    const now = ctx.now();
    const today = localDay(new Date(now));
    const work = [];
    const stamp = new Date(now).toISOString();
    for (const task of q.reminderTasks.all({ from: dayShift(today, -1), to: dayShift(today, 8) })) {
      // Moments atteints, de moins de 30 minutes, pas antérieurs au dernier
      // changement (reminders_set_at) ; deux règles au même moment : une clé
      const setAt = task.reminders_set_at ? Date.parse(task.reminders_set_at) : 0;
      const moments = [...new Set(reminderMoments(readReminders(task.reminders), task.due_date, task.due_time)
        .filter((at) => at <= now && now - at <= REMIND_LATE_MS && at >= setAt)
        .map(momentKey))];
      for (const moment of moments) {
        // Noté AVANT tout envoi : jamais deux fois le même moment
        if (!q.claimReminder.run({ itemId: task.id, moment, now: stamp }).changes) continue;
        // Destinataires : la personne à qui elle est attribuée, sinon les membres
        // (plusieurs personnes : chacune ; chacun son tour : celle de cette fois)
        const people = task.assign_enabled === 1 ? assigneesOf({ assignMode: task.assign_mode, assignPeople: parsePeople(task.assign_people), assignedTo: task.assigned_to }) : [];
        const recipients = people.length ? people : q.members.all(task.list_id);
        for (const userId of recipients) {
          const list = allowed(userId, task.list_id, 'due');
          if (!list) continue;
          work.push(deliver(userId, reminderEntry(task, list, today), () => reminderMessage(task, list, settingsOf(userId).detail, today, localeOf(userId))));
        }
      }
    }
    // Moments remis depuis plus de 60 jours : plus utiles
    q.purgeItemReminders.run(new Date(now - 60 * 24 * HOUR).toISOString());
    // Rappels des rendez-vous de l'Agenda : choisis (et notés, une fois par
    // fois et par signature) par server/appointments.js ; ici, les réglages
    // de chacun (catégorie « Échéances », rendez-vous dont il a coupé les
    // notifications)
    for (const reminder of ctx.appointments?.takeReminders(now) ?? []) {
      const seen = ctx.appointments.visibleTo(reminder.userId, reminder.appointmentId);
      if (!seen || seen.state.muted_push === 1 || !settingsOf(reminder.userId).due) continue;
      const occurrence = occurrenceAt(seriesFromRow(seen.row), reminder.occurrence);
      if (!occurrence) continue;
      work.push(deliver(reminder.userId, appointmentReminderEntry(seen.row.id, occurrence, today), () => appointmentReminderMessage(seen.row.id, occurrence, settingsOf(reminder.userId).detail, today, localeOf(reminder.userId))));
    }
    // Rappels des cartes : choisis (et notés, une fois par signature) par
    // server/projects.js ; ici, les réglages de chacun
    for (const reminder of ctx.projects?.takeCardReminders(now) ?? []) {
      const project = allowedProject(reminder.userId, reminder.projectId, 'due');
      const card = project ? q.liveCard.get(reminder.cardId, project.id) : null;
      if (!card) continue;
      work.push(deliver(reminder.userId, cardReminderEntry(card, today), () => cardReminderMessage(card, project, settingsOf(reminder.userId).detail, today, localeOf(reminder.userId))));
    }
    await Promise.all(work);
  }

  // Rappel d'une carte : page Notifications (le titre de la carte n'est pas
  // gardé : relu à l'affichage) ; téléphone : comme une tâche (sans le
  // détail, « une carte »)
  function cardReminderEntry(card, today) {
    const when = card.due_date === today ? 'today' : card.due_date === dayShift(today, 1) ? 'tomorrow' : 'date';
    return { category: 'due', textKey: 'card.reminder', params: { time: card.due_time ?? null, date: card.due_date, when }, targetType: 'card', targetId: card.id };
  }
  function cardReminderMessage(card, project, detail, today, locale) {
    const time = timeLabel(card.due_time, { locale });
    const when = card.due_date === today ? 'aujourdhui' : card.due_date === dayShift(today, 1) ? 'demain' : 'date';
    const [y, m, d] = card.due_date.split('-').map(Number);
    const date = formatDate(new Date(Date.UTC(y, m - 1, d)), { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }, { locale });
    const values = { time, date, list: project.name, project: project.name };
    // Sans heure (rappel « à une heure précise » d'une carte avec une date
    // seulement) : les textes sans l'heure
    const keys = (time ? {
      aujourdhui: ['alertes.carte.rappel.aujourdhui', 'alertes.rappel.detail.aujourdhui'],
      demain: ['alertes.carte.rappel.demain', 'alertes.rappel.detail.demain'],
      date: ['alertes.carte.rappel.date', 'alertes.rappel.detail.date'],
    } : {
      aujourdhui: ['alertes.carte.rappel.journee.aujourdhui', 'alertes.rappel.detail.journee.aujourdhui'],
      demain: ['alertes.carte.rappel.journee.demain', 'alertes.rappel.detail.journee.demain'],
      date: ['alertes.carte.rappel.journee.date', 'alertes.rappel.detail.journee.date'],
    })[when];
    const message = detail
      ? { title: translate(locale, 'alertes.rappel.detail', { name: card.title }), body: translate(locale, keys[1], values) }
      : { title: translate(locale, keys[0], values), body: translate(locale, 'alertes.carte.dansProjet', values) };
    return buildMessage({ ...message, navigate: cardUrl(project.id, card.id), tag: `rappel-carte-${card.id}`, locale });
  }

  // Vérifications régulières (arrêtées avec Listo) : groupes toutes les 5 s,
  // résumé des échéances chaque minute, et une première fois peu après le
  // démarrage (serveur redémarré après 8 h)
  // Une erreur inattendue est écrite dans la console, sans contenu (audit
  // OPS-04 : avant, elle passait sans laisser de trace) ; les vérifications
  // suivantes continuent
  const failed = (task) => reportTaskError(ctx.config, task);
  const timer = setInterval(() => { flushDue().catch(failed('notifications')); }, FLUSH_EVERY_MS);
  // À l'arrêt de Listo (server/index.js) : les groupes en attente partent
  // tout de suite, sans attendre leur minute ; au plus `limitMs` (Docker
  // laisse 10 s avant de forcer l'arrêt), puis l'arrêt continue quoi qu'il
  // arrive. Les notifications déjà écrites dans la page Notifications le
  // restent ; seul l'envoi au téléphone peut être interrompu.
  async function flushAll(limitMs = 4000) {
    let timeout;
    const late = new Promise((resolve) => { timeout = setTimeout(resolve, limitMs); timeout.unref?.(); });
    try {
      await Promise.race([flushDue(0).catch(failed('notifications')), late]);
    } finally {
      clearTimeout(timeout);
    }
  }
  timer.unref?.();
  const digestTimer = setInterval(() => {
    runDigest().catch(failed('digest'));
    runReminders().catch(failed('reminders'));
  }, DIGEST_EVERY_MS);
  digestTimer.unref?.();
  const firstDigest = setTimeout(() => {
    runDigest().catch(failed('digest'));
    runReminders().catch(failed('reminders'));
  }, 5000);
  firstDigest.unref?.();

  return {
    activity, assigned, wish, sharing, flushDue, flushAll, runDigest, runReminders, settingsOf, setSettings, mutedLists, setMuted, isMember,
    noteChanged, noteShared, mutedNotes, setNoteMuted, seesNote, projectActivity, projectShared, appointmentChanged, appointmentShared,
    pending: () => groups.size + noteGroups.size + projectGroups.size + cardGroups.size + appointmentGroups.size,
    prune: () => {
      for (const [userId, times] of sentAt) if (!times.some((t) => t > ctx.now() - HOUR)) sentAt.delete(userId);
      for (const [key, at] of noteSentAt) if (ctx.now() - at >= NOTE_QUIET_MS) noteSentAt.delete(key);
      for (const [key, at] of projectSentAt) if (ctx.now() - at >= NOTE_QUIET_MS) projectSentAt.delete(key);
      for (const [key, at] of appointmentSentAt) if (ctx.now() - at >= NOTE_QUIET_MS) appointmentSentAt.delete(key);
      for (const [key, at] of visitorWishSeen) if (ctx.now() - at >= HOUR) visitorWishSeen.delete(key);
      for (const [key, times] of visitorWishAt) if (!times.some((t) => t > ctx.now() - HOUR)) visitorWishAt.delete(key);
    },
    stop: () => {
      clearInterval(timer);
      clearInterval(digestTimer);
      clearTimeout(firstDigest);
    },
  };
}
