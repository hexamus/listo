// Écran « Accueil » (#/accueil, premier écran depuis le 23 novembre 2026 ;
// maquettes design/accueil-notes/accueil-1, accueil-2 et pc-accueil-1) :
// voir d'un coup d'œil ce qui attend, sans arriver directement sur les
// listes.
//
// - En-tête : « Bonjour Gabriel », la date du jour dans la langue du
//   compte, la pastille d'état (un appui synchronise), puis la cloche
//   (étape 4 du cadrage) : elle ouvre la page Notifications, avec le nombre
//   de non lues en pastille (« 9+ » au-delà de 9 ; le nombre est dans son
//   nom lu, « Notifications, 3 non lues » ; bell.js). Ce nombre n'est
//   montré que sur la cloche (pas dans la tuile Compte) ; Accueil coupé, la
//   cloche passe dans la barre du haut de l'Agenda, de Listes et de Notes.
// - Tuiles : Agenda (« Échéances » jusqu'au 1er décembre 2026 ; toute la
//   largeur du téléphone, en tête), Listes, Notes (étape 2 du cadrage),
//   « À offrir » (mes réservations dans les listes d'envies, seulement si
//   j'en ai ; toute la largeur sur le téléphone), Compte (ordre de départ
//   du 1er décembre 2026, home-tiles.js). Depuis le 23 novembre
//   2026, chacun choisit leur ordre et masque celles qu'il veut (sauf
//   Compte) dans Réglages › Accueil (home-tiles.js) ; sans choix, cet
//   ordre-là, toutes affichées. Deux colonnes sur le téléphone (une sous
//   340 px) : une tuile restée seule sur sa ligne prend toute la largeur
//   (tileLayout), jamais de trou ; trois sur ordinateur, à toutes les
//   largeurs, avec sa propre règle (pcTileSpans, plus bas). Notes coupées
//   (Réglages › Fonctions, features.js) : pas de tuile Notes. « Projets »
//   (docs/cadrage-projets.md, 3.3) : seulement quand la personne a activé
//   la fonction ; en dernier, sur toute la largeur ; son contenu (« Mes
//   cartes », « Mes projets » ou « Un projet ») est choisi par chacun dans
//   Réglages › Accueil (25 novembre 2026, projects-tile.js).
// - Accueil à la carte (1er décembre 2026, docs/cadrage-accueil-perso.md) :
//   chacun choisit la largeur de chaque tuile (« Moitié » ou « Pleine
//   largeur ») et ce que montrent les tuiles Agenda (agenda-tile.js),
//   Listes (lists-tile.js), Notes, « À offrir » et Projets
//   (home-tiles.js) ; au départ, l'Accueil d'avant, exactement. Sur le
//   téléphone, le contenu suit la largeur que la tuile a vraiment (une
//   « Moitié » seule sur sa ligne prend toute la largeur, et le contenu
//   d'une tuile large). Sur ordinateur (décision du 1er décembre 2026,
//   option « A ») : « Moitié » = une colonne, « Pleine largeur » = deux,
//   dans la grille de trois colonnes (à toutes les largeurs) ; chaque
//   tuile garde exactement sa largeur (pcTileSpans, 10 décembre 2026) ; une
//   tuile de deux colonnes ou plus montre le contenu d'une tuile large.
// - « + » dans le titre des tuiles (décision du propriétaire du 2 décembre
//   2026 ; maquettes design/accueil-perso/plus, kit 16.59) : Agenda
//   « Nouveau rendez-vous » (la feuille du jour, sur l'Accueil), Listes
//   « Nouvelle liste », Notes « Nouvelle note » (la note s'ouvre, curseur
//   dans le texte), et Projets en « Un projet » seulement « Nouvelle carte
//   dans … » (le projet sur sa première colonne, champ d'ajout prêt). Un
//   bouton à côté du titre, jamais dedans ; seulement quand la personne
//   peut le faire (home-tiles.js, tileQuickAdds). Plus de ligne « Nouvelle
//   note » ni « Dicter » dans la tuile Notes : pas de dictée sur l'Accueil.
// - Accueil coupé dans les Réglages : cet écran mène tout de suite au
//   premier écran choisi (app.js le fait aussi pour #/accueil).
// - Chaque ligne est un vrai bouton (au moins 44 px), lu avec son nombre
//   (« En retard, 2 tâches »). Le titre d'une tuile ouvre l'écran entier.
// - Tout vient de la copie locale (aucune demande de plus au serveur) :
//   l'écran marche hors ligne et se redessine en temps réel, à minuit et à
//   chaque minute (une tâche du jour passe « En retard » à son heure).
// - Barre de menu (« bandeau du bas » jusqu'au 3 décembre 2026) : pas sur
//   l'Accueil au départ (décision du propriétaire, de nouveau le 23
//   novembre 2026 : ses tuiles mènent déjà partout) ; depuis le 3 décembre
//   2026 (docs/cadrage-barre-retour.md), chacun peut l'y mettre (Réglages ›
//   Accueil, « Barre de menu sur l'Accueil » ; posée par app.js, tabbar.js,
//   « Accueil » sélectionné, jamais de loupe). L'activer masque la tuile
//   « Compte » d'office (la barre mène aux Réglages ; la personne peut la
//   remettre) ; la désactiver la ramène à sa place (home-tiles.js). Toutes
//   les tuiles masquées : « Aucune tuile affichée » et « Choisir les
//   tuiles » (Réglages › Accueil).
// - Quand tout tient dans l'écran, rien ne défile ni ne rebondit (iPhone
//   compris) : scroll-lock.js mesure la zone et la bloque ; sinon (petit
//   téléphone, beaucoup de tuiles), elle défile normalement.
// Rien ici ne donne un droit : chaque écran ouvert revérifie les siens.

import { h, icon, replace, speakAs } from '../dom.js';
import { navigate } from '../router.js';
import { longToday, todayKey } from '../format.js';
import { TYPE_LABELS } from '../list-types.js';
import { listCountsByType, saveTypeFilter, listNews, loadListSort, loadItemSort, canEditList } from '../store.js';
import { app, onDataChange, refreshData, isDesktop, shownFeatures, canCreateProjects, allowedNow } from '../app.js';
import { welcomeHint } from '../access.js';
import { syncPill, toast, drawWhenIdle, offlineBanner, watchNewDay, watchMinute } from '../ui.js';
import { effectiveMine, loadDeadlineScope, deadlineProjects, agendaAppointments } from '../deadlines.js';
import { repeats, dayOfOccurrence } from '../appointments.js';
import { tileAppointments, TILE_APPOINTMENTS } from '../agenda-calendar.js';
import { agendaTileView, agendaTileSection, dayOf } from '../agenda-tile.js';
import { appointmentsOn } from '../features.js';
import { listsTileShown } from '../lists-tile.js';
import { listIcon } from '../list-icons.js';
import { progressLabel } from '../words.js';
import { dueDateLabel } from '../format.js';
import { setPcListType } from './pc-side.js';
import { sortedNotes, titleOf, openQuickNote } from './notes.js';
import { projectsInOrder, openNewProject, compareNames } from './projects.js';
import { myCards, urgentCards, projectUnread, columnCounts } from '../project-view.js';
import { projectsTilesShown, projectRows, projectTileCards, chipsShown, TILE_ROWS, HALF_TILE_ROWS, PROJECT_TILE_CARDS } from '../projects-tile.js';
import { contentColumns, filledCount, linesWithMore, columnsLayout } from '../tile-columns.js';
import { cardDue, cardIsNew } from './project.js';
import { nowTime, timeLabel } from '../due-time.js';
import { isNoteUnread } from '../store.js';
import { computeGifts, recentGifts, hasGifts } from '../gifts.js';
import { openGift, forLabel } from './gifts.js';
import { lockWhenFits } from '../scroll-lock.js';
import { bell } from '../bell.js';
import { shownTiles, tileLayout, firstScreen, fullTiles, normalizeHome, notesShown, giftsShown, pcTileSpans, PC_COLUMNS, tileQuickAdds, baseTile, deviceHome, tilesOfKind } from '../home-tiles.js';
import { listTileShown, noteTileShown } from '../kind-tiles.js';
import { plainText } from '../note-format.js';
import { typeOf } from '../list-types.js';
import { undoRepeatSettle } from '../undo.js';
import { openAppointmentForm } from './appointment.js';
import { t } from '../i18n.js';
import { changelogNews } from '../changelog.js';
import * as actions from '../actions.js';

