// Rendez-vous de l'Agenda : droits, opérations, partage, synchronisation,
// rappels et ménage (docs/cadrage-agenda.md, étape 2, migration 55 ;
// décisions du propriétaire du 1er décembre 2026).
//
// Règle d'or, comme pour les listes, les notes et les projets : chaque
// opération relit le rendez-vous dans la base et vérifie le droit du compte
// connecté avec UNE seule fonction, appointmentAccess. Un rendez-vous
// inconnu, ou qu'on n'a pas le droit de voir, reçoit exactement la même
// réponse (404 « Rendez-vous introuvable. ») : l'Admin n'a aucun droit sur
// les rendez-vous des autres. Un membre dont le droit ne suffit pas reçoit
// 403, avec un message qui dit pourquoi. Une fois (« exception ») est
// toujours cherchée DANS son rendez-vous.
//
// Droits (public/js/appointments.js, appointmentRights) : propriétaire
// (tout, partager et supprimer compris), « Peut modifier » (les champs et la
// répétition, jamais partager ni supprimer), « Lecture seule » (lire).
// Chacun, sauf le propriétaire, peut quitter le rendez-vous. Un rendez-vous
// dans la corbeille n'est visible que de son propriétaire, et seulement pour
// le restaurer ou l'effacer. Un INVITÉ ne voit que SES rendez-vous : il ne
// partage jamais, et personne ne partage avec lui (il n'est pas dans
// l'annuaire de la famille ; l'Admin, qui le voit, reçoit un refus nommé).
// Le rendez-vous d'un invité n'est vu que de lui, même s'il l'avait partagé
// quand il était Utilisateur (décision du 1er décembre 2026) : ses membres
// n'y ont plus accès, par aucun chemin (synchronisation, opérations,
// notifications, rappels, temps réel, assistants IA). Rien n'est effacé :
// redevenu Utilisateur, ses partages reviennent.
//
// Agenda non utilisé (interrupteur « Agenda » de la personne, ou case
// « Agenda » de l'Admin pour un invité : server/features.js,
// agendaRefusal) : rien des rendez-vous n'est envoyé, toute opération et
// toute route sont refusées (403). Rien n'est effacé.
//
// Répétitions (public/js/appointments.js) : « Ce rendez-vous seulement »
// écrit une exception (fois modifiée ou supprimée) ; « Celui-ci et les
// suivants » arrête la série la veille et crée une nouvelle série (mêmes
// personnes, mêmes réglages à chacun) ; « Tous » modifie la série (les
// exceptions dont la date existe encore sont gardées).
//
// Ce qui est propre à chaque personne (appointment_user_state : dernière
// version vue, deux sourdines) n'est jamais transmis à une autre et
// s'efface quand elle perd l'accès.
//
// Le titre, le lieu et la note d'un rendez-vous ne sont jamais écrits dans
// le journal de sécurité ni dans la page Notifications (relus à
// l'affichage). Les dates sont posées ici, par le serveur.

import {
  APPOINTMENTS_MAX, APPOINTMENT_TITLE_MAX, APPOINTMENT_MEMBERS_MAX, APPOINTMENT_ACCESS, APPOINTMENT_TRASH_DAYS, APPOINTMENT_SCOPES, EXCEPTIONS_MAX,
  SERIES_FIELDS, OCCURRENCE_FIELDS, isUuid, isDate, plusDays, cleanFields, withChanges, appointmentProblem, occurrenceProblem,
  isSeriesDate, indexOfDate, occurrenceAt, occurrencesBetween, occurrenceCount, repeats, occurrenceReminderMoments, countOn,
} from '../public/js/appointments.js';
import { readReminders, remindersText, sortReminders, momentKey } from '../public/js/reminders.js';
import { accountRole, mayShareOwn, mayReceiveAppointments } from '../public/js/access.js';
import { createDirectory } from './directory.js';
import { createFeatures } from './features.js';

const DAY = 24 * 60 * 60 * 1000;
// Rappel encore remis jusqu'à 30 minutes après son moment (serveur arrêté
// au bon moment), sinon abandonné, comme les tâches
const REMIND_LATE_MS = 30 * 60 * 1000;

// Refus (noms des textes, public/js/i18n/fr/ops.js)
export const APPOINTMENT_NOT_FOUND = 'ops.rdvIntrouvable';
export const OCCURRENCE_NOT_FOUND = 'ops.rdvFoisIntrouvable';
export const APPOINTMENT_READ_ONLY = 'ops.rdvLectureSeule';
export const APPOINTMENT_OWNER_ONLY = 'ops.rdvProprietaireSeulement';
// Opérations des rendez-vous qui écrivent : comptées par un plafond (route
// POST /api/ops)
export const APPOINTMENT_WRITES = ['appointment.create', 'appointment.update', 'appointment.delete', 'appointment.restore', 'appointment.leave'];
// Droit écrit dans le journal de sécurité, toujours en anglais
const JOURNAL_ACCESS = { modification: 'edit', lecture: 'read' };

// Le propriétaire de ce rendez-vous peut-il le partager ? owner : sa ligne
// de la table users (role, guest). Non pour un invité (même devenu invité
// après avoir partagé) : son rendez-vous n'est alors vu que de lui.
export const ownerShares = (owner) => mayShareOwn(accountRole(owner));

// Droit d'un compte sur un rendez-vous : 'owner', 'edit', 'read' ou null
// (aucun : traité comme inconnu). LE seul contrôle, utilisé par toutes les
// opérations, les routes, la synchronisation, les notifications, les
// rappels et le temps réel. user : sa ligne de la table users (id, role,
// guest) ; row : la ligne du rendez-vous, avec member_access, le droit de
// CE compte dans appointment_members (lu par la même requête) ; owner : la
// ligne de la table users du propriétaire (role, guest ; absente : traitée
// comme un invité, donc aucun accès pour les membres). Dans la corbeille :
// visible de son propriétaire seulement. Un invité ne voit que les siens,
// et ceux d'un invité ne sont vus que de lui.
export function appointmentAccess(user, row, owner) {
  if (!user || !row) return null;
  if (row.owner_id === user.id) return 'owner';
  if (row.deleted_at || !mayReceiveAppointments(accountRole(user)) || !ownerShares(owner)) return null;
  if (row.member_access === 'modification') return 'edit';
  if (row.member_access === 'lecture') return 'read';
  return null;
}

