// Écran « Agenda » (« Échéances » jusqu'au 1er décembre 2026, renommé par
// le propriétaire ; docs/cadrage-agenda.md, maquettes design/agenda/ ;
// adresse #/agenda, l'ancienne #/echeances y mène). Deux vues sous le titre,
// « Liste | Calendrier » (choix retenu sur l'appareil, agenda-calendar.js) :
// - « Liste » : l'écran d'avant, décrit plus bas ;
// - « Calendrier » : le mois en grille (lundi d'abord), « < Mois Année > »
//   et « Aujourd'hui » ; sous chaque jour, trois repères au plus (carré gris
//   : une tâche ou une carte ; carré rouge : en retard ; point rond : un
//   rendez-vous, étape 2 du cadrage), une légende sous la grille, et un nom
//   lu par jour (« lundi 23 novembre, aujourd'hui, 2 tâches, 1 en
//   retard ») ; aujourd'hui est cerclé, le jour choisi est plein. Dessous,
//   l'agenda du jour choisi, avec les mêmes lignes que la vue « Liste »
//   (« Rien ce jour-là » s'il est vide). Les flèches du clavier passent
//   d'un jour à l'autre (role="grid"). Ordinateur : le mois à gauche (420
//   px), l'agenda du jour à droite ; « Liste | Calendrier » à côté de
//   « Toutes | Les miennes ». Téléphone (1er décembre 2026, « B ») : deux
//   icônes dans la barre du haut, juste avant le « + », et pas de loupe
//   dans le calendrier (la recherche est celle de la vue « Liste »).
// - Rendez-vous (étape 2 du cadrage, 1er décembre 2026 ;
//   screens/appointment.js) : « + » rond dans la barre du haut (ordinateur :
//   « Nouveau rendez-vous » dans l'en-tête et la touche R), qui prend le
//   jour choisi dans le calendrier ; lignes mêlées aux tâches et aux cartes
//   (vue « Liste » : les fois d'aujourd'hui, sinon la prochaine ; agenda
//   du jour : chaque fois) ; un point rond par fois dans le calendrier ;
//   toucher une ligne ouvre sa fiche. Agenda non utilisé (un invité sans la
//   case « Agenda ») : ni « + » ni rendez-vous.
//
// Vue « Liste » (décision du 11 novembre 2026) : les tâches à faire
// qui ont une échéance, dans toutes mes listes de tâches où l'option
// « Échéance » est activée, rangées en « En retard », « Aujourd'hui »,
// « Demain », « Cette semaine » et « Plus tard » (calculs : deadlines.js).
// Jamais une liste d'envies ni une liste de courses.
//
// - Chaque ligne montre la tâche, sa liste, sa priorité (si activée) et sa
//   date (et sa répétition). Le rond coche la tâche (seulement si j'ai le
//   droit de modifier la liste ; le serveur revérifie) : elle quitte
//   l'écran, avec « Annuler » ; une tâche qui se répète revient à sa date
//   suivante (« Prochaine fois : … »).
//   Toucher la ligne ouvre la tâche dans sa liste.
// - Tout vient de la copie locale : l'écran marche hors ligne, et un coche
//   hors ligne passe par la file d'attente, comme dans une liste.
// - Recherche : téléphone, la loupe du bandeau du bas ouvre le champ sous le
//   titre ; ordinateur, le champ est dans l'en-tête. Sur le nom des tâches.
// - « Aujourd'hui », « Demain »… sont recalculés à minuit et au retour au
//   premier plan.
// - Attribution (11 novembre 2026) : si une de mes listes l'active, un choix
//   « Toutes / Les miennes » (retenu sur l'appareil) ; « Les miennes » ne
//   garde que les tâches qui me sont attribuées. Téléphone (1er décembre
//   2026, « C ») : un bouton rond « personne » dans la barre du haut, et le
//   bandeau « Seulement les miennes · Tout afficher » quand il est enfoncé. Chaque ligne montre aussi
//   à qui est la tâche (« Moi » ou le prénom).
// - Cartes des projets (étape 4 du cadrage docs/cadrage-projets.md,
//   section 8) : celles des projets où j'ai allumé « Afficher dans
//   l'Agenda » (menu ⋮ du projet), mêlées aux tâches, avec l'icône des
//   projets et « Projet · Colonne » à la place de la liste ; toucher la
//   ligne ouvre la carte ; la case coche « Fait » pour qui peut modifier
//   cette carte (cardRights ; le serveur revérifie), sinon pas de case.
//   « Les miennes » : les cartes attribuées à moi et celles de personne.
//   Aucun projet allumé (ou projets coupés) : l'écran est celui d'avant.