// Réglage de l'Accueil de CET appareil (deux Accueils depuis le 10 décembre
// 2026, home-tiles.js, deviceHome) : celui de l'ordinateur à partir de
// 1 024 px, celui du téléphone sinon ; rien en commun entre les deux
const homeNow = () => deviceHome(app.data.home, isDesktop() ? 'pc' : 'phone');

// --- Morceaux d'une tuile (balisage de design/accueil-notes) ---

// Tuile : carte avec son titre (un bouton qui ouvre l'écran entier) et ses
// lignes ; spoken : nom lu du titre s'il dit plus (« Notes, 12 notes ») ;
// count : petite pastille grise au bout du titre (tuile Notes : « 12 »),
// muette pour les lecteurs d'écran (le nombre est dans spoken)
// (« toute la largeur » sur le téléphone : tile--wide, posé par renderHome
// d'après tileLayout ; sur ordinateur, tile--span2… d'après pcTileSpans) ; aside : petit texte à droite du titre (tuile Agenda :
// ce qu'elle compte, « Rendez-vous et tâches » ; lu avec le titre) ;
// quick : le « + » de la tuile (quickButton, 2 décembre 2026) : la ligne
// du titre devient une rangée .tile__top, le titre puis le « + », à côté
// et jamais dedans (le titre ouvre toujours l'écran)
function tile(name, iconName, onOpen, rows, { spoken = null, count = null, dot = false, aside = null, quick = null } = {}) {
  const head = h('button', { class: 'tile__head', type: 'button', speak: spoken, onClick: onOpen }, icon(iconName), h('span', { class: 'tile__name' }, name),
    dot ? h('span', { class: 'tile__dot', 'aria-hidden': 'true' }) : null,
    aside ? h('span', { class: 'tile__aside' }, aside) : null,
    count ? h('span', { class: 'count', 'aria-hidden': 'true' }, String(count)) : null);
  return h('section', { class: 'card tile', 'aria-label': name },
    quick ? h('div', { class: 'tile__top' }, head, quick) : head,
    rows);
}

// « + » dans le titre d'une tuile (décision du propriétaire du 2 décembre
// 2026 ; maquettes design/accueil-perso/plus, kit 16.59) : un disque bleu
// clair de 32 px (28 px sur ordinateur) dans une zone touchée de 44 × 44 px,
// le signe « + » (jamais la couleur seule), un nom lu (« Nouvelle note »),
// repris par l'info-bulle de l'ordinateur (data-pc-tip). key : data-quick
// (agenda, lists, notes, card) ; dialog : il ouvre une feuille.
// Il n'existe que si la personne peut faire ce qu'il propose
// (home-tiles.js, tileQuickAdds) ; le serveur revérifie tout.
function quickButton(key, label, onClick, { dialog = false } = {}) {
  return h('button', {
    class: 'tile__quick', type: 'button', 'aria-label': label, 'data-pc-tip': label, 'data-quick': key,
    'aria-haspopup': dialog ? 'dialog' : null, onClick,
  }, h('span', { class: 'tile__disc' }, icon('plus')));
}

// Lignes d'une tuile (liste à puces sans puces). columns : colonnes de
// contenu d'une tuile large de l'ordinateur (11 décembre 2026,
// tile-columns.js) : sur 2 ou 3, les lignes se rangent colonne par
// colonne (.tile__rows--cols, kit 16.79 ; --r1 à --r8 : lignes par
// colonne, --c2 ou --c3 : colonnes remplies, jamais une colonne vide).
// Des classes du kit seulement, jamais de style posé par le code.
function rowsOf(rows, columns = 1) {
  const layout = columnsLayout(rows.length, columns);
  const cls = layout ? `tile__rows tile__rows--cols tile__rows--r${layout.rows} tile__rows--c${layout.cols}` : 'tile__rows';
  return h('ul', { class: cls }, rows.map((row) => h('li', {}, row)));
}

// Ligne : libellé, puis (à droite) le point des nouveautés et un nombre, ou
// un chevron. Le nombre et le point sont cachés aux lecteurs d'écran : ils
// sont dans le nom lu (spoken, speakAs), jamais la couleur seule.
function row({ label, spoken = null, count = null, tone = '', dot = false, lead = null, onClick }) {
  return speakAs(h('button', { class: 'tile__row', type: 'button', onClick },
    lead ? icon(lead, 'icon--sm tile__lead') : null,
    h('span', { class: 'tile__label' }, label),
    dot ? h('span', { class: 'tile__dot', 'aria-hidden': 'true' }) : null,
    count === null
      ? icon('chev-r', 'icon--sm')
      : h('span', { class: `count${tone ? ` count--${tone}` : ''}`, 'aria-hidden': 'true' }, String(count))), spoken);
}

// Ligne d'ajout (« Nouveau projet ») : fond bleu clair, « + »
const addRow = (label, onClick) => h('button', { class: 'tile__row tile__row--add', type: 'button', onClick },
  icon('plus', 'icon--sm'), h('span', { class: 'tile__label' }, label));

const emptyText = (text) => h('p', { class: 'tile__empty' }, text);

// --- Les tuiles ---

// Agenda (« Échéances » jusqu'au 1er décembre 2026 ; variante B des
// maquettes design/agenda, 7b) : en tête ; « En retard » (rouge),
// « Aujourd'hui » (vert), « Plus tard » (gris) côte à côte, le nombre
// au-dessus du mot ; mêmes nombres que l'écran Agenda, avec son choix
// « Toutes / Les miennes » (deadlines.js), cartes des projets montrées dans
// l'Agenda comprises. Un nombre nul reste gris. Dessous, « Rendez-vous du
// jour » : deux lignes au plus (heure, titre, lieu ou personnes ; icône de
// répétition), seulement s'il y en a (docs/cadrage-agenda.md, étape 2).
// Accueil à la carte (1er décembre 2026, agenda-tile.js) : ce qu'elle
// compte (« Rendez-vous », « Tâches et cartes » ; rendez-vous seulement :
// « Aujourd'hui · Demain · Plus tard »), les nombres ou pas, et dessous
// rien, les rendez-vous (ou les tâches) du jour, ou les 2, 3 ou 5
// prochains ; en « Moitié » (wide faux), les trois nombres l'un sous
// l'autre et des lignes d'une seule ligne. Au départ : la tuile d'avant.
// « + » du titre (2 décembre 2026 ; withQuick : rendez-vous utilisés,
// appointmentsOn, case « Agenda » de l'Admin pour un invité comprise) : la
// feuille « Nouveau rendez-vous » du jour, sur l'Accueil, comme le « + »
// de l'Agenda (aucun curseur mis tout seul).
function deadlinesTile(wide, withQuick = false, columns = 1) {
  const open = () => navigate('deadlines');
  const quick = withQuick ? quickButton('agenda', t('accueil.plus.agenda'), (event) => openAppointmentForm({ date: todayKey(), returnTo: event.currentTarget }), { dialog: true }) : null;
  const options = { today: todayKey(), now: nowTime(), mine: effectiveMine(app.data, loadDeadlineScope()), me: app.user.id };
  const choice = normalizeHome(homeNow()).agendaTile;
  const view = agendaTileView(app.data, choice, { ...options, appointmentsUsed: appointmentsOn(app.data, app.user?.role), columns });
  const { shown } = view;
  // Une ligne ouvre l'Agenda à sa section, vue « Liste » (screens/deadlines.js)
  const openAt = (row) => () => {
    app.openDeadlines = agendaTileSection(view.entries, row, options);
    navigate('deadlines');
  };
  const lines = countLines(shown.kinds);
  const counts = view.counts.map((row) => ({ ...row, ...lines[row.key], onClick: openAt(row) }));
  const below = belowRows(view.below, shown, wide, columns);
  // Rien du tout : « Aucune échéance » (« Aucun rendez-vous » avec les
  // rendez-vous seulement)
  if (counts.every((row) => row.count === 0) && !below) {
    return tile(t('accueil.echeances'), 'calendar', open, emptyText(t(shown.kinds === 'appointments' ? 'accueil.agenda.aucunRendezVous' : 'accueil.echeances.aucune')), { quick });
  }
  // Ce qui est compté, à droite du titre (pleine largeur seulement) :
  // quand ce n'est pas le choix de départ (une seule des deux cases, ou
  // « Les prochains », qui mêle les deux)
  const aside = wide && (!(choice.appointments && choice.tasks) || choice.below === 'next')
    ? t({ both: 'accueil.agenda.compte.tout', appointments: 'accueil.agenda.compte.rendezVous', tasks: 'accueil.agenda.compte.taches' }[shown.kinds])
    : null;
  const stats = !counts.length ? null : wide
    // Les trois nombres côte à côte (le nombre, puis le mot)
    ? h('ul', { class: 'rdv-tile__stats' }, counts.map((line) => h('li', {},
      speakAs(h('button', { class: 'tile__row rdv-tile__stat', type: 'button', onClick: line.onClick },
        h('span', { class: `count${line.count && line.tone ? ` count--${line.tone}` : ''}`, 'aria-hidden': 'true' }, String(line.count)),
        h('span', { class: 'tile__label' }, line.label)), line.spoken(line.count)))))
    // En « Moitié » : l'un sous l'autre (le mot, puis le nombre)
    : rowsOf(counts.map((line) => row({ label: line.label, spoken: line.spoken(line.count), count: line.count, tone: line.count ? line.tone : '', onClick: line.onClick })));
  return tile(t('accueil.echeances'), 'calendar', open, [stats, below], { aside, quick });
}

