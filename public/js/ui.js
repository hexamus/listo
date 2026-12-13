// Éléments d'interface partagés par les écrans : feuille du bas, boîte de
// confirmation, menu, message temporaire (toast) et indicateur de synchro.
// Le balisage est celui de design/components.html.

import { h, icon, iconButton, asMenuButton, replace } from './dom.js';
import { openOverlay } from './router.js';
import { announce } from './announce.js';
import { t } from './i18n.js';

// Élément dans lequel s'affichent les fenêtres : la colonne de l'écran
// courant (réglé par app.js à chaque écran).
let host = document.body;
export function setOverlayHost(element) {
  host = element;
}

// Ordinateur (.app--pc, à partir de 1 024 px, design/maquettes/pc-A) : les
// feuilles et les confirmations deviennent un tiroir à droite ou une
// fenêtre centrée, posés sur toute l'application (pcLayer : l'élément
// .app) ; le reste (.pc) devient inerte (inert : ni clic, ni Tab, ni
// lecteur d'écran) tant qu'une fenêtre est ouverte. Les menus restent dans
// l'écran. Sur téléphone, rien ne change.
let pcLayer = null;
export function setPcLayer(element) {
  pcLayer = element;
}
export const onPc = () => Boolean(pcLayer?.classList.contains('app--pc'));
let pcOpen = 0; // fenêtres ouvertes sur ordinateur
function setPcInert(on) {
  const rest = pcLayer?.querySelector(':scope > .pc');
  if (!rest) return;
  if (on) rest.setAttribute('inert', '');
  else rest.removeAttribute('inert');
}

// Champ de saisie de texte (le clavier du téléphone s'ouvre s'il reçoit le
// focus). Listo ne met jamais le curseur dans un tel champ de lui-même : le
// clavier ne s'ouvre que quand on touche le champ.
export function isTextField(element) {
  if (!element?.matches) return false;
  if (element.isContentEditable || element.matches('textarea')) return true;
  return element.matches('input') && !['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'range', 'color', 'image', 'hidden'].includes(element.type);
}

// Retire le curseur d'un champ de saisie (le clavier du téléphone se
// replie). blur() est nécessaire sur iPhone : un champ retiré de la page
// sans blur() peut y laisser le clavier ouvert. Sans effet si aucun champ
// n'a le curseur. Appelée après un ajout, à la fermeture d'une fenêtre et
// au changement d'écran : jamais pendant la saisie.
export function releaseFocus() {
  const active = document.activeElement;
  if (isTextField(active)) active.blur();
}

// Changement de jour (minuit, ou retour au premier plan le lendemain) :
// onNewDay() est appelé pour recalculer « Aujourd'hui », « En retard »…
// Renvoie la fonction qui arrête la surveillance.
export function watchNewDay(onNewDay) {
  const dayKey = () => new Date().toDateString();
  let day = dayKey();
  const check = () => {
    if (dayKey() === day) return;
    day = dayKey();
    onNewDay();
  };
  let timer = null;
  const arm = () => {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
    timer = setTimeout(() => {
      check();
      arm();
    }, next - now);
  };
  arm();
  document.addEventListener('visibilitychange', check);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', check);
  };
}

// À chaque nouvelle minute (et au retour au premier plan) : une tâche avec
// une heure passe « En retard » dès que son heure est dépassée (heure
// d'échéance, décision du 11 novembre 2026). Renvoie la fonction d'arrêt.
export function watchMinute(onTick) {
  let timer = null;
  const arm = () => {
    const now = new Date();
    timer = setTimeout(() => {
      onTick();
      arm();
    }, (60 - now.getSeconds()) * 1000 + 50);
  };
  arm();
  const visible = () => {
    if (document.visibilityState === 'visible') onTick();
  };
  document.addEventListener('visibilitychange', visible);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', visible);
  };
}

