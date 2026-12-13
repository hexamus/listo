// Flèche « < » d'un écran : elle mène à son écran parent, partout, de la
// même façon (décision du propriétaire du 3 décembre 2026,
// docs/cadrage-barre-retour.md, tableau 3.3) ; le Retour du système et
// celui du navigateur reviennent toujours dans l'historique. Une table
// (public/js/parents.js, parentOf), une fonction (router.js, goParent),
// essayée ici sur un historique simulé. Le rendu réel est vérifié dans
// Chromium (captures avant et après : noms lus des flèches).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PARENT_ROUTES, parentOf, parentTarget, backLabelKey, parentStep } from '../public/js/parents.js';
import { ROUTES, matchRoute, pathFor, navigate, goParent, goBackTo, setParentRule, backLabelNow } from '../public/js/router.js';
import { firstScreen } from '../public/js/home-tiles.js';
import { screenAllowed } from '../public/js/features.js';
import fr from '../public/js/i18n/fr.js';
import en from '../public/js/i18n/en.js';

const ROOT = new URL('..', import.meta.url).pathname;
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
// Code sans les commentaires de ligne
const code = (file) => read(file).split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
const route = (name, params = {}) => ({ name, params });

// Le tableau 3.3 du cadrage : écran → parent
const TABLE = [
  [route('list', { id: 'l1' }), route('lists')],
  [route('gifts'), route('lists')],
  [route('note', { id: 'n1' }), route('notes')],
  [route('newNote'), route('notes')],
  [route('project', { id: 'p1' }), route('projects')],
  [route('projectCard', { id: 'p1', cardId: 'c1' }), route('project', { id: 'p1' })],
  [route('projectSettings', { id: 'p1' }), route('project', { id: 'p1' })],
  [route('projectSettingsTab', { id: 'p1', tab: 'etiquettes' }), route('project', { id: 'p1' })],
  [route('projectTrash', { id: 'p1' }), route('project', { id: 'p1' })],
  [route('account'), route('settings')],
  [route('about'), route('settings')],
  [route('changelog'), route('about')],
  [route('password'), route('account')],
  [route('twoFactor'), route('account')],
  [route('claudeConnections'), route('account')],
  [route('claudeConnection', { id: '3' }), route('claudeConnections')],
  [route('exportData'), route('account')],
  [route('archives'), route('settings')],
  [route('trash'), route('settings')],
  [route('trashTab', { tab: 'notes' }), route('settings')],
  [route('notifications'), route('settings')],
  [route('homeSettings'), route('settings')],
  [route('features'), route('settings')],
  [route('help'), route('settings')],
  [route('helpSection', { section: 'echeances' }), route('settings')],
  [route('admin', { tab: 'journal' }), route('settings')],
  [route('adminAccount', { id: '3' }), route('admin', { tab: 'comptes' })],
];

test('parentOf : le parent de chaque écran du tableau ; les écrans du bas et ceux sans flèche n\'en ont pas', () => {
  for (const [screen, parent] of TABLE) assert.deepEqual(parentOf(screen), parent, screen.name);
  assert.deepEqual([...PARENT_ROUTES].sort(), [...TABLE.map(([screen]) => screen.name), 'inbox'].sort());
  // Page Notifications : le premier écran (l'Accueil, ou celui choisi)
  assert.deepEqual(parentOf(route('inbox')), route('home'));
  assert.deepEqual(parentOf(route('inbox'), { opening: 'lists' }), route('lists'));
  // Écrans du bas, et écrans sans flèche (redirections, feuilles)
  for (const name of ['home', 'deadlines', 'lists', 'notes', 'projects', 'settings', 'authorize', 'login', 'newList', 'editList', 'appointment', 'oldDeadlines']) {
    assert.equal(parentOf(route(name)), null, name);
  }
  // Chaque parent est un écran du routeur, et son adresse se fabrique
  for (const [screen] of TABLE) {
    const parent = parentOf(screen);
    assert.ok(ROUTES.some((r) => r.name === parent.name), parent.name);
    assert.deepEqual(matchRoute(pathFor(parent.name, parent.params)), parent);
  }
});