// Libellés des trois nombres : { clé: { label, spoken(count), tone } }.
// Rendez-vous seulement : « Aujourd'hui », « Demain », « Plus tard ».
// Mêlés, avec des rendez-vous : « En retard : 2 » (étape 2 de l'Agenda) ;
// sans rendez-vous : « En retard, 2 tâches » (« tâches ou cartes » quand
// des cartes des projets comptent aussi, étape 4 des projets).
function countLines(kinds) {
  const line = (label, key, tone) => ({ label, spoken: (count) => t(key, { count }), tone });
  if (kinds === 'appointments') {
    return {
      today: line(t('accueil.echeances.aujourdhui'), 'accueil.agenda.rdv.aujourdhui.lu', 'success'),
      tomorrow: line(t('accueil.agenda.demain'), 'accueil.agenda.rdv.demain.lu', ''),
      later: line(t('accueil.echeances.plusTard'), 'accueil.agenda.rdv.plusTard.lu', ''),
    };
  }
  if (kinds === 'both' && agendaAppointments(app.data).length) {
    return {
      late: line(t('accueil.echeances.retard'), 'accueil.agenda.retard.lu', 'danger'),
      today: line(t('accueil.echeances.aujourdhui'), 'accueil.agenda.aujourdhui.lu', 'success'),
      later: line(t('accueil.echeances.plusTard'), 'accueil.agenda.plusTard.lu', ''),
    };
  }
  const cards = deadlineProjects(app.data).size > 0;
  return {
    late: line(t('accueil.echeances.retard'), cards ? 'accueil.echeances.retard.lu.cartes' : 'accueil.echeances.retard.lu', 'danger'),
    today: line(t('accueil.echeances.aujourdhui'), cards ? 'accueil.echeances.aujourdhui.lu.cartes' : 'accueil.echeances.aujourdhui.lu', 'success'),
    later: line(t('accueil.echeances.plusTard'), cards ? 'accueil.echeances.plusTard.lu.cartes' : 'accueil.echeances.plusTard.lu', ''),
  };
}

// Ce qui est sous les nombres (agenda-tile.js, agendaTileBelow) : la
// légende, puis les lignes ; rien (null) quand il n'y a rien à montrer
function belowRows(below, shown, wide, columns = 1) {
  if (below.kind === 'appointments-today') {
    // Rendez-vous du jour : deux au plus (agenda-calendar.js,
    // tileAppointments) ; sur 2 ou 3 colonnes, de quoi finir la rangée
    const shownToday = tileAppointments(below.entries.map(({ appointment, occurrence, day }) => appointmentInfo(appointment, occurrence, { day })), filledCount(TILE_APPOINTMENTS, columns));
    if (!shownToday.length) return null;
    return [caption(t('accueil.agenda.rendezVous')), rowsOf(shownToday.map((info) => entryRow(info, wide)), columns)];
  }
  if (!below.entries.length) return null;
  const title = below.kind === 'next' ? t('accueil.agenda.prochains', { count: below.entries.length }) : t('accueil.agenda.tachesDuJour');
  const withDay = below.kind === 'next';
  return [caption(title), rowsOf(below.entries.map((entry) => entryRow(entryInfo(entry, { withDay }), wide)), columns)];
}

const caption = (text) => h('p', { class: 'rdv-tile__caption', 'aria-hidden': 'true' }, text);

// Jour d'une entrée : visible (« Aujourd'hui », « Demain », « Jeu. 26
// nov. ») et lu (« aujourd'hui », « demain », la date)
function dayTexts(date) {
  const day = dayOf(date, todayKey());
  if (day === 'today') return { shown: t('format.echeance.aujourdhui'), spoken: t('format.echeance.aujourdhui.parle') };
  if (day === 'tomorrow') return { shown: t('format.echeance.demain'), spoken: t('format.echeance.demain.parle') };
  const label = dueDateLabel(date, todayKey());
  return { shown: capitalized(label), spoken: label };
}
const capitalized = (text) => (text ? text.charAt(0).toLocaleUpperCase() + text.slice(1) : text);

// Un rendez-vous pour la tuile : heure de début (« Journée » pour toute la
// journée) et de fin, titre, lieu ou personnes, répétition, nom lu ;
// toucher la ligne ouvre l'Agenda puis la fiche de cette fois.
// { allDay, start, end, title, sub, repeats, spoken, onOpen }. shown : le
// jour où la ligne est montrée (une fois sur plusieurs jours : « Jour 3 sur
// 5 » devant le lieu ; un autre jour que le premier se lit comme « Toute la
// journée », l'heure de fin étant celle du dernier jour).
function appointmentInfo(appointment, occurrence, { withDay = false, day: shown = null } = {}) {
  const others = (appointment.members ?? []).filter((m) => m.id !== app.user?.id && m.active !== false).map((m) => m.displayName);
  const withPeople = others.length ? t('accueil.agenda.avec', { names: others.join(', ') }) : '';
  const rank = dayOfOccurrence(occurrence, shown ?? (occurrence.date < todayKey() ? todayKey() : occurrence.date));
  // Le lieu ou les personnes (maquette 7b) ; les deux quand il n'y a
  // qu'une autre personne (« Cabinet Dr Martin · avec Léa »)
  const place = occurrence.place && others.length === 1 ? t('accueil.agenda.lieuAvec', { place: occurrence.place, people: withPeople }) : occurrence.place || withPeople;
  const details = rank ? [t('agenda.rdv.jourSur', rank), place].filter(Boolean).join(' · ') : place;
  const wholeDay = occurrence.allDay || Boolean(rank && rank.day > 1);
  const start = wholeDay ? t('accueil.agenda.journee') : timeLabel(occurrence.start);
  const end = wholeDay || !occurrence.end || occurrence.endDate ? null : timeLabel(occurrence.end);
  const hours = wholeDay ? t('accueil.agenda.lu.journee') : end ? t('accueil.agenda.lu.heures', { start, end }) : t('accueil.agenda.lu.heure', { start });
  // « Les prochains » : le jour d'abord (« Aujourd'hui · Cabinet Dr Martin »)
  const day = withDay ? dayTexts(shown ?? occurrence.date) : null;
  const when = day ? t('accueil.agenda.lu.jour', { day: day.spoken, when: hours }) : hours;
  return {
    allDay: wholeDay,
    start,
    end,
    title: occurrence.title,
    sub: day ? [day.shown, details].filter(Boolean).join(' · ') : details,
    repeats: repeats(appointment),
    spoken: t('accueil.agenda.lu', { when, title: occurrence.title, details: details || t('accueil.agenda.lu.rien') }),
    onOpen: () => {
      app.openAppointment = { id: appointment.id, original: occurrence.original };
      navigate('deadlines');
    },
  };
}

