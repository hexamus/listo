// Rendez-vous de l'Agenda dans la copie locale du téléphone (store.js) : ce
// que reçoit la synchronisation, et l'effet de chaque opération des
// rendez-vous, le MÊME que celui du serveur (server/appointments.js), hors
// ligne compris (docs/cadrage-agenda.md, étape 2).
//
// Les règles (droits, champs, répétitions, exceptions) viennent de
// appointments.js, partagé avec le serveur. Le téléphone n'applique que ce
// que le droit permet ; une opération qu'il croit permise et que le serveur
// refuse (droit changé pendant une coupure) est signalée, puis la copie
// locale reprend l'état du serveur (app.js, refreshData).
//
// Fonctions « pures » : ni écran, ni réseau, ni texte affiché (testées
// automatiquement, test/appointments-store.test.js).

import {
  SERIES_FIELDS, OCCURRENCE_FIELDS, appointmentRights, cleanFields, withChanges, appointmentProblem, occurrenceProblem,
  occurrenceAt, isSeriesDate, indexOfDate, repeats, plusDays,
} from './appointments.js';

// Rendez-vous dans l'état vide de la copie locale (store.js, emptyState)
export function emptyAppointments() {
  return {
    appointments: new Map(),       // id -> rendez-vous (corbeille comprise : deletedAt, les miens seulement)
    appointmentIds: new Set(),     // ceux que je vois
    // MES réglages et mes nouveautés, par rendez-vous ({ mutedNews,
    // mutedPush, unread }), remplacés en entier à chaque synchronisation
    appointmentMine: {},
  };
}

// Forme enregistrable (tableaux simples)
export function appointmentsSnapshot(state) {
  return {
    appointments: [...state.appointments.values()],
    appointmentIds: [...state.appointmentIds],
    appointmentMine: state.appointmentMine,
  };
}

// Copie relue sur le téléphone (une copie d'avant les rendez-vous : vide)
export function appointmentsFromSnapshot(state, snapshot) {
  state.appointments = new Map((Array.isArray(snapshot.appointments) ? snapshot.appointments : []).map((a) => [a.id, a]));
  state.appointmentIds = new Set(Array.isArray(snapshot.appointmentIds) ? snapshot.appointmentIds : []);
  state.appointmentMine = snapshot.appointmentMine && typeof snapshot.appointmentMine === 'object' ? snapshot.appointmentMine : {};
}

// Ce que la synchronisation apporte (full : synchronisation complète ;
// sinon, seulement ce qui a changé depuis). Un rendez-vous absent de
// appointmentIds n'est plus visible : il disparaît.
export function loadAppointments(state, data, { full }) {
  if (!Array.isArray(data.appointmentIds)) return;
  state.appointmentIds = new Set(data.appointmentIds);
  if (full) state.appointments = new Map();
  for (const appointment of data.appointments ?? []) if (state.appointmentIds.has(appointment.id)) state.appointments.set(appointment.id, appointment);
  for (const id of [...state.appointments.keys()]) if (!state.appointmentIds.has(id)) state.appointments.delete(id);
  state.appointmentMine = data.appointmentMine && typeof data.appointmentMine === 'object' ? data.appointmentMine : {};
}

// --- Petites lectures ---

// Rendez-vous présents (hors corbeille)
export const liveAppointments = (state) => [...(state.appointments?.values() ?? [])].filter((a) => !a.deletedAt);
// Mes rendez-vous dans la corbeille
export const trashedAppointments = (state) => [...(state.appointments?.values() ?? [])].filter((a) => a.deletedAt && a.access === 'owner');
// Ce que mon droit permet sur ce rendez-vous
export const myAppointmentRights = (appointment) => appointmentRights(appointment?.access ?? null);
// Point bleu des nouveautés : changé par quelqu'un d'autre depuis ma
// dernière visite (calculé par le serveur ; nouveautés masquées : jamais)
export const appointmentUnread = (state, id) => state.appointmentMine?.[id]?.unread === true;

// Opérations des rendez-vous (file d'attente, POST /api/ops)
export const APPOINTMENT_OP_TYPES = [
  'appointment.create', 'appointment.update', 'appointment.delete', 'appointment.restore', 'appointment.purge',
  'appointment.leave', 'appointment.state',
];

