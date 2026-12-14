// Rendez-vous de l'Agenda à l'écran (docs/cadrage-agenda.md, étape 2 ;
// maquettes design/agenda/ 1, 1b, 4, 4b, 5, 6, 6b, 6c, 6d, 7b, pc-nouveau) :
// - la ligne d'un rendez-vous (vue « Liste », agenda du jour du
//   calendrier) : barre d'accent à gauche, icône calendrier-horloge à la
//   place de la case (un rendez-vous ne se coche pas), heure en pastille
//   (« 14:30 – 15:00 », « Toute la journée »), icône de répétition, lieu,
//   personnes ; une fois d'aujourd'hui passée reste grisée ET marquée
//   « Terminé » jusqu'à minuit ; point bleu des nouveautés ;
// - la feuille « Nouveau rendez-vous » / « Modifier le rendez-vous »
//   (téléphone : feuille du bas, boutons collés en bas ; ordinateur :
//   fenêtre au centre) : Titre, Date, « Toute la journée », Début, Fin,
//   Lieu, Répétition, Fin de la répétition, Rappel, Note, Personnes (le
//   choix du partage des listes, propriétaire seulement, jamais un invité) ;
//   aucun curseur mis tout seul : le clavier s'ouvre quand on touche un
//   champ ;
// - la fiche d'un rendez-vous : quand, répétition, lieu, rappel, note,
//   personnes ; « Ajouter à mon calendrier » (calendar-export.js) ; « Modifier » (propriétaire et « Peut modifier »),
//   « Supprimer » (propriétaire), une phrase en « Lecture seule »,
//   « Quitter le rendez-vous » (tous sauf le propriétaire), menu ⋮
//   (Partager ou Personnes, sourdines des nouveautés et des notifications) ;
// - le choix « Ce rendez-vous seulement » / « Celui-ci et les suivants » /
//   « Tous » pour un rendez-vous qui se répète.
// Rendez-vous sur plusieurs jours (14 décembre 2026, design/plusieurs-jours) :
// « Du » et « Au (facultatif) » côte à côte dans la feuille, une phrase
// dessous ; fiche « Du … au … » ; ligne « sam. 19 déc. → dim. 3 janv. » pour
// une fois à venir, « Jusqu'au … » et « Jour 3 sur 5 » pour un jour de la fois.
// Les règles (droits, champs, fois) sont dans appointments.js ; les écritures
// passent par appointment-actions.js (file d'attente, hors ligne compris).
// Tout est posé avec textContent (h()) : jamais de HTML.

import { h, icon, avatar, replace, errorNote, openPickerOnClick } from '../dom.js';
import { app, onDataChange, isDesktop } from '../app.js';
import { openSheet, openMenu, confirmDialog, toast } from '../ui.js';
import { errorMessage } from '../api.js';
import { dueDateLabel, todayKey, addDays } from '../format.js';
import { timeLabel, nowTime } from '../due-time.js';
import { t, formatDate, intlTag, getLocale, lowerFirst, formatList } from '../i18n.js';
import {
  APPOINTMENT_TITLE_MAX, APPOINTMENT_PLACE_MAX, APPOINTMENT_NOTE_MAX, APPOINTMENT_REPEATS, REPEAT_COUNT_MIN, REPEAT_COUNT_MAX,
  appointmentProblem, occurrenceProblem, withChanges, cleanFields, occurrenceAt, occurrenceCount,
  lastDate, repeats, isFinished, occurrenceReminderMoments, isDate, isTime, nextOccurrence, SERIES_FIELDS, OCCURRENCE_FIELDS,
  APPOINTMENT_DAYS_MAX, dayOfOccurrence, plusDays,
} from '../appointments.js';
import { withoutTimeRules, remindersSummary, reminderLabel, readReminders } from '../reminders.js';
import { remindersField, customReminderPanel } from './reminders-field.js';
import { addToCalendarButton } from './calendar-export.js';
import { myAppointmentRights, appointmentUnread } from '../appointment-store.js';
import { inboxRowsFor } from '../store.js';
import { markInboxRead } from '../actions.js';
import * as appointmentActions from '../appointment-actions.js';
import { peoplePicker } from './share-picker.js';
import { openAppointmentShare } from './share-panel.js';
import { membersChanged } from '../sharing.js';
import { mayShareOwn } from '../access.js';
import { appointmentRepeatText } from '../repeat.js';
import { repeatEveryControl } from './repeat-every.js';

// --- Petits textes ---

const utc = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const capitalize = (text) => (text ? text.charAt(0).toLocaleUpperCase(intlTag(getLocale())) + text.slice(1) : text);
// « lundi 23 novembre » (l'année si ce n'est pas celle d'aujourd'hui)
export function longDay(key, today = todayKey(), { year = false } = {}) {
  const sameYear = key.slice(0, 4) === today.slice(0, 4);
  return formatDate(utc(key), { weekday: 'long', day: 'numeric', month: 'long', ...(sameYear && !year ? {} : { year: 'numeric' }), timeZone: 'UTC' });
}
// « 14:30 – 15:00 », « 14:30 », « Toute la journée »
export function timeText(occurrence) {
  if (occurrence.allDay) return t('agenda.rdv.journee');
  const start = timeLabel(occurrence.start);
  return occurrence.end ? t('agenda.rdv.heures', { start, end: timeLabel(occurrence.end) }) : start;
}
// Nombre de jours entre deux dates « AAAA-MM-JJ »
const daysFrom = (a, b) => Math.round((utc(b) - utc(a)) / 86400000);
// « sam. 19 déc. », et l'heure s'il y en a une : « ven. 18 déc. 18:00 »
const shortWithTime = (key, time, today) => (time ? t('agenda.rdv.dateEtHeure', { date: dueDateLabel(key, today), time: timeLabel(time) }) : dueDateLabel(key, today));
// Nom lu du moment : « rendez-vous aujourd'hui de 14:30 à 15:00 » ; sur
// plusieurs jours : « rendez-vous du samedi 19 décembre au dimanche
// 3 janvier, toute la journée »
function whenSpoken(occurrence, today) {
  if (occurrence.endDate) {
    const from = longDay(occurrence.date, today);
    const to = longDay(occurrence.endDate, today);
    if (occurrence.allDay) return t('agenda.rdv.lu.plusieurs.journee', { from, to });
    if (occurrence.end) return t('agenda.rdv.lu.plusieurs.heures', { from, to, start: timeLabel(occurrence.start), end: timeLabel(occurrence.end) });
    return t('agenda.rdv.lu.plusieurs.heure', { from, to, start: timeLabel(occurrence.start) });
  }
  const day = occurrence.date === today ? t('agenda.jour.lu.aujourdhui') : longDay(occurrence.date, today);
  if (occurrence.allDay) return t('agenda.rdv.lu.journee', { day });
  if (occurrence.end) return t('agenda.rdv.lu.heures', { day, start: timeLabel(occurrence.start), end: timeLabel(occurrence.end) });
  return t('agenda.rdv.lu.heure', { day, start: timeLabel(occurrence.start) });
}