// Éléments qu'on peut atteindre avec la touche Tab dans une fenêtre
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Ouvre une fenêtre superposée (fond grisé + contenu). Gère le bouton Retour
// du téléphone, la touche Échap, la touche Tab (le focus reste dans la
// fenêtre) et le retour du focus clavier à la fermeture.
// returnTo : élément qui reprend le focus à la fermeture (un bouton), utile
// sur un téléphone où toucher un bouton ne lui donne pas le focus ; sinon
// l'élément qui l'avait à l'ouverture.
// pc : fenêtre posée sur toute l'application sur ordinateur (voir pcLayer).
// beforeClose : appelée avant une fermeture demandée (Échap, croix, fond,
// « Annuler ») ; si elle répond faux, la fenêtre reste ouverte.
// history = false : pas d'entrée d'historique (voir openOverlay du routeur).
function overlay(build, { label, role = 'dialog', onClose, returnTo = null, pc = false, beforeClose = null, history = true } = {}) {
  const opener = returnTo ?? document.activeElement;
  const scrim = h('div', { class: 'scrim' });
  const target = pc && onPc() ? pcLayer : host;
  const onLayer = target === pcLayer;
  let closeViaRouter = null;
  let closed = false;

  // Fermeture effective (appelée une seule fois)
  const remove = () => {
    if (closed) return;
    closed = true;
    // Un champ de la fenêtre a encore le curseur : il le perd (clavier replié)
    if (panel.contains(document.activeElement)) releaseFocus();
    scrim.remove();
    panel.remove();
    for (const element of madeInert) element.inert = false;
    document.removeEventListener('keydown', onKey);
    if (onLayer) {
      pcOpen = Math.max(0, pcOpen - 1);
      if (!pcOpen) setPcInert(false);
    }
    onClose?.();
    // Retour du focus à l'élément d'origine (bouton, ligne…), sauf si c'était
    // un champ de saisie : le clavier se rouvrirait tout seul
    if (opener?.isConnected && !isTextField(opener)) opener.focus({ preventScroll: true });
  };
  const shut = () => (closeViaRouter ? closeViaRouter() : remove());
  let asking = false;
  const close = async () => {
    if (closed || asking) return;
    if (beforeClose) {
      asking = true;
      const ok = await beforeClose();
      asking = false;
      if (!ok) return;
    }
    shut();
  };
  // Retour (Échap, geste Retour du téléphone) : d'abord la fenêtre elle-même
  // (setBack : sous-page d'une fiche), sinon elle se ferme
  let backHandler = null;
  const onKey = (event) => {
    // Seule la fenêtre du dessus répond à Échap (sur ordinateur)
    if (event.key === 'Escape' && onLayer && target.lastElementChild !== panel) return;
    if (event.key === 'Escape' && backHandler?.()) return;
    if (event.key === 'Escape') close();
    if (event.key === 'Tab') keepFocusInside(event);
  };
  // Piège de focus : Tab et Maj+Tab tournent dans la fenêtre
  const keepFocusInside = (event) => {
    const items = [...panel.querySelectorAll(FOCUSABLE)].filter((el) => !el.closest('[hidden]'));
    if (!items.length) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const inside = panel.contains(document.activeElement);
    if (event.shiftKey && (!inside || document.activeElement === first || document.activeElement === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (!inside || document.activeElement === last)) {
      event.preventDefault();
      first.focus();
    }
  };

  const panel = build(close);
  panel.setAttribute('role', role);
  panel.setAttribute('aria-modal', 'true');
  if (label) panel.setAttribute('aria-label', label);
  // Appui en dehors : comme Retour (sous-page d'une fiche : retour à la fiche), sinon fermeture
  scrim.addEventListener('click', () => {
    if (backHandler?.()) return;
    close();
  });
  target.append(scrim, panel);
  // Le reste de l'écran (liste, bandeau du bas, fenêtre du dessous) devient
  // inerte tant que la fenêtre est ouverte : VoiceOver ne peut plus en
  // sortir par un balayage et toucher ce qui est derrière. Rien ne change à
  // l'écran. (Sur ordinateur, les fenêtres posées sur toute l'application
  // rendent déjà .pc inerte, voir setPcInert.)
  const madeInert = [];
  if (!onLayer) {
    for (const child of target.children) {
      if (child === scrim || child === panel || child.inert) continue;
      child.inert = true;
      madeInert.push(child);
    }
  }
  if (onLayer) {
    pcOpen++;
    setPcInert(true);
  }
  // Fenêtre ouverte par-dessus une autre (choix du rayon depuis une fiche,
  // « Nouveau rayon… » depuis ce choix…) : elle passe au-dessus, fond grisé
  // compris ; la fenêtre du dessous est grisée et ne réagit plus aux appuis
  const below = target.querySelectorAll(':scope > .scrim').length - 1;
  if (below > 0) {
    const base = parseInt(getComputedStyle(panel).zIndex, 10) || 11;
    scrim.style.zIndex = String(base + below * 2 - 1);
    panel.style.zIndex = String(base + below * 2);
  }
  document.addEventListener('keydown', onKey);
  closeViaRouter = openOverlay(remove, { push: history, back: () => Boolean(backHandler?.()) });
  // Fermeture forcée (sans beforeClose) : changement d'écran, droit retiré
  const forceClose = shut;

  // Focus sur le bouton de départ de la fenêtre (data-initial-focus, jamais
  // un champ de saisie), sinon sur la fenêtre elle-même : les lecteurs
  // d'écran annoncent son titre, et aucun clavier ne s'ouvre
  // preventScroll : sur l'iPhone, donner le focus faisait défiler la page
  // derrière la fenêtre (l'écran « sautait » à l'ouverture, retour du
  // propriétaire du 24 novembre 2026 sur « Partager » dans une note)
  panel.setAttribute('tabindex', '-1');
  const start = panel.querySelector('[data-initial-focus]');
  if (start && !isTextField(start)) start.focus({ preventScroll: true });
  else panel.focus({ preventScroll: true });
  return { close, panel, forceClose, setBack: (fn) => { backHandler = fn; } };
}

// Fenêtre libre posée sur toute l'application (ordinateur : carte d'un
// projet ouverte, docs/cadrage-projets.md 4.4). build(close) fabrique le
// panneau ; mêmes règles que les autres fenêtres (Échap, Retour, focus
// gardé dedans puis rendu à la fermeture). label : son nom lu.
export function openPanel(build, { label, onClose, history = true } = {}) {
  return overlay(build, { label, onClose, pc: true, history });
}

// Feuille qui monte du bas (édition d'article, choix du rayon…).
// content : éléments à afficher sous le titre.
// scroll : la feuille défile si son contenu est haut (feuille Article avec photo).
// tools : boutons-icônes placés dans l'en-tête, avant la croix (fiche d'un
// article : poubelle et disquette « Enregistrer ») ; l'en-tête reste alors visible
// quand la feuille défile, et le titre tient sur une ligne (tronqué si besoin).
// returnTo : bouton qui reprend le focus à la fermeture (voir overlay).
// Ordinateur : pc = 'drawer' (tiroir à droite : fiche d'un article,
// partage) ou 'modal' (fenêtre centrée, par défaut : confirmations,
// choix, création) ; size : 'sm' ou 'lg' ; footer : boutons du pied
// (téléphone : ils restent dans le contenu, voir l'appelant) ; beforeClose :
// voir overlay ; history = false : pas d'entrée d'historique (fenêtre qui a
// déjà sa propre adresse : « Nouvelle liste », « Modifier la liste »).
export function openSheet({ title, sub, content, onClose, scroll = false, tools = null, returnTo = null, pc = 'modal', size = '', footer = null, beforeClose = null, history = true }) {
  const titleId = `sheet-${Math.random().toString(36).slice(2, 8)}`;
  if (onPc()) {
    return overlay((close) => h('div', {
      class: `pc-panel ${pc === 'drawer' ? 'pc-drawer' : `pc-modal${size ? ` pc-modal--${size}` : ''}`}`,
      'aria-labelledby': titleId,
    },
    h('div', { class: 'pc-panel__head' },
      h('div', { class: 'pc-panel__heading' }, h('h2', { class: 'pc-panel__title', id: titleId }, title), sub ? h('p', { class: 'pc-panel__sub' }, sub) : null),
      tools,
      iconButton('close', t('fenetres.fermer'), () => close())),
    h('div', { class: 'pc-panel__body' }, content),
    footer ? h('div', { class: 'pc-panel__foot' }, footer) : null,
    ), { onClose, returnTo, pc: true, beforeClose, history });
  }
  return overlay((close) => h('div', { class: `sheet${scroll ? ' sheet--scroll' : ''}`, 'aria-labelledby': titleId },
    h('div', { class: 'sheet__grab', 'aria-hidden': 'true' }),
    h('div', { class: `sheet__head${tools ? ' sheet__head--tools' : ''}` },
      h('div', { class: tools ? 'sheet__heading' : null }, h('h2', { class: 'sheet__title', id: titleId }, title), sub ? h('p', { class: 'sheet__sub' }, sub) : null),
      tools ? h('div', { class: 'sheet__tools' }, tools, iconButton('close', t('fenetres.fermer'), () => close())) : iconButton('close', t('fenetres.fermer'), () => close())),
    content,
  ), { onClose, returnTo, beforeClose, history });
}

// Photo en plein écran (photo-plein-ecran-1) : titre, image, légende, Fermer.
// Le bouton Retour du téléphone et la touche Échap la ferment aussi.
export function openLightbox({ title, src, alt, caption }) {
  const titleId = `lb-${Math.random().toString(36).slice(2, 8)}`;
  return overlay((close) => h('div', { class: 'lightbox', 'aria-labelledby': titleId },
    h('div', { class: 'lightbox__bar' },
      h('h2', { class: 'lightbox__title', id: titleId }, title),
      iconButton('close', t('fenetres.photo.fermer'), close)),
    h('div', { class: 'lightbox__stage' }, h('img', { class: 'lightbox__img', src, alt })),
    caption ? h('p', { class: 'lightbox__cap' }, caption) : null,
    h('div', { class: 'lightbox__foot' }, h('button', { class: 'btn btn--secondary btn--block', type: 'button', onClick: close }, t('fenetres.fermer')))), { pc: true });
}

// Plusieurs photos en plein écran (photos d'une carte, kit 16.71) : « Photo
// 2 sur 3 », menu ⋮, croix ; on passe d'une photo à l'autre en glissant
// le doigt de côté, avec les flèches de l'écran (ordinateur) ou les touches
// ← et →. Retour, Échap ou la croix la ferment.
// photos() : les photos à montrer, relues à chaque dessin (une photo
// retirée entre-temps disparaît ; plus aucune : la fenêtre se ferme) ;
// chacune { id, src, alt, caption }. index : la photo ouverte d'abord.
// menuFor(photo) : les entrées du menu ⋮ de cette photo (openMenu).
// onClose : appelée à la fermeture. Renvoie { close, redraw }.
export function openGallery({ photos, index = 0, menuFor = () => [], onClose }) {
  const titleId = `lb-${Math.random().toString(36).slice(2, 8)}`;
  let at = index;
  let currentId = photos()[index]?.id ?? null;
  const title = h('h2', { class: 'lightbox__title', id: titleId });
  const img = h('img', { class: 'lightbox__img', alt: '' });
  const caption = h('p', { class: 'lightbox__cap' });
  const dots = h('div', { class: 'lightbox__dots', 'aria-hidden': 'true' });
  const menuLabel = t('fenetres.photo.actions');
  const menuButton = iconButton('more', menuLabel, () => {
    const photo = photos()[at];
    const items = photo ? menuFor(photo) : [];
    if (items.length) openMenu(items, { label: menuLabel, anchor: menuButton });
  });
  asMenuButton(menuButton);
  const prev = h('button', { class: 'lightbox__nav lightbox__nav--prev', type: 'button', 'aria-label': t('fenetres.photo.precedente'), onClick: () => go(-1) }, icon('chev-l'));
  const next = h('button', { class: 'lightbox__nav lightbox__nav--next', type: 'button', 'aria-label': t('fenetres.photo.suivante'), onClick: () => go(1) }, icon('chev-r'));
  const stage = h('div', { class: 'lightbox__stage' }, img, prev, next);
  let closeIt = () => {};

  function draw() {
    const list = photos();
    if (!list.length) {
      closeIt();
      return;
    }
    // La photo affichée garde sa place si d'autres sont ajoutées ou retirées
    const kept = list.findIndex((photo) => photo.id === currentId);
    at = kept >= 0 ? kept : Math.min(at, list.length - 1);
    const photo = list[at];
    currentId = photo.id;
    title.textContent = t('fenetres.photo.numero', { n: at + 1, total: list.length });
    if (img.getAttribute('src') !== photo.src) img.src = photo.src;
    img.alt = photo.alt ?? '';
    caption.textContent = photo.caption ?? '';
    caption.hidden = !photo.caption;
    replace(dots, list.length > 1 ? list.map((p, i) => h('span', { class: i === at ? 'is-on' : null })) : []);
    prev.hidden = next.hidden = list.length < 2;
    menuButton.hidden = !menuFor(photo).length;
  }
  function go(step) {
    const list = photos();
    if (list.length < 2) return;
    at = (at + step + list.length) % list.length;
    currentId = list[at].id;
    draw();
  }
  const onKey = (event) => {
    if (event.key === 'ArrowLeft') go(-1);
    if (event.key === 'ArrowRight') go(1);
  };
  // Glisser le doigt de côté (au moins 50 pixels, plus de côté que vers le bas)
  let start = null;
  stage.addEventListener('touchstart', (event) => {
    const touch = event.touches[0];
    start = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
  }, { passive: true });
  stage.addEventListener('touchend', (event) => {
    const touch = event.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    start = null;
    if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
  });

  const { close } = overlay((close) => {
    closeIt = close;
    return h('div', { class: 'lightbox lightbox--gallery', 'aria-labelledby': titleId, onKeydown: onKey },
      h('div', { class: 'lightbox__bar' }, title, menuButton, iconButton('close', t('fenetres.photo.fermer'), close)),
      stage,
      h('div', { class: 'lightbox__foot lightbox__foot--gallery' }, caption, dots));
  }, { pc: true, onClose });
  draw();
  return { close, redraw: draw };
}

// Boîte de confirmation. Renvoie une promesse : true si l'action est confirmée.
// text : une phrase, ou plusieurs (un paragraphe chacune), lues par les
// lecteurs d'écran avec le titre (aria-describedby). focusCancel : le focus va
// sur « Annuler » à l'ouverture (action grave : supprimer une liste), sinon
// sur le bouton principal.
export function confirmDialog({ title, text, confirmLabel, cancelLabel = t('fenetres.annuler'), danger = true, focusCancel = false }) {
  return new Promise((resolve) => {
    let answer = false;
    const titleId = `dlg-${Math.random().toString(36).slice(2, 8)}`;
    const textId = `${titleId}-text`;
    const paragraphs = Array.isArray(text) ? text : [text];
    // Ordinateur : fenêtre centrée (maquette pc-A 18), mêmes boutons au pied
    const pc = onPc();
    const { close } = overlay((closeFn) => h('div', { class: pc ? 'pc-panel pc-modal pc-modal--sm' : 'dialog', 'aria-labelledby': titleId, 'aria-describedby': textId },
      pc ? h('div', { class: 'pc-panel__head' }, h('h2', { class: 'pc-panel__title', id: titleId }, title)) : h('h2', { class: 'dialog__title', id: titleId }, title),
      h('div', { id: textId, class: pc ? 'pc-panel__body' : null }, paragraphs.map((p) => h('p', { class: 'dialog__text' }, p))),
      h('div', { class: pc ? 'pc-panel__foot pc-panel__foot--end' : 'dialog__actions' },
        h('button', { class: 'btn btn--secondary', type: 'button', onClick: closeFn, 'data-initial-focus': focusCancel ? true : null }, cancelLabel),
        h('button', {
          class: `btn ${danger ? 'btn--danger' : 'btn--primary'}`,
          type: 'button',
          'data-initial-focus': focusCancel ? null : true, // bouton principal : focus à l'ouverture, sauf focusCancel
          onClick: () => {
            answer = true;
            closeFn();
          },
        }, confirmLabel)),
    ), { role: 'alertdialog', onClose: () => resolve(answer), pc: true });
    void close;
  });
}

// Confirmation par une feuille du bas (zone des articles cochés) : titre,
// texte, avertissement facultatif (encadré rouge) et deux boutons. Renvoie une
// promesse : true si l'action est confirmée. La feuille prend le focus sur
// elle-même (jamais sur le bouton qui détruit).
export function confirmSheet({ title, text, warning, confirmLabel, danger = false }) {
  return new Promise((resolve) => {
    let answer = false;
    const sheet = openSheet({
      title,
      content: [
        h('p', { class: 'sheet__sub' }, text),
        warning ? h('p', { class: 'note note--danger', role: 'alert' }, icon('alert', 'icon--sm'), h('span', {}, warning)) : null,
        h('div', { class: 'dialog__actions' },
          h('button', { class: 'btn btn--secondary', type: 'button', onClick: () => sheet.close() }, t('fenetres.annuler')),
          h('button', {
            class: `btn ${danger ? 'btn--danger' : 'btn--primary'}`,
            type: 'button',
            onClick: () => {
              answer = true;
              sheet.close();
            },
          }, confirmLabel)),
      ],
      onClose: () => resolve(answer),
      size: 'sm',
    });
  });
}

// Menu « ⋮ » : items = [{ icon, label, danger, onSelect }]
// item.danger : action destructrice (texte rouge) ; item.separated : séparée
// des actions précédentes par un trait. onClose : appelé à la fermeture.
// anchor : bouton qui ouvre le menu (carte de « Mes listes ») ; le menu
// s'affiche alors juste sous lui, sans jamais sortir de l'écran.
// at : { x, y } (clic droit, ordinateur) : le menu s'ouvre à cet endroit.
// item.keys : touche du raccourci (ordinateur), écrite en .keycap et
// annoncée par aria-keyshortcuts.
// Choix à options (role="radiogroup" : filtre des types, thème, durée du
// lien, type de liste…) : au clavier, les flèches passent au choix suivant
// ou précédent (en boucle) et le choisissent, Début et Fin au premier et au
// dernier, comme les boutons radio du système. Une seule règle pour tous.
// (Tests : un faux document sans addEventListener, d'où le « ?. »)
document.addEventListener?.('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const radio = event.target?.closest?.('[role="radio"]');
  const group = radio?.closest('[role="radiogroup"]');
  if (!group) return;
  const radios = [...group.querySelectorAll('[role="radio"]')]
    .filter((r) => !r.disabled && !r.closest('[hidden]') && r.closest('[role="radiogroup"]') === group);
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  let radioTarget = null;
  if (step) radioTarget = radios[(radios.indexOf(radio) + step + radios.length) % radios.length];
  else if (event.key === 'Home') radioTarget = radios[0];
  else if (event.key === 'End') radioTarget = radios.at(-1);
  if (!radioTarget) return;
  event.preventDefault();
  radioTarget.focus();
  radioTarget.click();
});

