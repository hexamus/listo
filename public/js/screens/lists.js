// Écran « Listes » (« Mes listes » jusqu'au 23 novembre 2026 ; maquettes
// mes-listes-1 à 3, refaites le 11 novembre 2026 ; ordinateur :
// design/maquettes/pc-A, capture 01, et design/accueil-notes/pc-listes-1) :
// une carte par liste, la plus récemment active en premier, et « Nouvelle
// liste ».

import { h, icon, iconButton, asMenuButton, avatar, replace } from '../dom.js';
import { LIST_TYPES, TYPE_LABELS, typeOf } from '../list-types.js';
import { keycap } from '../shortcuts.js';
import { navigate, pathFor } from '../router.js';
import { relativeTime, namesList, listSortButton, newsBadgeLabel } from '../format.js';
import { progressText, progressLabel } from '../words.js';
import { listIcon } from '../list-icons.js';
import { computeSummaries, canEditList, loadListSort, saveListSort, pruneListMemory, newsBadge, loadTypeFilter, saveTypeFilter } from '../store.js';
import { app, onDataChange, refreshData, isDesktop } from '../app.js';
import { syncPill, toast, drawWhenIdle, openMenu, offlineBanner } from '../ui.js';
import { topBell } from '../bell.js';
import { listActions, isFreshList } from './list-actions.js';
import { createSearchRow } from '../search-row.js';
import { tabBar } from '../tabbar.js';
import { pcListType } from './pc-side.js';
import { isSearching, filterLists, highlightParts, listsLabel } from '../search.js';
import { computeGifts } from '../gifts.js';
import { autoChip } from './gifts.js';
import { t } from '../i18n.js';

// Vrai si la liste a un lien public en cours (information donnée au
// propriétaire seulement ; l'expiration est revérifiée avec l'heure du téléphone)
export function hasPublicLink(list, now = Date.now()) {
  const link = list.publicLink;
  return Boolean(link) && (link.expiresAt === null || Date.parse(link.expiresAt) > now);
}

// Carte d'une liste (balisage de components.html). Avec des actions, la carte
// (un lien qui ouvre la liste) est accompagnée d'un bouton « ⋯ » posé dans son
// coin : un appui sur ce bouton ouvre le menu sans ouvrir la liste. Les
// actions sont les mêmes que dans le menu ⋮ de la liste (list-actions.js) ;
// après « Modifier la liste » ou le partage, on revient ici.
// query : texte cherché (recherche de « Listes »), mis en évidence dans
// le titre.
export function listCard(list, { selected = false, query = '' } = {}) {
  const card = cardLink(list, { selected, query });
  const actions = listActions(list);
  if (!actions.length) return card;
  const menuButton = iconButton('more', t('listes.carte.actions', { name: list.name }), () => {
    menuButton.setAttribute('aria-expanded', 'true');
    openMenu(actions, { label: t('listes.carte.actions', { name: list.name }), anchor: menuButton, onClose: () => menuButton.setAttribute('aria-expanded', 'false') });
  }, 'list-card__menu');
  asMenuButton(menuButton);
  menuButton.setAttribute('aria-expanded', 'false');
  return h('div', { class: 'list-card-wrap' }, card, menuButton);
}