// Une entrée de l'Agenda (« Les prochains », « Les tâches du jour ») :
// un rendez-vous (appointmentInfo), ou une tâche ou une carte : titre, et
// dessous « jour · heure · liste » (le projet pour une carte) ; elle ouvre
// sa liste, ou la carte. task : vrai (un petit carré gris à la place de
// l'heure, comme dans le Calendrier).
function entryInfo(entry, { withDay }) {
  if (entry.appointment) return appointmentInfo(entry.appointment, entry.occurrence, { withDay, day: entry.day });
  const due = entry.item ?? entry.card;
  const title = entry.item ? entry.item.name : entry.card.title;
  const place = entry.item ? entry.list?.name ?? '' : entry.project?.name ?? '';
  const time = due.dueTime ? timeLabel(due.dueTime) : '';
  const day = dayTexts(due.dueDate);
  return {
    task: true,
    title,
    sub: [withDay ? day.shown : null, time || null, place || null].filter(Boolean).join(' · '),
    spoken: t('accueil.agenda.tache.lu', { title, when: time ? t('format.jourAHeure', { day: day.spoken, time }) : day.spoken, place }),
    onOpen: () => (entry.item ? navigate('list', { id: entry.list.id }) : navigate('projectCard', { id: entry.card.projectId, cardId: entry.card.id })),
  };
}

// Ligne d'une entrée. Pleine largeur : deux étages (l'heure, ou le carré
// d'une tâche ; titre, répétition ; dessous lieu, personnes, jour). En
// « Moitié » : une seule ligne (l'heure et le titre, ou le carré et le
// titre). Lue en entier (spoken).
function entryRow(info, wide) {
  const lead = info.task
    ? h('span', { class: 'agenda-tile__task', 'aria-hidden': 'true' }, h('i', {}))
    : wide
      ? h('span', { class: 'rdv-tile__when', 'aria-hidden': 'true' }, h('b', {}, info.start), info.end ? h('span', {}, info.end) : null)
      : h('b', { class: 'agenda-tile__time', 'aria-hidden': 'true' }, info.start);
  const strong = h('span', { class: `tile__strong${info.task ? '' : ' rdv-tile__strong'}` }, info.title, info.repeats ? icon('repeat') : null);
  if (!wide) {
    return h('button', { class: 'tile__row agenda-tile__line', type: 'button', 'aria-label': info.spoken, onClick: info.onOpen },
      lead, h('span', { class: 'tile__label' }, strong));
  }
  return h('button', { class: 'tile__row tile__row--two', type: 'button', 'aria-label': info.spoken, onClick: info.onOpen },
    lead,
    h('span', { class: 'tile__label' }, strong, info.sub ? h('span', { class: 'tile__sub' }, info.sub) : null),
    icon('chev-r', 'icon--sm'));
}

// Listes : une ligne par type que la personne a, avec son nombre de listes
// et le point des nouveautés. Une ligne ouvre « Listes » sur ce type :
// téléphone, le filtre retenu sur l'appareil ; ordinateur, le type choisi
// dans le menu de gauche. « + » du titre (2 décembre 2026 ; withQuick :
// Listes utilisées) : le formulaire « Nouvelle liste », comme le « + » de
// l'écran Listes (sa croix ramène à l'Accueil) ; il remplace la ligne
// « Nouvelle liste » d'une tuile sans liste (« Aucune liste » reste).
function listsTile(pc, withQuick = false, columns = 1) {
  const quick = withQuick ? quickButton('lists', t('accueil.plus.listes'), () => navigate('newList')) : null;
  const pick = (type) => {
    if (pc) setPcListType(type);
    else if (type !== null) saveTypeFilter(type);
  };
  // Le titre ouvre « Listes » sur « Toutes », sur ordinateur comme sur le
  // téléphone (décision du propriétaire du 1er décembre 2026 : avant, le
  // téléphone gardait le dernier type choisi, par exemple « Tâches »). Le
  // bouton « Listes » de la barre de menu aussi, depuis le 3 décembre 2026.
  const open = () => {
    pick('all');
    navigate('lists');
  };
  // « Des listes choisies » (Accueil à la carte, lists-tile.js) : une ligne
  // par liste (son icône, son nom, le point des nouveautés, le nombre de
  // choses qui restent) ; elle ouvre la liste. Aucune liste choisie encore
  // visible : par type, comme au départ.
  const chosen = listsTileShown(homeNow(), app.data, { sort: loadListSort() });
  if (chosen.mode === 'chosen') {
    return tile(t('accueil.listes'), 'tasks', open, rowsOf(chosen.lists.map((list) => {
      const news = Boolean(listNews(app.data, list.id));
      const progress = progressLabel(list.remaining, list.total, list);
      return row({
        label: list.name,
        lead: listIcon(list),
        spoken: t(news ? 'accueil.listes.liste.lu.nouveautes' : 'accueil.listes.liste.lu', { name: list.name, progress }),
        count: list.remaining,
        dot: news,
        onClick: () => navigate('list', { id: list.id }),
      });
    }), columns), { quick });
  }
  const types = listCountsByType(app.data);
  return tile(t('accueil.listes'), 'tasks', open, types.length === 0
    ? emptyText(t('accueil.listes.aucune'))
    : rowsOf(types.map(({ type, count, news }) => row({
      label: TYPE_LABELS[type],
      spoken: news ? t('listes.type.lu.nouveautes', { type: TYPE_LABELS[type], count }) : t('listes.type.lu', { type: TYPE_LABELS[type], count }),
      count,
      dot: news,
      onClick: () => {
        pick(type);
        navigate('lists');
      },
    })), columns), { quick });
}

// Notes : le nombre de notes (pastille au bout du titre, « Notes, 12 notes »
// au lecteur d'écran ; décision du 23 novembre 2026), les dernières
// modifiées (trois ; cinq sur ordinateur ; au choix de chacun depuis le
// 1er décembre 2026 : 2, 3 ou 5, deux de plus sur ordinateur,
// home-tiles.js, notesShown). « + » du titre (2 décembre 2026 ; withQuick :
// Notes utilisées) : une nouvelle note s'ouvre, le curseur dans le texte
// (geste fait pour écrire, test/focus.test.js) ; il remplace la grande
// ligne « + Nouvelle note » et la ligne « Dicter » (plus de dictée sur
// l'Accueil : elle reste dans Notes et dans les listes), et la place
// libérée montre une note de plus. Une note ouvre son écran ; le titre
// ouvre l'écran Notes.
function notesTile(pc, withQuick = false, columns = 1) {
  const notes = sortedNotes('recent');
  const latest = [...notes].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, filledCount(notesShown(homeNow(), pc), columns));
  const quick = withQuick ? quickButton('notes', t('accueil.plus.notes'), () => openQuickNote()) : null;
  const open = () => navigate('notes');
  if (!notes.length) return tile(t('accueil.notes'), 'note', open, emptyText(t('accueil.notes.aucune')), { quick });
  return tile(t('accueil.notes'), 'note', open, [
    rowsOf(
      // Note modifiée par quelqu'un d'autre depuis ma dernière lecture : le
      // point des nouveautés (et dans le nom lu, jamais la couleur seule)
      latest.map((note) => {
        const news = isNoteUnread(app.data, note.id);
        return h('button', { class: 'tile__row', type: 'button', 'aria-label': news ? t('notes.tuile.nouveautes', { name: titleOf(note) }) : null, onClick: () => navigate('note', { id: note.id }) },
          h('span', { class: 'tile__label' }, titleOf(note)),
          news ? h('span', { class: 'tile__dot', 'aria-hidden': 'true' }) : null);
      }), columns),
  ], { spoken: t('accueil.notes.lu', { count: notes.length }), count: notes.length, quick });
}