// Clavier (ordinateur) : un menu ouvert au clavier met le focus sur son
// premier choix ; ouvert au doigt ou à la souris, sur le menu lui-même.
let lastInputWasKeyboard = false;
document.addEventListener?.('keydown', () => { lastInputWasKeyboard = true; }, true);
document.addEventListener?.('pointerdown', () => { lastInputWasKeyboard = false; }, true);

// Menu : flèches haut et bas (en boucle), Début et Fin pour passer d'un
// choix à l'autre ; Tab ferme le menu (le focus revient au bouton qui l'a
// ouvert) ; Échap aussi (voir overlay). Le bouton qui l'ouvre
// (aria-haspopup="menu") dit s'il est ouvert (aria-expanded).
// pc = true (ordinateur) : le menu se pose sur la couche des fenêtres (par
// exemple sur la carte ouverte) et, avec anchor, s'aligne sur le bord gauche
// du bouton qui l'ouvre (menu déroulant). item.lead : un élément à la place
// de l'icône (point de couleur d'une colonne) ; item.after : un élément après
// le texte (nombre de cartes) ; item.ariaLabel : le nom lu. item.segment
// ({ label, options: [{ label, checked, onSelect }] }) : un choix « En haut |
// En bas » en bas du menu ; le toucher change le choix SANS fermer le menu.
// Choix « En haut | En bas » d'un menu (voir openMenu) : deux boutons
// menuitemradio ; le choix change sur place, le menu reste ouvert
function menuSegment({ label, options }) {
  const buttons = options.map((option) => h('button', {
    class: 'segmented__opt menu__keep', type: 'button', role: 'menuitemradio', 'aria-checked': String(Boolean(option.checked)),
    onClick: () => {
      for (const other of buttons) other.setAttribute('aria-checked', String(other === buttons[options.indexOf(option)]));
      option.onSelect();
    },
  }, option.label));
  return h('div', { class: 'menu__place', role: 'group', 'aria-label': label },
    h('span', { class: 'menu__place-label', 'aria-hidden': 'true' }, label), h('div', { class: 'segmented' }, buttons));
}