import { h, icon, replace } from '../dom.js';
import { navigate } from '../router.js';
import { dueChip, dueDateLabel, priorityChip, todayKey } from '../format.js';
import { repeatChip, repeatSentence } from '../repeat.js';
import { listIcon } from '../list-icons.js';
import { canEditList, listOptions, memberNames } from '../store.js';
import { nestsSubtasks, parentOf } from '../subtasks.js';
import { app, onDataChange, refreshData, isDesktop } from '../app.js';
import { syncPill, toast, drawWhenIdle, offlineBanner, watchNewDay, watchMinute } from '../ui.js';
import { topBell } from '../bell.js';
import { createSearchRow } from '../search-row.js';
import { isSearching, highlightParts, resultsLabel } from '../search.js';
import { computeDeadlines, deadlineEntries, appointmentEntries, compareEntries, entryDate, assigneesFor, scopeOffered, mineBar, loadDeadlineScope, saveDeadlineScope, deadlineProjects } from '../deadlines.js';
import { appointmentsOn } from '../features.js';
import { appointmentRow, openAppointment, openAppointmentForm } from './appointment.js';
import { agendaExportRow, agendaExportButton, agendaFileCount } from './calendar-export.js';
import { agendaImportButton } from './calendar-import.js';
import {
  monthGrid, monthOf, shiftMonth, dayForMonth, dayAfterKey, markOfEntry, marksByDay, dayDots, dayLabel, dayTitle,
  monthTitle, monthShortTitle, weekdayInitials, legendItems, loadAgendaView, saveAgendaView, EMPTY_DAY,
} from '../agenda-calendar.js';
import { nowTime } from '../due-time.js';
import { myCardRights } from '../project-store.js';
import * as projectActions from '../project-actions.js';
import { tabBar } from '../tabbar.js';
import { keycap } from '../shortcuts.js';
import * as actions from '../actions.js';
import { undoRepeatSettle } from '../undo.js';
import { t, lowerFirst } from '../i18n.js';

// Jour choisi dans le calendrier et mois montré : gardés pour la visite
// (retour depuis une tâche ouverte : le même jour) ; un nouveau jour
// ramène à aujourd'hui
const calendar = { today: null, selected: null, month: null };
function calendarState(today) {
  if (calendar.today !== today) Object.assign(calendar, { today, selected: today, month: monthOf(today) });
  return calendar;
}