// « À offrir » (gifts.js) : seulement si j'ai au moins une réservation ou
// participation en cours. Le titre (avec le nombre de cadeaux encore à
// acheter) ouvre la page ; dessous, les trois derniers réservés pas encore
// achetés (2, 3 ou 5 au choix depuis le 1er décembre 2026, giftsShown ;
// « Lego Technic grue » / « Pour Zoé · réservé »), chacun ouvre le
// souhait dans sa liste. Tout acheté : « Tout est acheté ».
function giftsTile(columns = 1) {
  const { total, toBuy } = computeGifts(app.data, app.user.id);
  if (!total) return null;
  const recent = recentGifts(app.data, app.user.id, filledCount(giftsShown(homeNow()), columns));
  const sub = (gift) => {
    const name = gift.recipient.name ?? forLabel(gift);
    return gift.alone ? t('offrir.tuile.reserve', { name }) : t('offrir.tuile.participe', { name, count: gift.people });
  };
  return tile(t('offrir.titre'), 'gift', () => navigate('gifts'), recent.length
    ? rowsOf(recent.map((gift) => h('button', { class: 'tile__row tile__row--two', type: 'button', onClick: () => openGift(gift) },
      h('span', { class: 'tile__label' },
        h('span', { class: 'tile__strong' }, gift.item.name),
        h('span', { class: 'tile__sub' }, sub(gift))),
      icon('chev-r', 'icon--sm'))), columns)
    : emptyText(t('offrir.tuile.toutAchete')),
  { spoken: toBuy ? t('offrir.tuile.lu', { count: toBuy }) : t('offrir.tuile.lu.toutAchete'), count: toBuy || null });
}

// Projets (docs/cadrage-projets.md, 3.3 ; maquette accueil-1) : son
// contenu est choisi par chacun dans Réglages › Accueil (décision du
// 25 novembre 2026 ; projects-tile.js) : « Mes cartes » (au départ),
// « Mes projets » ou « Un projet ». Aucun projet : « Aucun projet » et
// « Nouveau projet » (quel que soit le choix). Le titre ouvre l'écran
// « Projets » (« Un projet » : ce projet). En « Moitié » (wide faux ;
// Accueil à la carte) : deux lignes courtes (projects-tile.js,
// HALF_TILE_ROWS). withQuick : le « + » de « Un projet » (seulement pour
// qui peut y créer des cartes, home-tiles.js, tileQuickAdds) ; jamais en
// « Mes cartes » ni en « Mes projets ».
// Plusieurs tuiles Projets (décision du propriétaire du 10 décembre 2026) :
// shown est ce que montre CETTE tuile (projects-tile.js, projectsTilesShown ;
// null : rien) ; first : c'est la première tuile Projets montrée (sans
// aucun projet, elle seule dit « Aucun projet »).
function projectsTile(wide, shown, withQuick = false, first = true, columns = 1) {
  if (!shown) return null;
  const projects = projectsInOrder();
  const open = () => navigate('projects');
  if (!projects.length) {
    if (!first) return null;
    return tile(t('accueil.projets'), 'kanban', open,
      // (« Nouveau projet » : seulement avec « Peut créer ses propres
      // projets », case de l'Admin)
      [emptyText(t('accueil.projets.aucun')), canCreateProjects() ? rowsOf([addRow(t('accueil.projets.nouveau'), () => openNewProject())]) : null]);
  }
  if (shown.mode === 'projects') return myProjectsTile(open, wide, columns);
  if (shown.mode === 'project') return oneProjectTile(shown.project, wide, withQuick, columns);
  return myCardsTile(projects, open, wide, columns);
}

// Ligne d'une de mes cartes : titre, et dessous « projet · colonne ·
// échéance » (« En retard » en rouge ET écrit ; sans le projet dans la
// tuile « Un projet ») ; elle ouvre la carte. short (tuile en « Moitié ») :
// dessous, l'échéance seulement (sinon la colonne)
function cardRow(card, project, { withProject = true, short = false } = {}) {
  const column = (project?.columns ?? []).find((c) => c.id === card.columnId);
  const due = cardDue(card, project);
  const late = due?.state === 'late';
  const when = late ? t('accueil.projets.retard') : due?.when;
  const parts = short
    ? [when ? capitalized(when) : column?.name ?? '']
    : [withProject ? project?.name ?? '' : '', column?.name ?? '', when].filter(Boolean);
  const fresh = cardIsNew(card);
  return h('button', {
    class: 'tile__row tile__row--two', type: 'button',
    onClick: () => navigate('projectCard', { id: card.projectId, cardId: card.id }),
  },
  h('span', { class: 'tile__label' },
    h('span', { class: 'tile__strong' }, card.title),
    h('span', { class: `tile__sub${late ? ' tile__sub--late' : ''}` }, parts.join(' · ')),
    fresh ? h('span', { class: 'visually-hidden' }, t('projets.face.nouveautes')) : null),
  fresh ? h('span', { class: 'tile__dot', 'aria-hidden': 'true' }) : null,
  icon('chev-r', 'icon--sm'));
}

// « Mes cartes » : le nombre de mes cartes (attribuées à moi, pas faites)
// dans la pastille du titre, puis les trois plus urgentes (en retard
// d'abord, puis par échéance, puis les plus récemment modifiées). Aucune
// carte pour moi : « Aucune carte pour vous » et « Projets ».
function myCardsTile(projects, open, wide = true, columns = 1) {
  // Point des nouveautés (étape 3) : un projet a du nouveau pour moi
  const news = projects.some((project) => projectUnread(app.data, project.id));
  const mine = myCards(app.data, app.user.id);
  if (!mine.length) {
    return tile(t('accueil.projets'), 'kanban', open,
      [emptyText(t('accueil.projets.aucuneCarte')), rowsOf([row({ label: t('accueil.projets'), onClick: open })])],
      { spoken: news ? t('accueil.projets.lu.nouveautes') : null, dot: news });
  }
  return tile(t('accueil.projets'), 'kanban', open,
    rowsOf(urgentCards(app.data, app.user.id, todayKey(), nowTime(), wide ? filledCount(TILE_ROWS, columns) : HALF_TILE_ROWS).map((card) => cardRow(card, projects.find((p) => p.id === card.projectId), { short: !wide })), columns),
    { spoken: t(news ? 'accueil.projets.cartes.lu.nouveautes' : 'accueil.projets.cartes.lu', { count: mine.length }), count: mine.length, dot: news });
}

// « Mes projets » : une ligne par projet (icône, nom, et dessous « 55
// cartes · 3 pour vous · 1 en retard » : « pour vous » seulement s'il y en
// a, « en retard » en rouge ET écrit, seulement s'il y en a ; en lecture
// seule, « 10 cartes · lecture seule »), le point des nouveautés ; une
// ligne ouvre le projet. Trois lignes au plus : au-delà de trois projets,
// deux projets et « Tous les projets ». Pas de nombre sur le titre (le
// point seulement).
function myProjectsTile(open, wide = true, columns = 1) {
  const { rows, more } = projectRows(app.data, app.user.id, todayKey(), nowTime(), compareNames, wide ? linesWithMore(TILE_ROWS, columns) : HALF_TILE_ROWS);
  const news = projectsInOrder().some((project) => projectUnread(app.data, project.id));
  return tile(t('accueil.projets'), 'kanban', open, rowsOf([
    ...rows.map(({ project, cards, mine, late, readOnly, unread }) => h('button', {
      class: 'tile__row tile__row--two', type: 'button',
      onClick: () => navigate('project', { id: project.id }),
    },
    icon('kanban', 'icon--sm tile__lead'),
    h('span', { class: 'tile__label' },
      h('span', { class: 'tile__strong' }, project.name),
      h('span', { class: 'tile__sub' },
        t('accueil.projets.ligne.cartes', { count: cards }),
        wide && readOnly ? [' · ', t('accueil.projets.ligne.lectureSeule')] : null,
        wide && !readOnly && mine ? [' · ', t('accueil.projets.ligne.pourVous', { count: mine })] : null,
        late ? [' · ', h('span', { class: 'tile__late' }, t('projets.pourVous.retard', { count: late }))] : null),
      unread ? h('span', { class: 'visually-hidden' }, t('projets.carte.nouveautes')) : null),
    unread ? h('span', { class: 'tile__dot', 'aria-hidden': 'true' }) : null,
    icon('chev-r', 'icon--sm'))),
    more ? row({ label: t('accueil.projets.tous'), onClick: open }) : null,
  ].filter(Boolean), columns), { spoken: news ? t('accueil.projets.lu.nouveautes') : null, dot: news });
}