// Phrase de la répétition (« Chaque semaine (le jeudi) », « Toutes les 3
// semaines (le jeudi) », « Tous les 6 mois (le 12) »… ; repeat.js, la même
// pour l'assistant IA)
const repeatLabel = (appointment) => appointmentRepeatText({ ...appointment, date: isDate(appointment.date) ? appointment.date : todayKey() });

// Prénoms des autres personnes (moi exclu)
const othersOf = (appointment) => (appointment.members ?? []).filter((m) => m.id !== app.user?.id && m.active !== false).map((m) => m.displayName);

// --- La ligne d'un rendez-vous ---

// entry : { appointment, occurrence, day } (deadlines.js ; day : le jour où
// la ligne est montrée, pour une fois sur plusieurs jours) ; withDate : la
// date dans la pastille (« Cette semaine », « Plus tard ») ; joined : « Jour
// 3 sur 5 · jusqu'au … » en une pastille (agenda du jour du calendrier) ;
// nameOf : le titre avec le texte cherché en évidence ; onOpen : toucher la ligne
export function appointmentRow({ appointment, occurrence, day = null }, today, { withDate = false, joined = false, now = nowTime(), nameOf = (text) => text, onOpen } = {}) {
  const past = isFinished(occurrence, today, now);
  const unread = appointmentUnread(app.data, appointment.id);
  const repeating = repeats(appointment);
  const accent = `chip${past ? '' : ' chip--accent'}`;
  const chips = [];
  // Sur plusieurs jours : un jour de la fois (« Aujourd'hui », agenda du
  // jour), ou la fois entière à venir (avec la date)
  const rank = occurrence.endDate && !withDate ? dayOfOccurrence(occurrence, day ?? today) : null;
  if (occurrence.endDate && rank) {
    const until = dueDateLabel(occurrence.endDate, today);
    const untilText = occurrence.end ? t('agenda.rdv.dateEtHeure', { date: until, time: timeLabel(occurrence.end) }) : until;
    // Le premier jour, avec une heure : « 18:00 → dim. 20 déc. 16:00 »
    const firstTimed = rank.day === 1 && !occurrence.allDay;
    if (joined && !firstTimed) {
      chips.push(h('span', { class: accent }, icon('calendar', 'icon--xs'), t('agenda.rdv.jourSurJusquau', { ...rank, date: lowerFirst(untilText) }), repeating ? icon('repeat', 'icon--xs rdv-rep') : null));
    } else {
      const first = firstTimed ? t('agenda.rdv.periode', { from: timeLabel(occurrence.start), to: shortWithTime(occurrence.endDate, occurrence.end, today) }) : t('agenda.rdv.jusquau', { date: untilText });
      chips.push(h('span', { class: accent }, icon(firstTimed ? 'clock' : 'calendar', 'icon--xs'), first, repeating ? icon('repeat', 'icon--xs rdv-rep') : null));
      chips.push(h('span', { class: 'chip' }, t('agenda.rdv.jourSur', rank)));
    }
  } else if (occurrence.endDate) {
    // « sam. 19 déc. → dim. 3 janv. » (et « Toute la journée » à côté) ;
    // « ven. 18 déc. 18:00 → dim. 20 déc. 16:00 »
    const range = t('agenda.rdv.periode', {
      from: shortWithTime(occurrence.date, occurrence.allDay ? null : occurrence.start, today),
      to: shortWithTime(occurrence.endDate, occurrence.allDay ? null : occurrence.end, today),
    });
    chips.push(h('span', { class: accent }, icon(occurrence.allDay ? 'calendar' : 'clock', 'icon--xs'), range, repeating ? icon('repeat', 'icon--xs rdv-rep') : null));
    if (occurrence.allDay) chips.push(h('span', { class: accent }, t('agenda.rdv.journee')));
  } else {
    // Toute la journée avec la date : deux pastilles (une seule serait trop longue)
    const split = withDate && occurrence.allDay;
    const when = split ? dueDateLabel(occurrence.date, today) : withDate ? t('agenda.rdv.dateHeure', { date: dueDateLabel(occurrence.date, today), time: timeText(occurrence) }) : timeText(occurrence);
    chips.push(h('span', { class: accent }, icon(occurrence.allDay ? 'calendar' : 'clock', 'icon--xs'), when, repeating ? icon('repeat', 'icon--xs rdv-rep') : null));
    if (split) chips.push(h('span', { class: accent }, t('agenda.rdv.journee')));
  }
  if (past) chips.push(h('span', { class: 'chip rdv-done' }, icon('check', 'icon--xs'), t('agenda.rdv.termine')));
  if (occurrence.place) chips.push(h('span', { class: 'chip' }, icon('map-pin', 'icon--xs'), occurrence.place));
  const spoken = [whenSpoken(occurrence, today)];
  if (rank) spoken.push(t('agenda.rdv.lu.jourSur', rank));
  if (repeating) spoken.push(lowerFirst(repeatLabel(appointment)));
  if (occurrence.place) spoken.push(occurrence.place);
  const others = othersOf(appointment);
  if (others.length) spoken.push(t('agenda.rdv.lu.avec', { names: formatList(others) }));
  if (past) spoken.push(t('agenda.rdv.lu.termine'));
  if (unread) spoken.push(t('agenda.rdv.lu.nouveaute'));
  // Personnes : moi d'abord, trois pastilles au plus (seulement s'il est partagé)
  const people = (appointment.members ?? []).filter((m) => m.active !== false)
    .sort((a, b) => Number(b.id === app.user?.id) - Number(a.id === app.user?.id));
  const faces = people.length > 1
    ? h('span', { class: 'avatars', 'aria-hidden': 'true' }, people.slice(0, 3).map((m) => avatar(m.displayName, { second: m.id !== app.user?.id })))
    : null;
  return h('li', { class: `item item--rdv${past ? ' is-past' : ''}`, 'data-appointment-id': appointment.id, 'data-occurrence': occurrence.original, 'data-day': day },
    h('span', { class: 'rdv-mark', 'aria-hidden': 'true' },
      h('span', { class: 'rdv-mark__tile' }, icon('calendar-clock'), unread ? h('span', { class: 'news-badge news-badge--dot' }) : null)),
    h('button', {
      class: 'item__body',
      type: 'button',
      'aria-haspopup': 'dialog',
      'aria-label': t('agenda.rdv.lu.ouvrir', { title: occurrence.title, details: spoken.join(', ') }),
      onClick: () => onOpen?.(),
    },
    h('span', { class: 'item__text' },
      h('span', { class: 'item__name' }, nameOf(occurrence.title)),
      h('span', { class: 'item__meta' }, chips)),
    faces));
}

