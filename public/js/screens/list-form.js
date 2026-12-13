// Formulaire « Nouvelle liste » / « Modifier la liste » (maquettes
// formulaire-liste-1 à 3, formulaire-liste-multi-1 et 2) : nom, type de
// liste (Courses, Tâches ou Envies), icône (choisie dans une fenêtre), magasin simple ou « multi » (seulement
// pour une liste de courses), priorité et échéance activées ou non (listes
// de tâches), et suppression de la liste (propriétaire).
// Le partage n'est plus dans ce formulaire (décision du 24 novembre 2026) :
// il passe seulement par « Partager » (menu ⋮ de la liste, share-panel.js).
// Le destinataire d'une liste d'envies (« Pour qui ? ») reste ici : le
// serveur en fait un membre « Peut modifier » à la création (list.create) et
// à la conversion (POST /api/lists/:id/wishes).

import { h, icon, iconButton, field, errorNote, replace, multiBadge, LABEL_INPUT } from '../dom.js';
import { errorMessage } from '../api.js';
import { navigate, goBack } from '../router.js';
import { activeOnly, addModeOf, defaultAddMode, priorityAtStart, aislesOfItems, itemsWithoutAisle } from '../store.js';
import { askTidy } from '../tidy-aisles.js';
import { itemWords } from '../words.js';
import * as actions from '../actions.js';
import { compareNames } from '../sorting.js';
import { app, refreshData, pendingCount } from '../app.js';
import { openSheet, toast, onPc } from '../ui.js';
import { deleteListWithConfirm } from './list-actions.js';
import { openCreateReference } from '../create-reference.js';
import { LIST_ICONS } from '../list-icons.js';
import {
  CREATABLE_TYPES, TYPE_LABELS, TYPE_ICONS, typeOf, isShoppingList, isWishList, usesPriority, usesDue, usesAssign, typeChangeWarning, WISHES_LOCKED_HINT,
} from '../list-types.js';
import { usesSubtasks } from '../subtasks.js';
import { FOR_NAME_MAX, wishForLabel } from '../wishes.js';
import { hasPublicLink } from './lists.js';
import { t } from '../i18n.js';

// Ordinateur (design/maquettes/pc-A, capture 17) : le même formulaire dans
// une fenêtre centrée, posée sur l'écran en cours. Téléphone (décision du
// propriétaire du 2 décembre 2026) : dans une feuille du bas (kit 16.61),
// posée sur l'écran en cours (Accueil, Listes, la liste à modifier), à la
// hauteur de son contenu (elle grandit avec « Pour qui ? » ou les options
// des tâches, puis défile à l'intérieur), « Enregistrer » collé en bas ;
// jamais un écran entier. Dans les deux cas, l'adresse reste
// #/listes/nouvelle (ou …/modifier) : Retour ou la croix la ferment (retour
// à l'écran précédent), « Enregistrer » ouvre la liste. Le focus va sur la
// fenêtre elle-même (règle « aucun curseur automatique ») : Tab mène au nom.
export function openListFormPanel(listId) {
  const leaving = [];
  const hash = location.hash;
  const content = renderListForm(listId, (fn) => leaving.push(fn));
  return openSheet({
    title: listId ? t('formulaire.titre.modifier') : t('formulaire.titre.nouvelle'),
    // (sous-titre sur ordinateur seulement : la feuille reste la plus basse possible)
    sub: listId || !onPc() ? null : t('formulaire.titre.nouvelle.detail'),
    content,
    scroll: true, // téléphone : la feuille défile quand elle est plus haute que l'écran
    pc: 'modal',
    size: 'lg',
    history: false, // l'adresse de la fenêtre est déjà dans l'historique
    onClose: () => {
      for (const fn of leaving) fn();
      // Fermée par la croix, Échap ou un appui à côté (pas par un changement
      // d'écran) : on revient à l'écran précédent
      setTimeout(() => {
        if (location.hash === hash) goBack(listId ? 'list' : 'lists', listId ? { id: listId } : {});
      }, 0);
    },
  });
}

