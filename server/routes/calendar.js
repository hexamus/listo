// L'Agenda dans le calendrier du téléphone (carte « Agenda au format
// iCal », décisions du propriétaire des 11 et 13 décembre 2026, maquettes
// design/ical/) : un fichier .ics fait à la demande, seulement pour une
// personne connectée. Pas de lien d'abonnement, pas de confirmation par mot
// de passe : ce sont les rendez-vous qu'elle voit déjà dans son Agenda.
//
//   GET /api/agenda.ics?jour=AAAA-MM-JJ
//       « Exporter l'agenda » : tous les rendez-vous à venir
//       (upcomingAppointments), ceux qu'on partage avec moi compris ;
//       jour : la date du téléphone (gardée seulement à un jour près de
//       celle du serveur), pour compter les mêmes que l'écran
//   GET /api/appointments/:id/calendar.ics
//       « Ajouter à mon calendrier » : un rendez-vous (toute sa série)
//
// Mêmes droits que la synchronisation : les rendez-vous sont lus par
// collectExport (changesSince), donc seulement ceux que le compte voit ;
// Agenda non utilisé (agendaRefusal, case de l'Admin d'un invité comprise) :
// 403. Un rendez-vous inconnu, dans la corbeille ou qu'on ne voit pas :
// 404, toujours la même réponse. Le fichier ne porte jamais les personnes
// du partage ni les réglages à soi (sourdines) ; les rappels deviennent
// des alarmes (VALARM). Une copie figée : un changement fait ensuite dans
// Listo n'y arrive pas.
//
// Importer un fichier .ics (carte « Importer un fichier .ics dans
// l'Agenda », décisions du 14 décembre 2026, maquettes design/import-ics/) :
//   POST /api/agenda/import?apercu=1&jour=AAAA-MM-JJ&fuseau=Europe/Paris
//       le fichier (texte, 1 Mo au plus, lu par server/ics-import.js) ;
//       rien n'est écrit : ce qui sera fait (avec et sans les passés)
//   POST /api/agenda/import?passes=0|1&jour=…&fuseau=…
//       le même fichier : les rendez-vous sont créés au compte, partagés
//       avec personne, par les opérations de l'application (applyOps :
//       mêmes contrôles, plafond de 1 000 rendez-vous) ; la réponse donne
//       un numéro d'import, pour « Annuler »
//   POST /api/agenda/annuler-import { import }
//       « Annuler » : les rendez-vous de cet import (et seulement eux) vont
//       à la corbeille, pendant 15 minutes après l'import
// 30 lectures et 5 imports par heure et par compte. Journal :
// agenda_imported, agenda_import_cancelled (nombres seulement, jamais un
// titre).

import crypto from 'node:crypto';
import express from 'express';
import { collectExport, appointmentsIcs } from '../export.js';
import { upcomingAppointments, isDate, APPOINTMENTS_MAX } from '../../public/js/appointments.js';
import { localDay } from '../notify.js';
import { planImport, importSummary, isZone, IcsError } from '../ics-import.js';

export const IMPORT_READS_PER_HOUR = 30;
export const IMPORTS_PER_HOUR = 5;
export const IMPORT_UNDO_MS = 15 * 60 * 1000;

export const CALENDAR_FILES_PER_HOUR = 60; // par compte, largement assez
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// Nom du fichier : listo-agenda-AAAA-MM-JJ.ics, ou listo-rendez-vous.ics
// (jamais le titre : un nom de fichier reste dans les téléchargements)
export const agendaFileName = (day) => `listo-agenda-${day}.ics`;
export const APPOINTMENT_FILE_NAME = 'listo-rendez-vous.ics';

