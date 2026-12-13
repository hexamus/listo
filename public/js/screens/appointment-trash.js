// Onglet « Rendez-vous » de la Corbeille (Réglages › Corbeille,
// #/reglages/corbeille/rendez-vous ; docs/cadrage-agenda.md, étape 2 ; la
// page et ses onglets : trash-page.js).
//
// Mes rendez-vous supprimés depuis moins de 30 jours (le serveur n'envoie
// que les miens : jamais ceux des autres, pas même à l'Admin), le plus
// récent en haut. Même contenu que les onglets « Listes » et « Notes »
// (morceaux communs : trash-parts.js) : nombre et « Vider la corbeille » en
// haut (confirmation avec le nombre) ; chaque ligne : titre, « Supprimer
// définitivement » (confirmation) et « Restaurer », puis sa date et sa
// répétition, « Partagé avec 2 personnes » s'il l'est, et « Supprimé le
// 21 nov. · encore 28 jours ». Tout passe par la copie locale et la file
// d'attente : hors ligne compris. Une seule fois supprimée (« Ce
// rendez-vous seulement ») n'est pas ici : c'est une exception de sa série.

import { replace } from '../dom.js';
import { app, onDataChange } from '../app.js';
import { toast, confirmDialog, drawWhenIdle } from '../ui.js';
import { trashDaysLeft } from '../notes.js';
import { dueDateLabel } from '../format.js';
import { repeats } from '../appointments.js';
import { trashedAppointments } from '../appointment-store.js';
import * as appointmentActions from '../appointment-actions.js';
import { t } from '../i18n.js';
import { trashPanel, trashRow, trashGroup, deletedText, trashEmpty, purgeQuestion, emptyQuestion } from './trash-parts.js';

// Mes rendez-vous de la corbeille, le plus récemment supprimé d'abord
const trashed = () => trashedAppointments(app.data).sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt)));

// Contenu de l'onglet : renvoie { panel, count } (comme note-trash.js)
export function appointmentTrash(onLeave, onCount = () => {}) {
  async function emptyTrash() {
    const ids = trashed().map((a) => a.id);
    if (!ids.length) return;
    if (await confirmDialog(emptyQuestion(t('agenda.corbeille.vider.texte', { count: ids.length })))) appointmentActions.purgeAppointments(ids);
  }
  async function purgeOne(appointment) {
    if (await confirmDialog(purgeQuestion(appointment.title, t('agenda.corbeille.definitif.texte')))) appointmentActions.purgeAppointments([appointment.id]);
  }
  async function restore(appointment) {
    await appointmentActions.restoreAppointment(appointment.id);
    toast(t('agenda.corbeille.restaure', { name: appointment.title }));
  }
  // Personnes avec qui il est partagé (sans moi)
  const shared = (appointment) => (appointment.members ?? []).filter((m) => !m.isOwner).length;

  const row = (appointment) => trashRow({
    name: appointment.title,
    meta: [
      repeats(appointment) ? t('agenda.corbeille.depuis', { date: dueDateLabel(appointment.date) }) : dueDateLabel(appointment.date),
      shared(appointment) ? t('agenda.corbeille.partage', { count: shared(appointment) }) : null,
      deletedText(appointment.deletedAt, trashDaysLeft(appointment.deletedAt)),
    ],
    restoreLabel: t('agenda.corbeille.restaurer.label', { name: appointment.title }),
    onPurge: () => purgeOne(appointment),
    onRestore: () => restore(appointment),
  });

  const view = trashPanel({ intro: t('agenda.corbeille.intro'), onEmpty: () => emptyTrash() });
  const draw = () => {
    const list = app.data.loaded ? trashed() : [];
    view.tools.hidden = list.length === 0;
    view.count.textContent = t('agenda.corbeille.nombre', { count: list.length });
    if (!list.length) replace(view.content, trashEmpty('trash', t('agenda.corbeille.vide.titre'), t('agenda.corbeille.vide.texte')));
    else replace(view.content, trashGroup(list.map(row)));
    onCount();
  };
  const idle = drawWhenIdle(view.panel, draw);
  onLeave(onDataChange(idle.request));
  onLeave(idle.stop);
  draw();
  return { panel: view.panel, count: () => (app.data.loaded ? trashed().length : null) };
}