export function renderListForm(listId, onLeave) {
  const container = h('div', { class: 'screen' });
  const editing = listId !== null;

  // Il faut les magasins et les comptes (copie locale, rafraîchie à
  // l'ouverture pour proposer un magasin ajouté entre-temps)
  replace(container, h('p', { class: 'empty muted', role: 'status' }, t('formulaire.chargement')));
  let cancelled = false;
  onLeave(() => {
    cancelled = true;
  });
  // Comptes proposés pour « Pour qui ? » (envies) : copie locale (disponible sans réseau)
  refreshData({ quiet: true })
    .then(() => {
      const users = app.data.users;
      if (cancelled) return;
      const list = editing ? app.data.lists.get(listId) : null;
      if (editing && !list) {
        navigate('lists', {}, { replace: true });
        return;
      }
      if (editing && !list.isOwner) {
        navigate('list', { id: listId }, { replace: true });
        return;
      }
      replace(container, form(list, users));
    })
    .catch((error) => {
      if (cancelled) return;
      replace(container, h('div', { class: 'empty' },
        h('p', { class: 'empty__text' }, errorMessage(error)),
        h('button', { class: 'btn btn--secondary', type: 'button', onClick: () => goBack('lists') }, t('formulaire.retour'))));
    });
  return container;
}

// Priorité et échéance d'une liste autre que les courses : deux
// interrupteurs (.switch, role="switch", 44 px). L'état se voit à la position
// du bouton (jamais la couleur seule) et s'annonce par aria-checked ; le nom
// est le titre de la ligne (aria-labelledby) ; sous le titre, seulement la
// description, qui ne change pas (aria-describedby). Le même composant sert
// à la création et à « Modifier la liste ».
// values : { priority, due, assign, subtasks } ; onChange(nouvelles valeurs) ; leading :
// ligne placée avant les deux interrupteurs (« Après l'ajout »), ou rien.
// Les deux lignes des interrupteurs portent data-switch (cachées pour une
// liste de courses).
export function optionSwitches(values, onChange, leading = null) {
  const current = { ...values };
  const rows = [
    ['priority', t('formulaire.option.priorite'), t('formulaire.option.priorite.detail')],
    ['due', t('formulaire.option.echeance'), t('formulaire.option.echeance.detail')],
    ['assign', t('formulaire.option.attribution'), t('formulaire.option.attribution.detail')],
    ['subtasks', t('formulaire.option.sousTaches'), t('formulaire.option.sousTaches.detail')],
  ].map(([key, label, help]) => {
    const titleId = `option-${key}-title`;
    const helpId = `option-${key}-help`;
    const toggle = h('button', { class: 'switch', type: 'button', role: 'switch', 'aria-labelledby': titleId, 'aria-describedby': helpId });
    const paint = () => {
      toggle.setAttribute('aria-checked', String(current[key]));
    };
    toggle.addEventListener('click', () => {
      current[key] = !current[key];
      paint();
      onChange({ ...current }, key);
    });
    paint();
    return h('div', { class: 'toggle-row', 'data-switch': key },
      h('div', { class: 'grow' }, h('span', { class: 'row__title', id: titleId }, label), h('span', { class: 'row__sub', id: helpId }, help)),
      toggle);
  });
  return h('div', { class: 'card list-options' }, leading, rows);
}

// « Après l'ajout » (toutes les listes, courses comprises) : deux choix côte
// à côte sur une seule ligne (.segmented, comme le droit d'une personne), au
// libellé court ; le choix actif a une coche ET son texte. Sous le choix, une
// ligne explique l'option choisie (reliée par aria-describedby). 'quick' :
// « Rester sur la liste » (rapide, comme avant) ; 'detail' : « Ouvrir la
// fiche » de l'élément ajouté (détaillé). onChange(valeur). Renvoie
// { row, set(valeur) }.
// Les deux choix (fonction : les textes sont lus dans la langue choisie)
const addModes = () => [
  ['quick', t('formulaire.apresAjout.rester'), t('formulaire.apresAjout.rester.nom'), t('formulaire.apresAjout.rester.detail')],
  ['detail', t('formulaire.apresAjout.ouvrir'), t('formulaire.apresAjout.ouvrir.nom'), t('formulaire.apresAjout.ouvrir.detail')],
];
export function addModeChoice(value, onChange) {
  let current = value;
  const ADD_MODES = addModes();
  const help = h('span', { class: 'row__sub', id: 'add-mode-help' });
  const options = ADD_MODES.map(([choice, label, name]) => {
    const option = h('button', { class: 'segmented__opt', type: 'button', role: 'radio', 'aria-label': name, onClick: () => {
      current = choice;
      paint();
      onChange(choice);
    } });
    option.dataset.value = choice;
    option.dataset.label = label;
    return option;
  });
  const paint = () => {
    for (const option of options) {
      const on = option.dataset.value === current;
      option.setAttribute('aria-checked', String(on));
      replace(option, on ? icon('check', 'icon--sm icon--check') : null, option.dataset.label);
    }
    help.textContent = ADD_MODES.find(([choice]) => choice === current)?.[3] ?? '';
  };
  paint();
  const row = h('div', { class: 'toggle-row toggle-row--stack' },
    h('span', { class: 'row__title', id: 'add-mode-label' }, t('formulaire.apresAjout')),
    h('div', { class: 'segmented', role: 'radiogroup', 'aria-labelledby': 'add-mode-label', 'aria-describedby': 'add-mode-help' }, options),
    help);
  return {
    row,
    set: (next) => {
      current = next;
      paint();
    },
  };
}

