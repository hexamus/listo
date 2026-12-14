// L'Agenda dans le calendrier du téléphone (carte « Agenda au format
// iCal », maquettes design/ical/) : adresses des fichiers .ics faits par le
// serveur (server/routes/calendar.js), résumé montré dans la feuille
// « Exporter l'agenda », et téléchargement.
//
// Le téléchargement passe par un lien <a download> touché par le code :
// sur ordinateur, le fichier arrive sans quitter l'écran ; sur le
// téléphone, le navigateur propose de l'ajouter au calendrier (iPhone) ou
// de l'ouvrir avec l'agenda (Android). Une simple lecture (GET), avec la
// session : rien d'autre à confirmer.

import { upcomingAppointments, repeats } from './appointments.js';

export const agendaFileUrl = (today) => `/api/agenda.ics?jour=${encodeURIComponent(today)}`;
export const appointmentFileUrl = (id) => `/api/appointments/${encodeURIComponent(id)}/calendar.ics`;

// Ce que contiendra « Exporter l'agenda » : { count, repeating } (la même
// règle que le serveur, upcomingAppointments)
export function agendaFileSummary(appointments, today) {
  const upcoming = upcomingAppointments(appointments, today);
  return { count: upcoming.length, repeating: upcoming.filter((a) => repeats(a)).length };
}

// Télécharge le fichier (doc : le document, remplaçable pour les tests)
export function downloadCalendarFile(url, { doc = document } = {}) {
  const link = doc.createElement('a');
  link.href = url;
  link.download = '';
  link.hidden = true;
  doc.body.append(link);
  link.click();
  link.remove();
}