// « Un projet » : le titre est le nom du projet (il ouvre le projet), avec
// le nombre de mes cartes de ce projet ; dessous, ses colonnes en pastilles
// (point de couleur, nom, nombre de cartes) sur deux lignes au plus
// (fitChips : « +N » pour les autres), puis mes deux cartes les plus
// urgentes de ce projet. Chaque pastille est un bouton (2 décembre 2026) :
// elle ouvre le projet sur CETTE colonne (passage de relais à usage unique
// app.openProjectColumn, lu par screens/project.js ; aucun curseur, aucun
// champ ouvert), nom lu « Ouvrir la colonne À faire de Travaux maison
// (2 cartes) » ; « +N » ouvre le projet comme son titre (sa colonne
// habituelle), nom lu « Ouvrir Travaux maison (2 autres colonnes) ».
// Aucune carte pour moi : toutes les colonnes, sur autant de lignes qu'il faut (la place des
// cartes leur sert ; choix du propriétaire du 25 novembre 2026), et rien
// dessous : les colonnes et leurs nombres suffisent (décision du
// 10 décembre 2026) ; « Aucune carte pour vous » seulement pour un projet
// sans aucune colonne (sinon la tuile n'aurait que son titre). « + » du titre (2 décembre 2026 ; withQuick :
// propriétaire, « Peut modifier », Contributeur ; jamais « Lecture seule »),
// nom lu « Nouvelle carte dans Travaux maison » : le projet s'ouvre sur sa
// première colonne, le champ d'ajout ouvert, curseur dedans, comme « + Ajouter
// une carte » (passage de relais à usage unique app.openProjectAdd, lu par
// screens/project.js).
function oneProjectTile(project, wide = true, withQuick = false, columns = 1) {
  const open = () => navigate('project', { id: project.id });
  const quick = withQuick ? quickButton('card', t('accueil.plus.carte', { name: project.name }), () => {
    app.openProjectAdd = project.id;
    navigate('project', { id: project.id });
  }) : null;
  const { count, urgent } = projectTileCards(app.data, app.user.id, project.id, todayKey(), nowTime(), filledCount(PROJECT_TILE_CARDS, columns));
  const news = projectUnread(app.data, project.id);
  const cols = columnCounts(app.data, project);
  const spoken = count
    ? t(news ? 'accueil.projets.projet.lu.nouveautes' : 'accueil.projets.projet.lu', { name: project.name, count })
    : news ? t('accueil.projets.projet.nouveautes', { name: project.name }) : null;
  // Une pastille : le projet s'ouvre sur sa colonne
  const openColumn = (column) => {
    app.openProjectColumn = { projectId: project.id, columnId: column.id };
    navigate('project', { id: project.id });
  };
  return tile(project.name, 'kanban', open, [
    cols.length ? h('div', { class: 'tile__cols', role: 'group', 'aria-label': t('projets.carte.colonnes') },
      cols.map(({ column, count: cards }) => h('button', {
        class: `colchip c-${column.color}`, type: 'button',
        'aria-label': t('accueil.projets.colonne.ouvrir', { column: column.name, name: project.name, count: cards }),
        onClick: () => openColumn(column),
      },
      h('span', { class: 'coldot', 'aria-hidden': 'true' }), column.name, ' ', h('b', {}, String(cards)))),
      // Pastille « +N » seulement quand mes cartes suivent (sinon fitChips
      // ne cache rien : toutes les colonnes restent visibles) ; elle ouvre
      // le projet, comme son titre
      urgent.length ? h('button', { class: 'colchip colchip--more', type: 'button', hidden: true, 'data-project': project.name, onClick: open }) : null) : null,
    urgent.length
      ? rowsOf(urgent.map((card) => cardRow(card, project, { withProject: false, short: !wide })), columns)
      : cols.length ? null : emptyText(t('accueil.projets.aucuneCarte')),
  ], { spoken, count: count || null, dot: news, quick });
}

// Pastilles des colonnes de la tuile « Un projet » sur deux lignes au plus
// (projects-tile.js, chipsShown) : mesurées une fois la tuile posée, et de
// nouveau quand la largeur change (téléphone tourné, fenêtre élargie).
// Les colonnes de trop sont cachées (aux lecteurs d'écran aussi), et la
// dernière pastille dit combien (« +2 », lue « Ouvrir Travaux maison
// (2 autres colonnes) » : elle ouvre le projet).
function fitChips(list) {
  const chips = [...list.children].filter((el) => !el.classList.contains('colchip--more'));
  const more = list.querySelector('.colchip--more');
  if (!more) return;
  const lines = () => new Set([...list.children].filter((el) => !el.hidden).map((el) => Math.round(el.getBoundingClientRect().top))).size;
  const linesFor = (shown, withMore) => {
    chips.forEach((chip, i) => { chip.hidden = i >= shown; });
    more.hidden = !withMore;
    more.textContent = `+${chips.length - shown}`;
    return lines();
  };
  const shown = chipsShown(chips.length, linesFor);
  linesFor(shown, shown < chips.length);
  more.setAttribute('aria-label', t('accueil.projets.colonnes.autres', { name: more.dataset.project, count: chips.length - shown }));
}

// « Une liste » (décision du propriétaire du 10 décembre 2026, maquette T1
// de design/accueil-perso/appareils/ ; règles dans kind-tiles.js) : le nom
// de la liste (son icône, le nombre d'éléments à faire), ses premiers
// éléments à faire (3, 5 ou 8 au choix), chacun à cocher d'un appui (le
// rond ET le nom lu « Cocher Lait », jamais la couleur seule), puis « N
// autres », qui ouvre la liste. Cocher : la même opération que dans la
// liste (file d'attente, hors ligne compris), avec « Annuler » (checkFromHome).
// « + » du titre : seulement pour qui peut modifier la liste ; il ouvre la
// liste, le curseur dans sa barre d'ajout (geste fait pour écrire, relais
// à usage unique app.openListAdd, test/focus.test.js). En « Lecture
// seule » : les éléments sans rond, chacun ouvre la liste. Le titre ouvre
// la liste. shown : listTileShown (null : pas de tuile).
function listTile(shown, columns = 1) {
  if (!shown) return null;
  const { list, items, more } = shown;
  const open = () => navigate('list', { id: list.id });
  const editable = canEditList(list);
  const quick = editable ? quickButton('list', t('accueil.liste.plus', { name: list.name }), () => {
    app.openListAdd = list.id;
    open();
  }) : null;
  const rows = items.map((item) => (editable
    ? h('button', {
      class: 'tile__row tile__row--check', type: 'button', 'aria-pressed': 'false', 'data-item': item.id,
      'aria-label': t('accueil.liste.cocher', { name: item.name }),
      onClick: () => checkFromHome(item),
    }, h('span', { class: 'check__box', 'aria-hidden': 'true' }), h('span', { class: 'tile__label' }, item.name))
    : h('button', { class: 'tile__row', type: 'button', onClick: open }, h('span', { class: 'tile__label' }, item.name))));
  if (more > 0) rows.push(row({ label: t('accueil.liste.autres', { count: more }), onClick: open }));
  const done = typeOf(list) === 'shopping' ? t('accueil.liste.toutAchete') : t('accueil.liste.toutFait');
  return tile(list.name, listIcon(list), open, items.length ? rowsOf(rows, columns) : emptyText(done), {
    spoken: t('accueil.liste.lu', { name: list.name, count: list.remaining }),
    count: list.remaining || null,
    quick,
  });
}