export function renderDeadlines(onLeave) {
  const pc = isDesktop();
  // Rendez-vous de l'Agenda utilisés (étape 2 du cadrage ; un invité : la
  // case « Agenda » de l'Admin) : le « + », les rendez-vous, la légende
  const withAppointments = () => appointmentsOn(app.data, app.user?.role);
  // « Nouveau rendez-vous » : le jour choisi dans le calendrier, sinon
  // aujourd'hui ; ouvert depuis le « + » (téléphone), le bouton de l'en-tête
  // ou la touche R (ordinateur). Aucun curseur mis tout seul.
  const newAppointment = (event) => openAppointmentForm({
    date: view === 'calendar' ? calendarState(todayKey()).selected : todayKey(),
    returnTo: event?.currentTarget ?? null,
  });
  const plusButton = pc
    ? h('button', { class: 'btn btn--primary rdv-new-pc', type: 'button', 'data-shortcut': 'r', 'aria-keyshortcuts': 'R', 'aria-haspopup': 'dialog', onClick: newAppointment },
      icon('plus', 'icon--sm'), t('agenda.rdv.nouveau'))
    : h('button', { class: 'icon-btn icon-btn--accent rdv-plus', type: 'button', 'aria-label': t('agenda.rdv.nouveau'), 'aria-haspopup': 'dialog', onClick: newAppointment }, icon('plus'));
  const paintPlus = () => {
    plusButton.hidden = !withAppointments();
  };
  // « Exporter l'agenda » (fichier .ics, calendar-export.js) : seulement
  // avec des rendez-vous à venir. Ordinateur : un bouton à droite des choix
  // de vue ; téléphone : une ligne en bas de la vue « Liste » (draw)
  // « Importer » (fichier .ics, calendar-import.js) : toujours avec les
  // rendez-vous, même sans rendez-vous ; ordinateur : à côté des choix de vue
  const exportButton = pc ? agendaExportButton() : null;
  const importButton = pc ? agendaImportButton() : null;
  const exportShown = () => withAppointments() && agendaFileCount() > 0;
  const paintExport = () => {
    if (exportButton) exportButton.hidden = !exportShown();
    if (importButton) importButton.hidden = !withAppointments();
  };
  // Téléphone : lignes du bas (importer toujours, exporter s'il y a de quoi),
  // jamais pendant une recherche
  const bottomRows = (query) => (!pc && !isSearching(query) && withAppointments() ? agendaExportRow({ withExport: exportShown() }) : null);
  // Ouvrir un rendez-vous : sa fiche, à la fois touchée
  const openRdv = (entry, event) => openAppointment(entry.appointment.id, entry.occurrence.original, { returnTo: event?.currentTarget ?? null });
  // Des cartes de projets peuvent être montrées : quelques textes le disent
  // (sinon, ceux d'avant, inchangés)
  const withCards = () => deadlineProjects(app.data).size > 0;
  const cardsAtStart = withCards();
  const content = h('div', { class: 'scroll scroll--deadlines' });
  const searchMeta = h('p', { class: 'search-meta', role: 'status' });
  const searchLabel = cardsAtStart ? t('echeances.recherche.label.cartes') : t('echeances.recherche.label');
  const search = createSearchRow(content, {
    label: searchLabel,
    docked: pc,
    placeholder: pc ? t('echeances.recherche.placeholder.pc') : searchLabel,
    status: pc ? null : searchMeta,
    onChange: () => draw(),
    onOpen: () => tabBar().loupe.sync(),
  });

  // « Liste | Calendrier » (retenu sur cet appareil). Ouvert depuis une
  // ligne de la tuile de l'Accueil (« En retard »…) : la vue « Liste »,
  // à sa section, pour cette fois (le choix retenu ne change pas)
  let view = app.openDeadlines ? 'list' : loadAgendaView();
  // Barre du haut du téléphone : mise à la place disponible (plus bas)
  let fitBar = () => {};
  // En-tête du calendrier resserré selon la place (fitMonthNav, plus bas) ;
  // refait à chaque dessin du mois et quand la largeur change
  let fitCalendarNav = () => {};
  const chooseView = (value, event) => {
    if (view === value) return;
    view = value;
    saveAgendaView(view);
    // Téléphone : la recherche (vue « Liste ») se referme dans le calendrier
    if (!pc && view === 'calendar') search.close();
    paintView();
    draw();
    // Barre étroite (.rdv-bar--narrow) : un seul bouton, celui de l'autre
    // vue ; le bouton touché disparaît, le focus passe à celui qui le
    // remplace (un bouton, jamais un champ)
    const touched = event?.currentTarget;
    if (touched && document.activeElement === touched && !touched.offsetParent) {
      const other = viewButtons.find((button) => button !== touched);
      other?.focus();
    }
  };
  const VIEWS = [['list', 'menu-lines', t('agenda.vue.liste')], ['calendar', 'calendar', t('agenda.vue.calendrier')]];
  // Ordinateur : « Liste | Calendrier » en mots, dans .pc-tools.
  // Téléphone (1er décembre 2026, « B ») : deux icônes dans la barre du
  // haut, juste avant le « + » ; le nom de chacune est lu (aria-label)
  const viewButtons = VIEWS.map(([value, iconName, label]) => {
    const button = pc
      ? h('button', { class: 'segmented__opt', type: 'button', role: 'radio', 'data-view': value, onClick: () => chooseView(value) }, icon(iconName, 'icon--sm'), label)
      : h('button', { class: 'rdv-views__opt', type: 'button', role: 'radio', 'data-view': value, 'aria-label': label, onClick: (event) => chooseView(value, event) }, icon(iconName));
    button.dataset.value = value;
    return button;
  });
  const viewSwitch = h('div', { class: pc ? 'segmented rdv-view' : 'rdv-views', role: 'radiogroup', 'aria-label': t('agenda.vue.label') }, viewButtons);
  const paintView = () => {
    for (const button of viewButtons) button.setAttribute('aria-checked', String(button.dataset.value === view));
    // La loupe du téléphone ne sert que la vue « Liste »
    if (!pc) tabBar().loupe.set(view === 'list' ? search.loupe : null);
  };

  // « Toutes / Les miennes » : seulement si une de mes listes de tâches a
  // l'attribution activée (ou qu'un projet est montré : scopeOffered) ; le
  // choix est retenu sur cet appareil. Ordinateur : le choix « Toutes |
  // Les miennes » dans .pc-tools. Téléphone (1er décembre 2026, « C ») :
  // un bouton rond « personne » dans la barre du haut (aria-pressed), et,
  // quand il est enfoncé, le bandeau « Seulement les miennes · Tout
  // afficher » sous la barre (jamais la couleur seule) ; rien sinon.
  let mine = loadDeadlineScope();
  const setMine = (value) => {
    mine = value;
    saveDeadlineScope(mine);
    paintScope();
    draw();
  };
  const scopeButtons = pc ? [['all', t('echeances.filtre.toutes')], ['mine', t('echeances.filtre.miennes')]].map(([value, label]) => {
    const button = h('button', { class: 'segmented__opt', type: 'button', role: 'radio', onClick: () => setMine(value === 'mine') });
    button.dataset.value = value;
    button.dataset.label = label;
    return button;
  }) : [];
  const scope = pc ? h('div', { class: 'segmented deadlines-scope', role: 'radiogroup', 'aria-label': t('echeances.filtre.label') }, scopeButtons) : null;
  const mineToggle = pc ? null : h('button', { class: 'rdv-mine', type: 'button', hidden: true, 'aria-pressed': 'false', 'aria-label': t('agenda.miennes.bouton'), onClick: () => setMine(!mine) }, icon('user'));
  // « Tout afficher » : le filtre est retiré, le bandeau disparaît ; le
  // focus revient sur le bouton « personne » (un bouton, jamais un champ)
  const mineBanner = pc ? null : h('div', { class: 'rdv-mine-banner', hidden: true },
    icon('user', 'icon--sm'),
    h('span', { class: 'rdv-mine-banner__text' }, t('agenda.miennes.bandeau')),
    h('button', { class: 'rdv-mine-banner__all', type: 'button', onClick: () => {
      setMine(false);
      mineToggle.focus();
    } }, t('agenda.miennes.toutAfficher')));
  const paintScope = () => {
    const offered = scopeOffered(app.data);
    if (!offered) mine = false;
    if (!pc) {
      const bar = mineBar(app.data, mine);
      mineToggle.hidden = !bar.toggle;
      mineToggle.setAttribute('aria-pressed', String(bar.pressed));
      mineBanner.hidden = !bar.banner;
      fitBar();
      return;
    }
    scope.hidden = !offered;
    for (const button of scopeButtons) {
      const on = (button.dataset.value === 'mine') === mine;
      button.setAttribute('aria-checked', String(on));
      replace(button, on ? icon('check', 'icon--sm icon--check') : null, button.dataset.label);
    }
  };

  // Nom de la tâche, le texte cherché dans <mark class="hit"> (texte simple)
  const nameOf = (name) => (isSearching(search.value)
    ? highlightParts(name, search.value).map((part) => (part.hit ? h('mark', { class: 'hit' }, part.text) : part.text))
    : name);

  // Cocher depuis cet écran : même opération que dans la liste (file
  // d'attente hors ligne comprise) ; « Annuler » la décoche. Une tâche qui
  // se répète reste à l'écran, à sa date suivante ; « Annuler » remet
  // l'ancienne date.
  const check = (item) => {
    const next = actions.nextDueOf(item);
    if (next) {
      const before = actions.undoOfRepeat(item);
      const nextPerson = actions.nextTurnOf(item);
      const list = app.data.lists.get(item.listId);
      const who = nextPerson === null ? null : nextPerson === app.user.id ? t('echeances.moi') : (list?.members ?? []).find((m) => m.id === nextPerson)?.displayName ?? '';
      actions.checkItem(item, true);
      const date = dueDateLabel(next);
      toast(who === null ? t('echeances.prochaineFois', { date }) : t('echeances.prochaineFois.personne', { date, name: who }), {
        action: t('echeances.annuler'),
        onAction: () => {
          const current = app.data.items.get(item.id);
          if (current && current.dueDate === next) actions.updateItem(current, before);
        },
      });
      return;
    }
    // Sous-tâches (décisions du 7 décembre 2026) : une principale cochée
    // coche ses sous-tâches à faire (« Annuler » ne décoche que celles-là) ;
    // la dernière sous-tâche à faire cochée coche sa principale (« Annuler »
    // la décoche, ou, si elle se répète, lui rend sa date)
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
  };
  // Ouvrir la tâche dans sa liste (sa fiche s'ouvre à l'arrivée : list.js)
  const open = (item) => {
    app.openItem = { listId: item.listId, itemId: item.id };
    navigate('list', { id: item.listId });
  };

  // Ligne d'une tâche : rond (ou rond inactif en lecture seule), nom, puis
  // la liste, la priorité et la date (texte ET icône, jamais la couleur seule)
  const row = ({ item, list }, today) => {
    const chips = [h('span', { class: 'chip chip--list' }, icon(listIcon(list), 'icon--xs'), list.name)];
    const spoken = [t('echeances.lu.dans', { name: list.name })];
    // Sous-tâche (subtasks.js) : le nom de sa tâche principale
    const parent = nestsSubtasks(list) ? parentOf(item, app.data.items) : null;
    if (parent) {
      chips.push(h('span', { class: 'chip' }, icon('layers', 'icon--xs'), parent.name));
      spoken.push(t('echeances.lu.sousTache', { name: parent.name }));
    }
    const priority = listOptions(list).priority ? priorityChip(item.priority) : null;
    if (priority) {
      chips.push(h('span', { class: `chip${item.priority === 'high' ? ' chip--accent' : ''}` }, icon(priority.icon, 'icon--xs'), priority.text));
      spoken.push(priority.label.toLowerCase());
    }
    const due = dueChip(item.dueDate, false, today, item.dueTime);
    const tone = due.state === 'late' ? ' chip--late' : due.state === 'today' ? ' chip--accent' : '';
    chips.push(h('span', { class: `chip${tone}` }, icon(due.state === 'late' ? 'alert' : 'calendar', 'icon--xs'), due.text));
    spoken.push(due.label.toLowerCase());
    if (item.repeat) {
      chips.push(h('span', { class: 'chip' }, icon('repeat', 'icon--xs'), repeatChip(item.repeat)));
      spoken.push(t('echeances.lu.repetition', { repeat: lowerFirst(repeatSentence(item.repeat)) }));
    }
    // À qui est la tâche (attribution activée) : « Moi » ou le prénom ;
    // plusieurs personnes : « Moi, Léa », « Léa +2 » (assign.js)
    const names = memberNames(list);
    const who = assigneesFor(item, list)
      .map((id) => (id === app.user.id ? { name: t('echeances.moi'), me: true } : names.has(id) ? { name: names.get(id), me: false } : null))
      .filter(Boolean).sort((a, b) => Number(b.me) - Number(a.me));
    if (who.length) {
      const text = who.length <= 2 ? who.map((p) => p.name).join(', ') : t('echeances.personnes.plus', { name: who[0].name, more: who.length - 1 });
      chips.push(h('span', { class: `chip${who.some((p) => p.me) ? ' chip--accent' : ''}` }, icon(who.length > 1 || item.assignMode === 'turn' ? 'users' : 'user', 'icon--xs'), text));
      spoken.push(t('echeances.lu.pour', { names: who.map((p) => (p.me ? t('echeances.lu.moi') : p.name)).join(', ') }));
    }
    const canCheck = canEditList(list);
    return h('li', { class: 'item', 'data-item-id': item.id },
      canCheck
        ? h('button', { class: 'check', type: 'button', 'aria-pressed': 'false', 'aria-label': item.name, onClick: () => check(item) }, h('span', { class: 'check__box' }))
        : h('span', { class: 'check check--static', role: 'img', 'aria-label': t('echeances.lectureSeule') }, h('span', { class: 'check__box' })),
      h('button', { class: 'item__body', type: 'button', speak: t('echeances.ouvrir', { name: item.name, details: spoken.join(', ') }), onClick: () => open(item) },
        h('span', { class: 'item__text' },
          h('span', { class: 'item__name' }, nameOf(item.name)),
          h('span', { class: 'item__meta' }, chips))));
  };

  // --- Cartes des projets ---

  // Cocher « Fait » depuis cet écran : même opération que dans la carte
  // (file d'attente hors ligne comprise) ; « Annuler » la décoche
  const markDone = (card) => {
    projectActions.setCardDone(card.id, true);
    toast(t('echeances.carte.faite', { name: card.title }), {
      action: t('echeances.annuler'),
      onAction: () => {
        const current = app.data.cards.get(card.id);
        if (current?.done) projectActions.setCardDone(current.id, false);
      },
    });
  };
  const openCard = (card) => navigate('projectCard', { id: card.projectId, cardId: card.id });

  // Ligne d'une carte : case « Fait » (seulement pour qui peut modifier la
  // carte ; sinon une place vide, sans case), titre, puis « Projet ·
  // Colonne », la priorité (option du projet), la date et les personnes
  const cardRow = ({ card, project, column }, today) => {
    const place = column ? t('echeances.carte.dans', { project: project.name, column: column.name }) : project.name;
    const chips = [h('span', { class: 'chip chip--list' }, icon('kanban', 'icon--xs'), place)];
    const spoken = [column ? t('echeances.carte.lu.dans', { project: project.name, column: column.name }) : t('echeances.carte.lu.projet', { project: project.name })];
    const priority = project.priorityEnabled ? priorityChip(card.priority) : null;
    if (priority) {
      chips.push(h('span', { class: `chip${card.priority === 'high' ? ' chip--accent' : ''}` }, icon(priority.icon, 'icon--xs'), priority.text));
      spoken.push(priority.label.toLowerCase());
    }
    const due = dueChip(card.dueDate, false, today, card.dueTime);
    const tone = due.state === 'late' ? ' chip--late' : due.state === 'today' ? ' chip--accent' : '';
    chips.push(h('span', { class: `chip${tone}` }, icon(due.state === 'late' ? 'alert' : 'calendar', 'icon--xs'), due.text));
    spoken.push(due.label.toLowerCase());
    // Personnes attribuées : « Moi » d'abord, puis les prénoms
    const names = new Map((project.members ?? []).map((member) => [member.id, member.displayName]));
    const who = (card.assigneeIds ?? [])
      .map((id) => (id === app.user.id ? { name: t('echeances.moi'), me: true } : names.has(id) ? { name: names.get(id), me: false } : null))
      .filter(Boolean).sort((a, b) => Number(b.me) - Number(a.me));
    if (who.length) {
      const text = who.length <= 2 ? who.map((p) => p.name).join(', ') : t('echeances.personnes.plus', { name: who[0].name, more: who.length - 1 });
      chips.push(h('span', { class: `chip${who.some((p) => p.me) ? ' chip--accent' : ''}` }, icon(who.length > 1 ? 'users' : 'user', 'icon--xs'), text));
      spoken.push(t('echeances.lu.pour', { names: who.map((p) => (p.me ? t('echeances.lu.moi') : p.name)).join(', ') }));
    }
    const canDone = myCardRights(app.data, card, app.user).edit;
    return h('li', { class: 'item', 'data-card-id': card.id },
      canDone
        ? h('button', { class: 'check', type: 'button', 'aria-pressed': 'false', 'aria-label': t('echeances.carte.case', { name: card.title }), onClick: () => markDone(card) }, h('span', { class: 'check__box' }))
        : h('span', { class: 'check check--static', 'aria-hidden': 'true' }),
      h('button', { class: 'item__body', type: 'button', speak: t('echeances.carte.ouvrir', { name: card.title, details: spoken.join(', ') }), onClick: () => openCard(card) },
        h('span', { class: 'item__text' },
          h('span', { class: 'item__name' }, nameOf(card.title)),
          h('span', { class: 'item__meta' }, chips))));
  };

  // Ligne d'une entrée : tâche, carte ou rendez-vous
  // (joined : agenda du jour du calendrier, « Jour 3 sur 5 · jusqu'au … »)
  const entryRow = (entry, today, { withDate = false, joined = false } = {}) => {
    if (entry.appointment) return appointmentRow(entry, today, { withDate, joined, nameOf, onOpen: () => openRdv(entry) });
    return entry.card ? cardRow(entry, today) : row(entry, today);
  };
  // Nombre lu d'un groupe : avec des rendez-vous, « 4 tâches, cartes ou
  // rendez-vous » ; sinon les textes d'avant
  const countKey = (cards, entries) => (entries.some((entry) => entry.appointment)
    ? (cards ? 'agenda.groupe.nombre.cartesRdv' : 'agenda.groupe.nombre.rdv')
    : cards ? 'echeances.groupe.nombre.cartes' : 'echeances.groupe.nombre');

  const draw = () => {
    paintPlus();
    paintExport();
    if (!app.data.loaded) {
      searchMeta.textContent = '';
      search.show(h('p', { class: 'empty muted', role: 'status' }, t('echeances.chargement')));
      return;
    }
    paintScope();
    if (view === 'calendar') {
      drawCalendar();
      return;
    }
    const today = todayKey();
    const query = search.value;
    const groups = computeDeadlines(app.data, { today, query: isSearching(query) ? query : '', mine, me: app.user.id });
    const count = groups.reduce((sum, group) => sum + group.entries.length, 0);
    const cards = withCards();
    searchMeta.textContent = isSearching(query) ? resultsLabel(count) : '';
    searchMeta.classList.toggle('visually-hidden', isSearching(query) && count === 0);
    if (!count) {
      search.show(isSearching(query) ? noResults(query, cards) : [h('div', { class: 'empty' },
        h('div', { class: 'empty__icon' }, icon('calendar', 'icon--lg')),
        h('h2', { class: 'empty__title' }, t('echeances.vide.titre')),
        h('p', { class: 'empty__text' }, mine
          ? t(cards ? 'echeances.vide.miennes.cartes' : 'echeances.vide.miennes')
          : t(cards ? 'echeances.vide.texte.cartes' : 'echeances.vide.texte'))), bottomRows(query)].filter(Boolean));
      return;
    }
    search.show([...groups.map((group) => h('section', { 'data-group': group.key },
      h('h2', { class: 'aisle' },
        h('span', { class: 'aisle__name' }, group.title),
        h('span', { class: 'aisle__count', 'aria-label': t(countKey(cards, group.entries), { count: group.entries.length }) }, String(group.entries.length))),
      h('ul', {}, group.entries.map((entry) => entryRow(entry, today, { withDate: !['today', 'tomorrow'].includes(group.key) }))))),
    // Téléphone : « Importer… » et « Exporter l'agenda » tout en bas
    bottomRows(query)].filter(Boolean));
    showSection();
  };
  // --- Vue « Calendrier » ---

  // Choisir un jour (toucher, clic, flèches) : le mois suit ; focus : la
  // case du jour reçoit le focus (flèches du clavier seulement : un bouton,
  // jamais un champ)
  const selectDay = (key, { focus = false } = {}) => {
    calendar.selected = key;
    calendar.month = monthOf(key);
    draw();
    const day = focus ? content.querySelector(`[data-day="${key}"]`) : null;
    day?.focus();
  };
  const showMonth = (month) => {
    calendar.month = month;
    calendar.selected = dayForMonth(month, todayKey());
    draw();
  };
  const onGridKey = (event) => {
    const key = event.target.closest?.('[data-day]')?.dataset.day;
    const next = key ? dayAfterKey(key, event.key) : null;
    if (!next || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    selectDay(next, { focus: true });
  };

  // Repères d'un jour : rond (rendez-vous), carré gris, carré rouge
  const DOT_CLASSES = { appointment: 'cal__dot', task: 'cal__dot cal__dot--task', late: 'cal__dot cal__dot--late' };
  const dotsOf = (info) => h('span', { class: 'cal__dots', 'aria-hidden': 'true' }, dayDots(info).map((kind) => h('i', { class: DOT_CLASSES[kind] })));

  const drawCalendar = () => {
    const today = todayKey();
    const now = nowTime();
    const state = calendarState(today);
    const query = isSearching(search.value) ? search.value : '';
    const cards = withCards();
    const tasks = deadlineEntries(app.data, { query, mine, me: app.user.id, withAppointments: false });
    // Chaque fois des rendez-vous dans les semaines montrées
    const weeks = monthGrid(state.month);
    const appointments = appointmentEntries(app.data, { from: weeks[0][0].key, to: weeks.at(-1)[6].key, query });
    const entries = [...tasks, ...appointments];
    const days = marksByDay(entries.map((entry) => markOfEntry(entry, today, now)));
    searchMeta.textContent = query ? resultsLabel(entries.length) : '';
    searchMeta.classList.toggle('visually-hidden', Boolean(query) && entries.length === 0);
    const month = state.month;
    const title = monthTitle(month);
    const week = (cells) => h('div', { role: 'row', class: 'cal__week' }, cells.map((cell) => h('button', {
      class: `cal__day${cell.inMonth ? '' : ' is-out'}`,
      type: 'button',
      role: 'gridcell',
      'data-day': cell.key,
      tabindex: cell.key === state.selected ? '0' : '-1',
      'aria-selected': String(cell.key === state.selected),
      'aria-current': cell.key === today ? 'date' : null,
      'aria-label': dayLabel(cell.key, days.get(cell.key) ?? EMPTY_DAY, today, { cards }),
      onClick: () => selectDay(cell.key),
    }, h('span', { class: 'cal__num' }, String(cell.day)), dotsOf(days.get(cell.key) ?? EMPTY_DAY))));
    const before = shiftMonth(month, -1);
    const after = shiftMonth(month, 1);
    // Titre du mois (entier ; abrégé seulement s'il ne tient pas, fitMonthNav)
    const monthEl = h('h2', { class: 'cal__month', 'aria-live': 'polite' }, title);
    let nav;
    const card = h('div', { class: 'cal' },
      nav = h('div', { class: 'cal__nav' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('agenda.mois.precedent', { month: monthTitle(before) }), onClick: () => showMonth(before) }, icon('chev-l')),
        monthEl,
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('agenda.mois.suivant', { month: monthTitle(after) }), onClick: () => showMonth(after) }, icon('chev-r')),
        h('span', { class: 'grow' }),
        h('button', { class: 'btn btn--secondary btn--sm', type: 'button', onClick: () => selectDay(today) }, t('agenda.aujourdhui'))),
      h('div', { class: 'cal__head', 'aria-hidden': 'true' }, weekdayInitials().map((name) => h('span', {}, name))),
      h('div', { class: 'cal__grid', role: 'grid', 'aria-label': title, onKeydown: onGridKey }, weeks.map(week)),
      h('p', { class: 'cal__legend' }, legendItems({ cards, appointments: withAppointments() }).map(([kind, key]) => h('span', {}, h('i', { class: DOT_CLASSES[kind], 'aria-hidden': 'true' }), t(key)))));
    // Agenda du jour choisi : les lignes de la vue « Liste »
    const chosen = entries.filter((entry) => entryDate(entry) === state.selected).sort(compareEntries);
    const n = chosen.length;
    const agenda = h('section', { 'data-group': 'day' },
      h('h2', { class: 'aisle' },
        h('span', { class: 'aisle__name' }, dayTitle(state.selected, today)),
        n ? h('span', { class: 'aisle__count', 'aria-label': t(countKey(cards, chosen), { count: n }) }, String(n)) : null),
      h('ul', {}, n
        ? chosen.map((entry) => entryRow(entry, today, { joined: true }))
        : h('li', { class: 'rdv-none' }, t('agenda.jour.rien'))));
    search.show(pc ? h('div', { class: 'rdv-pc' }, card, h('div', {}, agenda)) : [card, agenda]);
    fitCalendarNav = () => fitMonthNav(nav, monthEl, title, monthShortTitle(month));
    requestAnimationFrame(fitCalendarNav);
  };

  // Ouvert depuis une ligne de la tuile « Agenda » de l'Accueil
  // (app.openDeadlines : « late », « today », « tomorrow »…) : la section
  // est amenée en haut de la zone qui défile, une seule fois (jamais de
  // curseur mis dans un champ)
  let section = app.openDeadlines;
  app.openDeadlines = null;
  // (la section est recherchée à l'image suivante : l'écran est alors
  // posé, et il a pu être redessiné entre-temps)
  const showSection = () => {
    if (!section) return;
    const key = section;
    section = null;
    requestAnimationFrame(() => {
      const target = content.querySelector(`[data-group="${key}"]`);
      if (target) content.scrollTop += target.getBoundingClientRect().top - content.getBoundingClientRect().top;
    });
  };
  // Aucune tâche trouvée : message, et « Effacer la recherche »
  const noResults = (query, cards) => h('div', { class: 'empty' },
    h('div', { class: 'empty__icon' }, icon('search', 'icon--lg')),
    h('h2', { class: 'empty__title' }, t('echeances.recherche.aucun')),
    h('p', { class: 'empty__text' }, t(cards ? 'echeances.recherche.aucun.texte.cartes' : 'echeances.recherche.aucun.texte', { query: query.trim() })),
    h('button', {
      class: 'btn btn--secondary',
      type: 'button',
      onPointerdown: search.keepFocus.pointerdown,
      onMousedown: search.keepFocus.mousedown,
      onClick: () => search.clear(),
    }, t('echeances.recherche.effacer')));

  const idle = drawWhenIdle(content, draw);
  onLeave(onDataChange(idle.request));
  onLeave(idle.stop);
  onLeave(watchNewDay(draw));
  // Une tâche du jour à heure précise passe « En retard » à son heure
  onLeave(watchMinute(() => idle.request()));
  paintView();
  draw();
  refreshData({ quiet: true });
  // Ouvert depuis une notification (#/agenda/rendez-vous/<id>, page
  // Notifications) : la fiche du rendez-vous, une seule fois
  // (tuile de l'Accueil : { id, original }, la fois touchée)
  if (app.openAppointment) {
    const asked = app.openAppointment;
    app.openAppointment = null;
    const { id, original = null } = typeof asked === 'string' ? { id: asked } : asked;
    requestAnimationFrame(() => openAppointment(id, original));
  }

  if (pc) {
    const input = search.field.querySelector('input');
    input.setAttribute('aria-keyshortcuts', '/');
    search.field.append(keycap('/'));
    return h('div', { class: 'screen' },
      // Ligne du titre : titre, « À jour », cloche (Accueil coupé), recherche
      // (comme dans une liste ouverte) ; dessous : « Liste | Calendrier »,
      // puis « Toutes / Les miennes »
      h('header', { class: 'pc-head' },
        h('div', { class: 'pc-head__main' }, h('h1', { class: 'pc-head__title' }, t('echeances.titre')),
          h('p', { class: 'pc-head__sub' }, t(withAppointments()
            ? (cardsAtStart ? 'agenda.pc.sousTitre.cartes' : 'agenda.pc.sousTitre')
            : cardsAtStart ? 'echeances.pc.sousTitre.cartes' : 'echeances.pc.sousTitre'))),
        syncPill(() => refreshData({ full: true })), topBell(onLeave),
        plusButton,
        search.field),
      h('div', { class: 'pc-tools' }, viewSwitch, scope, importButton, searchMeta, exportButton),
      offlineBanner(),
      content);
  }
  const title = h('h1', { class: 'topbar__title' }, t('echeances.titre'));
  const header = h('header', { class: 'topbar topbar--plain topbar--status rdv-bar' },
    h('div', { class: 'topbar__main' }, title),
    syncPill(() => refreshData({ full: true }), { inBar: true }),
    // Cloche des notifications : Accueil coupé seulement (bell.js)
    topBell(onLeave),
    // « Les miennes » (bouton « personne »), puis « Liste | Calendrier »
    // en deux icônes (1er décembre 2026, « C » et « B »)
    mineToggle,
    viewSwitch,
    // « + » Nouveau rendez-vous (étape 2 du cadrage)
    plusButton);
  // La barre doit tenir sur une ligne, titre « Agenda » entier, jusqu'à
  // 360 px de large, cloche comprise (Accueil désactivé). La pastille .sync
  // se réduit d'abord à son icône (ui.js) ; si le titre ne tient toujours pas,
  // les espaces entre les boutons se resserrent (.rdv-bar--tight), puis,
  // en dernier recours, « Liste | Calendrier » devient un seul bouton rond,
  // celui de l'autre vue (.rdv-bar--narrow).
  fitBar = () => {
    if (!header.isConnected) return;
    header.classList.remove('rdv-bar--tight', 'rdv-bar--narrow');
    for (const step of ['rdv-bar--tight', 'rdv-bar--narrow']) {
      if (title.scrollWidth <= title.clientWidth + 0.5) return;
      header.classList.add(step);
    }
  };
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => { fitBar(); fitCalendarNav(); });
    observer.observe(header);
    onLeave(() => observer.disconnect());
  }
  // La cloche apparaît ou disparaît sans que l'écran soit refait (bell.js)
  onLeave(onDataChange(() => requestAnimationFrame(fitBar)));
  return h('div', { class: 'screen' },
    header,
    search.bar,
    mineBanner,
    content);
}

// En-tête du calendrier (« < Mois Année > Aujourd'hui ») sur une seule ligne,
// sans que le mois passe sous la flèche (petit téléphone, 1er décembre 2026) :
// le mois entier quand il tient ; sinon le titre et le bouton « Aujourd'hui »
// se resserrent (.cal__nav--tight) ; sinon le mois s'abrège (« Sept. 2026 »),
// son nom lu restant entier (« Septembre 2026 »)
function fitMonthNav(nav, monthEl, full, short) {
  if (!nav?.isConnected) return;
  nav.classList.remove('cal__nav--tight');
  monthEl.textContent = full;
  monthEl.removeAttribute('aria-label');
  const fits = () => monthEl.scrollWidth <= monthEl.clientWidth + 0.5;
  if (fits()) return;
  nav.classList.add('cal__nav--tight');
  if (fits()) return;
  monthEl.textContent = short;
  monthEl.setAttribute('aria-label', full);
}