// Carte compacte, deux lignes (trois si le titre passe sur deux lignes) :
// - ligne 1 : icône de la liste, titre, « il y a 3 h » (le bouton ⋮ est
//   posé à côté, voir listCard) ;
// - ligne 2, à gauche : compteur « X/Y » (restants / total), puis la
//   pastille « Lecture seule » s'il y a lieu ; à droite : le symbole du lien
//   public s'il y en a un, collé aux pastilles des personnes.
// Ni catégorie ni magasin sur la carte, ni le badge « Multi » (un type de
// magasin) : ils restent dans l'en-tête de la liste.
function cardLink(list, { selected, query }) {
  const members = list.members.filter((m) => m.active || m.isOwner);
  // Le propriétaire d'abord, puis les personnes avec qui la liste est partagée
  members.sort((a, b) => Number(b.isOwner) - Number(a.isOwner));

  return h('a', {
    // Liste tout juste créée par « Dupliquer la liste » : brève mise en évidence
    class: `card list-card${selected ? ' is-selected' : ''}${isFreshList(list.id) ? ' list-card--fresh' : ''}`,
    href: pathFor('list', { id: list.id }),
    'aria-current': selected ? 'page' : null,
    onClick: (event) => {
      // Navigation par le routeur (garde l'historique propre)
      event.preventDefault();
      navigate('list', { id: list.id }, { replace: selected });
    },
  },
  h('div', { class: 'list-card__head' },
    h('span', { class: 'list-card__icon' }, icon(listIcon(list), 'icon--sm'), newsPill(list)),
    h('h2', { class: 'list-card__name' }, titleWithHits(list.name, query)),
    h('span', { class: 'list-card__time' }, relativeTime(list.lastActivity))),
  h('div', { class: 'list-card__foot' },
    h('div', { class: 'list-card__left' },
      cardCount(list),
      // Liste partagée avec moi en lecture seule : pastille (icône ET texte)
      canEditList(list) ? null : h('span', { class: 'chip chip--readonly' }, icon('eye', 'icon--xs'), t('listes.carte.lectureSeule'))),
    h('div', { class: 'list-card__people' },
      // Lien public en cours (propriétaire seulement) : juste avant les pastilles
      hasPublicLink(list) ? h('span', { class: 'list-card__link', role: 'img', 'aria-label': t('listes.carte.lienPublic'), title: t('listes.carte.lienPublic') }, icon('link', 'icon--xs')) : null,
      h('div', { class: 'avatars', role: 'img', 'aria-label': t('listes.carte.partagee', { names: namesList(members.map((m) => m.displayName)) }) },
        members.slice(0, 4).map((m, i) => avatar(m.displayName, { second: i > 0 }))))));
}

// Titre d'une liste, le texte cherché dans <mark class="hit"> (texte simple,
// jamais de HTML)
function titleWithHits(name, query) {
  if (!isSearching(query)) return name;
  return highlightParts(name, query).map((part) => (part.hit ? h('mark', { class: 'hit' }, part.text) : part.text));
}

// Nouveautés (ce que les autres ont ajouté ou modifié depuis ma dernière
// visite) : pastille numérique posée sur le coin de l'icône de la liste
// (« 3 », « 30+ ») ; elle ne grossit pas la carte et ne cache ni le compteur,
// ni les pastilles des personnes, ni le symbole du lien public. Lue « 3
// nouveautés ». Rien quand « Nouveautés » est désactivé ou la liste en sourdine.
function newsPill(list) {
  const text = newsBadge(app.data, list.id);
  if (!text) return null;
  const label = newsBadgeLabel(text);
  return h('span', { class: 'news-badge', role: 'img', 'aria-label': label, title: label }, text);
}

// Compteur de la carte : « X/Y » (X restants à faire, Y au total, cochés
// compris), « Liste vide » sans rien, et une coche verte à côté de « 0/Y »
// quand tout est coché (jamais la couleur seule). Lecteurs d'écran et
// infobulle : « 3 articles restants sur 8 ».
export function cardCount(list) {
  if (list.total === 0) return h('p', { class: 'list-card__count' }, t('listes.carte.vide'));
  const done = list.remaining === 0;
  const progress = progressLabel(list.remaining, list.total, list);
  const label = done ? t('listes.carte.toutCoche', { progress }) : progress;
  return h('p', {
    class: `list-card__count list-card__count--progress${done ? ' list-card__count--done' : ''}`,
    role: 'img',
    'aria-label': label,
    title: label,
  }, h('span', { 'aria-hidden': 'true' }, progressText(list.remaining, list.total)), done ? icon('check', 'icon--sm') : null);
}

// Carte « À offrir » (liste automatique de mes réservations, gifts.js ;
// maquette listes-a-offrir) : en tête des listes d'envies, fond bleu clair,
// icône cadeau, « 3/5 » (3 cadeaux encore à acheter sur 5), pastille
// « Automatique ». Ni menu ⋮, ni personnes, ni lien public : ce n'est pas
// une liste (on ne peut ni la renommer, ni la partager, ni la supprimer),
// et elle n'est pas comptée parmi les listes. Seulement si j'ai au moins
// une réservation ou participation en cours ; sinon null.
export function giftsCard() {
  const { total, toBuy } = computeGifts(app.data, app.user.id);
  if (!total) return null;
  const progress = t('offrir.carte.compte', { count: toBuy, total });
  const label = toBuy === 0 ? t('offrir.carte.toutAchete', { progress }) : progress;
  return h('div', { class: 'list-card-wrap' }, h('a', {
    class: 'card list-card list-card--auto',
    href: pathFor('gifts'),
    onClick: (event) => {
      event.preventDefault();
      navigate('gifts');
    },
  },
  h('div', { class: 'list-card__head' },
    h('span', { class: 'list-card__icon' }, icon('gift', 'icon--sm')),
    h('h2', { class: 'list-card__name' }, t('offrir.titre'))),
  h('div', { class: 'list-card__foot' },
    h('div', { class: 'list-card__left' },
      h('p', { class: `list-card__count list-card__count--progress${toBuy === 0 ? ' list-card__count--done' : ''}`, role: 'img', 'aria-label': label, title: label },
        h('span', { 'aria-hidden': 'true' }, progressText(toBuy, total)), toBuy === 0 ? icon('check', 'icon--sm') : null),
      autoChip()))));
}