// Cocher un élément depuis la tuile « Une liste » : la même opération que
// dans la liste (actions.checkItem ; une tâche qui se répète passe à sa date
// suivante ; une principale coche ses sous-tâches à faire ; la dernière
// sous-tâche coche sa principale), un message avec « Annuler » (comme
// l'écran Agenda, screens/deadlines.js)
function checkFromHome(item) {
  const next = actions.nextDueOf(item);
  if (next) {
    const before = actions.undoOfRepeat(item);
    actions.checkItem(item, true);
    toast(t('echeances.prochaineFois', { date: dueDateLabel(next) }), {
      action: t('echeances.annuler'),
      onAction: () => {
        const current = app.data.items.get(item.id);
        if (current && current.dueDate === next) actions.updateItem(current, before);
      },
    });
    return;
  }
  const children = actions.subtasksOfItem(item).filter((child) => !child.checked);
  const settle = actions.settleOf(item);
  actions.checkItem(item, true);
  toast(t('echeances.coche', { name: item.name }), {
    action: t('echeances.annuler'),
    onAction: () => {
      if (settle?.next) {
        undoRepeatSettle(settle.undo, app.data.items, actions.undoActs);
        return;
      }
      const current = app.data.items.get(item.id);
      const cascaded = children.map((child) => app.data.items.get(child.id)).filter((child) => child?.checked);
      for (const child of cascaded) actions.checkItem(child, false);
      if (!cascaded.length && current?.checked) actions.checkItem(current, false);
    },
  });
}

// « Une note » (10 décembre 2026, maquette T1) : le titre de la note, et
// dessous le début de son texte (sans les marques de mise en forme,
// note-format.js, plainText ; cinq lignes au plus, coupées par « … »).
// Le titre et le texte ouvrent la note. shown : la note (noteTileShown ;
// null : pas de tuile).
function noteTile(note) {
  if (!note) return null;
  const open = () => navigate('note', { id: note.id });
  const text = plainText(note.body ?? '').trim();
  return tile(titleOf(note), 'note', open, h('button', {
    class: `tile__note${text ? '' : ' tile__note--empty'}`, type: 'button', onClick: open,
    'aria-label': t('accueil.note.ouvrir', { name: titleOf(note) }),
  }, text || t('accueil.note.vide')));
}

// Compte : « Mon compte », « Notifications » (la page Notifications, sans
// son nombre : il n'est que sur la cloche), « Réglages » ; pour
// l'Admin, « Demandes de compte » quand il y en a en attente (connexion avec
// le fournisseur d'identité, LISTO_OIDC=on : nombre donné par /api/me). Le
// nombre de notifications non lues ne sera que sur la cloche.
function accountTile(columns = 1) {
  const requests = app.user.role === 'admin' ? app.user.accountRequests ?? 0 : 0;
  return tile(t('accueil.compte'), 'user', () => navigate('account'), rowsOf([
    row({ label: t('accueil.compte.monCompte'), onClick: () => navigate('account') }),
    row({ label: t('accueil.compte.notifications'), onClick: () => navigate('inbox') }),
    row({ label: t('accueil.compte.reglages'), onClick: () => navigate('settings') }),
    requests > 0 ? row({
      label: t('accueil.compte.demandes'),
      spoken: t('accueil.compte.demandes.lu', { count: requests }),
      count: requests,
      onClick: () => navigate('admin', { tab: 'comptes' }),
    }) : null,
  ].filter(Boolean), columns));
}

// Invitation (docs/cadrage-comptes.md 4.4, maquette design/comptes
// invite-accueil-vide-1, kit 16.51 .home-hint) : quand aucune fonction
// n'est utilisée (un invité dont l'Admin n'a encore rien ouvert, ou qui a
// tout éteint), une carte sur toute la largeur, au-dessus de la tuile
// Compte : « Bienvenue, Max », une phrase qui nomme la fonction à allumer
// (s'il n'y en a qu'une) et le bouton « Ouvrir Réglages › Fonctions ».
// Rien d'autorisé : la phrase seule (l'Admin s'en charge). La règle :
// welcomeHint (access.js). Un Admin et un Utilisateur ont toujours les
// Listes : seul un invité la voit (étape 3 du cadrage).
const HINT_ICONS = { projects: 'kanban', notes: 'note', lists: 'tasks' };
const HINT_TEXTS = { projects: 'accueil.bienvenue.projets', notes: 'accueil.bienvenue.notes', lists: 'accueil.bienvenue.listes' };
function welcomeCard(hint) {
  const text = hint.kind === 'one' ? t(HINT_TEXTS[hint.feature]) : t(hint.kind === 'several' ? 'accueil.bienvenue.plusieurs' : 'accueil.bienvenue.aucune');
  return h('section', { class: 'card home-hint', 'aria-labelledby': 'accueil-bienvenue' },
    h('div', { class: 'home-hint__icon', 'aria-hidden': 'true' }, icon(HINT_ICONS[hint.feature] ?? 'layers')),
    h('h2', { class: 'home-hint__title', id: 'accueil-bienvenue' }, t('accueil.bienvenue.titre', { name: app.user.displayName })),
    h('p', { class: 'home-hint__text' }, text),
    hint.kind === 'none' ? null
      : h('button', { class: 'btn btn--primary btn--block', type: 'button', onClick: () => navigate('features') }, icon('layers', 'icon--sm'), t('accueil.bienvenue.bouton')));
}

// Accueil sans aucune tuile (toutes masquées ; seulement possible avec la
// barre de menu sur l'Accueil, sinon « Compte » est toujours là) : une
// phrase, et « Choisir les tuiles » (Réglages › Accueil ; aucun curseur)
function noTiles() {
  return h('div', { class: 'empty home-empty' },
    h('div', { class: 'empty__icon', 'aria-hidden': 'true' }, icon('home', 'icon--lg')),
    h('h2', { class: 'empty__title' }, t('accueil.aucuneTuile')),
    h('button', { class: 'btn btn--secondary', type: 'button', onClick: () => navigate('homeSettings') }, t('accueil.choisirTuiles')));
}

// --- Écran ---

// Place des tuiles sur l'ordinateur (pcTileSpans, home-tiles.js) : la
// grille a toujours trois colonnes (PC_COLUMNS, comme .app--pc .tiles dans
// listo.css) ; wide : la tuile prend deux colonnes ou plus (contenu d'une
// tuile large)
// (deux Accueils, 10 décembre 2026 : home est la vue de l'ordinateur, ses
// largeurs de 1, 2 ou 3 colonnes)
function pcLayout(names, home) {
  return pcTileSpans(names, normalizeHome(home).widths, PC_COLUMNS).map(({ name, span }) => ({ name, span, wide: span >= 2 }));
}

// Bandeau « Listo a été mis à jour · Voir ce qui change » (« Quoi de neuf »,
// décisions du propriétaire du 10 décembre 2026, kit 16.74 .home-update) :
// en tête des tuiles, une fois par mise à jour qui a une ligne pour ce
// compte (changelogNews : ni la page ouverte, ni le bandeau fermé depuis).
// « Voir ce qui change » ouvre la page (qui marque tout comme vu) ; la croix
// ferme le bandeau sur tous les appareils (account.changelog { dismissed },
// file d'attente, hors ligne compris). Jamais de curseur posé.
function updateBanner() {
  const state = app.data.changelog;
  if (!changelogNews(state).banner) return null;
  return h('section', { class: 'card home-update', 'aria-labelledby': 'accueil-mise-a-jour' },
    h('span', { class: 'home-update__icon', 'aria-hidden': 'true' }, icon('star')),
    h('div', { class: 'home-update__body' },
      h('h2', { class: 'home-update__title', id: 'accueil-mise-a-jour' }, t('accueil.miseAJour.titre')),
      h('button', { class: 'home-update__link', type: 'button', 'data-key': 'quoi-de-neuf', onClick: () => navigate('changelog') }, t('accueil.miseAJour.voir'))),
    h('button', {
      class: 'icon-btn home-update__close', type: 'button', 'data-key': 'fermer-mise-a-jour',
      'aria-label': t('accueil.miseAJour.fermer'),
      // (jamais de focus posé par l'Accueil : test/focus.test.js)
      onClick: () => actions.setChangelog({ dismissed: state.latest }),
    }, icon('close', 'icon--sm')));
}

