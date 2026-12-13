// Petit routeur : chaque écran a une adresse du type « #/listes/abc ».
// Le bouton Retour du téléphone revient à l'adresse précédente, donc à
// l'écran précédent. La flèche « < » dessinée dans un écran, elle, mène à
// son écran parent (goParent, parents.js ; décision du 3 décembre 2026).
//
// Les fonctions de lecture d'adresse sont « pures » (elles ne touchent pas à
// la page) : elles sont testées automatiquement.

// Les écrans et leur adresse. « :id » est une partie variable.
export const ROUTES = [
  { name: 'login', path: '/connexion' },
  // Accueil : premier écran (tuiles Agenda, Listes, Notes, Compte ; home.js)
  { name: 'home', path: '/accueil' },
  // Listes (« Mes listes » jusqu'au 23 novembre 2026 ; même adresse)
  { name: 'lists', path: '/listes' },
  // Agenda (« Échéances » jusqu'au 1er décembre 2026, docs/cadrage-agenda.md) :
  // les tâches à faire de toutes mes listes, vues « Liste » ou « Calendrier »
  // (screens/deadlines.js). Le nom interne « deadlines » est gardé.
  { name: 'deadlines', path: '/agenda' },
  // Ancienne adresse (#/echeances : favoris, anciennes notifications) :
  // app.js la remplace par #/agenda
  { name: 'oldDeadlines', path: '/echeances' },
  // Un rendez-vous de l'Agenda (étape 2 ; liens des notifications) : app.js
  // ouvre l'Agenda, puis la fiche du rendez-vous
  { name: 'appointment', path: '/agenda/rendez-vous/:id' },
  { name: 'newList', path: '/listes/nouvelle' },
  // « À offrir » : liste automatique de mes réservations (gifts.js) ;
  // déclarée avant /listes/:id (jamais prise pour l'identifiant d'une liste)
  { name: 'gifts', path: '/listes/a-offrir' },
  { name: 'editList', path: '/listes/:id/modifier' },
  { name: 'list', path: '/listes/:id' },
  // Notes (étape 2, 23 novembre 2026) : l'écran Notes, la corbeille des
  // notes, une nouvelle note (pas encore enregistrée), une note
  { name: 'notes', path: '/notes' },
  // Anciennes adresses de la corbeille des notes (#/reglages/corbeille-notes
  // du 23 novembre 2026, #/notes/corbeille avant) : elles mènent à l'onglet
  // « Notes » de la Corbeille (app.js)
  { name: 'noteTrash', path: '/reglages/corbeille-notes' },
  { name: 'oldNoteTrash', path: '/notes/corbeille' },
  { name: 'newNote', path: '/notes/nouvelle' },
  { name: 'note', path: '/notes/:id' },
  // Projets (docs/cadrage-projets.md, 25 novembre 2026) : l'écran Projets,
  // un projet, une carte ouverte, les réglages d'un projet et ses cartes
  // supprimées (fonction « Projets » coupée : app.js mène au premier écran).
  // Réglages en deux onglets (25 novembre 2026, project-settings-tabs.js) :
  // #/projets/<id>/reglages ouvre « Projet » (l'adresse d'avant les
  // onglets) ; #/projets/<id>/reglages/etiquettes, « Étiquettes »
  { name: 'projects', path: '/projets' },
  { name: 'projectSettings', path: '/projets/:id/reglages' },
  { name: 'projectSettingsTab', path: '/projets/:id/reglages/:tab' },
  { name: 'projectTrash', path: '/projets/:id/corbeille' },
  { name: 'projectCard', path: '/projets/:id/cartes/:cardId' },
  { name: 'project', path: '/projets/:id' },
  { name: 'settings', path: '/reglages' },
  { name: 'account', path: '/reglages/compte' },
  // « Exporter mes données » (Mon compte › Mes données, 13 décembre 2026)
  { name: 'exportData', path: '/reglages/compte/export' },
  { name: 'about', path: '/reglages/a-propos' },
  // « Quoi de neuf » (10 décembre 2026) : le journal des mises à jour
  { name: 'changelog', path: '/reglages/a-propos/quoi-de-neuf' },
  { name: 'password', path: '/reglages/mot-de-passe' },
  { name: 'twoFactor', path: '/reglages/double-authentification' },
  // Corbeille (24 novembre 2026) : une seule page, onglets « Listes »,
  // « Notes » et « Projets » (trash-page.js, trash-tabs.js) ; sans onglet
  // dans l'adresse, l'onglet de départ ; sinon l'onglet choisi (listes,
  // notes ou projets)
  // Archives (11 décembre 2026) : les listes archivées (archives.js)
  { name: 'archives', path: '/reglages/archives' },
  { name: 'trash', path: '/reglages/corbeille' },
  { name: 'trashTab', path: '/reglages/corbeille/:tab' },
  // Réglages › Notifications (Nouveautés, cet appareil, catégories)
  { name: 'notifications', path: '/reglages/notifications' },
  // Réglages › Accueil (23 novembre 2026) : tuiles affichées et leur
  // ordre, Accueil coupé et premier écran (home-settings.js)
  { name: 'homeSettings', path: '/reglages/accueil' },
  // Réglages › Fonctions (24 novembre 2026) : les fonctions que la
  // personne utilise, les notes par exemple (screens/features.js)
  { name: 'features', path: '/reglages/fonctions' },
  // Page Notifications (étape 4, 23 novembre 2026) : ce que Listo m'a
  // signalé ; la cloche de l'Accueil et la tuile Compte y mènent
  { name: 'inbox', path: '/notifications' },
  { name: 'help', path: '/aide' },
  { name: 'helpSection', path: '/aide/:section' },
  { name: 'admin', path: '/administration/:tab' },
  // Page d'un compte (Administration › Comptes, docs/cadrage-comptes.md) :
  // un écran sur le téléphone, à droite de la liste sur ordinateur
  { name: 'adminAccount', path: '/administration/comptes/:id' },
  // Écran « Autoriser un assistant IA » (autorisation OAuth, voir claude-consent.js)
  { name: 'authorize', path: '/autoriser/:id' },
  // Assistants IA (Mon compte), seulement si l'accès est activé
  { name: 'claudeConnections', path: '/reglages/assistants' },
  // Modifier une connexion (niveau et listes, 4 décembre 2026)
  { name: 'claudeConnection', path: '/reglages/assistants/:id' },
  // Ancienne adresse de l'écran « Assistants IA » (« Connexions Claude »
  // jusqu'au 21 novembre 2026) : favoris et anciens liens y mènent encore
  // (app.js remplace l'adresse par la nouvelle)
  { name: 'oldClaudeConnections', path: '/reglages/claude' },
];