test('parentTarget : parent pas ouvert à la personne → premier écran ; projet plus visible → Projets', () => {
  const card = route('projectCard', { id: 'p1', cardId: 'c1' });
  assert.deepEqual(parentTarget(card), route('project', { id: 'p1' }));
  // Projet supprimé ou quitté pendant qu'une carte est ouverte : Projets
  assert.deepEqual(parentTarget(card, { visible: (r) => r.name !== 'project' }), route('projects'));
  // Projets désactivés : le premier écran
  const allowedWith = (features) => (name) => screenAllowed(name, features);
  assert.deepEqual(parentTarget(card, { opening: 'home', allowed: allowedWith({ projects: false }) }), route('home'));
  // Notes désactivées : le premier écran (Accueil désactivé : l'écran choisi)
  const features = { notes: false };
  const opening = firstScreen({ enabled: false, start: 'notes' }, features);
  assert.equal(opening, 'lists');
  assert.deepEqual(parentTarget(route('note', { id: 'n1' }), { opening, allowed: allowedWith(features) }), route('lists'));
  // Invité sans Listes : « À offrir », une liste → le premier écran
  const guest = { lists: false, projects: true };
  const guestOpening = firstScreen(null, guest);
  for (const screen of [route('gifts'), route('list', { id: 'l1' })]) {
    assert.deepEqual(parentTarget(screen, { opening: guestOpening, allowed: allowedWith(guest) }), route(guestOpening), screen.name);
  }
  // Accueil désactivé : la page Notifications mène à l'écran choisi
  assert.deepEqual(parentTarget(route('inbox'), { opening: firstScreen({ enabled: false, start: 'deadlines' }) }), route('deadlines'));
  // Administration pour un autre que l'Admin (jamais montrée) : le premier écran
  assert.deepEqual(parentTarget(route('adminAccount', { id: '3' }), { allowed: (name) => name !== 'admin' }), route('home'));
  // Un écran sans parent : le premier écran
  assert.deepEqual(parentTarget(route('lists'), { opening: 'notes' }), route('notes'));
  // La règle de l'application : premier écran, fonctions utilisées, rôle, projet visible
  assert.match(code('public/js/app.js'), /setParentRule\(\(\) => parentTarget\(app\.route, \{\s*opening: openingScreen\(\),\s*allowed: \(name\) => screenAllowed\(name, shownFeatures\(\)\) && \(name !== 'admin' \|\| app\.user\?\.role === 'admin'\),/);
});

// --- goParent, sur un historique simulé ---

// Historique du navigateur en mémoire : entrées { state, hash }, position
function fakeBrowser(firstHash) {
  const location = { hash: firstHash };
  const entries = [{ state: { depth: 0 }, hash: firstHash }];
  let at = 0;
  const history = {
    get state() { return entries[at].state; },
    get length() { return entries.length; },
    pushState(state, _, hash) { entries.splice(at + 1); entries.push({ state, hash }); at++; location.hash = hash; },
    replaceState(state, _, hash) { entries[at] = { state, hash }; location.hash = hash; },
    back() { if (at > 0) at--; location.hash = entries[at].hash; },
  };
  globalThis.location = location;
  globalThis.history = history;
  return { location, history, entries: () => entries.map((e) => e.hash), at: () => at };
}
// Règle de l'application, simplifiée : la table, avec l'écran affiché
function useRule(browser, options = {}) {
  setParentRule(() => parentTarget(matchRoute(browser.location.hash), options));
}

test('goParent : simple retour quand l\'écran d\'avant est le parent (Projets → un projet → « < »)', () => {
  const browser = fakeBrowser('#/accueil');
  useRule(browser);
  navigate('projects');
  navigate('project', { id: 'p1' });
  assert.equal(browser.history.state.from, '#/projets');
  assert.equal(parentStep(browser.history.state, '#/projets'), 'back');
  goParent();
  assert.equal(browser.location.hash, '#/projets');
  // Rien n'est ajouté à l'historique (l'entrée du projet reste devant, comme un retour)
  assert.deepEqual(browser.entries(), ['#/accueil', '#/projets', '#/projets/p1']);
  assert.equal(browser.at(), 1);
});

test('goParent : le parent remplace l\'écran quitté (Accueil → un projet → « < » → Projets ; Retour → Accueil, jamais de boucle)', () => {
  const browser = fakeBrowser('#/accueil');
  useRule(browser);
  navigate('project', { id: 'p1' });
  assert.equal(parentStep(browser.history.state, '#/projets'), 'replace');
  goParent();
  assert.equal(browser.location.hash, '#/projets');
  assert.deepEqual(browser.entries(), ['#/accueil', '#/projets']);
  // Profondeur inchangée ; l'entrée garde l'écran d'avant (l'Accueil)
  assert.equal(browser.history.state.depth, 1);
  assert.equal(browser.history.state.from, '#/accueil');
  // Le Retour du système revient à l'Accueil, pas au projet
  browser.history.back();
  assert.equal(browser.location.hash, '#/accueil');
  // Une carte ouverte depuis l'Agenda : son projet, puis Projets (parent strict)
  const agenda = fakeBrowser('#/agenda');
  useRule(agenda);
  navigate('projectCard', { id: 'p1', cardId: 'c1' });
  goParent();
  assert.equal(agenda.location.hash, '#/projets/p1');
  goParent();
  assert.equal(agenda.location.hash, '#/projets');
  assert.deepEqual(agenda.entries(), ['#/agenda', '#/projets']);
});

test('goParent : ouvert directement (lien, notification) → le parent remplace ; parent pas permis → le premier écran', () => {
  // Lien direct vers une note (première entrée de Listo)
  const direct = fakeBrowser('#/notes/n1');
  useRule(direct);
  goParent();
  assert.equal(direct.location.hash, '#/notes');
  assert.deepEqual(direct.entries(), ['#/notes']);
  // Fonction désactivée : le premier écran
  const off = fakeBrowser('#/accueil');
  useRule(off, { opening: 'home', allowed: (name) => screenAllowed(name, { notes: false }) });
  navigate('note', { id: 'n1' });
  goParent();
  assert.equal(off.location.hash, '#/accueil');
  // (l'écran d'avant était déjà ce premier écran : simple retour en arrière)
  assert.equal(off.at(), 0);
  const offDirect = fakeBrowser('#/notes/n1');
  useRule(offDirect, { opening: 'lists', allowed: (name) => screenAllowed(name, { notes: false }) });
  goParent();
  assert.deepEqual(offDirect.entries(), ['#/listes']);
  // Accueil désactivé, page Notifications : l'écran choisi
  const inbox = fakeBrowser('#/listes');
  useRule(inbox, { opening: 'lists' });
  navigate('inbox');
  goParent();
  assert.equal(inbox.location.hash, '#/listes');
  assert.equal(inbox.at(), 0, 'retour en arrière : l\'écran d\'avant était déjà le parent');
  // Les onglets (replaceAddress) et les remplacements gardent l'écran d'avant
  const tabs = fakeBrowser('#/reglages');
  useRule(tabs);
  navigate('trash');
  navigate('trashTab', { tab: 'notes' }, { replace: true });
  assert.equal(tabs.history.state.from, '#/reglages');
  goParent();
  assert.equal(tabs.location.hash, '#/reglages');
  assert.equal(tabs.at(), 0);
});

test('noms lus : chaque flèche dit où elle mène (« Retour aux réglages », « Retour à Mon compte »…), jamais « Retour » seul', () => {
  const names = {
    home: ['Retour à l\'Accueil', 'Back to Home'],
    deadlines: ['Retour à l\'Agenda', 'Back to the Agenda'],
    lists: ['Retour aux listes', 'Back to lists'],
    notes: ['Retour aux notes', 'Back to notes'],
    projects: ['Retour aux projets', 'Back to projects'],
    project: ['Retour au projet', 'Back to the project'],
    settings: ['Retour aux réglages', 'Back to settings'],
    account: ['Retour à Mon compte', 'Back to My account'],
    admin: ['Retour aux comptes', 'Back to accounts'],
  };
  for (const [name, [french, english]] of Object.entries(names)) {
    const key = backLabelKey(route(name));
    assert.equal(fr[key], french, name);
    assert.equal(en[key], english, name);
  }
  // Chaque parent possible a son nom lu
  for (const [screen] of TABLE) assert.ok(fr[backLabelKey(parentOf(screen))] !== 'Retour', screen.name);
  // Le nom de l'écran affiché vient de la même règle
  const browser = fakeBrowser('#/reglages/mot-de-passe');
  useRule(browser);
  assert.equal(backLabelNow(), 'navigation.retour.compte');
  // Plus de « Retour » seul sur une flèche d'écran : les anciens textes sont partis
  for (const key of ['reglages.retour', 'offrir.retour', 'aide.retour', 'administration.retour', 'administration.compte.retour', 'projets.reglages.retour', 'reglages.secours.retour']) {
    assert.ok(!(key in fr) && !(key in en), key);
  }
  // Codes de secours (étape de la double authentification) : « Retour à Mon compte »
  assert.match(code('public/js/screens/settings.js'), /iconButton\('chev-l', t\('navigation\.retour\.compte'\), finish\)/);
});

test('garde-fou : toutes les flèches « < » des écrans passent par goParent et lisent leur nom dans backLabelNow', () => {
  const dir = path.join(ROOT, 'public/js/screens');
  // Flèches qui ne sont pas une navigation entre écrans : étape du code à la
  // connexion et étape « Relier votre compte » (8 décembre 2026), sous-page
  // d'une fiche (dans une feuille), mois du Calendrier,
  // « Déplacer à gauche » d'une colonne (menu), codes de secours (fin d'étape) ;
  // item-sheet.js (fiche d'un article, sortie de list.js le 13 décembre
  // 2026) : deux, la sous-page de la fiche et, dedans, « Rappel
  // personnalisé » (retour à « Échéance », 4 décembre 2026)
  const ALLOWED_ARROWS = {
    'login.js': 2, 'item-sheet.js': 2, 'deadlines.js': 1, 'settings.js': 1,
  };
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const text = code(`public/js/screens/${file}`);
    // goBack : seulement les fenêtres qui se ferment (formulaire de liste en
    // feuille, carte en fenêtre sur ordinateur)
    const backs = (text.match(/goBack\(/g) ?? []).length;
    if (file === 'list-form.js') assert.ok(backs > 0, file);
    else if (file === 'project-card.js') {
      assert.equal(backs, 1, file);
      assert.match(text, /if \(location\.hash === hash\) goBack\('project', \{ id: projectId \}\);/);
    } else assert.equal(backs, 0, `${file} : goBack`);
    // Chaque flèche « < » : nom lu calculé (backLabelNow), sauf celles permises
    const arrows = [...text.matchAll(/icon(?:Button)?\('chev-l'[^)]*\)?[^\n]*/g)].map((m) => m[0]);
    const named = arrows.filter((line) => line.includes('backLabelNow()'));
    assert.equal(arrows.length - named.length, ALLOWED_ARROWS[file] ?? 0, `${file} : ${arrows.join(' | ')}`);
  }
  // La barre de titre des réglages lit le même nom
  assert.match(code('public/js/screens/settings.js'), /onBack \? iconButton\('chev-l', t\(backLabelNow\(\)\), onBack\) : null,/);
  // Le bouton « Accueil » de la barre de menu : un retour en arrière, comme avant
  assert.match(code('public/js/tabbar.js'), /if \(name === 'home'\) \{\s*goBackTo\('home'\);\s*return;\s*\}/);
  // Les fenêtres superposées recopient l'écran d'avant (Retour d'une feuille inchangé)
  const router = code('public/js/router.js');
  assert.equal((router.match(/history\.pushState\(\{ depth: depth\(\), overlay: true, from: history\.state\?\.from \}, '', location\.hash\);/g) ?? []).length, 2);
  assert.match(router, /export function goParent\(\) \{/);
});

// 3 décembre 2026, après l'essai : Accueil → page Notifications → une liste
// → « < » (Listes remplace la liste) → bouton « Accueil » de la barre de
// menu. Avant : simple retour en arrière, qui ramenait à la page
// Notifications. Maintenant : goBackTo('home'), l'Accueil remplace Listes.
test('bouton « Accueil » de la barre : jamais la page Notifications (Accueil → Notifications → liste → « < » → Accueil)', () => {
  const browser = fakeBrowser('#/accueil');
  useRule(browser);
  navigate('inbox');
  navigate('list', { id: 'l1' });
  goParent();
  assert.equal(browser.location.hash, '#/listes');
  assert.equal(browser.history.state.from, '#/notifications');
  goBackTo('home');
  assert.equal(browser.location.hash, '#/accueil');
  assert.deepEqual(browser.entries(), ['#/accueil', '#/notifications', '#/accueil']);
  // Cas habituel inchangé : Accueil → Listes → « Accueil » = simple retour
  const usual = fakeBrowser('#/accueil');
  useRule(usual);
  navigate('lists');
  goBackTo('home');
  assert.equal(usual.location.hash, '#/accueil');
  assert.deepEqual(usual.entries(), ['#/accueil', '#/listes']);
  assert.equal(usual.at(), 0);
  // La barre passe par goBackTo pour l'Accueil
  assert.match(fs.readFileSync(new URL('../public/js/tabbar.js', import.meta.url), 'utf8'), /if \(name === 'home'\) \{\s*goBackTo\('home'\);/);
});

// 3 décembre 2026 : « Listes » dans la barre de menu ouvre toujours « Toutes »
test('bouton « Listes » de la barre : toujours « Toutes »', () => {
  const tabbar = fs.readFileSync(new URL('../public/js/tabbar.js', import.meta.url), 'utf8');
  assert.match(tabbar, /if \(name === 'lists'\) saveTypeFilter\('all'\);\s*navigate\(name, \{\}, \{ replace: current !== 'home' \}\);/);
});