// --- Le choix de la portée (rendez-vous qui se répète) ---

// action : 'edit' ou 'delete'. Renvoie une promesse : 'this',
// 'following', 'all', ou null (annulé)
export function chooseScope(appointment, occurrence, action) {
  return new Promise((resolve) => {
    let answer = null;
    const today = todayKey();
    const pick = (value) => {
      answer = value;
      sheet.close();
    };
    const choice = (value, title, sub) => h('button', { class: 'row', type: 'button', 'data-scope': value, onClick: () => pick(value) },
      h('span', { class: 'row__body' }, h('span', { class: 'row__title' }, title), h('span', { class: 'row__sub' }, sub)),
      icon('chev-r', 'icon--sm'));
    const day = capitalize(longDay(occurrence.date, today));
    const sheet = openSheet({
      title: t(action === 'delete' ? 'agenda.rdv.portee.supprimer' : 'agenda.rdv.portee.modifier', { title: occurrence.title }),
      sub: t('agenda.rdv.portee.sous', { repeat: lowerFirst(repeatLabel(appointment)) }),
      content: [
        h('div', { class: 'group rdv-choice' },
          choice('this', t('agenda.rdv.portee.cette'), day),
          choice('following', t('agenda.rdv.portee.suivants'), t('agenda.rdv.portee.aPartirDu', { day: longDay(occurrence.date, today) })),
          choice('all', t('agenda.rdv.portee.tous'), t('agenda.rdv.portee.depuis', { day: longDay(appointment.date, today) }))),
        h('button', { class: 'btn btn--secondary btn--block', type: 'button', onClick: () => sheet.close() }, t('agenda.rdv.annuler')),
      ],
      size: 'sm',
      onClose: () => resolve(answer),
    });
  });
}

// --- La fiche d'un rendez-vous ---

const detailRow = (iconName, title, sub, { extra = null, accent = false } = {}) => h('div', { class: 'row' },
  h('span', { class: `row__icon${accent ? ' row__icon--accent' : ''}`, 'aria-hidden': 'true' }, icon(iconName)),
  h('span', { class: 'row__body' }, h('span', { class: 'row__title' }, title), sub ? h('span', { class: 'row__sub' }, sub) : null),
  extra);

// « Depuis le lundi 7 septembre · jusqu'au lundi 28 juin 2027 »,
// « Depuis le … · 10 fois », « Depuis le … »
function seriesSpan(appointment, today) {
  const from = longDay(appointment.date, today);
  if (appointment.repeatCount) return t('agenda.rdv.fiche.depuisFois', { from, count: appointment.repeatCount });
  const last = lastDate(appointment);
  return last ? t('agenda.rdv.fiche.depuisJusqua', { from, to: longDay(last, today, { year: true }) }) : t('agenda.rdv.fiche.depuis', { from });
}

// Rappels (docs/cadrage-rappels.md, planche G) : une seule ligne cloche,
// « Rappels 1 h avant et à l'heure », dessous les moments de cette fois,
// « à 13:30 et à 14:30 » (« la veille à 18:00 », « 2 jours avant à 9:00 ») ;
// « Toute la journée » : « Rappels la veille et le jour même », dessous
// « la veille à 18:00 et le jour même à 8:00 »
function reminderRow(appointment, occurrence) {
  const rules = (appointment.reminders ?? []).filter((rule) => readReminders(rule).length);
  if (!rules.length || !occurrence) return null;
  const title = remindersSummary(rules, { capital: true, dayOnly: occurrence.allDay });
  const [y, m, d] = occurrence.date.split('-').map(Number);
  const moments = occurrence.allDay
    ? rules.map((rule) => reminderLabel(rule, { short: true }))
    : occurrenceReminderMoments(occurrence, rules).map((at) => {
      const date = new Date(at);
      const time = timeLabel(`${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`);
      // Jours avant cette fois (0 : le jour même)
      const days = Math.round((new Date(y, m - 1, d).getTime() - new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) / 86400000);
      if (days <= 0) return t('rappels.fiche.a', { time });
      if (days === 1) return t('rappels.fiche.veilleA', { time });
      return t('rappels.fiche.joursAvantA', { count: days, time });
    });
  if (!moments.length) return null;
  const sub = formatList(moments); // « à 13:30 et à 14:30 »
  return detailRow('bell', title, sub);
}