// Écran affiché quand l'adresse est vide ou inconnue : l'Accueil (décision
// du 23 novembre 2026 ; c'était « Mes listes » avant). Quand la personne a
// coupé l'Accueil (Réglages › Accueil), app.js mène de là au premier écran
// qu'elle a choisi (firstScreen, home-tiles.js).
export const DEFAULT_ROUTE = { name: 'home', params: {} };

// Retrouve l'écran correspondant à une adresse (« #/listes/abc »).
// Renvoie { name, params } ; une adresse inconnue donne l'écran par défaut.
export function matchRoute(hash) {
  const path = String(hash ?? '').replace(/^#/, '').split('?')[0] || '/';
  const parts = path.split('/').filter(Boolean);
  for (const route of ROUTES) {
    const pattern = route.path.split('/').filter(Boolean);
    if (pattern.length !== parts.length) continue;
    const params = {};
    const ok = pattern.every((segment, i) => {
      if (segment.startsWith(':')) {
        try {
          params[segment.slice(1)] = decodeURIComponent(parts[i]);
        } catch {
          return false; // adresse mal encodée : ignorée
        }
        return true;
      }
      return segment === parts[i];
    });
    if (ok) return { name: route.name, params };
  }
  return { ...DEFAULT_ROUTE };
}

// Fabrique l'adresse d'un écran : pathFor('list', { id: 'abc' }) → « #/listes/abc »
export function pathFor(name, params = {}) {
  const route = ROUTES.find((r) => r.name === name);
  if (!route) throw new Error(`Écran inconnu : ${name}`); // technique : erreur interne, jamais affichée
  const path = route.path.replace(/:(\w+)/g, (_, key) => encodeURIComponent(params[key] ?? ''));
  return `#${path}`;
}

import { parentStep, backLabelKey } from './parents.js';

// --- Partie qui agit sur le navigateur ---
//
// Chaque écran ajoute une entrée dans l'historique du navigateur (avec sa
// « profondeur » : 0 pour le premier écran ouvert, 1 pour le suivant…, et
// « from », l'adresse de l'entrée précédente : goParent sait ainsi si
// l'écran d'avant est déjà le parent).
// Une fenêtre superposée (feuille du bas, menu, confirmation) ajoute elle
// aussi une entrée : le bouton Retour du téléphone la ferme, au lieu de
// quitter l'écran.

let renderRoute = () => {};
const overlays = [];   // fenêtres superposées ouvertes, de la plus ancienne à la plus récente
let ignoredPops = 0;   // retours provoqués par nous-mêmes, à ne pas traiter
let pendingBack = null;   // retour en cours (le navigateur le traite un instant plus tard)
let backDone = null;

const depth = () => history.state?.depth ?? 0;

// Exécute fn quand le dernier « retour » lancé par nous est terminé. Sans
// cette attente, un retour tardif pourrait annuler l'écran ou la fenêtre
// qu'on vient d'ouvrir.
function whenHistoryReady(fn) {
  if (pendingBack) pendingBack.then(fn);
  else fn();
}

// Va vers un écran. replace = true : remplace l'écran actuel dans l'historique
// (le bouton Retour ne reviendra pas dessus).
// Une fenêtre ouverte est fermée d'office (inutile de la fermer avant).
export function navigate(name, params = {}, { replace = false } = {}) {
  const hash = pathFor(name, params);
  const hadOverlay = overlays.length > 0;
  closeAllOverlays();
  whenHistoryReady(() => {
    if (hadOverlay) {
      // L'écran suivant prend la place de l'entrée de la fenêtre fermée
      // (l'entrée précédente est alors l'écran sous la fenêtre)
      history.replaceState({ depth: depth() + (replace ? 0 : 1), from: location.hash }, '', hash);
    } else if (replace) {
      // (l'entrée précédente ne change pas)
      history.replaceState({ depth: depth(), from: history.state?.from }, '', hash);
    } else {
      history.pushState({ depth: depth() + 1, from: location.hash }, '', hash);
    }
    renderRoute(matchRoute(location.hash));
  });
}

// Change l'adresse de l'écran affiché sans le redessiner ni ajouter
// d'entrée à l'historique (onglets de la Corbeille et des réglages d'un
// projet) : le retour et l'actualisation retrouvent l'onglet choisi, et le
// bouton Retour ne fait pas le tour des onglets
export function replaceAddress(name, params = {}) {
  history.replaceState(history.state, '', pathFor(name, params));
}

// Revient à l'écran précédent de Listo s'il y en a un, sinon va à « fallback »
// (bouton « Accueil » de la barre de menu, fenêtres qui se ferment : la
// flèche « < » des écrans passe par goParent)
export function goBack(fallback = 'lists', params = {}) {
  if (depth() > 0) history.back();
  else navigate(fallback, params, { replace: true });
}

// --- Flèche « < » : l'écran parent (décision du propriétaire du 3 décembre
// 2026, docs/cadrage-barre-retour.md) ---
// La règle qui donne le parent de l'écran affiché, avec les réglages de la
// personne (app.js, setParentRule : parents.js, parentTarget) ; { name,
// params }, ou null.
let parentRule = () => null;
export function setParentRule(rule) {
  parentRule = rule;
}
// Le parent de l'écran affiché (où mène la flèche), et son nom lu
export const parentNow = () => parentRule();
export const backLabelNow = () => backLabelKey(parentRule());

// Va à l'écran parent (toutes les flèches « < » des écrans) :
// - l'entrée d'historique précédente est déjà ce parent : simple retour en
//   arrière (rien ne change par rapport à avant, pas de doublon) ;
// - sinon, le parent remplace l'écran quitté (le Retour du système ne
//   revient jamais sur lui) ;
// - parent pas ouvert à la personne (fonction désactivée, invité sans
//   Listes, Accueil désactivé…) : le premier écran (la règle le donne).
// Feuilles et fenêtres superposées : rien ne change (elles ont leur propre
// fermeture).
export function goParent() {
  const parent = parentRule();
  if (!parent) {
    goBack();
    return;
  }
  goBackTo(parent.name, parent.params);
}

// Revient à l'écran « name » : simple retour en arrière quand l'entrée
// d'historique précédente est déjà cet écran, sinon il remplace l'écran
// quitté (jamais d'écran ajouté, le Retour du système ne boucle pas).
// Sert à goParent et au bouton « Accueil » de la barre de menu (tabbar.js) :
// l'écran d'avant n'est pas toujours l'Accueil (page Notifications ouverte
// depuis l'Accueil, puis une liste, puis « < » vers Listes : le retour en
// arrière ramenait à la page Notifications ; 3 décembre 2026).
export function goBackTo(name, params = {}) {
  whenHistoryReady(() => {
    if (!overlays.length && parentStep(history.state, pathFor(name, params)) === 'back') history.back();
    else navigate(name, params, { replace: true });
  });
}

// Enregistre une fenêtre superposée. close() est appelé pour la fermer quand
// on appuie sur Retour. Renvoie la fonction à appeler pour la fermer soi-même.
// push = false : aucune entrée ajoutée (fenêtre qui a déjà sa propre
// adresse, comme « Nouvelle liste » sur ordinateur) ; elle est quand même
// fermée d'office au changement d'écran.
// back : appelé d'abord par Retour ; s'il renvoie vrai, la fenêtre a géré le
// retour elle-même (sous-page d'une fiche refermée) et reste ouverte.
export function openOverlay(close, { push = true, back = null } = {}) {
  const entry = { close, back, pushed: false, hash: location.hash };
  overlays.push(entry);
  if (push) whenHistoryReady(() => {
    if (!overlays.includes(entry)) return; // déjà refermée entre-temps
    history.pushState({ depth: depth(), overlay: true, from: history.state?.from }, '', location.hash);
    entry.pushed = true;
  });
  return () => {
    const index = overlays.indexOf(entry);
    if (index === -1) return;
    overlays.splice(index, 1);
    entry.close();
    if (!entry.pushed) return;
    // Retire l'entrée ajoutée à l'ouverture
    ignoredPops++;
    if (!pendingBack) pendingBack = new Promise((resolve) => { backDone = resolve; });
    history.back();
  };
}

// Ferme toutes les fenêtres sans toucher à l'historique (changement d'écran)
function closeAllOverlays() {
  while (overlays.length) overlays.pop().close();
}

// Ferme toutes les fenêtres de l'écran actuel en restant sur cet écran
// (droit sur la liste changé pendant qu'une fiche est ouverte) : les entrées
// qu'elles avaient ajoutées à l'historique sont retirées en un seul retour.
export function closeOverlays() {
  const pushed = overlays.filter((entry) => entry.pushed).length;
  closeAllOverlays();
  if (!pushed) return;
  ignoredPops++;
  if (!pendingBack) pendingBack = new Promise((resolve) => { backDone = resolve; });
  history.go(-pushed);
}

// Démarre le routeur : onRoute(route) est appelé à chaque changement d'écran
export function startRouter(onRoute) {
  renderRoute = onRoute;
  if (!history.state) history.replaceState({ depth: 0 }, '', location.hash || pathFor('home'));
  window.addEventListener('popstate', () => {
    if (ignoredPops > 0) {
      ignoredPops--;
      if (ignoredPops === 0 && pendingBack) {
        pendingBack = null;
        backDone();
      }
      return;
    }
    // Retour avec une fenêtre ouverte, sur le même écran : on ferme
    // seulement la fenêtre
    const top = overlays.at(-1);
    if (top && top.hash === location.hash) {
      // La fenêtre gère ce retour (sous-page refermée) : son entrée revient
      if (top.pushed && top.back?.()) {
        history.pushState({ depth: depth(), overlay: true, from: history.state?.from }, '', location.hash);
        return;
      }
      overlays.pop();
      top.close();
      return;
    }
    // Autre adresse (lien, adresse tapée…) : fenêtres fermées, nouvel écran
    closeAllOverlays();
    renderRoute(matchRoute(location.hash));
  });
  renderRoute(matchRoute(location.hash));
}