// Message quand il n'y a encore aucune liste (mes-listes-2)
function emptyLists() {
  return h('div', { class: 'empty' },
    h('div', { class: 'empty__icon' }, icon('tasks', 'icon--lg')),
    h('h2', { class: 'empty__title' }, t('listes.vide.titre')),
    h('p', { class: 'empty__text' }, t('listes.vide.texte')));
}

const loading = () => h('p', { class: 'empty muted', role: 'status' }, t('listes.chargement'));

// --- Tri des listes ---

// Tri choisi (« recent » ou « alpha »), gardé sur ce téléphone (voir store.js)
let listSort = null;
const currentSort = () => {
  listSort ??= loadListSort();
  return listSort;
};

// Bouton de tri (barre du haut) : un appui bascule entre « Plus récentes
// d'abord » et « Ordre alphabétique ». L'icône montre le tri actif ; le
// libellé lu par les lecteurs d'écran dit le tri actuel et l'effet d'un
// appui ; le nouveau tri est annoncé (zone masquée) et affiché 2 secondes.
// Masqué s'il y a moins de deux listes (rien à trier).
// onChange : redessine les listes. Renvoie { button, status, setCount }.
function sortControl(onChange) {
  const status = h('p', { class: 'visually-hidden', role: 'status' });
  const button = h('button', { class: 'icon-btn', type: 'button', onClick: () => {
    listSort = currentSort() === 'alpha' ? 'recent' : 'alpha';
    saveListSort(listSort);
    show();
    const { message } = listSortButton(listSort);
    status.textContent = message;
    toast(message, { duration: 2000 }); // au-dessus du bouton « Nouvelle liste »
    onChange();
  } });
  const show = () => {
    const { icon: iconName, label } = listSortButton(currentSort());
    button.setAttribute('aria-label', label);
    replace(button, icon(iconName));
  };
  show();
  return { button, status, setCount: (count) => { button.hidden = count < 2; } };
}

// --- Écran « Listes » (téléphone) ---
// Barre du haut : titre, pastille d'état, tri, et « + » (Nouvelle liste).
// Dessous : le filtre des types (Toutes, Courses, Tâches, Envies), en
// verre, retenu sur ce téléphone. Recherche : la loupe ronde du bandeau du
// bas ouvre le champ à la place du filtre (search-row.js) ; elle cherche dans
// le type choisi. Sous « Toutes », les listes restent mélangées dans l'ordre
// du tri (décisions du 11 novembre 2026).

// Filtre des types : un choix exclusif (radiogroup), du kit (.segmented)
function typeFilter(current, onPick) {
  const filters = [['all', t('listes.filtre.toutes')], ...LIST_TYPES.map((type) => [type, TYPE_LABELS[type]])];
  const buttons = filters.map(([value, label]) => h('button', {
    class: 'segmented__opt',
    type: 'button',
    role: 'radio',
    'data-value': value,
    onClick: () => onPick(value),
  }, label));
  const bar = h('div', { class: 'segmented glass', role: 'radiogroup', 'aria-label': t('listes.filtre.libelle') }, buttons);
  const mark = (value) => {
    for (const button of buttons) button.setAttribute('aria-checked', String(button.dataset.value === value));
  };
  mark(current);
  return { el: h('div', { class: 'typebar' }, bar), mark };
}

// Aucune liste du type choisi
const noListOfType = () => h('div', { class: 'empty' },
  h('h2', { class: 'empty__title' }, t('listes.filtre.aucune.titre')),
  h('p', { class: 'empty__text' }, t('listes.filtre.aucune.texte')));