// Ligne de la base -> rendez-vous des règles communes (appointments.js)
export function seriesOf(row, exceptions = []) {
  return {
    id: row.id,
    title: row.title,
    date: row.date,
    // Nombre de jours (1 : le même jour ; migration 67)
    days: row.days ?? 1,
    allDay: row.all_day === 1,
    start: row.start_time ?? null,
    end: row.end_time ?? null,
    place: row.place ?? '',
    note: row.note ?? '',
    // '2week' n'existe plus après la migration 57 : lu, par prudence, comme
    // des semaines tous les 2
    repeat: row.repeat === '2week' ? 'week' : row.repeat ?? null,
    repeatInterval: (row.repeat_interval ?? 1) * (row.repeat === '2week' ? 2 : 1),
    repeatUntil: row.repeat_until ?? null,
    repeatCount: row.repeat_count ?? null,
    // Rappels : jusqu'à deux règles, du plus tôt au plus tard
    // (public/js/reminders.js ; [] : aucun)
    reminders: readReminders(row.reminders),
    exceptions,
  };
}

// Ligne d'exception -> exception des règles communes (champs absents :
// ceux de la série)
export function exceptionOf(row) {
  const out = { date: row.date, deleted: row.deleted === 1 };
  if (row.title !== null) out.title = row.title;
  if (row.new_date !== null) out.newDate = row.new_date;
  if (row.days !== null && row.days !== undefined) out.days = row.days;
  if (row.all_day !== null) out.allDay = row.all_day === 1;
  if (row.start_time !== null) out.start = row.start_time;
  if (row.end_time !== null) out.end = row.end_time;
  if (row.place !== null) out.place = row.place;
  if (row.note !== null) out.note = row.note;
  return out;
}