export function openMenu(items, { label = t('fenetres.menu'), onClose, anchor = null, at = null, pc = false } = {}) {
  let closeMenu;
  let panel;
  const trigger = (anchor ?? document.activeElement)?.closest?.('[aria-haspopup="menu"]') ?? null;
  trigger?.setAttribute('aria-expanded', 'true');
  // Ordinateur : un bouton ⋮ dans une fenêtre (lien d'une carte…) ouvre son
  // menu dans la même couche que la fenêtre, par-dessus elle (voir plus bas)
  const inWindow = !pc && Boolean(anchor) && onPc() && Boolean(anchor.closest?.('[aria-modal="true"]'));
  const { close } = overlay((close) => {
    closeMenu = close;
    panel = h('div', { class: 'menu' },
      items.map((item) => [item.separated ? h('div', { class: 'menu__sep', role: 'separator' }) : null, item.segment ? menuSegment(item.segment) : h('button', {
        class: `menu__item${item.danger ? ' menu__item--danger' : ''}`,
        type: 'button',
        // Choix exclusif (tri…) : l'option active a une coche ET son texte ;
        // interrupteur (toggle : allumé ou coupé) : de même, une coche
        role: item.checked === undefined ? 'menuitem' : item.toggle ? 'menuitemcheckbox' : 'menuitemradio',
        'aria-checked': item.checked === undefined ? null : String(item.checked),
        onClick: () => {
          closeMenu();
          // L'action est lancée après la fermeture du menu (elle peut ouvrir
          // une autre fenêtre ou changer d'écran)
          setTimeout(() => item.onSelect(), 0);
        },
        'aria-keyshortcuts': item.keys ? item.keys.aria : null,
        'aria-label': item.ariaLabel ?? null,
      }, item.lead ?? icon(item.icon), h('span', { class: 'grow' }, item.label), item.after ?? null, item.checked ? icon('check', 'icon--check') : null,
      item.keys ? h('kbd', { class: 'keycap', 'aria-hidden': 'true' }, item.keys.label) : null)]));
    panel.addEventListener('keydown', (event) => {
      const choices = [...panel.querySelectorAll('.menu__item, .menu__keep')];
      const index = choices.indexOf(document.activeElement);
      const go = { ArrowDown: index + 1, ArrowUp: index < 0 ? choices.length - 1 : index - 1, Home: 0, End: choices.length - 1 }[event.key];
      if (event.key === 'Tab') {
        closeMenu();
        return;
      }
      if (go === undefined || !choices.length) return;
      event.preventDefault();
      const nextChoice = choices[(go + choices.length) % choices.length];
      nextChoice.focus();
    });
    return panel;
  }, { role: 'menu', label, pc: pc || inWindow, onClose: () => { trigger?.setAttribute('aria-expanded', 'false'); onClose?.(); } });
  const layer = (pc || inWindow) && onPc() ? pcLayer : host;
  const firstChoice = lastInputWasKeyboard ? panel.querySelector('.menu__item') : null;
  if (firstChoice) firstChoice.focus();
  if (at) {
    // Clic droit : sous le pointeur, sans sortir de l'écran
    const box = layer.getBoundingClientRect();
    const left = Math.min(at.x - box.left, box.width - panel.offsetWidth - 8);
    const top = Math.min(at.y - box.top, box.height - panel.offsetHeight - 8);
    panel.classList.add('menu--pc');
    panel.style.left = `${Math.max(8, left)}px`;
    panel.style.right = 'auto';
    panel.style.top = `${Math.max(8, top)}px`;
  } else if (anchor) {
    const box = layer.getBoundingClientRect();
    const spot = anchor.getBoundingClientRect();
    if (layer === pcLayer && !inWindow) {
      // Menu déroulant de l'ordinateur : au moins aussi large que le bouton (300 px au moins),
      // son bord gauche sous celui du bouton, sans sortir de l'écran
      panel.classList.add('menu--pc', 'menu--drop');
      // Fond laissé clair : un menu déroulant n'assombrit pas la fenêtre
      if (panel.previousElementSibling?.classList.contains('scrim')) panel.previousElementSibling.classList.add('scrim--clear');
      panel.style.minWidth = `${Math.max(300, Math.round(spot.width))}px`;
      panel.style.right = 'auto';
      panel.style.left = `${Math.max(8, Math.min(spot.left - box.left, box.width - panel.offsetWidth - 8))}px`;
    } else if (inWindow) {
      // Bouton ⋮ dans une fenêtre de l'ordinateur (lien d'une carte…) : le
      // menu sous le bouton, son bord droit sur celui du bouton, sans sortir
      // de l'écran (avant : collé au bord droit de l'écran, derrière la
      // fenêtre) ; le fond n'est pas assombri
      if (panel.previousElementSibling?.classList.contains('scrim')) panel.previousElementSibling.classList.add('scrim--clear');
      panel.style.right = 'auto';
      panel.style.left = `${Math.max(8, Math.min(spot.right - box.left - panel.offsetWidth, box.width - panel.offsetWidth - 8))}px`;
    } else if (onPc()) {
      // Bouton ⋮ dans l'écran de l'ordinateur (carte d'une liste, d'un
      // projet, colonne d'un projet…) : de même, le menu sous le bouton, son
      // bord droit sur celui du bouton (avant : collé au bord droit de
      // l'écran, loin du bouton). Le téléphone ne change pas.
      panel.style.right = 'auto';
      panel.style.left = `${Math.max(8, Math.min(spot.right - box.left - panel.offsetWidth, box.width - panel.offsetWidth - 8))}px`;
    }
    const below = spot.bottom - box.top + 4;
    const room = box.height - panel.offsetHeight - 8;
    panel.style.top = `${Math.max(8, Math.min(below, room))}px`;
  }
  return close;
}