// Quand, en haut de la fiche : [titre, dessous]. Un jour : « Aujourd'hui,
// lundi 23 novembre » et « 14:30 – 15:00 » ; plusieurs jours : « Du samedi
// 19 décembre au dimanche 3 janvier » et « Toute la journée · 16 jours »,
// ou « Du vendredi 18 décembre, 18:00 » et « au dimanche 20 décembre, 16:00 »
function occurrenceWhen(occurrence, today) {
  if (occurrence.endDate) {
    const from = longDay(occurrence.date, today);
    const to = longDay(occurrence.endDate, today);
    if (occurrence.allDay) return [t('agenda.rdv.fiche.duAu', { from, to }), t('agenda.rdv.fiche.jours', { time: t('agenda.rdv.journee'), count: occurrence.days })];
    return [
      t('agenda.rdv.fiche.duHeure', { from, start: timeLabel(occurrence.start) }),
      occurrence.end ? t('agenda.rdv.fiche.auHeure', { to, end: timeLabel(occurrence.end) }) : t('agenda.rdv.fiche.au', { to }),
    ];
  }
  const when = occurrence.date === today ? t('agenda.rdv.fiche.aujourdhui', { day: longDay(occurrence.date, today) }) : capitalize(longDay(occurrence.date, today));
  return [when, timeText(occurrence)];
}

// Personnes : « Gabriel (vous), Léa » ; dessous, les droits
function peopleRow(appointment) {
  const people = (appointment.members ?? []).filter((m) => m.active !== false || m.isOwner)
    .sort((a, b) => Number(b.id === app.user?.id) - Number(a.id === app.user?.id) || Number(b.isOwner) - Number(a.isOwner));
  const names = people.map((m) => (m.id === app.user?.id ? t('partage.personnes.vous', { name: m.displayName }) : m.displayName));
  let sub;
  if (appointment.access === 'owner') {
    const others = people.filter((m) => !m.isOwner);
    sub = others.length
      ? others.map((m) => t(m.access === 'modification' ? 'agenda.rdv.fiche.peutModifier' : 'agenda.rdv.fiche.enLecture', { name: m.displayName })).join(' · ')
      : t('agenda.rdv.fiche.seul');
  } else {
    const owner = people.find((m) => m.isOwner);
    sub = t(appointment.access === 'read' ? 'agenda.rdv.fiche.proprietaireLecture' : 'agenda.rdv.fiche.proprietaire', { name: owner?.displayName ?? '' });
  }
  const faces = people.length > 1 ? h('span', { class: 'avatars', 'aria-hidden': 'true' }, people.map((m) => avatar(m.displayName, { second: m.id !== app.user?.id }))) : null;
  return detailRow('users', names.join(', '), sub, { extra: faces });
}