export function renderLists(onLeave) {
  if (isDesktop()) return renderListsPc(onLeave);
  const content = h('div', { class: 'scroll' });
  const sorter = sortControl(() => draw());
  let type = loadTypeFilter();
  const filter = typeFilter(type, (value) => {
    type = value;
    saveTypeFilter(value);
    filter.mark(value);
    content.scrollTop = 0;
    draw();
  });

  // Nombre de listes trouvées, au-dessus des résultats (annoncé) ; vide hors recherche
  const searchMeta = h('p', { class: 'search-meta', role: 'status' });
  const search = createSearchRow(content, {
    label: t('listes.recherche.libelle'),
    onChange: () => draw(),
    status: searchMeta,
    // Recherche ouverte : le champ prend la place du filtre
    onOpen: (open) => {
      filter.el.hidden = open;
      tabBar().loupe.sync();
    },
  });
  tabBar().loupe.set(search.loupe);

  const draw = () => {
    if (!app.data.loaded) {
      searchMeta.textContent = '';
      search.show(loading());
      return;
    }
    const all = computeSummaries(app.data, { sort: currentSort() });
    sorter.setCount(all.length);
    pruneListMemory(all.map((list) => list.id)); // tri et groupes repliés des listes disparues : oubliés
    if (!all.length) {
      searchMeta.textContent = '';
      search.show(emptyLists());
      return;
    }
    const lists = all.filter((list) => type === 'all' || typeOf(list) === type);
    const query = search.value;
    if (!isSearching(query)) {
      searchMeta.textContent = '';
      // « À offrir » en premier, sous « Toutes » et « Envies » (pas pendant
      // une recherche : ce n'est pas une liste)
      const gifts = type === 'all' || type === 'wishes' ? giftsCard() : null;
      search.show(lists.length ? h('div', { class: 'cards' }, gifts, lists.map((list) => listCard(list))) : noListOfType());
      return;
    }
    const found = filterLists(lists, query);
    searchMeta.textContent = listsLabel(found.length);
    // Aucun résultat : le nombre n'est plus affiché, seulement annoncé
    searchMeta.classList.toggle('visually-hidden', found.length === 0);
    search.show(found.length ? h('div', { class: 'cards' }, found.map((list) => listCard(list, { query }))) : noLists(query));
  };
  // Aucune liste trouvée : message, et « Effacer la recherche » (vide le
  // champ sans lui retirer le curseur)
  const noLists = (query) => h('div', { class: 'empty' },
    h('div', { class: 'empty__icon' }, icon('search', 'icon--lg')),
    h('h2', { class: 'empty__title' }, t('listes.recherche.aucunResultat')),
    h('p', { class: 'empty__text' }, type === 'all'
      ? t('listes.recherche.aucune', { query: query.trim() })
      : t('listes.recherche.aucune.type', { query: query.trim(), type: TYPE_LABELS[type] })),
    h('button', {
      class: 'btn btn--secondary',
      type: 'button',
      onPointerdown: search.keepFocus.pointerdown,
      onMousedown: search.keepFocus.mousedown,
      onClick: () => search.clear(),
    }, t('listes.recherche.effacer')));
  const idle = drawWhenIdle(content, draw);
  onLeave(onDataChange(idle.request));
  onLeave(idle.stop);
  draw();
  refreshData({ quiet: true });

  return h('div', { class: 'screen' },
    // Barre du haut sur une ligne : titre, pastille d'état (réduite à
    // l'icône si la place manque), cloche des notifications (Accueil coupé
    // seulement, bell.js), tri des listes, « + » (Nouvelle liste)
    h('header', { class: 'topbar topbar--plain topbar--status' },
      h('div', { class: 'topbar__main' }, h('h1', { class: 'topbar__title' }, t('listes.titre'))),
      syncPill(() => refreshData({ full: true }), { inBar: true }),
      topBell(onLeave),
      sorter.button,
      iconButton('plus', t('listes.nouvelle'), () => navigate('newList'), 'icon-btn--accent')),
    sorter.status,
    filter.el,
    search.bar,
    content);
}