const mineOf = (state, id) => state.appointmentMine[id] ?? (state.appointmentMine[id] = { mutedNews: false, mutedPush: false, unread: false });

// Exception d'une fois (« Ce rendez-vous seulement »), comme le serveur
function writeException(appointment, original, { deleted = false, changes = {} }) {
  const exceptions = (appointment.exceptions ?? []).filter((e) => e.date !== original);
  const before = (appointment.exceptions ?? []).find((e) => e.date === original);
  if (deleted) return [...exceptions, { date: original, deleted: true }];
  const next = { ...(before && !before.deleted ? before : {}), date: original, deleted: false };
  const set = (name, value) => {
    if (value === null || value === undefined) delete next[name];
    else next[name] = value;
  };
  if (Object.hasOwn(changes, 'title')) set('title', changes.title);
  if (Object.hasOwn(changes, 'date')) set('newDate', changes.date === original ? null : changes.date);
  if (Object.hasOwn(changes, 'days')) set('days', changes.days);
  if (Object.hasOwn(changes, 'allDay')) set('allDay', changes.allDay);
  if (Object.hasOwn(changes, 'start')) set('start', changes.start);
  if (Object.hasOwn(changes, 'end')) next.end = changes.end ?? '';
  if (Object.hasOwn(changes, 'place')) next.place = changes.place ?? '';
  if (Object.hasOwn(changes, 'note')) next.note = changes.note ?? '';
  return [...exceptions, next].sort((a, b) => a.date.localeCompare(b.date));
}

// Fin d'une série la veille de « occurrence », ses exceptions de cette date
// et après retirées (comme le serveur)
const endedBefore = (appointment, occurrence) => ({
  ...appointment,
  repeatUntil: plusDays(occurrence, -1),
  repeatCount: null,
  exceptions: (appointment.exceptions ?? []).filter((e) => e.date < occurrence),
});

// Portée réelle (comme le serveur, scopeOf) : un rendez-vous qui ne se
// répète pas, ou « les suivants » depuis la première fois : « Tous »
function scopeOf(appointment, op) {
  const scope = op.scope ?? 'all';
  if (!repeats(appointment) || scope === 'all') return { scope: 'all' };
  if (!isSeriesDate(appointment, op.occurrence)) return null;
  if (scope === 'following' && op.occurrence === appointment.date) return { scope: 'all' };
  return { scope, occurrence: op.occurrence };
}

