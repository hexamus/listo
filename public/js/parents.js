// Flèche « < » d'un écran : elle mène à son écran PARENT, partout, de la
// même façon (décision du propriétaire du 3 décembre 2026,
// docs/cadrage-barre-retour.md, tableau 3.3) : une liste → Listes, une note
// → Notes, un projet → Projets, une carte → son projet, Mon compte →
// Réglages, Mot de passe → Mon compte… Le Retour du système (Android) et
// celui du navigateur, eux, reviennent toujours dans l'historique.
//
// Fonctions « pures » (aucune page touchée), testées automatiquement
// (test/parents.test.js). Le routeur s'en sert (router.js, goParent) avec
// les règles de la personne (app.js : fonctions utilisées, premier écran,
// projets visibles).

// Écran parent de chaque écran qui dessine une flèche « < » (nom du
// routeur). 'opening' : le premier écran de Listo (l'Accueil, ou l'écran
// choisi quand il est désactivé ; page Notifications). Les écrans du bas
// (Accueil, Agenda, Listes, Notes, Projets, Réglages) n'ont pas de flèche.
const PARENTS = {
  list: 'lists',
  gifts: 'lists',
  note: 'notes',
  newNote: 'notes',
  project: 'projects',
  projectCard: 'project',
  projectSettings: 'project',
  projectSettingsTab: 'project',
  projectTrash: 'project',
  account: 'settings',
  about: 'settings',
  changelog: 'about',
  password: 'account',
  twoFactor: 'account',
  claudeConnections: 'account',
  exportData: 'account',
  claudeConnection: 'claudeConnections',
  archives: 'settings',
  trash: 'settings',
  trashTab: 'settings',
  notifications: 'settings',
  homeSettings: 'settings',
  features: 'settings',
  help: 'settings',
  helpSection: 'settings',
  admin: 'settings',
  adminAccount: 'admin',
  inbox: 'opening',
};

// Les écrans qui ont un parent (ceux qui dessinent une flèche « < »)
export const PARENT_ROUTES = Object.keys(PARENTS);

// Écran parent d'un écran : { name, params }, ou null s'il n'en a pas.
// route : { name, params } (router.js) ; opening : le premier écran.
export function parentOf(route, { opening = 'home' } = {}) {
  const parent = PARENTS[route?.name];
  if (!parent) return null;
  if (parent === 'opening') return { name: opening, params: {} };
  // (une carte, les réglages et les cartes supprimées d'un projet : ce projet)
  if (parent === 'project') return { name: 'project', params: { id: route.params?.id ?? '' } };
  // (la page d'un compte : Administration, onglet « Comptes »)
  if (parent === 'admin') return { name: 'admin', params: { tab: 'comptes' } };
  return { name: parent, params: {} };
}

// Où mène vraiment la flèche : le parent, s'il est ouvert à la personne
// (allowed(name) : fonction utilisée, rôle) ; s'il n'est plus visible
// (visible(route) faux : projet supprimé ou quitté pendant qu'une de ses
// cartes est ouverte), le parent du parent ; sinon le premier écran
// (opening : fonction désactivée, invité sans Listes, Accueil désactivé…).
export function parentTarget(route, { opening = 'home', allowed = () => true, visible = () => true } = {}) {
  let parent = parentOf(route, { opening });
  // (deux étages au plus : carte → projet → Projets)
  for (let step = 0; parent && step < 3 && allowed(parent.name) && !visible(parent); step++) parent = parentOf(parent, { opening });
  if (!parent || !allowed(parent.name) || !visible(parent)) return { name: opening, params: {} };
  return parent;
}

// Nom lu de la flèche, d'après l'écran où elle mène (« Retour aux
// réglages », « Retour à Mon compte »… ; jamais « Retour » seul) : le nom
// du texte (public/js/i18n/<langue>/navigation.js)
const BACK_LABELS = {
  home: 'navigation.retour.accueil',
  deadlines: 'navigation.retour.agenda',
  lists: 'navigation.retour.listes',
  notes: 'navigation.retour.notes',
  projects: 'navigation.retour.projets',
  project: 'navigation.retour.projet',
  settings: 'navigation.retour.reglages',
  account: 'navigation.retour.compte',
  claudeConnections: 'navigation.retour.assistants',
  admin: 'navigation.retour.comptes',
  about: 'navigation.retour.aPropos',
};
export const backLabelKey = (target) => BACK_LABELS[target?.name] ?? BACK_LABELS.home;

// Faut-il revenir en arrière (history.back) ou remplacer l'écran ? state :
// l'état de l'entrée d'historique affichée (router.js : depth, from =
// l'adresse de l'entrée précédente) ; parentHash : l'adresse du parent.
// 'back' quand l'entrée précédente est exactement le parent (cas le plus
// courant : Projets → un projet → « < » ; pas de doublon dans
// l'historique) ; sinon 'replace' : le parent remplace l'écran quitté (le
// Retour du système ne revient jamais sur lui, et ne boucle pas).
export function parentStep(state, parentHash) {
  return (state?.depth ?? 0) > 0 && typeof state?.from === 'string' && state.from === parentHash ? 'back' : 'replace';
}
