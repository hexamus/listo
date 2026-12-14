// Importer un fichier .ics dans l'Agenda, à l'écran (carte « Importer un
// fichier .ics dans l'Agenda », décisions du propriétaire du 14 décembre
// 2026, maquettes design/import-ics/) :
// - téléphone : ligne « Importer un fichier .ics » en bas de la vue
//   « Liste », au-dessus d'« Exporter l'agenda », toujours là (même sans
//   rendez-vous) ; ordinateur : bouton « Importer » à côté des choix de vue ;
// - toucher ouvre aussitôt le sélecteur de fichiers ; le fichier est lu par
//   le serveur sans rien écrire, puis la feuille « Importer un calendrier »
//   dit ce qui sera fait (à ajouter, déjà là, passés avec un interrupteur,
//   ce qui est adapté, un aperçu), et « Importer N rendez-vous » ;
// - fini : « N rendez-vous importés » avec « Annuler » (tout à la corbeille) ;
// - fichier illisible : message et « Choisir un autre fichier » ;
// - hors ligne : ligne grisée, « Indisponible hors ligne ».
// Jamais de curseur mis tout seul. Tout est posé avec textContent (h()).

import { h, icon } from '../dom.js';
import { refreshData } from '../app.js';
import { openSheet, toast } from '../ui.js';
import { request, post, ApiError, errorMessage } from '../api.js';
import { todayKey, dueDateLabel } from '../format.js';
import { timeLabel } from '../due-time.js';
import { t } from '../i18n.js';
import { appointmentRepeatText } from '../repeat.js';

const FILE_MAX = 1024 * 1024; // 1 Mo, comme le serveur

// Fuseau du téléphone (les heures du fichier y sont converties)
const zone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  } catch {
    return '';
  }
};
const importUrl = ({ preview = false, past = false } = {}) => {
  const query = new URLSearchParams({ jour: todayKey(), fuseau: zone() });
  if (preview) query.set('apercu', '1');
  else query.set('passes', past ? '1' : '0');
  return `/api/agenda/import?${query}`;
};
const send = (text, options) => request('POST', importUrl(options), undefined, { raw: text, rawType: 'text/calendar; charset=utf-8' });

// Ligne d'aperçu : « mer. 16 déc. · 17:00 – 18:00 · Chaque semaine (le
// mercredi) », « sam. 19 déc. · Toute la journée · Jusqu'au 3 janv. »
function previewSub(item, today) {
  const parts = [dueDateLabel(item.date, today)];
  if (item.allDay) parts.push(t('agenda.rdv.journee'));
  else parts.push(item.end ? t('agenda.rdv.heures', { start: timeLabel(item.start), end: timeLabel(item.end) }) : timeLabel(item.start));
  if (item.repeat) parts.push(appointmentRepeatText(item));
  if (item.days > 1) {
    const [y, m, d] = item.date.split('-').map(Number);
    const last = new Date(Date.UTC(y, m - 1, d + item.days - 1)).toISOString().slice(0, 10);
    parts.push(t('agenda.rdv.jusquau', { date: dueDateLabel(last, today) }));
  }
  return parts.join(' · ');
}

// Le sélecteur de fichiers, ouvert aussitôt (geste de la personne)
let input = null;
function chooseFile(returnTo) {
  input?.remove();
  input = h('input', { class: 'visually-hidden', type: 'file', accept: '.ics,text/calendar', tabindex: '-1', 'aria-hidden': 'true' });
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.remove();
    input = null;
    if (file) openImport(file, returnTo);
  });
  document.body.append(input);
  input.click();
}

