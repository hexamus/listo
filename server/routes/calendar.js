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

import express from 'express';
import { collectExport, appointmentsIcs } from '../export.js';
import { upcomingAppointments, isDate } from '../../public/js/appointments.js';
import { localDay } from '../notify.js';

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

  return router;
}