// Message temporaire en bas de l'écran, avec une action facultative
// (« Annuler »). Un seul message à la fois. Il est lu par les lecteurs
// d'écran grâce à la zone d'annonce (js/announce.js) : un message qui
// apparaît avec son texte n'était pas toujours lu. Il ne disparaît pas
// tant que le focus est sur son bouton (VoiceOver, Contrôle de sélection,
// clavier) : sinon « Annuler » partait au moment de l'atteindre ; il part
// 2 secondes après que le focus l'a quitté.
let currentToast = null;
const TOAST_AFTER_FOCUS_MS = 2000;
export function toast(text, { action, onAction, duration, low = false } = {}) {
  currentToast?.remove();
  const el = h('div', { class: `toast${low ? ' toast--low' : ''}` },
    h('span', { class: 'toast__text' }, text),
    action ? h('button', {
      class: 'toast__action',
      type: 'button',
      onClick: () => {
        el.remove();
        onAction?.();
      },
    }, action) : null);
  // Le message passe au-dessus des fenêtres ouvertes (fiche, choix, menu) :
  // sinon il s'affichait dessous, invisible (« Choisissez au moins deux
  // personnes. », « Copié »…). Sur ordinateur, avec une fenêtre ouverte, il
  // va sur toute l'application (.app), hors de la partie rendue inerte
  // (sinon son bouton « Annuler » ne répondrait pas).
  const layer = onPc() && pcOpen ? pcLayer : host;
  layer.append(el);
  const above = [...layer.querySelectorAll(':scope > .scrim, :scope > [aria-modal]')]
    .map((node) => parseInt(getComputedStyle(node).zIndex, 10) || 0);
  if (above.length) el.style.zIndex = String(Math.max(...above) + 1);
  if (layer === pcLayer && layer.querySelector(':scope > .pc-drawer')) el.classList.add('toast--beside');
  currentToast = el;
  announce(text);
  let timer = null;
  const leaveAfter = (ms) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (el.contains(document.activeElement)) return; // repart quand le focus sort
      el.remove();
    }, ms);
  };
  el.addEventListener('focusout', (event) => {
    if (!el.contains(event.relatedTarget)) leaveAfter(TOAST_AFTER_FOCUS_MS);
  });
  leaveAfter(duration ?? (action ? (onPc() ? 8000 : 6000) : 4000));
}