// Ouvre la fiche d'une fois (original : sa date d'origine ; absente : la
// prochaine fois, ou la première). Marque le rendez-vous « vu » (Nouveautés).
export function openAppointment(appointmentId, original = null, { returnTo = null } = {}) {
  const today = todayKey();
  const current = () => {
    const appointment = app.data.appointments?.get(appointmentId);
    return appointment && !appointment.deletedAt ? appointment : null;
  };
  const start = current();
  if (!start) {
    toast(t('agenda.rdv.introuvable'));
    return null;
  }
  // La fois montrée : celle touchée ; sinon (lien d'une notification) la
  // prochaine, ou la première
  const occurrenceOf = (appointment) => (original ? occurrenceAt(appointment, original) : null) ?? nextOccurrence(appointment, today)
    ?? occurrenceAt(appointment, appointment.date) ?? { ...appointment, original: appointment.date, date: appointment.date };
  appointmentActions.markAppointmentSeen(appointmentId);
  // Ses lignes de la page Notifications sont lues (comme une note ouverte)
  const rows = inboxRowsFor(app.data, { appointmentId });
  if (rows.length) markInboxRead(rows);
  const body = h('div', { class: 'rdv-detail' });
  let sheet = null;

  const edit = async () => {
    const appointment = current();
    if (!appointment) return;
    const occurrence = occurrenceOf(appointment);
    const scope = repeats(appointment) ? await chooseScope(appointment, occurrence, 'edit') : 'all';
    if (!scope) return;
    sheet?.close();
    openAppointmentForm({ appointmentId, scope, occurrence: occurrence.original });
  };
  const remove = async () => {
    const appointment = current();
    if (!appointment) return;
    const occurrence = occurrenceOf(appointment);
    let scope = 'all';
    if (repeats(appointment)) {
      scope = await chooseScope(appointment, occurrence, 'delete');
      if (!scope) return;
    } else if (!await confirmDialog({ title: t('agenda.rdv.supprimer.question', { title: appointment.title }), text: t('agenda.rdv.supprimer.texte'), confirmLabel: t('agenda.rdv.supprimer'), focusCancel: true })) return;
    sheet?.close();
    await appointmentActions.deleteAppointment(appointmentId, { scope, occurrence: scope === 'all' ? null : occurrence.original });
    toast(t(scope === 'all' ? 'agenda.rdv.supprime' : scope === 'this' ? 'agenda.rdv.foisSupprimee' : 'agenda.rdv.suivantsSupprimes', { title: appointment.title }), scope === 'all' ? {
      action: t('agenda.rdv.annulerAction'),
      onAction: () => appointmentActions.restoreAppointment(appointmentId),
    } : {});
  };
  const leave = async () => {
    const appointment = current();
    if (!appointment) return;
    const owner = (appointment.members ?? []).find((m) => m.isOwner);
    if (!await confirmDialog({ title: t('agenda.rdv.quitter.question', { title: appointment.title }), text: t('agenda.rdv.quitter.texte', { name: owner?.displayName ?? '' }), confirmLabel: t('agenda.rdv.quitter.confirmer'), focusCancel: true })) return;
    sheet?.close();
    await appointmentActions.leaveAppointment(appointmentId);
    toast(t('agenda.rdv.quitte', { title: appointment.title }));
  };

  // Menu ⋮ : Partager (propriétaire) ou Personnes, puis mes deux sourdines
  const menuButton = h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('agenda.rdv.menu'), 'aria-haspopup': 'menu', 'aria-expanded': 'false', onClick: (event) => {
    const appointment = current();
    if (!appointment) return;
    const mine = app.data.appointmentMine?.[appointmentId] ?? {};
    const owner = appointment.access === 'owner';
    openMenu([
      owner && mayShareOwn(app.user?.role)
        ? { icon: 'users', label: t('agenda.rdv.menu.partager'), onSelect: () => openAppointmentShare(appointmentId) }
        : { icon: 'users', label: t('agenda.rdv.menu.personnes'), onSelect: () => openAppointmentShare(appointmentId) },
      { icon: mine.mutedNews ? 'eye' : 'eye-off', label: t(mine.mutedNews ? 'agenda.rdv.menu.nouveautes.afficher' : 'agenda.rdv.menu.nouveautes.masquer'), separated: true, onSelect: () => appointmentActions.setAppointmentState(appointmentId, { mutedNews: !mine.mutedNews }) },
      { icon: 'bell', label: t(mine.mutedPush ? 'agenda.rdv.menu.notifications.reactiver' : 'agenda.rdv.menu.notifications.couper'), onSelect: () => appointmentActions.setAppointmentState(appointmentId, { mutedPush: !mine.mutedPush }) },
      owner ? null : { icon: 'logout', label: t('agenda.rdv.quitter'), danger: true, separated: true, onSelect: () => leave() },
    ].filter(Boolean), { anchor: event.currentTarget });
  } }, icon('more'));

  const draw = () => {
    const appointment = current();
    if (!appointment) {
      sheet?.close();
      return;
    }
    const occurrence = occurrenceOf(appointment);
    const rights = myAppointmentRights(appointment);
    const past = isFinished(occurrence, today, nowTime());
    const owner = (appointment.members ?? []).find((m) => m.isOwner);
    const [when, hours] = occurrenceWhen(occurrence, today);
    replace(body,
      h('div', { class: 'group' },
        detailRow('calendar-clock', when, past ? t('agenda.rdv.fiche.termine', { time: hours }) : hours, { accent: true }),
        repeats(appointment) ? detailRow('repeat', repeatLabel(appointment), seriesSpan(appointment, today)) : null,
        occurrence.place ? detailRow('map-pin', occurrence.place) : null,
        reminderRow(appointment, occurrence),
        occurrence.note ? detailRow('note', t('agenda.rdv.champ.note'), occurrence.note) : null,
        peopleRow(appointment)),
      // « Ajouter à mon calendrier » : pour tout le monde (fichier .ics)
      addToCalendarButton(appointmentId),
      rights.edit
        ? h('div', { class: 'dialog__actions' },
          h('button', { class: 'btn btn--secondary', type: 'button', onClick: () => edit() }, icon('pencil', 'icon--sm'), t('agenda.rdv.modifier')),
          rights.delete ? h('button', { class: 'btn btn--danger-outline', type: 'button', onClick: () => remove() }, icon('trash', 'icon--sm'), t('agenda.rdv.supprimer')) : null)
        : h('p', { class: 'rdv-hint rdv-ro' }, icon('eye', 'icon--sm'), t('agenda.rdv.fiche.lectureSeule', { name: owner?.displayName ?? '' })),
      rights.leave ? h('button', { class: 'btn btn--secondary btn--block rdv-leave', type: 'button', onClick: () => leave() }, icon('logout', 'icon--sm'), t('agenda.rdv.quitter')) : null);
  };

  const sub = start.access === 'read' ? t('agenda.rdv.fiche.sous.lecture') : repeats(start) ? t('agenda.rdv.fiche.sous.repete') : t('agenda.rdv.fiche.sous');
  draw();
  const stop = onDataChange(() => draw());
  sheet = openSheet({ title: start.title, sub, content: body, tools: menuButton, scroll: true, returnTo, onClose: stop, size: 'sm' });
  return sheet;
}

// --- Feuille « Nouveau rendez-vous » / « Modifier le rendez-vous » ---

// Champ qui ouvre le sélecteur du téléphone (date, heure, liste de choix),
// posé, invisible, sur un bouton qui affiche la valeur (comme l'échéance
// d'une tâche) : aucune saisie au clavier, aucun curseur
function nativePicker(control, iconName) {
  const text = h('span', { class: 'input__value' });
  openPickerOnClick(control);
  const element = h('div', { class: 'due-picker' }, h('span', { class: 'input input--select', 'aria-hidden': 'true' }, text, icon('chev-d', 'icon--sm')), control);
  return {
    element,
    set(value, label) {
      replace(text, icon(iconName, 'icon--sm'), value);
      control.setAttribute('aria-label', label);
    },
  };
}
const pickerInput = (type) => h('input', { class: 'due-picker__input', type, ...(type === 'date' ? { min: '1900-01-01', max: '2200-12-31' } : { step: '60' }) });

// Un champ du formulaire : libellé (et « (facultatif) »), le contrôle, une aide
function formField(label, control, { aside = null, hint = null } = {}) {
  return h('div', { class: 'field' },
    h('span', { class: 'field__label' }, label, aside ? h('span', { class: 'field__aside' }, ` (${aside})`) : null),
    control,
    hint);
}