// Grisée et non touchable hors ligne
const paintOffline = (el, sub) => {
  const off = !navigator.onLine;
  el.disabled = off;
  el.classList.toggle('is-offline', off);
  if (sub) sub.textContent = off ? t('agenda.import.horsLigne') : t('agenda.import.ligne.sous');
};
const offlineWatch = new Set();
const repaintAll = () => {
  for (const paint of offlineWatch) {
    if (!paint.el.isConnected) offlineWatch.delete(paint);
    else paint();
  }
};
window.addEventListener('online', repaintAll);
window.addEventListener('offline', repaintAll);
const watchOffline = (el, sub = null) => {
  const paint = () => paintOffline(el, sub);
  paint.el = el;
  offlineWatch.add(paint);
  paint();
  return el;
};

// Ligne du téléphone (dans le groupe d'« Exporter l'agenda »)
export function agendaImportRow() {
  const sub = h('span', { class: 'row__sub' });
  const button = h('button', { class: 'row tap agenda-import', type: 'button', 'aria-haspopup': 'dialog', onClick: (event) => chooseFile(event.currentTarget) },
    h('span', { class: 'row__icon', 'aria-hidden': 'true' }, icon('upload')),
    h('span', { class: 'row__body' }, h('span', { class: 'row__title' }, t('agenda.import.ligne')), sub),
    h('span', { class: 'row__end', 'aria-hidden': 'true' }, icon('chev-r', 'icon--sm')));
  return watchOffline(button, sub);
}

// Bouton de l'ordinateur (à côté des choix de vue)
export function agendaImportButton() {
  const button = h('button', { class: 'btn btn--secondary btn--sm agenda-import-pc', type: 'button', 'aria-haspopup': 'dialog', onClick: (event) => chooseFile(event.currentTarget) },
    icon('upload', 'icon--sm'), t('agenda.import.bouton'));
  return watchOffline(button);
}