export function createAppointmentService(ctx, { OpError }) {
  const { db } = ctx;
  const directory = ctx.directory ?? (ctx.directory = createDirectory(db));
  const features = ctx.features ?? (ctx.features = createFeatures(db));
  const nowIso = () => new Date(ctx.now()).toISOString();
  const purgeLimit = () => new Date(ctx.now() - APPOINTMENT_TRASH_DAYS * DAY).toISOString();

  const q = {
    // Un rendez-vous, avec le droit de CE compte (member_access)
    forUser: db.prepare(`SELECT appointments.*,
        (SELECT access FROM appointment_members m WHERE m.appointment_id = appointments.id AND m.user_id = :userId) AS member_access
      FROM appointments WHERE appointments.id = :id`),
    row: db.prepare('SELECT * FROM appointments WHERE id = ?'),
    countMine: db.prepare('SELECT COUNT(*) FROM appointments WHERE owner_id = ?').pluck(),
    insert: db.prepare(`INSERT INTO appointments (id, owner_id, title, date, days, all_day, start_time, end_time, place, note, repeat, repeat_interval, repeat_until, repeat_count, reminders,
        reminders_set_at, version, created_at, updated_at, updated_by, changed_at)
      VALUES (:id, :ownerId, :title, :date, :days, :allDay, :start, :end, :place, :note, :repeat, :repeatInterval, :repeatUntil, :repeatCount, :reminders, :now, 1, :now, :now, :by, :now)`),
    update: db.prepare(`UPDATE appointments SET title = :title, date = :date, days = :days, all_day = :allDay, start_time = :start, end_time = :end, place = :place, note = :note,
        repeat = :repeat, repeat_interval = :repeatInterval, repeat_until = :repeatUntil, repeat_count = :repeatCount, reminders = :reminders,
        version = version + 1, updated_at = :now, updated_by = :by, changed_at = :now WHERE id = :id`),
    // Les fois ou leurs rappels ont changé : les rappels sont datés de
    // nouveau (un moment déjà passé ne part jamais, docs/cadrage-rappels.md 4.2)
    remindersMoved: db.prepare('UPDATE appointments SET reminders_set_at = ? WHERE id = ?'),
    // Une exception a changé : nouvelle version, sans toucher aux champs
    bump: db.prepare('UPDATE appointments SET version = version + 1, updated_at = :now, updated_by = :by, changed_at = :now WHERE id = :id'),
    trash: db.prepare('UPDATE appointments SET deleted_at = :now, deleted_by = :by, version = version + 1, updated_at = :now, updated_by = :by, changed_at = :now WHERE id = :id'),
    untrash: db.prepare('UPDATE appointments SET deleted_at = NULL, deleted_by = NULL, changed_at = ? WHERE id = ?'),
    // Le partage a changé : le rendez-vous revient dans la synchronisation
    // de ses membres, sans changer sa date de modification
    touch: db.prepare('UPDATE appointments SET changed_at = ? WHERE id = ?'),
    erase: db.prepare('DELETE FROM appointments WHERE id = ?'),
    exceptions: db.prepare('SELECT * FROM appointment_exceptions WHERE appointment_id = ? ORDER BY date'),
    exception: db.prepare('SELECT * FROM appointment_exceptions WHERE appointment_id = ? AND date = ?'),
    countExceptions: db.prepare('SELECT COUNT(*) FROM appointment_exceptions WHERE appointment_id = ?').pluck(),
    putException: db.prepare(`INSERT INTO appointment_exceptions (appointment_id, date, deleted, title, new_date, days, all_day, start_time, end_time, place, note, updated_at)
      VALUES (:id, :date, :deleted, :title, :newDate, :days, :allDay, :start, :end, :place, :note, :now)
      ON CONFLICT (appointment_id, date) DO UPDATE SET deleted = :deleted, title = :title, new_date = :newDate, days = :days, all_day = :allDay,
        start_time = :start, end_time = :end, place = :place, note = :note, updated_at = :now`),
    dropException: db.prepare('DELETE FROM appointment_exceptions WHERE appointment_id = ? AND date = ?'),
    userName: db.prepare('SELECT display_name FROM users WHERE id = ?').pluck(),
    user: db.prepare('SELECT id, username, display_name, active, role, guest FROM users WHERE id = ?'),
    members: db.prepare(`SELECT users.id, users.username, users.display_name, users.active, m.access
      FROM appointment_members m JOIN users ON users.id = m.user_id WHERE m.appointment_id = ?`),
    addMember: db.prepare('INSERT INTO appointment_members (appointment_id, user_id, access, added_at) VALUES (?, ?, ?, ?)'),
    removeMember: db.prepare('DELETE FROM appointment_members WHERE appointment_id = ? AND user_id = ?'),
    setAccess: db.prepare('UPDATE appointment_members SET access = ? WHERE appointment_id = ? AND user_id = ?'),
    state: db.prepare('SELECT last_seen_version, muted_news, muted_push FROM appointment_user_state WHERE appointment_id = ? AND user_id = ?'),
    states: db.prepare('SELECT * FROM appointment_user_state WHERE appointment_id = ?'),
    setSeen: db.prepare(`INSERT INTO appointment_user_state (appointment_id, user_id, last_seen_version) VALUES (:id, :userId, :version)
      ON CONFLICT (appointment_id, user_id) DO UPDATE SET last_seen_version = MAX(last_seen_version, :version)`),
    setMutes: db.prepare(`INSERT INTO appointment_user_state (appointment_id, user_id, muted_news, muted_push) VALUES (:id, :userId, :news, :push)
      ON CONFLICT (appointment_id, user_id) DO UPDATE SET muted_news = :news, muted_push = :push`),
    copyState: db.prepare(`INSERT INTO appointment_user_state (appointment_id, user_id, last_seen_version, muted_news, muted_push)
      VALUES (?, ?, 0, ?, ?)`),
    dropState: db.prepare('DELETE FROM appointment_user_state WHERE appointment_id = ? AND user_id = ?'),
    dropReminders: db.prepare('DELETE FROM appointment_reminders WHERE appointment_id = ? AND user_id = ?'),
    newsEnabled: db.prepare('SELECT news_enabled FROM users WHERE id = ?').pluck(),
    allNames: db.prepare('SELECT id, display_name FROM users'),
    // Ce que je vois : les miens (corbeille comprise) et ceux qu'on m'a
    // partagés (hors corbeille)
    visible: db.prepare(`SELECT appointments.*, m.access AS member_access
      FROM appointments LEFT JOIN appointment_members m ON m.appointment_id = appointments.id AND m.user_id = :me
      WHERE appointments.owner_id = :me OR (m.user_id IS NOT NULL AND appointments.deleted_at IS NULL)`),
    myStates: db.prepare('SELECT * FROM appointment_user_state WHERE user_id = ?'),
    // Rappels : rendez-vous présents avec des rappels
    withReminder: db.prepare('SELECT * FROM appointments WHERE deleted_at IS NULL AND reminders IS NOT NULL'),
    // « Ce moment de cette fois remis à cette personne » : noté AVANT la
    // remise ; changes = 0 : déjà fait
    claimReminder: db.prepare(`INSERT INTO appointment_reminders (appointment_id, user_id, occurrence, moment, sent_at)
      VALUES (:id, :userId, :occurrence, :moment, :now)
      ON CONFLICT (appointment_id, user_id, occurrence, moment) DO NOTHING`),
  };

  // --- Après l'écriture réussie : temps réel, notifications, journal ---
  // Rien de tout cela n'est fait si l'opération est refusée (clearNotify)
  const touched = new Set();
  const changedFor = (userId) => touched.add(userId);
  // Temps réel (« event: appointment », sans données) : seulement ceux qui
  // le voient (peopleOf), jamais un membre devenu invité ni ceux d'un
  // rendez-vous dont le propriétaire est devenu invité
  const changedForAppointment = (row) => {
    for (const id of peopleOf(row)) changedFor(id);
  };
  const pending = [];  // notifications (server/notify.js)
  const journal = [];  // lignes du journal de sécurité
  function flushNotify() {
    if (touched.size) ctx.events?.notifyAppointments?.([...touched]);
    touched.clear();
    for (const [type, fields] of journal.splice(0)) ctx.audit(type, fields);
    for (const entry of pending.splice(0)) ctx.notify?.appointmentChanged?.(entry);
  }
  const clearNotify = () => {
    touched.clear();
    pending.length = 0;
    journal.length = 0;
  };
  // Le propriétaire d'un rendez-vous (sa ligne de users : id, role, guest)
  // et LE contrôle appliqué à un compte : appointmentAccess, avec lui
  const ownerOf = (row) => q.user.get(row.owner_id);
  const accessOf = (user, row) => (row ? appointmentAccess(user, row, ownerOf(row)) : null);
  // Personnes qui voient le rendez-vous, corbeille mise à part : le
  // propriétaire et les membres à qui appointmentAccess donne un droit
  // (jamais un membre devenu invité, ni aucun membre quand le propriétaire
  // est devenu invité). Celles qu'une modification ou une annulation peut
  // prévenir (relues à l'envoi) et que le temps réel avertit.
  function peopleOf(row) {
    const owner = ownerOf(row);
    const present = { ...row, deleted_at: null };
    const people = [row.owner_id];
    for (const member of q.members.all(row.id)) {
      if (appointmentAccess(q.user.get(member.id), { ...present, member_access: member.access }, owner)) people.push(member.id);
    }
    return people;
  }

  // --- Petits outils ---

  function requireUuid(value, key = 'ops.identifiantInvalide') {
    if (!isUuid(value)) throw new OpError(400, key);
    return value.toLowerCase();
  }

  // LE contrôle des fonctions (server/features.js) : Agenda utilisé ?
  function requireAgenda(user) {
    const refusal = features.agendaRefusal(user.id);
    if (refusal) throw new OpError(403, refusal);
  }

  // Rendez-vous que le compte voit, avec son droit ; sinon 404 comme un
  // rendez-vous inconnu. trashed : il peut être dans la corbeille
  // (restaurer, effacer : propriétaire) ; sinon un rendez-vous dans la
  // corbeille est inconnu, même de son propriétaire.
  function appointmentFor(user, id, { trashed = false } = {}) {
    requireAgenda(user);
    const row = q.forUser.get({ userId: user.id, id: requireUuid(id) });
    const access = accessOf(user, row);
    if (!access || (row.deleted_at && !trashed)) throw new OpError(404, APPOINTMENT_NOT_FOUND);
    return { row, access };
  }
  const deny = (access) => new OpError(403, access === 'read' ? APPOINTMENT_READ_ONLY : APPOINTMENT_OWNER_ONLY);

  const exceptionsOf = (id) => q.exceptions.all(id).map(exceptionOf);
  const seriesOfRow = (row) => seriesOf(row, exceptionsOf(row.id));
  // Colonnes d'un rendez-vous (règles communes -> base)
  const columns = (a) => ({
    title: a.title, date: a.date, days: a.days ?? 1, allDay: a.allDay ? 1 : 0, start: a.allDay ? null : a.start, end: a.allDay ? null : a.end ?? null,
    place: a.place, note: a.note, repeat: a.repeat, repeatInterval: a.repeat ? a.repeatInterval ?? 1 : 1, repeatUntil: a.repeatUntil, repeatCount: a.repeatCount,
    // Rappels gardés du plus tôt au plus tard
    reminders: remindersText(sortReminders(a.reminders ?? [], { time: a.allDay ? null : a.start })),
  });
  // Une modification touche-t-elle aux fois ou aux rappels ? (date, heures,
  // « Toute la journée », répétition, rappels)
  const MOMENT_FIELDS = ['date', 'allDay', 'start', 'repeat', 'repeatInterval', 'repeatUntil', 'repeatCount', 'reminders', 'remindBefore'];
  const movesReminders = (changes) => MOMENT_FIELDS.some((name) => Object.hasOwn(changes, name));
  const markSeen = (id, userId, version) => q.setSeen.run({ id, userId, version });

  // Champs reçus : SEULEMENT les champs connus ; rien à modifier : refus
  function changesOf(op, allowed) {
    const changes = cleanFields(op.fields, allowed);
    if (!Object.keys(changes).length) throw new OpError(400, 'ops.rienAModifier');
    return changes;
  }
  // (le texte « titre trop long » dit le nombre de caractères permis)
  const check = (problem) => {
    if (problem) throw new OpError(400, problem, problem === 'ops.rdv.titreTropLong' ? { max: APPOINTMENT_TITLE_MAX } : {});
  };
  // Portée et fois visée d'une modification ou d'une suppression
  function scopeOf(op, series) {
    const scope = op.scope ?? 'all';
    if (!APPOINTMENT_SCOPES.includes(scope)) throw new OpError(400, 'ops.rdvPorteeInvalide');
    // Rendez-vous qui ne se répète pas : toujours « Tous »
    if (!repeats(series) || scope === 'all') return { scope: 'all', occurrence: null };
    if (!isDate(op.occurrence) || !isSeriesDate(series, op.occurrence)) throw new OpError(404, OCCURRENCE_NOT_FOUND);
    // « Celui-ci et les suivants » depuis la première fois : tous
    if (scope === 'following' && op.occurrence === series.date) return { scope: 'all', occurrence: null };
    return { scope, occurrence: op.occurrence };
  }

  // Fin d'une série la veille de « occurrence » (« Celui-ci et les
  // suivants ») : ses exceptions de cette date et après partent
  function endSeriesBefore(row, occurrence, user, now) {
    const series = seriesOfRow(row);
    const ended = { ...series, repeatUntil: plusDays(occurrence, -1), repeatCount: null };
    q.update.run({ id: row.id, ...columns(ended), now, by: user.id });
    for (const exception of series.exceptions) if (exception.date >= occurrence) q.dropException.run(row.id, exception.date);
    return series;
  }

  // Écrit l'exception d'une fois (« Ce rendez-vous seulement ») : les
  // champs donnés remplacent ceux déjà gardés pour cette fois
  function writeException(row, original, { deleted = false, changes = {} }, now) {
    const before = q.exception.get(row.id, original);
    if (!before && q.countExceptions.get(row.id) >= EXCEPTIONS_MAX) throw new OpError(400, 'ops.rdvTropDeFois', { max: EXCEPTIONS_MAX });
    const keep = (column) => (before && !deleted ? before[column] : null);
    const set = (name, column, value) => (Object.hasOwn(changes, name) ? value : keep(column));
    q.putException.run({
      id: row.id,
      date: original,
      deleted: deleted ? 1 : 0,
      title: deleted ? null : set('title', 'title', changes.title),
      newDate: deleted ? null : set('date', 'new_date', changes.date === original ? null : changes.date),
      days: deleted ? null : set('days', 'days', changes.days ?? null),
      allDay: deleted ? null : set('allDay', 'all_day', changes.allDay === undefined ? null : changes.allDay ? 1 : 0),
      start: deleted ? null : set('start', 'start_time', changes.start ?? null),
      end: deleted ? null : set('end', 'end_time', changes.end ?? ''),
      place: deleted ? null : set('place', 'place', changes.place ?? ''),
      note: deleted ? null : set('note', 'note', changes.note ?? ''),
      now,
    });
  }

  // --- Ce que reçoit le téléphone, champ par champ ---

  // Personnes du rendez-vous, le propriétaire d'abord (identifiant, prénom,
  // compte actif, droit) : les membres d'une chose partagée se voient.
  // Propriétaire devenu invité : lui seul (ses anciens membres n'y ont plus
  // accès, et un invité ne voit personne)
  function membersOf(row, names, owner) {
    const people = owner ? [{ id: owner.id, displayName: owner.display_name, active: owner.active === 1, isOwner: true, access: 'modification' }] : [];
    if (!ownerShares(owner)) return people;
    for (const m of q.members.all(row.id)) people.push({ id: m.id, displayName: names?.get(m.id) ?? m.display_name, active: m.active === 1, isOwner: false, access: m.access });
    return people;
  }

  // Jamais les réglages à soi d'une autre personne
  function describe(row, user, names = null) {
    const owner = ownerOf(row);
    const access = appointmentAccess(user, row, owner);
    const series = seriesOfRow(row);
    // Prénom de l'auteur de la dernière modification : pour le rendez-vous
    // d'un invité, seulement le sien (il ne voit personne)
    const by = row.updated_by && (ownerShares(owner) || row.updated_by === row.owner_id) ? row.updated_by : null;
    return {
      id: row.id,
      title: series.title,
      date: series.date,
      days: series.days,
      allDay: series.allDay,
      start: series.start,
      end: series.end,
      place: series.place,
      note: series.note,
      repeat: series.repeat,
      repeatInterval: series.repeatInterval,
      repeatUntil: series.repeatUntil,
      repeatCount: series.repeatCount,
      reminders: series.reminders,
      exceptions: series.exceptions,
      version: row.version,
      ownerId: row.owner_id,
      access,
      members: membersOf(row, names, owner),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      updatedBy: by,
      updatedByName: by ? (names?.get(by) ?? q.userName.get(by) ?? null) : null,
      deletedAt: row.deleted_at ?? null,
    };
  }

  // --- Les opérations (appliquées par la file de server/lists.js) ---
  // meta.source : 'app' ou 'mcp' (journal : via=mcp)
  const via = (meta) => (meta?.source === 'mcp' ? { via: 'mcp' } : {});

  const handlers = {
    // Nouveau rendez-vous : le créateur en est le propriétaire ; il n'est
    // partagé avec personne (les personnes : route du partage, en ligne)
    'appointment.create'(user, op) {
      requireAgenda(user);
      const id = requireUuid(op.appointmentId);
      if (q.row.get(id)) throw new OpError(409, 'ops.rdvExisteDeja');
      if (q.countMine.get(user.id) >= APPOINTMENTS_MAX) throw new OpError(400, 'ops.rdvLimite', { max: APPOINTMENTS_MAX });
      const base = { title: '', date: null, days: 1, allDay: false, start: null, end: null, place: '', note: '', repeat: null, repeatInterval: 1, repeatUntil: null, repeatCount: null, reminders: [] };
      const appointment = withChanges(base, cleanFields(op.fields, SERIES_FIELDS));
      check(appointmentProblem(appointment));
      const now = nowIso();
      q.insert.run({ id, ownerId: user.id, ...columns(appointment), now, by: user.id });
      markSeen(id, user.id, 1);
      changedFor(user.id);
      return { version: 1 };
    },

    // Modifier (propriétaire ou « Peut modifier ») : fields, les champs
    // changés seulement (la dernière modification reçue gagne, champ par
    // champ) ; scope 'all' (la série), 'this' (une fois : occurrence, sa
    // date d'origine) ou 'following' (cette fois et les suivantes :
    // newAppointmentId, l'identifiant de la nouvelle série, créé par le
    // téléphone pour marcher hors ligne)
    'appointment.update'(user, op) {
      const { row, access } = appointmentFor(user, op.appointmentId);
      if (access === 'read') throw deny(access);
      const series = seriesOfRow(row);
      const { scope, occurrence } = scopeOf(op, series);
      const now = nowIso();
      if (scope === 'this') {
        const changes = changesOf(op, OCCURRENCE_FIELDS);
        const current = occurrenceAt(series, occurrence);
        if (!current) throw new OpError(404, OCCURRENCE_NOT_FOUND);
        const next = withChanges({ ...current, repeat: null, reminders: [] }, changes);
        check(occurrenceProblem(next));
        const exact = { ...changes };
        if (next.allDay) {
          exact.start = null;
          exact.end = '';
        }
        writeException(row, occurrence, { changes: exact }, now);
        q.bump.run({ id: row.id, now, by: user.id });
        if (movesReminders(changes)) q.remindersMoved.run(now, row.id);
      } else if (scope === 'following') {
        const newId = requireUuid(op.newAppointmentId);
        if (q.row.get(newId)) throw new OpError(409, 'ops.rdvExisteDeja');
        if (q.countMine.get(row.owner_id) >= APPOINTMENTS_MAX) throw new OpError(400, 'ops.rdvLimite', { max: APPOINTMENTS_MAX });
        const changes = changesOf(op, SERIES_FIELDS);
        // La nouvelle série : la même, à partir de cette fois (« après N
        // fois » : ce qui reste), puis les champs changés
        const remaining = series.repeatCount ? series.repeatCount - indexOfDate(series.date, series.repeat, occurrence, series.repeatInterval) : null;
        const start = { ...series, date: occurrence, repeatCount: remaining !== null && remaining >= 2 ? remaining : null };
        if (remaining !== null && remaining < 2) Object.assign(start, { repeat: null, repeatUntil: null });
        const fresh = withChanges(start, changes);
        check(appointmentProblem(fresh));
        endSeriesBefore(row, occurrence, user, now);
        q.insert.run({ id: newId, ownerId: row.owner_id, ...columns(fresh), now, by: user.id });
        q.remindersMoved.run(now, row.id);
        // Les exceptions de cette fois et après suivent, si leur date est
        // encore une fois de la nouvelle série
        for (const exception of series.exceptions) {
          if (exception.date < occurrence || !isSeriesDate(fresh, exception.date)) continue;
          q.putException.run({
            id: newId, date: exception.date, deleted: exception.deleted ? 1 : 0, title: exception.title ?? null, newDate: exception.newDate ?? null, days: exception.days ?? null,
            allDay: exception.allDay === undefined ? null : exception.allDay ? 1 : 0, start: exception.start ?? null, end: exception.end ?? null,
            place: exception.place ?? null, note: exception.note ?? null, now,
          });
        }
        // Mêmes personnes, mêmes droits ; mêmes sourdines pour chacun.
        // Propriétaire devenu invité : ni personnes ni leurs réglages (il ne
        // partage jamais ; ses anciens partages restent sur l'ancienne série)
        const shares = ownerShares(ownerOf(row));
        if (shares) for (const member of q.members.all(row.id)) q.addMember.run(newId, member.id, member.access, now);
        for (const state of q.states.all(row.id)) {
          if (shares || state.user_id === row.owner_id) q.copyState.run(newId, state.user_id, state.muted_news, state.muted_push);
        }
        markSeen(newId, user.id, 1);
        markSeen(row.id, user.id, row.version + 1);
        changedForAppointment(row);
        pending.push({ kind: 'changed', appointmentId: newId, actorId: user.id, version: 1, people: peopleOf(row) });
        pending.push({ kind: 'changed', appointmentId: row.id, actorId: user.id, version: row.version + 1, people: peopleOf(row), quiet: true });
        return { version: row.version + 1, newAppointmentId: newId };
      } else {
        const changes = changesOf(op, SERIES_FIELDS);
        const next = withChanges(series, changes);
        check(appointmentProblem(next));
        q.update.run({ id: row.id, ...columns(next), now, by: user.id });
        if (movesReminders(changes)) q.remindersMoved.run(now, row.id);
        // Les exceptions dont la date n'est plus une fois de la série partent
        for (const exception of series.exceptions) if (!isSeriesDate(next, exception.date)) q.dropException.run(row.id, exception.date);
      }
      markSeen(row.id, user.id, row.version + 1);
      changedForAppointment(row);
      pending.push({ kind: 'changed', appointmentId: row.id, actorId: user.id, version: row.version + 1, people: peopleOf(row) });
      return { version: row.version + 1 };
    },

    // Supprimer (propriétaire) : 'all' met le rendez-vous dans la corbeille
    // (il disparaît pour ses membres) ; 'this' supprime une fois (une
    // exception, que « Modifier › Tous » ne rétablit pas : elle reste
    // supprimée) ; 'following' arrête la série la veille. Déjà dans la
    // corbeille : il est inconnu ici (appointmentFor sans « trashed »), donc
    // refusé 404 « Rendez-vous introuvable. », sans rien changer ; la file
    // d'attente du téléphone oublie alors l'opération renvoyée.
    'appointment.delete'(user, op, meta) {
      const { row, access } = appointmentFor(user, op.appointmentId);
      if (access !== 'owner') throw deny(access);
      const series = seriesOfRow(row);
      const { scope, occurrence } = scopeOf(op, series);
      const now = nowIso();
      const people = peopleOf(row);
      if (scope === 'this') {
        writeException(row, occurrence, { deleted: true }, now);
        q.bump.run({ id: row.id, now, by: user.id });
        pending.push({ kind: 'cancelled', appointmentId: row.id, actorId: user.id, version: row.version + 1, people, date: occurrence });
      } else if (scope === 'following') {
        endSeriesBefore(row, occurrence, user, now);
        pending.push({ kind: 'cancelled', appointmentId: row.id, actorId: user.id, version: row.version + 1, people, date: occurrence, following: true });
      } else {
        // Prévenus de l'annulation : ceux qui le VOYAIENT juste avant (compte
        // actif, Agenda utilisé, droit relu) : après, il est dans la
        // corbeille et personne d'autre que le propriétaire ne le voit
        const seers = people.filter((id) => visibleTo(id, row.id));
        q.trash.run({ id: row.id, now, by: user.id });
        journal.push(['appointment_deleted', { user: user.username, appointment: row.id, ...via(meta) }]);
        pending.push({ kind: 'cancelled', appointmentId: row.id, actorId: user.id, version: row.version + 1, people: seers, date: series.date, all: true });
      }
      markSeen(row.id, user.id, row.version + 1);
      for (const id of people) changedFor(id);
      return {};
    },

    // Restaurer depuis la corbeille (propriétaire, moins de 30 jours) : il
    // revient tel qu'il était, pour ses membres aussi. Déjà restauré :
    // rien ne change (rejouable).
    'appointment.restore'(user, op, meta) {
      const { row, access } = appointmentFor(user, op.appointmentId, { trashed: true });
      if (access !== 'owner') throw deny(access);
      if (row.deleted_at) {
        if (row.deleted_at < purgeLimit()) throw new OpError(404, APPOINTMENT_NOT_FOUND);
        q.untrash.run(nowIso(), row.id);
        changedForAppointment(row);
        journal.push(['appointment_restored', { user: user.username, appointment: row.id, ...via(meta) }]);
      }
      return {};
    },

    // Supprimer définitivement des rendez-vous de MA corbeille
    // (« Supprimer définitivement », « Vider la corbeille » : ids, 1 000 au
    // plus). Un rendez-vous inconnu, d'un autre ou pas dans la corbeille
    // est laissé tel quel (rien n'est dit de lui). Renvoie le nombre effacé.
    'appointment.purge'(user, op, meta) {
      requireAgenda(user);
      if (!Array.isArray(op.appointmentIds) || op.appointmentIds.length === 0 || op.appointmentIds.length > APPOINTMENTS_MAX) throw new OpError(400, 'ops.rdvInvalides');
      let purged = 0;
      for (const value of op.appointmentIds) {
        const row = q.forUser.get({ userId: user.id, id: requireUuid(value) });
        if (accessOf(user, row) !== 'owner' || !row.deleted_at) continue;
        q.erase.run(row.id); // personnes, exceptions, réglages, rappels : effacés avec lui
        journal.push(['appointment_purged', { user: user.username, appointment: row.id, ...via(meta) }]);
        purged += 1;
      }
      if (purged) changedFor(user.id);
      return { purged };
    },

    // Quitter un rendez-vous qu'on m'a partagé (moi seulement ; le
    // propriétaire ne quitte pas le sien : il le supprime). Je perds mes
    // réglages à moi.
    'appointment.leave'(user, op, meta) {
      const { row, access } = appointmentFor(user, op.appointmentId);
      if (access === 'owner') throw new OpError(403, 'ops.rdvProprietaireNePeutPasQuitter');
      q.removeMember.run(row.id, user.id);
      q.dropState.run(row.id, user.id);
      q.dropReminders.run(row.id, user.id);
      q.touch.run(nowIso(), row.id);
      changedForAppointment(row);
      changedFor(user.id);
      journal.push(['appointment_left', { user: user.username, appointment: row.id, ...via(meta) }]);
      return {};
    },

    // Mes réglages à moi, quel que soit mon droit : mutedNews (« Masquer les
    // nouveautés »), mutedPush (« Couper les notifications »), seen (la
    // version que j'ai vue : Nouveautés ; ne fait que monter, jamais au-delà
    // de la version actuelle). Rejouable sans effet.
    'appointment.state'(user, op) {
      const { row } = appointmentFor(user, op.appointmentId);
      const has = (name) => op[name] !== undefined;
      if (!has('mutedNews') && !has('mutedPush') && !has('seen')) throw new OpError(400, 'ops.rienAModifier');
      if ((has('mutedNews') && typeof op.mutedNews !== 'boolean') || (has('mutedPush') && typeof op.mutedPush !== 'boolean')) throw new OpError(400, 'ops.rdvReglageInvalide');
      if (has('seen') && (!Number.isSafeInteger(op.seen) || op.seen < 0)) throw new OpError(400, 'ops.rdvReglageInvalide');
      const before = q.state.get(row.id, user.id) ?? { last_seen_version: 0, muted_news: 0, muted_push: 0 };
      if (has('mutedNews') || has('mutedPush')) {
        const news = has('mutedNews') ? Number(op.mutedNews) : before.muted_news;
        const pushMuted = has('mutedPush') ? Number(op.mutedPush) : before.muted_push;
        if (news !== before.muted_news || pushMuted !== before.muted_push) {
          q.setMutes.run({ id: row.id, userId: user.id, news, push: pushMuted });
          changedFor(user.id);
        }
      }
      if (has('seen')) {
        const target = Math.min(op.seen, row.version);
        if (target > before.last_seen_version) {
          markSeen(row.id, user.id, target);
          changedFor(user.id);
        }
      }
      return {};
    },
  };

  // --- Partage (PUT /api/appointments/:id/members, propriétaire, en ligne) ---
  //
  // Même règle que les notes : userIds, la liste complète des personnes
  // souhaitées (50 au plus ; le propriétaire n'en fait jamais partie) ;
  // access (facultatif) : { "<id>": "modification" | "lecture" }. Une
  // personne ajoutée sans droit précisé est en lecture seule ; un membre
  // déjà présent garde le sien. Toutes les vérifications passent AVANT la
  // moindre écriture. Une personne retirée perd ses réglages à elle ; une
  // personne ajoutée démarre « à jour » (rien n'est une nouveauté pour elle).
  function setMembers(user, id, userIds, access = {}) {
    const { row, access: mine } = appointmentFor(user, id);
    if (mine !== 'owner') throw deny(mine);
    // Un invité ne partage jamais ce qu'il possède
    if (!mayShareOwn(accountRole(user))) throw new OpError(403, 'ops.invitePartageInterdit');
    if (!Array.isArray(userIds) || userIds.length > APPOINTMENT_MEMBERS_MAX || !userIds.every((n) => Number.isSafeInteger(Number(n)) && Number(n) > 0 && String(Number(n)) === String(n))) {
      throw new OpError(400, 'ops.listePersonnesInvalide');
    }
    if (access === null || typeof access !== 'object' || Array.isArray(access)) throw new OpError(400, 'ops.droitsPersonnesInvalides');
    const wanted = new Set(userIds.map(Number));
    wanted.delete(row.owner_id);
    const rights = new Map();
    for (const [key, value] of Object.entries(access)) {
      const n = Number(key);
      if (!Number.isSafeInteger(n) || n <= 0 || String(n) !== key || !APPOINTMENT_ACCESS.includes(value)) throw new OpError(400, 'ops.droitsPersonnesInvalides');
      if (n === row.owner_id) throw new OpError(400, 'ops.proprietaireTousDroitsRdv');
      if (!wanted.has(n)) throw new OpError(400, 'ops.droitSansPartageRdv');
      rights.set(n, value);
    }
    const before = new Map(q.members.all(row.id).map((m) => [m.id, m.access]));
    for (const n of wanted) {
      if (before.has(n)) continue;
      // Dans MON annuaire (server/directory.js), sinon exactement la
      // réponse d'un compte qui n'existe pas
      if (!directory.canSee(user, n)) {
        ctx.audit('share_unknown_user', { user: user.username, appointment: row.id, count: directory.unseenCount(user, [...wanted].filter((m) => !before.has(m))) });
        throw new OpError(400, 'ops.utilisateurInconnu');
      }
      // Jamais un invité (il ne voit que ses propres rendez-vous) : refus
      // nommé, l'Admin le voit dans son annuaire
      if (!mayReceiveAppointments(directory.roleOf(n))) throw new OpError(400, 'ops.inviteSansRendezVousPartages', { name: q.userName.get(n) ?? '' });
    }
    const added = [...wanted].filter((n) => !before.has(n));
    const removed = [...before.keys()].filter((n) => !wanted.has(n));
    const changedRights = [...rights].filter(([n, value]) => before.has(n) && before.get(n) !== value);
    if (added.length || removed.length || changedRights.length) {
      const now = nowIso();
      db.transaction(() => {
        for (const n of added) {
          q.addMember.run(row.id, n, rights.get(n) ?? 'lecture', now);
          markSeen(row.id, n, row.version);
        }
        for (const n of removed) {
          q.removeMember.run(row.id, n);
          q.dropState.run(row.id, n);
          q.dropReminders.run(row.id, n);
        }
        for (const [n, value] of changedRights) q.setAccess.run(value, row.id, n);
        q.touch.run(now, row.id);
      })();
      // Temps réel : ceux qui le voient, et les personnes retirées
      ctx.events?.notifyAppointments?.([...peopleOf(row), ...removed]);
    }
    const usernameOf = (n) => q.user.get(n)?.username ?? null;
    for (const n of added) ctx.audit('appointment_shared', { user: user.username, appointment: row.id, member: usernameOf(n), change: 'added', access: JOURNAL_ACCESS[rights.get(n) ?? 'lecture'] });
    for (const n of removed) ctx.audit('appointment_shared', { user: user.username, appointment: row.id, member: usernameOf(n), change: 'removed' });
    for (const [n, value] of changedRights) ctx.audit('appointment_shared', { user: user.username, appointment: row.id, member: usernameOf(n), change: 'access', access: JOURNAL_ACCESS[value] });
    // « Partage » : la personne ajoutée est prévenue
    for (const n of added) ctx.notify?.appointmentShared?.({ appointmentId: row.id, userId: n, actorId: user.id });
    return describe(q.forUser.get({ userId: user.id, id: row.id }), user);
  }

  // --- Synchronisation (ajoutée à GET /api/sync, server/lists.js) ---
  // Agenda non utilisé : rien (tableaux vides : la copie du téléphone les
  // oublie). Sinon :
  // - appointments : ceux que je vois qui ont changé depuis « since »
  //   (champs, exceptions, partage, corbeille), décrits champ par champ ;
  // - appointmentIds : tous ceux que je vois (un absent a été effacé, ou je
  //   n'y ai plus accès) ;
  // - appointmentMine : MES réglages et mes nouveautés, en entier, pour
  //   chacun (jamais ceux d'une autre personne).
  function syncFor(user, since) {
    if (!features.agendaOn(user.id)) return { appointments: [], appointmentIds: [], appointmentMine: {} };
    const from = since ?? '';
    const visible = q.visible.all({ me: user.id }).filter((row) => accessOf(user, row));
    const ids = new Set(visible.map((row) => row.id));
    const names = new Map(q.allNames.all().map((r) => [r.id, r.display_name]));
    const states = new Map(q.myStates.all(user.id).filter((s) => ids.has(s.appointment_id)).map((s) => [s.appointment_id, s]));
    const newsOn = q.newsEnabled.get(user.id) === 1;
    const appointmentMine = {};
    for (const row of visible) {
      const state = states.get(row.id);
      const mutedNews = state?.muted_news === 1;
      appointmentMine[row.id] = {
        mutedNews,
        mutedPush: state?.muted_push === 1,
        unread: newsOn && !mutedNews && !row.deleted_at && row.updated_by !== null && row.updated_by !== user.id && row.version > (state?.last_seen_version ?? 0),
      };
    }
    return {
      appointments: visible.filter((row) => row.changed_at >= from).map((row) => describe(row, user, names)),
      appointmentIds: [...ids],
      appointmentMine,
    };
  }

  // --- Lectures du serveur (notifications, résumé du matin) ---

  // Les rendez-vous qu'un compte voit (hors corbeille), règles communes ;
  // aucun quand il n'utilise pas l'Agenda
  function seriesFor(user) {
    if (!features.agendaOn(user.id)) return [];
    return q.visible.all({ me: user.id }).filter((row) => !row.deleted_at && accessOf(user, row)).map(seriesOfRow);
  }
  // Nombre de fois aujourd'hui (pastille verte, tuile, résumé du matin :
  // la même règle partout, countOn)
  function countToday(userId, day) {
    const user = q.user.get(userId);
    return user && user.active === 1 ? countOn(seriesFor(user), day) : 0;
  }

  // Un rendez-vous tel que cette personne le voit maintenant (ou null) :
  // compte actif, Agenda utilisé, droit relu
  function visibleTo(userId, id) {
    const user = q.user.get(userId);
    if (!user || user.active !== 1 || !features.agendaOn(userId)) return null;
    const row = q.forUser.get({ userId, id });
    if (!row || row.deleted_at || !accessOf(user, row)) return null;
    return { row, user, state: q.state.get(id, userId) ?? { last_seen_version: 0, muted_news: 0, muted_push: 0 } };
  }

  // Annulation du rendez-vous entier (server/notify.js) : il est dans la
  // corbeille ; cette personne le verrait-elle s'il n'y était pas ? Compte
  // actif, Agenda utilisé, droit relu par appointmentAccess (jamais un
  // membre devenu invité, ni les membres d'un propriétaire devenu invité)
  function seenBeforeTrash(userId, id) {
    const user = q.user.get(userId);
    if (!user || user.active !== 1 || !features.agendaOn(userId)) return false;
    const row = q.forUser.get({ userId, id });
    return Boolean(row && accessOf(user, { ...row, deleted_at: null }));
  }

  // --- Rappels (remis par server/notify.js, runReminders, avec deliver) ---
  // [{ appointmentId, userId, occurrence (la fois), moment }], chacun noté
  // dans appointment_reminders AVANT la remise : une seule fois par
  // personne, par fois et par moment (deux rappels au même moment : un
  // seul envoi ; une modification ne renvoie jamais un moment déjà remis).
  // Un moment part s'il est atteint, s'il a moins de 30 minutes de retard
  // (serveur arrêté) et s'il n'est pas antérieur à reminders_set_at.
  // Destinataires : tous ceux qui voient le rendez-vous (propriétaire et
  // membres), comptes actifs qui utilisent l'Agenda. Jamais pour une fois
  // supprimée. Fenêtre : de la veille à J + 8 (« 7 jours avant »).
  function takeReminders(now = ctx.now()) {
    const day = (ms) => {
      const date = new Date(ms);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    };
    const out = [];
    const stamp = new Date(now).toISOString();
    for (const row of q.withReminder.all()) {
      const series = seriesOfRow(row);
      const setAt = row.reminders_set_at ? Date.parse(row.reminders_set_at) : 0;
      for (const occurrence of occurrencesBetween(series, day(now - DAY), day(now + 8 * DAY))) {
        const moments = [...new Set(occurrenceReminderMoments(occurrence, series.reminders)
          .filter((at) => at <= now && now - at <= REMIND_LATE_MS && at >= setAt)
          .map(momentKey))];
        for (const moment of moments) {
          for (const userId of peopleOf(row)) {
            if (!visibleTo(userId, row.id)) continue;
            if (!q.claimReminder.run({ id: row.id, userId, occurrence: occurrence.original, moment, now: stamp }).changes) continue;
            out.push({ appointmentId: row.id, userId, occurrence: occurrence.original, date: occurrence.date, moment });
          }
        }
      }
    }
    return out;
  }

  // --- Ménage : rendez-vous dans la corbeille depuis plus de 30 jours
  // (personnes, exceptions, réglages, rappels : effacés avec eux) ; rappels
  // remis il y a plus de 60 jours ---
  function purgeDeleted() {
    const appointments = db.prepare('DELETE FROM appointments WHERE deleted_at IS NOT NULL AND deleted_at < ?').run(purgeLimit()).changes;
    db.prepare('DELETE FROM appointment_reminders WHERE sent_at < ?').run(new Date(ctx.now() - 60 * DAY).toISOString());
    return { appointments };
  }

  return {
    handlers, setMembers, syncFor, flushNotify, clearNotify, appointmentFor, describe, seriesFor, countToday, visibleTo, seenBeforeTrash,
    takeReminders, purgeDeleted, occurrenceCount,
  };
}