// Réglages enregistrés d'une liste (gardés même pour une liste de courses,
// qui les ignore). Une copie d'avant ces réglages : activés, comme avant.
const listOptionsOf = (list) => ({ priority: list.priorityEnabled !== false, due: list.dueEnabled !== false, assign: list.assignEnabled === true, subtasks: list.subtasksEnabled === true });

function form(list, users) {
  const me = app.user;

  // --- Nom ---
  const name = h('input', { class: 'input', ...LABEL_INPUT, maxlength: '100', placeholder: t('formulaire.titreListe.exemple'), value: list?.name ?? '' });

  // --- Type : en pilule, comme le bandeau du bas (décision du 11 novembre
  // 2026) : icône au-dessus du nom, fond bleu clair qui glisse vers le type
  // choisi (choice--pill, section 16.17 du kit), sur une seule ligne ---
  // Nouvelle liste : Courses, Tâches ou Envies. Liste de courses ou de
  // tâches existante : les trois aussi (changer n'efface rien : la ligne sous
  // le choix le dit avant l'enregistrement, typeChangeWarning) ; devenir une
  // liste d'envies est définitif, et se fait en ligne seulement. Une liste
  // d'envies garde son type et sa destinataire pour toujours (une seule
  // carte, inactive, et une phrase).
  const savedType = list ? typeOf(list) : null;
  const wishesLocked = isWishList(savedType);
  const offered = wishesLocked ? ['wishes'] : CREATABLE_TYPES;
  // Liste existante qui devient une liste d'envies (avec son destinataire)
  const converting = () => Boolean(list) && !wishesLocked && isWishList(listType);
  let listType = offered.includes(savedType) ? savedType : offered[0];

  const typeButtons = offered.map((type) => {
    const button = h('button', { class: 'choice__opt', type: 'button', role: 'radio', disabled: wishesLocked },
      icon(TYPE_ICONS[type]), TYPE_LABELS[type]);
    button.addEventListener('click', () => {
      listType = type;
      paint();
    });
    button.dataset.type = type;
    return button;
  });
  const typeWarning = h('p', { class: 'field__hint', id: 'type-warning', 'aria-live': 'polite', hidden: !wishesLocked }, wishesLocked ? t(WISHES_LOCKED_HINT) : '');

  // --- Pour qui ? (listes d'envies) ---
  // Nouvelle liste : « Moi » (par défaut), un autre compte actif, ou « Une
  // personne sans compte » (prénom libre, 80 caractères au plus). Fixé à la
  // création : une liste d'envies existante l'affiche seulement.
  let forChoice = 'me'; // 'me', identifiant d'un compte, ou 'name'
  const forNameInput = h('input', { class: 'input', type: 'text', maxlength: String(FOR_NAME_MAX), autocomplete: 'off', placeholder: t('formulaire.pourQui.prenom.exemple') });
  const forNameField = field(t('formulaire.pourQui.prenom'), forNameInput);
  const forRows = [];
  const forRow = (value, title, sub) => {
    const row = h('button', { class: 'radio-row', type: 'button', role: 'radio', 'aria-checked': 'false' },
      h('span', { class: 'radio' }),
      h('span', { class: 'grow' }, h('span', { class: 'row__title' }, title), sub ? h('span', { class: 'row__sub' }, sub) : null));
    row.addEventListener('click', () => {
      forChoice = value;
      paint();
    });
    row.dataset.value = String(value);
    forRows.push(row);
    return row;
  };
  // « Pour qui ? » : un autre compte de mon annuaire, jamais un invité
  // (l'annuaire de l'Admin les contient, avec leur rôle ; le serveur le
  // refuse aussi, docs/cadrage-comptes.md 5.6)
  const forOthers = users.filter((u) => u.id !== me.id && u.role !== 'guest').sort((a, b) => compareNames(a.displayName, b.displayName));
  const forField = h('div', { class: 'field' },
    h('span', { class: 'field__label', id: 'for-label' }, t('formulaire.pourQui')),
    wishesLocked
      ? h('p', { class: 'field__value' }, wishForLabel(list))
      : [
        h('div', { class: 'card', role: 'radiogroup', 'aria-labelledby': 'for-label' },
          forRow('me', t('formulaire.pourQui.moi')),
          forOthers.map((u) => forRow(u.id, u.displayName)),
          forRow('name', t('formulaire.pourQui.sansCompte'), t('formulaire.pourQui.sansCompte.detail'))),
        forNameField.field,
      ]);
  // Compte destinataire choisi à la création ou à la conversion (sinon celui de la liste)
  const beneficiaryId = () => (wishesLocked ? list.forUserId ?? null : isWishList(listType) && typeof forChoice === 'number' ? forChoice : null);
  const typeGroup = h('div', { class: 'choice choice--row choice--pill', role: 'radiogroup', 'aria-labelledby': 'type-label', 'aria-describedby': 'type-warning', 'data-count': String(offered.length) },
    h('span', { class: 'choice__pill', 'aria-hidden': 'true' }), typeButtons);

  // --- Icône (un bouton à gauche du titre, puis une fenêtre avec la grille) ---
  // chosenIcon : icône choisie (« » : aucune, la liste montre celle de son
  // type, et le bouton suit le type tant que rien n'est choisi). Si on ne
  // touche pas à l'icône, rien n'est envoyé : rien ne change.
  let chosenIcon = list?.icon ?? '';
  // Le formulaire montre seulement l'icône affichée, dans un bouton
  const iconPicker = h('button', {
    class: 'icon-grid__opt', type: 'button', 'aria-label': t('formulaire.icone.choisir'), 'aria-haspopup': 'dialog', 'aria-describedby': 'icon-current',
  });
  const iconCurrent = h('span', { class: 'visually-hidden', id: 'icon-current' });
  iconPicker.addEventListener('click', () => openIconPicker());
  // Titre de la liste : le bouton de l'icône à gauche, sur la même ligne que
  // le champ (qui prend toute la largeur restante) ; le libellé « Titre de la
  // liste » reste au-dessus et désigne le champ (jamais « Nom » : voir LABEL_INPUT)
  const nameField = field(t('formulaire.titreListe'), h('div', { class: 'field__row' }, iconPicker, name, iconCurrent));

  // Fenêtre de choix (feuille du bas, comme les autres choix) : première
  // case « Par défaut » (l'icône du type, rien de choisi), puis la grille.
  // Toucher une case la choisit et ferme aussitôt la fenêtre ; la fermer
  // autrement (croix, Échap, toucher à côté, Retour) ne change rien. Le
  // focus va sur la case choisie à l'ouverture et revient sur le bouton à
  // la fermeture (overlay, ui.js ; jamais un champ de saisie).
  function openIconPicker() {
    const option = (id, label, content, extra = {}) => {
      const on = id === chosenIcon;
      const button = h('button', {
        class: `icon-grid__opt${id ? '' : ' icon-grid__opt--default'}`, type: 'button', role: 'radio', 'aria-checked': String(on), 'aria-label': label, title: label,
        ...(on ? { 'data-initial-focus': true } : {}), ...extra,
      }, content, on ? h('span', { class: 'icon-grid__check' }, icon('check', 'icon--xs')) : null);
      button.addEventListener('click', () => {
        chosenIcon = id;
        paint();
        sheet.close();
      });
      button.dataset.icon = id;
      return button;
    };
    const typeName = TYPE_LABELS[listType];
    const grid = h('div', { class: 'icon-grid', role: 'radiogroup', 'aria-label': t('formulaire.icone.grille') },
      option('', t('formulaire.icone.parDefaut.nom', { type: typeName }), [icon(TYPE_ICONS[listType]), h('span', {}, t('formulaire.icone.parDefaut'))]),
      LIST_ICONS.map((choice) => option(choice.id, choice.label, icon(choice.id))));
    const sheet = openSheet({
      title: t('formulaire.icone.choisir'),
      content: grid,
      scroll: true,
      // Retour du focus sur le bouton à la fermeture (même sur un téléphone,
      // où toucher un bouton ne lui donne pas le focus)
      returnTo: iconPicker,
    });
  }

  // --- Magasin (listes de courses seulement) ---
  // Une liste de tâches qui a été une liste de courses garde son magasin,
  // caché (keptStore, donné au seul propriétaire) : il revient ici si on
  // choisit de nouveau « Courses ».
  const currentStore = list?.store ?? list?.keptStore ?? null;
  const stores = activeOnly(app.data.stores);
  if (currentStore && !stores.some((s) => s.id === currentStore.id)) stores.push(currentStore);
  let storeId = currentStore?.id ?? null;
  const storeLabel = h('span', { class: 'input__value', id: 'store-value' });
  const storeHint = h('span', { class: 'field__hint' });
  // Nom lu : « Magasin », puis le magasin affiché (audit A11Y-01)
  const storeButton = h('button', { class: 'input input--select', type: 'button', 'aria-labelledby': 'store-label store-value', onClick: () => chooseStore() }, storeLabel, icon('chev-d'));
  const storeField = h('div', { class: 'field' },
    h('span', { class: 'field__label', id: 'store-label' }, t('formulaire.magasin')),
    storeButton,
    storeHint);

  // Nombre de magasins regroupés par un « multi », en toutes lettres
  const membersLabel = (store) => {
    const count = store.storeIds?.length ?? 0;
    return t('formulaire.magasin.multi.nombre', { count });
  };

  // Feuille de choix (formulaire-liste-multi-2) : magasins simples (classés
  // par rayon), puis magasins « multi » ; on choisit, puis « Choisir ».
  function chooseStore() {
    let selected = storeId;
    const rows = [];
    const radio = (store, sub) => {
      const row = h('button', { class: 'radio-row', type: 'button', role: 'radio', 'aria-checked': 'false' },
        h('span', { class: 'radio' }),
        h('span', { class: 'grow' }, h('span', { class: 'row__title' }, store.name), sub ? h('span', { class: 'row__sub' }, sub) : null),
        store.isMulti ? multiBadge() : null);
      row.addEventListener('click', () => {
        selected = store.id;
        paintRows();
      });
      row.dataset.id = String(store.id);
      rows.push(row);
      return row;
    };
    const paintRows = () => {
      for (const row of rows) {
        const on = row.dataset.id === String(selected);
        row.classList.toggle('is-on', on);
        row.setAttribute('aria-checked', String(on));
        row.querySelector('.radio').classList.toggle('is-on', on);
        row.querySelector('.icon-end')?.remove();
        if (on) row.append(icon('check', 'icon-end'));
      }
    };
    const simples = stores.filter((store) => !store.isMulti);
    const multis = stores.filter((store) => store.isMulti);
    const confirm = h('button', { class: 'btn btn--primary btn--block', type: 'button' }, t('formulaire.magasin.choisir'));
    const singleCard = h('div', { class: 'card', role: 'radiogroup', 'aria-labelledby': 'single-stores' },
      radio({ id: null, name: t('formulaire.magasin.aucun') }, t('formulaire.magasin.parRayon')),
      simples.map((store) => radio(store, t('formulaire.magasin.parRayon'))));
    // Dernière ligne : « Nouveau magasin… » (create-reference.js, en ligne) ;
    // le magasin créé rejoint les choix et il est sélectionné. Pas de liste
    // envoyée : c'est le magasin de la liste elle-même (jamais ajouté à un
    // magasin « multi »)
    const addRow = h('button', { class: 'radio-row picker__new', type: 'button', onClick: async () => {
      const made = await openCreateReference('store');
      if (!made) return;
      if (!stores.some((store) => store.id === made.id)) {
        const store = { id: made.id, name: made.name, active: true, isMulti: false, storeIds: [] };
        stores.push(store);
        singleCard.append(radio(store, t('formulaire.magasin.parRayon')));
      }
      selected = made.id;
      paintRows();
      rows.find((row) => row.dataset.id === String(selected))?.scrollIntoView({ block: 'nearest' });
    } }, icon('plus'), t('formulaire.magasin.nouveau'));
    const content = h('div', { class: 'picker stack' },
      h('span', { class: 'field__label', id: 'single-stores' }, t('formulaire.magasin.unSeul')),
      singleCard,
      multis.length ? [
        h('span', { class: 'field__label', id: 'multi-stores' }, t('formulaire.magasin.plusieurs')),
        h('div', { class: 'card', role: 'radiogroup', 'aria-labelledby': 'multi-stores' }, multis.map((store) => radio(store, membersLabel(store)))),
      ] : null,
      h('div', { class: 'card' }, addRow));
    paintRows();
    const sheet = openSheet({ title: t('formulaire.magasin'), content: [content, confirm] });
    // Le magasin déjà choisi est visible même s'il est bas dans la liste
    rows.find((row) => row.dataset.id === String(selected))?.scrollIntoView({ block: 'nearest' });
    confirm.addEventListener('click', () => {
      storeId = selected;
      paint();
      sheet.close();
    });
  }

  // --- Options : « Après l'ajout » (toutes les listes), priorité et
  // échéance (listes de tâches) ---
  // Une nouvelle liste commence sans priorité ni échéance, quel que soit son
  // type (liste d'envies comprise) ; une liste existante, même en cours de
  // conversion en liste d'envies, montre ses réglages ENREGISTRÉS (même
  // cachés tant qu'elle est une liste de courses) et le type choisi ne les
  // change jamais. « Après l'ajout » : une liste existante garde son choix ;
  // une nouvelle liste suit son type (« Rester sur la liste » pour les
  // courses, « Ouvrir la fiche » sinon) tant qu'on ne l'a pas touché.
  // Priorité : priorityAtStart (store.js) ; échéance : le réglage enregistré
  let options = { priority: priorityAtStart(list), due: list ? listOptionsOf(list).due : false, assign: list ? listOptionsOf(list).assign : false, subtasks: list ? listOptionsOf(list).subtasks : false };
  let addMode = list ? addModeOf(list) : defaultAddMode(true);
  let addModeChosen = Boolean(list);
  const addModeField = addModeChoice(addMode, (value) => {
    addMode = value;
    addModeChosen = true;
  });
  const optionsLabel = h('span', { class: 'field__label' }, t('formulaire.options.elements'));
  const optionsCard = optionSwitches(options, (values) => {
    options = values;
  }, addModeField.row);
  const optionsField = h('div', { class: 'field' }, optionsLabel, optionsCard);

  // Conversion en liste d'envies : en ligne seulement (elle dépend du
  // destinataire et arrête un éventuel lien public) ; hors ligne, le bouton
  // « Enregistrer » est inactif, avec une phrase
  let busy = false;
  const save = h('button', { class: 'btn btn--primary btn--block', type: 'submit' }, t('formulaire.enregistrer'));
  const convertNote = h('p', { class: 'field__hint', id: 'convert-offline', hidden: true }, t('formulaire.conversion.horsLigne'));
  const paintConvert = () => {
    const blocked = converting() && !navigator.onLine;
    convertNote.hidden = !blocked;
    save.disabled = busy || blocked;
    if (blocked) save.setAttribute('aria-describedby', 'convert-offline');
    else save.removeAttribute('aria-describedby');
  };
  // Réseau perdu ou retrouvé : « Enregistrer » suit (conversion en ligne seulement)
  let painted = false;
  const onNetwork = () => {
    if (painted && !save.isConnected) { // formulaire quitté
      window.removeEventListener('online', onNetwork);
      window.removeEventListener('offline', onNetwork);
      return;
    }
    painted = true;
    paintConvert();
  };
  onNetwork();
  window.addEventListener('online', onNetwork);
  window.addEventListener('offline', onNetwork);

  const error = errorNote();

  // Met à jour l'affichage (type et icône choisis, magasin visible ou non,
  // avertissement de changement de type)
  function paint() {
    for (const button of typeButtons) {
      const on = button.dataset.type === listType;
      button.setAttribute('aria-checked', String(on));
      button.querySelector('.icon-end')?.remove();
      if (on) button.append(icon('check', 'icon-end'));
    }
    // Fond bleu clair sous le type choisi (il glisse d'un type à l'autre)
    typeGroup.dataset.current = String(Math.max(0, offered.indexOf(listType)));
    const shopping = isShoppingList(listType);
    if (!wishesLocked) {
      // Devenir une liste d'envies : définitif ; un lien public en cours sera arrêté
      const warning = list ? `${typeChangeWarning(savedType, listType)}${converting() && hasPublicLink(list) ? ` ${t('formulaire.type.lienArrete')}` : ''}` : '';
      typeWarning.textContent = warning;
      typeWarning.hidden = !warning;
    }
    forField.hidden = !isWishList(listType);
    for (const row of forRows) {
      const on = row.dataset.value === String(forChoice);
      row.setAttribute('aria-checked', String(on));
      row.querySelector('.radio').classList.toggle('is-on', on);
      row.querySelector('.icon-end')?.remove();
      if (on) row.append(icon('check', 'icon-end'));
    }
    forNameField.field.hidden = forChoice !== 'name';
    // Bouton de l'icône : celle choisie, sinon celle du type (elle suit alors le type)
    const shownIcon = chosenIcon || TYPE_ICONS[listType];
    replace(iconPicker, icon(shownIcon));
    iconCurrent.textContent = chosenIcon ? t('formulaire.icone.actuelle', { name: LIST_ICONS.find((c) => c.id === chosenIcon)?.label ?? '' }) : t('formulaire.icone.actuelle.parDefaut', { type: TYPE_LABELS[listType] });
    storeField.hidden = !shopping;
    // Courses : ni priorité ni échéance, seulement « Après l'ajout »
    // Priorité : tâches et envies ; échéance : tâches seulement
    for (const row of optionsCard.querySelectorAll('[data-switch]')) {
      row.hidden = row.dataset.switch === 'priority' ? !usesPriority(listType)
        : row.dataset.switch === 'assign' ? !usesAssign(listType)
          : row.dataset.switch === 'subtasks' ? !usesSubtasks(listType) : !usesDue(listType);
    }
    optionsLabel.textContent = t('formulaire.options', { items: itemWords(listType === 'tasks' ? false : { type: listType }).many });
    if (!addModeChosen) {
      addMode = defaultAddMode(shopping);
      addModeField.set(addMode);
    }
    const store = stores.find((s) => s.id === storeId);
    replace(storeLabel, icon('store', 'icon--sm'), store?.name ?? t('formulaire.magasin.aucun'), store?.isMulti ? multiBadge() : null);
    storeHint.textContent = store?.isMulti ? t('formulaire.magasin.multi.detail') : t('formulaire.magasin.simple.detail');
    paintConvert();
  }
  paint();

  // --- Suppression (propriétaire, liste existante) ---
  // Même confirmation et même opération que les menus (list-actions.js)
  const deleteButton = list ? h('button', {
    class: 'btn btn--danger-outline btn--block',
    type: 'button',
    onClick: async () => {
      if (await deleteListWithConfirm(list)) navigate('lists', {}, { replace: true });
    },
  }, icon('trash', 'icon--sm'), t('formulaire.supprimer')) : null;

  // --- Enregistrement ---
  const formEl = h('form', { novalidate: true },
    h('header', { class: 'topbar' },
      iconButton('close', t('formulaire.fermer'), () => goBack(list ? 'list' : 'lists', list ? { id: list.id } : {})),
      h('div', { class: 'topbar__main' }, h('h1', { class: 'topbar__title' }, list ? t('formulaire.titre.modifier') : t('formulaire.titre.nouvelle')))),
    h('div', { class: 'body' }, h('div', { class: 'form-body' },
      nameField.field,
      h('div', { class: 'field' }, h('span', { class: 'field__label', id: 'type-label' }, t('formulaire.type')), typeGroup, typeWarning),
      forField,
      storeField,
      optionsField,
      error.note,
      deleteButton)),
    h('div', { class: 'footer' }, convertNote, save));

  formEl.addEventListener('submit', async (event) => {
    event.preventDefault();
    error.show('');
    const cleanName = name.value.replace(/\s+/g, ' ').trim();
    // Nom vide : le champ est signalé sous lui-même, sans y mettre le curseur
    nameField.setError(cleanName ? null : t('formulaire.titreListe.obligatoire'));
    // Liste d'envies pour une personne sans compte : son prénom est obligatoire
    const forName = (!list || converting()) && isWishList(listType) && forChoice === 'name' ? forNameInput.value.replace(/\s+/g, ' ').trim() : null;
    forNameField.setError(forName === '' ? t('formulaire.pourQui.prenom.obligatoire') : null);
    if (!cleanName || forName === '') return;
    const shopping = isShoppingList(listType);
    const chosenStore = shopping ? storeId : null;
    busy = true;
    paintConvert();
    // Liste : tout de suite dans la copie locale, envoyée ensuite (file
    // d'attente) ; marche aussi sans réseau
    let id = list?.id;
    // Priorité et échéance : envoyées pour une liste de tâches seulement
    // (une liste de courses garde ses réglages, ignorés)
    const withPriority = usesPriority(listType);
    const withDue = usesDue(listType);
    const withAssign = usesAssign(listType);
    const withSubtasks = usesSubtasks(listType);
    const saved = list ? listOptionsOf(list) : null;
    // Devenir une liste d'envies : d'abord, en ligne, le type et le
    // destinataire ensemble (une seule transaction sur le serveur) ; en cas
    // de refus, rien n'a changé et rien d'autre n'est envoyé
    const convert = converting();
    if (convert) {
      try {
        await refreshData({ quiet: true }); // envoie d'abord la file d'attente
        if (pendingCount() || !navigator.onLine) throw new Error(t('formulaire.conversion.connexion'));
        await actions.convertToWishes(id, {
          ...(beneficiaryId() ? { forUserId: beneficiaryId() } : {}),
          ...(forName ? { forName } : {}),
          priorityEnabled: options.priority,
        });
      } catch (err) {
        error.show(errorMessage(err));
        busy = false;
        paintConvert();
        return;
      }
    }
    if (!list) {
      id = await actions.createList({
        name: cleanName, listType, storeId: chosenStore, priorityEnabled: withPriority && options.priority, dueEnabled: withDue && options.due, assignEnabled: withAssign && options.assign, subtasksEnabled: withSubtasks && options.subtasks, addMode, icon: chosenIcon,
        ...(isWishList(listType) ? { forUserId: beneficiaryId() ?? undefined, forName: forName ?? undefined } : {}),
      });
    } else {
      // Seulement ce qui a changé. Le magasin n'est envoyé que pour une liste
      // de courses, et s'il diffère de celui de la liste (ou de celui qu'elle
      // a gardé) : revenir à « Courses » sans y toucher le remet tel quel.
      const switches = {};
      if (cleanName !== list.name) switches.name = cleanName;
      if (listType !== savedType && !convert) switches.listType = listType;
      if (shopping && chosenStore !== (currentStore?.id ?? null)) switches.storeId = chosenStore;
      if (withPriority && !convert && options.priority !== saved.priority) switches.priorityEnabled = options.priority;
      if (withDue && options.due !== saved.due) switches.dueEnabled = options.due;
      if (withAssign && options.assign !== saved.assign) switches.assignEnabled = options.assign;
      if (withSubtasks && options.subtasks !== saved.subtasks) switches.subtasksEnabled = options.subtasks;
      if (chosenIcon !== (list.icon ?? '')) switches.icon = chosenIcon; // icône : seulement si elle a changé
      if (addMode !== addModeOf(list)) switches.addMode = addMode; // « Après l'ajout » : seulement s'il a changé
      // Rayons propres à un magasin : les articles qui perdent leur rayon
      // avec le nouveau magasin seront proposés au rangement, sur l'écran de
      // la liste (tidy-aisles.js), à cet appareil seulement
      const aislesBefore = aislesOfItems(app.data, id);
      if (Object.keys(switches).length) await actions.updateList(id, switches);
      if (shopping) askTidy(id, itemsWithoutAisle(app.data, id, aislesBefore).map((item) => item.id));
    }
    if (!list) {
      navigate('list', { id }, { replace: true });
      toast(t('formulaire.creee'), {
        action: t('formulaire.creee.annuler'),
        onAction: async () => {
          await actions.deleteList(id);
          navigate('lists', {}, { replace: true });
        },
      });
    } else {
      goBack('list', { id });
    }
  });

  return formEl;
}