// Redessine à chaque changement de données, mais jamais pendant qu'un doigt
// est posé sur l'écran (cartes de « Mes listes », éléments d'une liste) :
// rien ne change de place sous le doigt. Le dessin attendu est fait juste
// après (le temps que l'appui ouvre ce qui a été touché). Renvoie
// { request, stop }.
export function drawWhenIdle(container, draw) {
  let touching = false;
  let waiting = false;
  let timer = null;
  const start = () => { touching = true; };
  const end = () => {
    touching = false;
    if (!waiting) return;
    waiting = false;
    timer = setTimeout(draw, 250);
  };
  container.addEventListener('pointerdown', start);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  return {
    request: () => {
      if (touching) waiting = true;
      else draw();
    },
    stop: () => {
      clearTimeout(timer);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    },
  };
}

// --- Indicateur de synchronisation ---
// Trois états : à jour, synchronisation en cours, hors ligne (pas de réseau,
// ou serveur qui ne répond pas). Toujours une icône ET un texte (jamais la
// couleur seule).

const SYNC = {
  ok: { className: 'sync--ok', icon: 'cloud-ok', text: () => t('fenetres.sync.aJour') },
  busy: { className: 'sync--busy', icon: 'sync', text: () => t('fenetres.sync.enCours') },
  off: {
    className: 'sync--off',
    icon: 'cloud-off',
    text: () => (pendingCount ? t('fenetres.sync.horsLigne.enAttente', { count: pendingCount }) : t('fenetres.sync.horsLigne')),
  },
};
let syncState = 'ok';
// Modifications en attente d'envoi, données par la file d'attente hors
// ligne (« Hors ligne · 3 en attente »)
let pendingCount = 0;
export function setPendingCount(count) {
  pendingCount = count;
  setSyncState(syncState);
}
const syncPills = new Set();
const offlineBanners = new Set();

