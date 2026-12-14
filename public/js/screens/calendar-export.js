// L'Agenda dans le calendrier du téléphone, à l'écran (carte « Agenda au
// format iCal », décisions du propriétaire des 11 et 13 décembre 2026,
// maquettes design/ical/) :
// - « Ajouter à mon calendrier » dans la fiche d'un rendez-vous (pour tout
//   le monde, sans texte d'explication dessous) : le fichier se télécharge
//   aussitôt ;
// - « Exporter l'agenda » : ligne en bas de la vue « Liste » de l'Agenda
//   (téléphone), bouton à droite des choix de vue (ordinateur), qui ouvre
//   la feuille du même nom : nombre de rendez-vous à venir, rappels en
//   alarmes, copie figée et double rappel possible, « Télécharger le
//   fichier » (grisé hors ligne).
// Pas de confirmation par mot de passe. Tout est posé avec textContent
// (h()) : jamais de HTML.

import { h, icon } from '../dom.js';
import { app } from '../app.js';
import { openSheet, toast } from '../ui.js';
import { todayKey } from '../format.js';
import { t } from '../i18n.js';
import { agendaImportRow } from './calendar-import.js';
import { agendaFileUrl, appointmentFileUrl, agendaFileSummary, downloadCalendarFile } from '../calendar-file.js';

const appointmentsNow = () => [...(app.data.appointments?.values?.() ?? [])];

// Combien « Exporter l'agenda » en mettrait (0 : ni ligne ni bouton)
export const agendaFileCount = () => agendaFileSummary(appointmentsNow(), todayKey()).count;

// Bouton de la fiche d'un rendez-vous
export function addToCalendarButton(appointmentId) {
  return h('button', {
    class: 'btn btn--secondary btn--block rdv-ical',
    type: 'button',
    onClick: () => {
      if (!navigator.onLine) return toast(t('agenda.ics.horsLigne'));
      downloadCalendarFile(appointmentFileUrl(appointmentId));
    },
  }, icon('calendar', 'icon--sm'), t('agenda.ics.ajouter'));
}

// Lignes du bas de la vue « Liste » (téléphone) : « Importer un fichier
// .ics » (toujours), puis « Exporter l'agenda » (avec un rendez-vous à venir)
export function agendaExportRow({ withExport = true } = {}) {
  return h('div', { class: 'group agenda-export' },
    agendaImportRow(),
    withExport ? h('button', { class: 'row tap', type: 'button', 'aria-haspopup': 'dialog', onClick: (event) => openAgendaExport(event.currentTarget) },
      h('span', { class: 'row__icon', 'aria-hidden': 'true' }, icon('download')),
      h('span', { class: 'row__body' },
        h('span', { class: 'row__title' }, t('agenda.ics.exporter')),
        h('span', { class: 'row__sub' }, t('agenda.ics.exporter.sous'))),
      h('span', { class: 'row__end', 'aria-hidden': 'true' }, icon('chev-r', 'icon--sm'))) : null);
}

// Bouton « Exporter l'agenda » (ordinateur, à droite des choix de vue)
export function agendaExportButton() {
  return h('button', { class: 'btn btn--secondary btn--sm agenda-export-pc', type: 'button', 'aria-haspopup': 'dialog', onClick: (event) => openAgendaExport(event.currentTarget) },
    icon('download', 'icon--sm'), t('agenda.ics.exporter'));
}

// Feuille « Exporter l'agenda »
export function openAgendaExport(returnTo = null) {
  const body = h('div', { class: 'form-body agenda-export-sheet' });
  const row = (iconName, title, sub) => h('div', { class: 'row' },
    h('span', { class: 'row__icon', 'aria-hidden': 'true' }, icon(iconName)),
    h('span', { class: 'row__body' }, h('span', { class: 'row__title' }, title), sub ? h('span', { class: 'row__sub' }, sub) : null));
  const draw = () => {
    const today = todayKey();
    const { count, repeating } = agendaFileSummary(appointmentsNow(), today);
    const online = navigator.onLine;
    body.replaceChildren(...[
      h('div', { class: 'group' },
        row('calendar-clock', t('agenda.ics.nombre', { count }), repeating ? t('agenda.ics.series', { count: repeating }) : t('agenda.ics.partages')),
        row('bell', t('agenda.ics.rappels'), t('agenda.ics.rappels.sous'))),
      h('p', { class: 'muted agenda-export__text' }, t('agenda.ics.texte')),
      online ? null : h('div', { class: 'note', role: 'status' }, icon('cloud-off', 'icon--sm'), h('p', {}, t('agenda.ics.horsLigne'))),
      h('button', { class: 'btn btn--primary btn--block', type: 'button', disabled: !online || !count, onClick: () => {
        if (!navigator.onLine) return draw();
        downloadCalendarFile(agendaFileUrl(todayKey()));
        sheet.close();
      } }, icon('download', 'icon--sm'), t('agenda.ics.telecharger')),
    ].filter(Boolean));
  };
  draw();
  // Connexion perdue ou revenue pendant que la feuille est ouverte
  window.addEventListener('online', draw);
  window.addEventListener('offline', draw);
  const stop = () => {
    window.removeEventListener('online', draw);
    window.removeEventListener('offline', draw);
  };
  const sheet = openSheet({ title: t('agenda.ics.exporter'), sub: t('agenda.ics.feuille.sous'), content: body, returnTo, onClose: stop, size: 'sm' });
  return sheet;
}