// date : le jour proposé pour un nouveau rendez-vous ; appointmentId,
// scope, occurrence : la modification d'un rendez-vous (scope 'this' :
// seulement cette fois, sans répétition, rappel ni personnes)
export function openAppointmentForm({ date = todayKey(), appointmentId = null, scope = 'all', occurrence = null, returnTo = null } = {}) {
  const editing = appointmentId ? app.data.appointments?.get(appointmentId) : null;
  if (appointmentId && (!editing || editing.deletedAt || !myAppointmentRights(editing).edit)) {
    toast(t('agenda.rdv.introuvable'));
    return null;
  }
  const onlyThis = Boolean(editing) && scope === 'this';
  const base = editing
    ? (onlyThis ? occurrenceAt(editing, occurrence) : scope === 'following' ? { ...editing, date: occurrence } : editing)
    : { title: '', date, days: 1, allDay: false, start: '09:00', end: null, place: '', note: '', repeat: null, repeatInterval: 1, repeatUntil: null, repeatCount: null, reminders: [] };
  if (!base) {
    toast(t('agenda.rdv.introuvable'));
    return null;
  }
  // Valeurs en cours de la feuille
  const v = {
    title: base.title, date: base.date, days: base.days ?? 1, allDay: base.allDay, start: base.start ?? '09:00', end: base.end ?? null, place: base.place ?? '', note: base.note ?? '',
    // Une copie locale d'avant la migration 57 ('2week') : des semaines, tous les 2
    repeat: onlyThis ? null : base.repeat === '2week' ? 'week' : base.repeat ?? null,
    every: onlyThis || !base.repeat ? 1 : (base.repeatInterval ?? 1) * (base.repeat === '2week' ? 2 : 1),
    endMode: base.repeatCount ? 'count' : base.repeatUntil ? 'until' : 'never',
    until: base.repeatUntil ?? addDays(base.date, 91), count: base.repeatCount ?? 10, reminders: onlyThis ? [] : [...(base.reminders ?? [])],
  };
  const owner = !editing || editing.access === 'owner';
  const withPeople = !onlyThis && scope !== 'following' && owner && mayShareOwn(app.user?.role);
  const error = errorNote();

  // Titre, lieu, note : champs de saisie (aucun curseur mis tout seul)
  const titleInput = h('input', { class: 'input', type: 'text', maxlength: String(APPOINTMENT_TITLE_MAX), autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'next', 'aria-label': t('agenda.rdv.champ.titre') });
  titleInput.value = v.title;
  const placeInput = h('input', { class: 'input', type: 'text', maxlength: String(APPOINTMENT_PLACE_MAX), autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', placeholder: t('agenda.rdv.lieu.placeholder'), 'aria-label': t('agenda.rdv.champ.lieu.lu') });
  placeInput.value = v.place;
  const noteInput = h('textarea', { class: 'input input--area', rows: '2', maxlength: String(APPOINTMENT_NOTE_MAX), placeholder: t('agenda.rdv.note.placeholder'), 'aria-label': t('agenda.rdv.champ.note.lu') });
  noteInput.value = v.note;

  // Du, Au, heures, répétition, fin de répétition, rappel : sélecteurs du
  // téléphone. Changer « Du » garde le nombre de jours (le rendez-vous se
  // déplace) ; « Au » vaut « Même jour » au départ ; choisir le même jour
  // que « Du » (ou avant), ou effacer la date dans le sélecteur, y revient.
  const dateInput = pickerInput('date');
  const datePicker = nativePicker(dateInput, 'calendar');
  dateInput.addEventListener('change', () => {
    if (isDate(dateInput.value)) v.date = dateInput.value;
    paint();
  });
  const untilDayInput = pickerInput('date');
  const untilDayPicker = nativePicker(untilDayInput, 'calendar');
  // Revenu au même jour : une fin avant le début s'en va
  const setDays = (days) => {
    v.days = days;
    if (v.days === 1 && v.end && v.end <= v.start) v.end = null;
    paint();
  };
  untilDayInput.addEventListener('change', () => {
    setDays(isDate(untilDayInput.value) ? Math.min(APPOINTMENT_DAYS_MAX, Math.max(1, daysFrom(v.date, untilDayInput.value) + 1)) : 1);
  });
  const daysHint = h('p', { class: 'field__hint', role: 'status' });
  const startInput = pickerInput('time');
  const startPicker = nativePicker(startInput, 'clock');
  startInput.addEventListener('change', () => {
    if (isTime(startInput.value)) {
      // Le même jour, la fin suit le début, sinon elle passerait avant
      if (v.days === 1 && v.end && v.end <= startInput.value) v.end = null;
      v.start = startInput.value;
    }
    paint();
  });
  const endInput = pickerInput('time');
  const endPicker = nativePicker(endInput, 'clock');
  endInput.addEventListener('change', () => {
    v.end = isTime(endInput.value) ? endInput.value : null;
    paint();
  });
  const clearEnd = h('button', { class: 'icon-btn rdv-clear', type: 'button', 'aria-label': t('agenda.rdv.fin.effacer'), onClick: () => {
    v.end = null;
    paint();
  } }, icon('close', 'icon--sm'));
  const allDaySwitch = h('button', { class: 'switch', type: 'button', role: 'switch', 'aria-label': t('agenda.rdv.champ.journee'), onClick: () => {
    v.allDay = !v.allDay;
    // « Toute la journée » : les rappels « avant le début » s'en vont, ceux
    // « à une heure précise » restent
    if (v.allDay) v.reminders = withoutTimeRules(v.reminders);
    paint();
  } });
  // « Ne se répète pas », ou « Tous les [N] [jours | semaines | mois |
  // ans] » (screens/repeat-every.js, décision du 3 décembre 2026) ; la
  // phrase dessous dit le jour (« Toutes les 3 semaines (le jeudi) »)
  const repeatControl = repeatEveryControl({ neverLabel: t('agenda.rdv.repetition.aucune'), onChange: ({ unit, every }) => {
    v.repeat = APPOINTMENT_REPEATS.includes(unit) ? unit : null;
    v.every = v.repeat ? every : 1;
    paint();
  } });
  const repeatHint = h('p', { class: 'field__hint' });
  const endModes = [['never', t('agenda.rdv.fin.jamais')], ['until', t('agenda.rdv.fin.le')], ['count', t('agenda.rdv.fin.apres')]].map(([value, label]) => {
    const option = h('button', { class: 'segmented__opt', type: 'button', role: 'radio', onClick: () => {
      v.endMode = value;
      paint();
    } }, label);
    option.dataset.value = value;
    return option;
  });
  const endSwitch = h('div', { class: 'segmented rdv-end', role: 'radiogroup', 'aria-label': t('agenda.rdv.champ.finRepetition') }, endModes);
  const untilInput = pickerInput('date');
  const untilPicker = nativePicker(untilInput, 'calendar');
  untilInput.addEventListener('change', () => {
    if (isDate(untilInput.value)) v.until = untilInput.value;
    paint();
  });
  const countInput = h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: String(REPEAT_COUNT_MIN), max: String(REPEAT_COUNT_MAX), step: '1', 'aria-label': t('agenda.rdv.fin.nombre') });
  countInput.value = String(v.count);
  countInput.addEventListener('input', () => {
    const n = Number(countInput.value);
    if (Number.isInteger(n)) v.count = n;
    paintTotal();
  });
  const total = h('p', { class: 'field__hint', role: 'status' });
  // Rappels : jusqu'à deux, la liste commune de reminders.js
  // (screens/reminders-field.js) ; « Personnalisé… » : une feuille
  // par-dessus celle-ci (fenêtre sur ordinateur), rien de changé avant « OK »
  const remindersControl = remindersField({
    onChange: (rules) => {
      v.reminders = rules;
      paint();
    },
    onCustom: ({ index, rule, other }) => {
      const custom = openSheet({
        title: t('rappels.perso.titre'),
        content: customReminderPanel({
          kind: 'appointment', date: v.date, time: v.allDay ? null : v.start, rule, other, repeats: Boolean(v.repeat),
          onCancel: () => custom.close(),
          onOk: (value) => {
            custom.close();
            const next = [...v.reminders];
            next[index] = value;
            v.reminders = next.filter(Boolean);
            paint();
          },
        }).element,
        pc: 'modal',
        size: 'sm',
      });
    },
  });

  const timeRow = h('div', { class: 'time-row' },
    formField(t('agenda.rdv.champ.debut'), startPicker.element),
    formField(t('agenda.rdv.champ.fin'), h('div', { class: 'rdv-end-time' }, endPicker.element, clearEnd), { aside: t('agenda.rdv.facultative') }));
  const repeatSub = h('div', { class: 'rdv-sub' },
    formField(t('agenda.rdv.champ.finRepetition'), endSwitch),
    untilPicker.element,
    h('div', { class: 'rdv-count' }, countInput),
    total);

  // Personnes : le choix du partage des listes (propriétaire, pas un invité)
  const picker = withPeople ? peoplePicker({ me: app.user, users: app.data.users ?? [], members: editing?.members ?? [], appointment: true, initialFocus: false }) : null;

  // Nombre de fois (« 32 rendez-vous ») sous la fin de la répétition
  const paintTotal = () => {
    const n = v.repeat && v.endMode !== 'never' ? occurrenceCount(fieldsNow()) : null;
    total.textContent = n && n > 0 ? t('agenda.rdv.fin.total', { count: n }) : '';
    total.hidden = !total.textContent;
  };

  // Champs tels qu'ils seraient enregistrés
  const fieldsNow = () => ({
    title: titleInput.value, date: v.date, days: v.days, allDay: v.allDay, start: v.allDay ? null : v.start, end: v.allDay ? null : v.end,
    place: placeInput.value, note: noteInput.value, repeat: v.repeat, repeatInterval: v.repeat ? v.every : 1,
    repeatUntil: v.repeat && v.endMode === 'until' ? v.until : null, repeatCount: v.repeat && v.endMode === 'count' ? v.count : null,
    reminders: v.reminders,
  });

  const paint = () => {
    // « Du » et « Au » : la date courte (« 19 déc. », l'année si ce n'est
    // pas celle d'aujourd'hui), la phrase dessous redit tout en entier
    const today = todayKey();
    // (« Au » sans l'année : la phrase dessous la donne)
    const short = (key, year) => formatDate(utc(key), { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
    const last = plusDays(v.date, v.days - 1);
    datePicker.set(short(v.date, v.date.slice(0, 4) !== today.slice(0, 4)), t('agenda.rdv.choisir.du', { value: longDay(v.date, today, { year: true }) }));
    dateInput.value = v.date;
    const sameDay = t('agenda.rdv.au.memeJour');
    untilDayPicker.set(v.days > 1 ? short(last, false) : sameDay, t('agenda.rdv.choisir.au', { value: v.days > 1 ? longDay(last, today, { year: true }) : sameDay }));
    untilDayInput.value = last;
    untilDayInput.min = v.date;
    untilDayInput.max = plusDays(v.date, APPOINTMENT_DAYS_MAX - 1);
    if (v.days > 1) {
      const from = longDay(v.date, today);
      const to = longDay(last, today, { year: last.slice(0, 4) !== v.date.slice(0, 4) });
      daysHint.textContent = v.allDay ? t('agenda.rdv.jours.aide', { count: v.days, from, to })
        : v.end ? t('agenda.rdv.jours.aideHeures', { from, to, start: timeLabel(v.start), end: timeLabel(v.end) })
          : t('agenda.rdv.jours.aideDebut', { from, to, start: timeLabel(v.start) });
    } else daysHint.textContent = '';
    daysHint.hidden = v.days === 1;
    allDaySwitch.setAttribute('aria-checked', String(v.allDay));
    timeRow.hidden = v.allDay;
    startPicker.set(timeLabel(v.start), t('agenda.rdv.choisir.debut', { value: timeLabel(v.start) }));
    startInput.value = v.start;
    endPicker.set(v.end ? timeLabel(v.end) : t('agenda.rdv.fin.aucune'), t('agenda.rdv.choisir.fin', { value: v.end ? timeLabel(v.end) : t('agenda.rdv.fin.aucune') }));
    endInput.value = v.end ?? '';
    clearEnd.hidden = !v.end;
    // La phrase de la répétition suit la date (« le jeudi »)
    const repeatText = repeatLabel({ date: v.date, repeat: v.repeat, repeatInterval: v.every });
    repeatControl.set({ unit: v.repeat ?? '', every: v.every, label: t('agenda.rdv.choisir.repetition', { value: repeatText }) });
    repeatHint.textContent = v.repeat ? repeatText : '';
    repeatHint.hidden = !v.repeat;
    repeatSub.hidden = !v.repeat;
    for (const option of endModes) option.setAttribute('aria-checked', String(option.dataset.value === v.endMode));
    untilPicker.element.hidden = v.endMode !== 'until';
    if (v.until < v.date) v.until = v.date;
    untilPicker.set(t('agenda.rdv.fin.date', { date: longDay(v.until, todayKey(), { year: true }) }), t('agenda.rdv.choisir.finRepetition', { value: longDay(v.until, todayKey(), { year: true }) }));
    untilInput.value = v.until;
    untilInput.min = v.date;
    countInput.parentElement.hidden = v.endMode !== 'count';
    remindersControl.set({ rules: v.reminders, hasTime: !v.allDay, time: v.allDay ? null : v.start, hint: '' });
    paintTotal();
  };

  const form = h('div', { class: 'rdv-form' },
    error.note,
    formField(t('agenda.rdv.champ.titre'), titleInput),
    h('div', { class: 'field rdv-days' },
      h('div', { class: 'time-row' },
        formField(t('agenda.rdv.champ.du'), datePicker.element),
        formField(t('agenda.rdv.champ.au'), untilDayPicker.element, { aside: t('agenda.rdv.facultatif') })),
      daysHint),
    h('div', { class: 'group' }, h('div', { class: 'toggle-row' },
      h('div', { class: 'grow' }, h('span', { class: 'row__title' }, t('agenda.rdv.champ.journee'))),
      allDaySwitch)),
    timeRow,
    formField(t('agenda.rdv.champ.lieu'), placeInput, { aside: t('agenda.rdv.facultatif') }),
    onlyThis ? null : formField(t('agenda.rdv.champ.repetition'), repeatControl.element, { hint: repeatHint }),
    onlyThis ? null : repeatSub,
    onlyThis ? null : remindersControl.element,
    formField(t('agenda.rdv.champ.note'), noteInput, { aside: t('agenda.rdv.facultative') }),
    picker ? h('div', { class: 'field' },
      h('span', { class: 'field__label' }, t('agenda.rdv.champ.personnes')),
      h('p', { class: 'field__hint' }, t('agenda.rdv.personnes.aide')),
      picker.element) : null);

  // Champs changés (modification) : seulement ceux-là partent (la dernière
  // modification reçue gagne, champ par champ)
  const changedFields = (next) => {
    const allowed = onlyThis ? OCCURRENCE_FIELDS : SERIES_FIELDS;
    const out = {};
    for (const name of allowed) {
      const before = base[name] ?? (['place', 'note'].includes(name) ? '' : name === 'allDay' ? false : name === 'days' ? 1 : null);
      // Rappels : une liste, comparée par son contenu
      if (name === 'reminders' ? JSON.stringify(next[name] ?? []) !== JSON.stringify(base[name] ?? []) : next[name] !== before) out[name] = next[name];
    }
    // « Celui-ci et les suivants » : la date est celle de cette fois
    if (scope === 'following') delete out.date;
    return out;
  };

  let busy = false;
  async function save() {
    if (busy) return;
    const fields = cleanFields(fieldsNow(), onlyThis ? OCCURRENCE_FIELDS : SERIES_FIELDS);
    const check = onlyThis ? withChanges({ ...base, repeat: null, reminders: [] }, fields) : withChanges(base, fields);
    const problem = onlyThis ? occurrenceProblem(check) : appointmentProblem(check);
    if (problem) {
      error.show(t(problem, { max: APPOINTMENT_TITLE_MAX }), problem.includes('titre') ? titleInput : null);
      form.scrollIntoView?.({ block: 'start' });
      return;
    }
    error.show('');
    busy = true;
    try {
      let id = appointmentId;
      if (!editing) {
        id = await appointmentActions.createAppointment(fields);
      } else {
        const changes = changedFields(check);
        if (Object.keys(changes).length) id = await appointmentActions.updateAppointment(appointmentId, changes, { scope, occurrence });
      }
      sheet.close();
      // Personnes (en ligne : le partage demande le serveur)
      const payload = picker?.payload();
      if (payload && membersChanged(editing?.members ?? [{ id: app.user.id, isOwner: true }], payload)) {
        try {
          await appointmentActions.shareAppointment(id, payload);
          toast(t(editing ? 'agenda.rdv.enregistre' : 'agenda.rdv.cree'), { low: true });
        } catch (err) {
          toast(t('agenda.rdv.partageEchec', { message: errorMessage(err) }));
        }
        return;
      }
      toast(t(editing ? 'agenda.rdv.enregistre' : 'agenda.rdv.cree'), { low: true });
    } finally {
      busy = false;
    }
  }

  paint();
  const buttons = [
    h('button', { class: 'btn btn--secondary', type: 'button', onClick: () => sheet.close() }, t('agenda.rdv.annuler')),
    h('button', { class: 'btn btn--primary', type: 'button', onClick: () => save() }, t('agenda.rdv.enregistrer')),
  ];
  const title = editing ? t(onlyThis ? 'agenda.rdv.modifier.cette' : 'agenda.rdv.modifier.titre') : t('agenda.rdv.nouveau');
  const sheet = isDesktop()
    ? openSheet({ title, content: form, footer: [h('span', { class: 'grow' }), ...buttons], returnTo })
    : openSheet({ title, scroll: true, content: [form, h('div', { class: 'dialog__actions rdv-actions' }, buttons)], returnTo });
  return sheet;
}