export function renderHome(onLeave) {
  const pc = isDesktop();
  // Relais du « + » et des pastilles de « Un projet » jamais laissés en
  // attente (ils ne servent qu'à l'arrivée dans le projet juste après
  // l'appui)
  app.openProjectAdd = null;
  app.openListAdd = null;
  app.openProjectColumn = null;
  const tiles = h('div', { class: 'tiles' });
  const content = h('div', { class: 'scroll home-scroll' }, tiles);
  // Tout tient dans l'écran : rien ne défile (scroll-lock.js)
  const fit = lockWhenFits(content, tiles);
  onLeave(fit.stop);
  const date = h('p', { class: pc ? 'pc-head__sub' : 'home-head__date' });
  const notifications = bell();
  let leaving = false; // Accueil coupé : départ vers le premier écran demandé

  const draw = () => {
    date.textContent = longToday();
    notifications.paint();
    if (!app.data.loaded) {
      replace(tiles, h('p', { class: 'empty muted', role: 'status' }, t('accueil.chargement')));
      return;
    }
    // Accueil coupé (Réglages › Accueil, ici ou sur un autre appareil) :
    // le premier écran choisi le remplace
    // (un instant plus tard : jamais pendant que l'écran se pose)
    const first = firstScreen(app.data.home, shownFeatures());
    if (first !== 'home') {
      if (!leaving) {
        leaving = true;
        setTimeout(() => {
          if (app.route?.name === 'home') navigate(first, {}, { replace: true });
        });
      }
      return;
    }
    // Tuiles dans l'ordre choisi, sans les masquées ; « À offrir »
    // seulement si j'ai des réservations ; pas de tuile d'une fonction
    // coupée (Notes) ; chacune dans sa largeur (« Moitié » ou « Pleine
    // largeur », au choix de chacun) ; une « Moitié » seule sur sa ligne du
    // téléphone prend toute la largeur. Sur ordinateur, 1, 2 ou 3
    // colonnes, exactement (pcTileSpans ; une case peut rester vide). Le
    // contenu suit la largeur qu'elle a vraiment.
    // (l'Accueil de CET appareil : deux Accueils, 10 décembre 2026)
    const home = homeNow();
    // (une tuile Projets qui ne montre rien, projectsTilesShown, ou une de
    // plus sans aucun projet : pas de place prise)
    const projectsNow = Object.fromEntries(projectsTilesShown(home, app.data));
    const anyProject = projectsInOrder().length > 0;
    const firstShown = Object.keys(projectsNow).find((name) => projectsNow[name] && !normalizeHome(home).hidden.includes(name));
    // Tuiles « Une liste » et « Une note » : ce que chacune montre (une
    // liste ou une note que je ne vois plus : pas de tuile, sans rien dire)
    const listsNow = Object.fromEntries(tilesOfKind(home, 'list').map((name) => [name,
      listTileShown(home, app.data, name, { sort: loadListSort(), itemSort: loadItemSort, me: app.user.id })]));
    const notesNow = Object.fromEntries(tilesOfKind(home, 'note').map((name) => [name, noteTileShown(home, app.data, name)]));
    const names = shownTiles(home, shownFeatures()).filter((name) => (name !== 'gifts' || hasGifts(app.data, app.user.id))
      && (baseTile(name) !== 'projects' || (projectsNow[name] && (anyProject || name === firstShown)))
      && (baseTile(name) !== 'list' || listsNow[name]) && (baseTile(name) !== 'note' || notesNow[name]));
    const layout = pc ? pcLayout(names, home) : tileLayout(names, fullTiles(home));
    // « + » des tuiles (2 décembre 2026) : seulement ce que la personne
    // peut faire (home-tiles.js, tileQuickAdds)
    // (une règle par tuile Projets : celle de son projet en « Un projet »)
    const quickFor = (project = null) => tileQuickAdds({
      features: shownFeatures(),
      appointments: appointmentsOn(app.data, app.user?.role),
      project,
    });
    const quick = quickFor();
    // Tuiles Projets (une ou plusieurs) : ce que chacune montre
    const projectsShown = projectsNow;
    const firstProjects = names.find((name) => baseTile(name) === 'projects' && projectsShown[name]);
    // columns : colonnes de contenu (tile-columns.js ; 1 sur le téléphone
    // et pour une tuile d'une colonne)
    const projectsBuild = (name) => (wide, columns) => {
      const shown = projectsShown[name];
      return projectsTile(wide, shown, quickFor(shown?.project).projects, name === firstProjects, columns);
    };
    const build = {
      deadlines: (wide, columns) => deadlinesTile(wide, quick.deadlines, columns),
      lists: (wide, columns) => listsTile(pc, quick.lists, columns),
      gifts: (wide, columns) => giftsTile(columns),
      notes: (wide, columns) => notesTile(pc, quick.notes, columns),
      account: (wide, columns) => accountTile(columns),
    };
    // (un emplacement vide de l'ordinateur : une case vide, cachée aux
    // lecteurs d'écran)
    const kinds = {
      projects: projectsBuild,
      // (sur 2 ou 3 colonnes : de quoi remplir les cases, kind-tiles.js)
      list: (name) => (wide, columns) => listTile(columns > 1
        ? listTileShown(home, app.data, name, { sort: loadListSort(), itemSort: loadItemSort, me: app.user.id, columns })
        : listsNow[name], columns),
      note: (name) => () => noteTile(notesNow[name]),
      gap: () => () => h('div', { class: 'tile-gap', 'aria-hidden': 'true' }),
    };
    const buildOf = (name) => kinds[baseTile(name)]?.(name) ?? build[name];
    const present = layout.map(({ name, wide, span }) => [name, buildOf(name)(wide, contentColumns(span, pc)), wide, span]).filter(([, el]) => el);
    if (pc) present.forEach(([, el, , span]) => { if (span > 1) el.classList.add(`tile--span${span}`); });
    else present.forEach(([, el, wide]) => el.classList.toggle('tile--wide', wide));
    // Aucune fonction utilisée : l'invitation en tête (access.js, welcomeHint)
    const hint = welcomeHint(shownFeatures(), allowedNow());
    // Aucune tuile (toutes masquées, la barre de menu sur l'Accueil) : une
    // phrase et le chemin vers Réglages › Accueil
    replace(tiles, updateBanner(), hint ? welcomeCard(hint) : null, present.length || hint ? present.map(([, el]) => el) : noTiles());
    // Pastilles des colonnes de la tuile « Un projet » : deux lignes au plus
    tiles.querySelectorAll('.tile__cols').forEach(fitChips);
    fit.update();
  };
  // Largeur changée (téléphone tourné, fenêtre élargie) : les pastilles
  // sont mesurées de nouveau (seulement si la largeur a changé)
  let width = 0;
  const resized = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    if (tiles.clientWidth === width) return;
    width = tiles.clientWidth;
    tiles.querySelectorAll('.tile__cols').forEach(fitChips);
    fit.update();
  }) : null;
  resized?.observe(tiles);
  onLeave(() => resized?.disconnect());
  const idle = drawWhenIdle(content, draw);
  onLeave(onDataChange(idle.request));
  onLeave(idle.stop);
  onLeave(watchNewDay(draw));
  onLeave(watchMinute(() => idle.request()));
  draw();
  refreshData({ quiet: true });

  const hello = t('accueil.bonjour', { name: app.user.displayName ?? '' });
  const pill = syncPill(() => refreshData({ full: true }));
  if (pc) {
    return h('div', { class: 'screen' },
      h('header', { class: 'pc-head' },
        h('div', { class: 'pc-head__main' }, h('h1', { class: 'pc-head__hello' }, hello), date),
        h('div', { class: 'pc-head__tools' }, pill, notifications.el)),
      offlineBanner(),
      content);
  }
  return h('div', { class: 'screen' },
    h('header', { class: 'home-head' },
      h('h1', { class: 'home-head__hello' }, hello),
      h('div', { class: 'home-head__line' }, date, h('div', { class: 'home-head__tools' }, pill, notifications.el))),
    content);
}