// Ordinateur : bandeau « Hors ligne » sous l'en-tête d'un écran (en plus de
// la pastille), visible tant que Listo n'atteint pas le serveur
export function offlineBanner() {
  const el = h('p', { class: 'note note--danger pc-banner', role: 'status' }, icon('cloud-off', 'icon--sm'),
    h('span', {}, t('fenetres.horsLigne.bandeau')));
  el.hidden = syncState !== 'off';
  offlineBanners.add(el);
  return el;
}

// État affiché (« ok », « busy », « off ») et abonnements à ses changements
// (mention « Enregistré » / « Hors ligne » d'une note, screens/note.js)
export const currentSyncState = () => syncState;
export const pendingTotal = () => pendingCount;
const syncWatchers = new Set();
export function onSyncChange(watcher) {
  syncWatchers.add(watcher);
  return () => syncWatchers.delete(watcher);
}

export function setSyncState(state) {
  syncState = state;
  for (const watcher of [...syncWatchers]) watcher(state);
  for (const banner of [...offlineBanners]) {
    if (!banner.isConnected && banner.dataset.shown) offlineBanners.delete(banner);
    else {
      banner.hidden = state !== 'off';
      if (banner.isConnected) banner.dataset.shown = '1';
    }
  }
  for (const pill of [...syncPills]) {
    if (!pill.isConnected) syncPills.delete(pill);
    else paintPill(pill);
  }
}