export function calendarRoutes(ctx) {
  const router = express.Router();
  const now = () => ctx.now();
  const uses = new Map(); // compte -> moments des derniers fichiers (une heure)

  // Contrôles communs : Agenda utilisé, limite par heure ; renvoie false
  // après avoir répondu
  const allowed = (req, res) => {
    const refusal = ctx.features.agendaRefusal(req.user.id);
    if (refusal) {
      res.status(403).json({ error: req.t(refusal) });
      return false;
    }
    const recent = (uses.get(req.user.id) ?? []).filter((at) => at > now() - HOUR_MS);
    if (recent.length >= CALENDAR_FILES_PER_HOUR) {
      uses.set(req.user.id, recent);
      res.status(429).json({ error: req.t('agenda.ics.trop') });
      return false;
    }
    uses.set(req.user.id, [...recent, now()]);
    return true;
  };
  const send = (res, text, fileName) => {
    res.set({
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(text);
  };

  router.get('/agenda.ics', (req, res) => {
    if (!allowed(req, res)) return;
    const at = new Date(now());
    const serverDay = localDay(at);
    // La date du téléphone, si elle est à un jour près de celle du serveur
    const asked = typeof req.query.jour === 'string' && isDate(req.query.jour) ? req.query.jour : null;
    const near = asked && [localDay(new Date(at.getTime() - DAY_MS)), serverDay, localDay(new Date(at.getTime() + DAY_MS))].includes(asked);
    const today = near ? asked : serverDay;
    const appointments = upcomingAppointments(collectExport(ctx, req.user).appointments, today);
    send(res, appointmentsIcs(appointments, at, { withAlarms: true }), agendaFileName(today));
  });

  router.get('/appointments/:id/calendar.ics', (req, res) => {
    if (!allowed(req, res)) return;
    const id = String(req.params.id).toLowerCase();
    const appointment = collectExport(ctx, req.user).appointments.find((a) => a.id === id);
    if (!appointment) return res.status(404).json({ error: req.t('ops.rdvIntrouvable') });
    send(res, appointmentsIcs([appointment], new Date(now()), { withAlarms: true }), APPOINTMENT_FILE_NAME);
  });

  // --- Importer un fichier .ics ---

  const reads = new Map();   // compte -> moments des lectures (une heure)
  const imports = new Map(); // compte -> moments des imports (une heure)
  const undo = new Map();    // compte -> { id, ids, at } : le dernier import
  const countMine = ctx.db.prepare('SELECT COUNT(*) FROM appointments WHERE owner_id = ?').pluck();
  // Une place de plus dans la fenêtre d'une heure ? (false : 429 envoyé)
  const room = (map, limit, req, res) => {
    const recent = (map.get(req.user.id) ?? []).filter((at) => at > now() - HOUR_MS);
    if (recent.length >= limit) {
      map.set(req.user.id, recent);
      res.status(429).json({ error: req.t('agenda.import.tropSouvent') });
      return false;
    }
    map.set(req.user.id, [...recent, now()]);
    return true;
  };
  // La date du téléphone (à un jour près de celle du serveur) et son fuseau
  const dayOf = (req) => {
    const at = new Date(now());
    const serverDay = localDay(at);
    const asked = typeof req.query.jour === 'string' && isDate(req.query.jour) ? req.query.jour : null;
    const near = asked && [localDay(new Date(at.getTime() - DAY_MS)), serverDay, localDay(new Date(at.getTime() + DAY_MS))].includes(asked);
    return near ? asked : serverDay;
  };
  const zoneOf = (req) => (typeof req.query.fuseau === 'string' && isZone(req.query.fuseau)
    ? req.query.fuseau
    : Intl.DateTimeFormat().resolvedOptions().timeZone);
  // Le plan, ou null après avoir répondu (fichier illisible : 400)
  const planFor = (req, res) => {
    try {
      return planImport(typeof req.body === 'string' ? req.body : '', {
        existing: collectExport(ctx, req.user).appointments,
        today: dayOf(req),
        target: zoneOf(req),
        untitled: req.t('agenda.import.sansTitre'),
      });
    } catch (err) {
      if (err instanceof IcsError) {
        res.status(400).json({ error: req.t(err.key), code: err.key });
        return null;
      }
      throw err;
    }
  };

  router.post('/agenda/import', (req, res) => {
    const refusal = ctx.features.agendaRefusal(req.user.id);
    if (refusal) return res.status(403).json({ error: req.t(refusal) });
    const preview = req.query.apercu === '1';
    if (!room(preview ? reads : imports, preview ? IMPORT_READS_PER_HOUR : IMPORTS_PER_HOUR, req, res)) return;
    const plan = planFor(req, res);
    if (!plan) return;
    const left = Math.max(APPOINTMENTS_MAX - countMine.get(req.user.id), 0);
    if (preview) {
      return res.json({
        already: plan.already,
        ignored: plan.ignored,
        past: plan.items.filter((item) => item.past).length,
        room: left,
        withoutPast: importSummary(plan, { withPast: false }),
        withPast: importSummary(plan, { withPast: true }),
      });
    }
    const chosen = plan.items.filter((item) => req.query.passes === '1' || !item.past);
    if (!chosen.length) return res.status(400).json({ error: req.t('agenda.import.rien'), code: 'agenda.import.rien' });
    if (chosen.length > left) return res.status(400).json({ error: req.t('agenda.import.place', { count: left }), code: 'agenda.import.place' });
    // Une opération par rendez-vous, puis ses fois supprimées ou modifiées
    // seules (vérifiées par les mêmes opérations que l'application)
    const ids = [];
    for (const item of chosen) {
      const appointmentId = crypto.randomUUID();
      const [created] = ctx.lists.applyOps(req.user, [{ id: crypto.randomUUID(), type: 'appointment.create', appointmentId, fields: item.fields }]);
      if (created.status !== 200) continue;
      ids.push(appointmentId);
      const more = [
        ...item.deletes.map((occurrence) => ({ type: 'appointment.delete', appointmentId, scope: 'this', occurrence })),
        ...item.overrides.map(({ occurrence, fields }) => ({ type: 'appointment.update', appointmentId, scope: 'this', occurrence, fields })),
      ].map((op) => ({ id: crypto.randomUUID(), ...op }));
      if (more.length) ctx.lists.applyOps(req.user, more);
    }
    const id = crypto.randomUUID();
    undo.set(req.user.id, { id, ids, at: now() });
    ctx.audit('agenda_imported', { user: req.user.username, count: ids.length, ip: req.ip });
    res.json({ created: ids.length, import: id });
  });

  router.post('/agenda/annuler-import', (req, res) => {
    const refusal = ctx.features.agendaRefusal(req.user.id);
    if (refusal) return res.status(403).json({ error: req.t(refusal) });
    const last = undo.get(req.user.id);
    if (!last || last.id !== req.body?.import || last.at < now() - IMPORT_UNDO_MS) {
      return res.status(404).json({ error: req.t('agenda.import.annulerTrop') });
    }
    undo.delete(req.user.id);
    // À la corbeille (restaurables 30 jours), par l'opération de
    // l'application : seulement ceux dont le compte est encore propriétaire
    const outcomes = ctx.lists.applyOps(req.user, last.ids.map((appointmentId) => ({ id: crypto.randomUUID(), type: 'appointment.delete', appointmentId, scope: 'all' })));
    const trashed = outcomes.filter((outcome) => outcome.status === 200).length;
    ctx.audit('agenda_import_cancelled', { user: req.user.username, count: trashed, ip: req.ip });
    res.json({ trashed });
  });

  return router;
}