// La feuille « Importer un calendrier »
export function openImport(file, returnTo = null) {
  const body = h('div', { class: 'form-body agenda-import-sheet' });
  const actions = h('div', { class: 'agenda-import__actions' });
  let text = null;
  let summary = null;
  let past = false;
  let busy = false;
  const row = (iconName, title, sub, end = null) => h('div', { class: 'row' },
    h('span', { class: 'row__icon', 'aria-hidden': 'true' }, icon(iconName)),
    h('span', { class: 'row__body' }, h('span', { class: 'row__title' }, title), sub ? h('span', { class: 'row__sub' }, sub) : null),
    end);
  const status = (message) => {
    body.replaceChildren(h('p', { class: 'muted', role: 'status' }, message));
    actions.replaceChildren();
  };
  // Fichier illisible, trop gros, vide… : message et « Choisir un autre fichier »
  const failed = (message) => {
    body.replaceChildren(h('div', { class: 'note note--danger', role: 'alert' }, icon('alert', 'icon--sm'), h('p', {}, message)));
    actions.replaceChildren(h('button', { class: 'btn btn--primary btn--block', type: 'button', onClick: () => {
      sheet.close();
      chooseFile(returnTo);
    } }, icon('upload', 'icon--sm'), t('agenda.import.autreFichier')));
  };
  const draw = () => {
    const today = todayKey();
    const part = past ? summary.withPast : summary.withoutPast;
    const pastSwitch = summary.past ? h('button', {
      class: 'switch', type: 'button', role: 'switch', 'aria-checked': String(past), 'aria-label': t('agenda.import.passes', { count: summary.past }),
      onClick: () => {
        past = !past;
        draw();
      },
    }) : null;
    const adapted = [
      part.unsupported ? row('repeat', t('agenda.import.inconnues', { count: part.unsupported }), t('agenda.import.inconnues.sous')) : null,
      part.multiDay ? row('calendar', t('agenda.import.plusieurs', { count: part.multiDay }), t('agenda.import.plusieurs.sous')) : null,
      part.reminders ? row('bell', t('agenda.import.rappels'), t('agenda.import.rappels.sous')) : null,
      summary.ignored ? row('alert', t('agenda.import.illisibles', { count: summary.ignored }), t('agenda.import.illisibles.sous')) : null,
    ].filter(Boolean);
    const full = part.toAdd > summary.room;
    body.replaceChildren(...[
      h('div', { class: 'group' }, ...[
        part.toAdd
          ? row('calendar-clock', t('agenda.import.ajouter', { count: part.toAdd }), part.repeating ? t('agenda.import.series', { count: part.repeating }) : null)
          : row('calendar-clock', t('agenda.import.aucunAjout'), null),
        summary.already ? row('check-double', t('agenda.import.deja', { count: summary.already }), t('agenda.import.deja.sous')) : null,
        summary.past ? row('history', t('agenda.import.passes', { count: summary.past }), past ? t('agenda.import.passes.oui') : t('agenda.import.passes.non'), pastSwitch) : null,
      ].filter(Boolean)),
      adapted.length ? h('div', { class: 'group' }, ...adapted) : null,
      part.preview.length ? h('h3', { class: 'aisle agenda-import__title' }, h('span', { class: 'aisle__name' }, t('agenda.import.apercu'))) : null,
      part.preview.length ? h('div', { class: 'group' }, ...[
        ...part.preview.map((item) => row('calendar-clock', item.title, previewSub(item, today))),
        part.toAdd > part.preview.length ? h('div', { class: 'row' }, h('span', { class: 'row__body' }, h('span', { class: 'row__sub' }, t('agenda.import.autres', { count: part.toAdd - part.preview.length })))) : null,
      ].filter(Boolean)) : null,
      full ? h('div', { class: 'note note--danger', role: 'alert' }, icon('alert', 'icon--sm'), h('p', {}, t('agenda.import.place', { count: summary.room }))) : null,
      part.toAdd ? h('p', { class: 'muted agenda-import__text' }, t('agenda.import.texte')) : null,
    ].filter(Boolean));
    actions.replaceChildren(
      h('button', { class: 'btn btn--secondary btn--block', type: 'button', onClick: () => sheet.close() }, t('fenetres.annuler')),
      h('button', { class: 'btn btn--primary btn--block', type: 'button', disabled: busy || !part.toAdd || full, onClick: run },
        icon('upload', 'icon--sm'), busy ? t('agenda.import.encours') : t('agenda.import.importer', { count: part.toAdd })));
  };
  // Importer : les rendez-vous arrivent par la synchronisation
  const run = async () => {
    if (busy) return;
    if (!navigator.onLine) return toast(t('agenda.import.horsLigne'));
    busy = true;
    draw();
    try {
      const result = await send(text, { past });
      sheet.close();
      refreshData({ quiet: true });
      toast(t('agenda.import.fait', { count: result.created }), {
        action: t('echeances.annuler'),
        duration: 10000,
        onAction: async () => {
          try {
            const undone = await post('/api/agenda/annuler-import', { import: result.import });
            refreshData({ quiet: true });
            toast(t('agenda.import.annule', { count: undone.trashed }));
          } catch (error) {
            toast(errorMessage(error));
          }
        },
      });
    } catch (error) {
      busy = false;
      if (error instanceof ApiError && error.data?.code) failed(error.message);
      else {
        draw();
        toast(errorMessage(error));
      }
    }
  };
  const sheet = openSheet({
    title: t('agenda.import.titre'),
    sub: file.name,
    content: [body, actions],
    scroll: true,
    returnTo,
    size: 'sm',
  });
  // Lecture du fichier par le serveur (rien n'est écrit)
  (async () => {
    if (file.size > FILE_MAX) return failed(t('agenda.import.tropGros'));
    status(t('agenda.import.lecture'));
    try {
      text = await file.text();
      summary = await send(text, { preview: true });
      draw();
    } catch (error) {
      if (error instanceof ApiError && error.status === 413) failed(t('agenda.import.tropGros'));
      else if (error instanceof ApiError && error.data?.code) failed(error.message);
      else failed(errorMessage(error));
    }
  })();
  return sheet;
}