// --- Écran « Listes » (ordinateur, design/maquettes/pc-A, capture 01 ;
// design/accueil-notes/pc-listes-1) ---
// Le type se choisit dans le menu de gauche (décision du 23 novembre 2026,
// pc-side.js) : plus de filtre « Toutes / Courses / Tâches / Envies » ici.
// - Toutes les listes (entrée fixe « Listes ») : titre « Listes », « 6 listes
//   · 4 partagées », cartes groupées par type ;
// - un type choisi : titre du type (« Courses »), « 3 listes · 2
//   partagées », seulement ses listes, sans groupe.
// En-tête : champ « Rechercher une liste » toujours visible (il cherche dans
// le type choisi) ; outils : pastille d'état, tri ; puis les cartes, sur deux
// colonnes (ou plus, selon la largeur). « Nouvelle liste » est en bas du
// menu de gauche. Type, tri et recherche : une simple vue sur la copie
// locale (ni données, ni file d'attente touchées).
function renderListsPc(onLeave) {
  const content = h('div', { class: 'scroll' });
  const sorter = sortControl(() => draw());
  const title = h('h1', { class: 'pc-head__title' }, t('listes.titre'));
  const sub = h('p', { class: 'pc-head__sub' });
  const searchMeta = h('p', { class: 'search-meta', role: 'status' });
  const search = createSearchRow(content, { label: t('listes.recherche.libelle'), onChange: () => draw(), docked: true });
  search.field.querySelector('input').setAttribute('aria-keyshortcuts', '/');
  search.field.append(keycap('/'));

  const draw = () => {
    if (!app.data.loaded) {
      search.show(loading());
      return;
    }
    const all = computeSummaries(app.data, { sort: currentSort() });
    sorter.setCount(all.length);
    pruneListMemory(all.map((list) => list.id)); // tri et groupes repliés des listes disparues : oubliés
    // Type choisi dans le menu ; plus aucune liste de ce type : toutes
    const type = all.some((list) => typeOf(list) === pcListType()) ? pcListType() : 'all';
    const lists = type === 'all' ? all : all.filter((list) => typeOf(list) === type);
    title.textContent = type === 'all' ? t('listes.titre') : TYPE_LABELS[type];
    const shared = lists.filter((list) => list.members.filter((m) => m.active || m.isOwner).length > 1).length;
    sub.textContent = lists.length ? t('listes.pc.resume', { lists: listsLabel(lists.length), count: shared }) : '';
    if (!lists.length) {
      searchMeta.textContent = '';
      search.show(emptyLists());
      return;
    }
    const query = search.value;
    const searching = isSearching(query);
    const found = searching ? filterLists(lists, query) : lists;
    searchMeta.textContent = searching ? listsLabel(found.length) : '';
    if (!found.length) {
      search.show(noListsPc(query, search, type));
      return;
    }
    // « À offrir » en tête des listes d'envies (pas pendant une recherche)
    const cards = (ofType, listType) => h('div', { class: 'pc-cards' },
      listType === 'wishes' && !searching ? giftsCard() : null,
      ofType.map((list) => listCard(list, { query: searching ? query : '' })));
    if (type !== 'all') {
      search.show(cards(found, type));
      return;
    }
    search.show(LIST_TYPES.map((listType) => {
      const ofType = found.filter((list) => typeOf(list) === listType);
      if (!ofType.length) return null;
      return h('section', {},
        h('h2', { class: 'pc-section-title' }, TYPE_LABELS[listType]),
        cards(ofType, listType));
    }));
  };
  const idle = drawWhenIdle(content, draw);
  onLeave(onDataChange(idle.request));
  onLeave(idle.stop);
  draw();
  refreshData({ quiet: true });

  return h('div', { class: 'screen' },
    // Ligne du titre : titre, « À jour », cloche (Accueil coupé), recherche
    // (comme dans une liste ouverte) ; dessous : résultats et tri
    h('header', { class: 'pc-head' },
      h('div', { class: 'pc-head__main' }, title, sub),
      syncPill(() => refreshData({ full: true })), topBell(onLeave),
      search.field),
    h('div', { class: 'pc-tools' },
      searchMeta,
      h('div', { class: 'pc-tools__end' }, sorter.button)),
    sorter.status,
    offlineBanner(),
    content);
}

// Aucune liste trouvée (ordinateur) : message (dans le type choisi) et
// « Effacer la recherche »
function noListsPc(query, search, type) {
  return h('div', { class: 'empty' },
    h('div', { class: 'empty__icon' }, icon('search', 'icon--lg')),
    h('h2', { class: 'empty__title' }, t('listes.recherche.aucunResultat')),
    h('p', { class: 'empty__text' }, type === 'all'
      ? t('listes.recherche.aucune', { query: query.trim() })
      : t('listes.recherche.aucune.type', { query: query.trim(), type: TYPE_LABELS[type] })),
    h('button', {
      class: 'btn btn--secondary',
      type: 'button',
      onPointerdown: search.keepFocus.pointerdown,
      onMousedown: search.keepFocus.mousedown,
      onClick: () => search.clear(),
    }, t('listes.recherche.effacer')));
}