// L'effet d'une opération des rendez-vous sur la copie locale (le même que
// le serveur). user : le compte connecté ; now : date ISO.
export function applyAppointmentOp(state, op, { user, now }) {
  const appointment = op.appointmentId ? state.appointments.get(op.appointmentId) : null;
  const rights = myAppointmentRights(appointment);
  const touched = (a, extra = {}) => ({ ...a, ...extra, version: (a.version ?? 1) + 1, updatedAt: now, updatedBy: user?.id ?? null, updatedByName: user?.displayName ?? null });
  switch (op.type) {
    case 'appointment.create': {
      if (!op.appointmentId || state.appointments.has(op.appointmentId)) return;
      const base = { title: '', date: null, days: 1, allDay: false, start: null, end: null, place: '', note: '', repeat: null, repeatInterval: 1, repeatUntil: null, repeatCount: null, reminders: [] };
      const fields = withChanges(base, cleanFields(op.fields, SERIES_FIELDS));
      if (appointmentProblem(fields)) return;
      state.appointments.set(op.appointmentId, {
        id: op.appointmentId, ...fields, exceptions: [], version: 1, ownerId: user?.id ?? null, access: 'owner',
        members: user ? [{ id: user.id, displayName: user.displayName, active: true, isOwner: true, access: 'modification' }] : [],
        createdAt: now, updatedAt: now, updatedBy: user?.id ?? null, updatedByName: user?.displayName ?? null, deletedAt: null,
      });
      state.appointmentIds.add(op.appointmentId);
      return;
    }
    case 'appointment.update': {
      if (!appointment || appointment.deletedAt || !rights.edit) return;
      const target = scopeOf(appointment, op);
      if (!target) return;
      if (target.scope === 'this') {
        const changes = cleanFields(op.fields, OCCURRENCE_FIELDS);
        const current = occurrenceAt(appointment, target.occurrence);
        if (!current || !Object.keys(changes).length) return;
        const next = withChanges({ ...current, repeat: null, reminders: [] }, changes);
        if (occurrenceProblem(next)) return;
        const exact = next.allDay ? { ...changes, start: null, end: '' } : changes;
        state.appointments.set(appointment.id, touched(appointment, { exceptions: writeException(appointment, target.occurrence, { changes: exact }) }));
        return;
      }
      const changes = cleanFields(op.fields, SERIES_FIELDS);
      if (!Object.keys(changes).length) return;
      if (target.scope === 'following') {
        if (!op.newAppointmentId || state.appointments.has(op.newAppointmentId)) return;
        const remaining = appointment.repeatCount ? appointment.repeatCount - indexOfDate(appointment.date, appointment.repeat, target.occurrence, appointment.repeatInterval ?? 1) : null;
        const start = { ...appointment, date: target.occurrence, repeatCount: remaining !== null && remaining >= 2 ? remaining : null };
        if (remaining !== null && remaining < 2) Object.assign(start, { repeat: null, repeatUntil: null });
        const fresh = withChanges(start, changes);
        if (appointmentProblem(fresh)) return;
        const exceptions = (appointment.exceptions ?? []).filter((e) => e.date >= target.occurrence && isSeriesDate(fresh, e.date));
        state.appointments.set(appointment.id, touched(endedBefore(appointment, target.occurrence)));
        state.appointments.set(op.newAppointmentId, { ...fresh, id: op.newAppointmentId, exceptions, version: 1, createdAt: now, updatedAt: now, updatedBy: user?.id ?? null, updatedByName: user?.displayName ?? null, deletedAt: null });
        state.appointmentIds.add(op.newAppointmentId);
        state.appointmentMine[op.newAppointmentId] = { ...(state.appointmentMine[appointment.id] ?? {}), unread: false };
        return;
      }
      const next = withChanges(appointment, changes);
      if (appointmentProblem(next)) return;
      state.appointments.set(appointment.id, touched(next, { exceptions: (appointment.exceptions ?? []).filter((e) => isSeriesDate(next, e.date)) }));
      return;
    }
    case 'appointment.delete': {
      if (!appointment || appointment.deletedAt || !rights.delete) return;
      const target = scopeOf(appointment, op);
      if (!target) return;
      if (target.scope === 'this') state.appointments.set(appointment.id, touched(appointment, { exceptions: writeException(appointment, target.occurrence, { deleted: true }) }));
      else if (target.scope === 'following') state.appointments.set(appointment.id, touched(endedBefore(appointment, target.occurrence)));
      else state.appointments.set(appointment.id, touched(appointment, { deletedAt: now }));
      return;
    }
    case 'appointment.restore':
      if (appointment?.deletedAt && rights.restore) state.appointments.set(appointment.id, { ...appointment, deletedAt: null });
      return;
    case 'appointment.purge':
      for (const id of Array.isArray(op.appointmentIds) ? op.appointmentIds : []) {
        const found = state.appointments.get(id);
        if (!found?.deletedAt || found.access !== 'owner') continue;
        state.appointments.delete(id);
        state.appointmentIds.delete(id);
        delete state.appointmentMine[id];
      }
      return;
    case 'appointment.leave':
      if (!appointment || !rights.leave) return;
      state.appointments.delete(appointment.id);
      state.appointmentIds.delete(appointment.id);
      delete state.appointmentMine[appointment.id];
      return;
    case 'appointment.state': {
      if (!appointment) return;
      const mine = mineOf(state, appointment.id);
      if (typeof op.mutedNews === 'boolean') {
        mine.mutedNews = op.mutedNews;
        if (op.mutedNews) mine.unread = false;
      }
      if (typeof op.mutedPush === 'boolean') mine.mutedPush = op.mutedPush;
      if (Number.isSafeInteger(op.seen) && op.seen >= (appointment.version ?? 1)) mine.unread = false;
      return;
    }
    default:
  }
}