// Dessine la pastille : icône + texte (+ le nombre en attente, montré
// seulement quand la pastille est réduite). Rien n'est redessiné si l'état
// affiché n'a pas changé : la zone aria-live n'annonce qu'un vrai changement,
// une seule fois. Pastille-bouton : son nom dit l'état ET l'action
// (« À jour, synchroniser maintenant »).
function paintPill(pill) {
  const info = SYNC[syncState];
  const text = info.text();
  const painted = `${syncState}|${text}`;
  if (pill.dataset.painted !== painted) {
    pill.dataset.painted = painted;
    pill.className = `sync ${info.className}`;
    replace(pill, icon(info.icon, 'icon--sm'), h('span', { class: 'sync__text' }, text),
      syncState === 'off' && pendingCount ? h('span', { class: 'sync__count', 'aria-hidden': 'true' }, String(pendingCount)) : null);
    if (pill.tagName === 'BUTTON') pill.setAttribute('aria-label', t('fenetres.sync.bouton', { state: text }));
  }
  fitPill(pill);
}

// Pastille dans une barre du haut : si son texte ne tient pas dans la place
// laissée par le titre et les boutons, elle se réduit à l'icône (et au
// nombre en attente). Le texte reste lu par les lecteurs d'écran (masqué
// visuellement seulement) : jamais un mot coupé, jamais de retour à la
// ligne, jamais un bouton poussé hors de l'écran.
function fitPill(pill) {
  const slot = pill.parentElement;
  if (!pill.dataset.fit || !slot || !pill.isConnected) return;
  pill.classList.remove('sync--compact');
  slot.style.minWidth = '';
  if (pill.scrollWidth > slot.clientWidth + 0.5) {
    pill.classList.add('sync--compact');
    slot.style.minWidth = `${pill.offsetWidth}px`;
  }
}

// Pastille d'état. Si onRefresh est donné, c'est un vrai bouton (annoncé
// comme tel, « À jour, synchroniser maintenant ») : un appui relance une
// synchronisation. Sinon, un simple texte d'état (role="status"). Dans les
// deux cas, un changement d'état est annoncé (aria-live).
// inBar : pastille posée dans une barre du haut (entre le titre et les
// boutons) ; renvoie alors l'emplacement qui la contient, et la pastille se
// réduit à l'icône quand la place manque (voir fitPill).
export function syncPill(onRefresh, { inBar = false } = {}) {
  const pill = onRefresh
    ? h('button', { type: 'button', 'aria-live': 'polite', onClick: onRefresh })
    : h('p', { role: 'status', 'aria-live': 'polite' });
  syncPills.add(pill);
  if (!inBar) {
    paintPill(pill);
    return pill;
  }
  pill.dataset.fit = '1';
  const slot = h('div', { class: 'topbar__status' }, pill);
  // La place change avec la largeur de l'écran ou la taille du texte
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => fitPill(pill)).observe(slot);
  paintPill(pill);
  return slot;
}
