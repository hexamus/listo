// Barre de menu sur l'Accueil (« bandeau du bas » jusqu'au 3 décembre 2026 ;
// décision du propriétaire du 3 décembre 2026, docs/cadrage-barre-retour.md) :
// option de chaque compte, désactivée au départ, gardée dans
// users.home_options (sans migration). L'activer masque la tuile « Compte »
// d'office ; la désactiver la ramène, à sa place. Règles partagées
// (public/js/home-tiles.js), vérifiées par le serveur (server/home.js,
// opération « account.home ») et appliquées par la copie locale (file
// d'attente : hors ligne compris). Le rendu réel (barre posée sur
// l'Accueil, dernière tuile au-dessus de la barre) est vérifié dans
// Chromium (captures avant et après, design/barre-retour).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { startTestApp, setupAdmin, addUser, login } from './helpers.js';
import { homeFromRow } from '../server/home.js';
import {
  HOME_TILES, HOME_OPTIONS, defaultHome, normalizeHome, homeChangeProblem, applyHomeChange, homeToKeep,
  accountLocked, tabsOnHome, shownTiles, tabScreens, firstScreen,
} from '../public/js/home-tiles.js';
import { contentFits, markFit, bottomSlack } from '../public/js/scroll-lock.js';
import { emptyState, applyOp, loadSync, toSnapshot, fromSnapshot } from '../public/js/store.js';
import fr from '../public/js/i18n/fr.js';
import en from '../public/js/i18n/en.js';
import { translate } from '../public/js/i18n.js';

const uuid = () => crypto.randomUUID();
const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
// Code sans les commentaires de ligne
const code = (file) => read(file).split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
async function run(client, op) {
  const { id, ...result } = (await client.post('/api/ops', { ops: [{ id: uuid(), ...op }] })).body.results[0];
  return result;
}

// --- Règles (home-tiles.js) ---

test('option « Barre de menu sur l\'Accueil » : désactivée au départ, valeur abîmée = désactivée, gardée seulement si elle diffère', () => {
  assert.equal(defaultHome().tabbar, false);
  assert.ok(HOME_OPTIONS.includes('tabbar'));
  for (const value of ['oui', 1, null, {}, [true]]) assert.equal(normalizeHome({ tabbar: value }).tabbar, false, JSON.stringify(value));
  assert.equal(normalizeHome({ tabbar: true }).tabbar, true);
  // Gardée (home_layouts, migration 64) seulement quand elle est activée
  assert.equal(homeToKeep(defaultHome()), null);
  assert.deepEqual(homeToKeep({ tabbar: true }), { tabbar: true });
  assert.deepEqual(homeToKeep({ tabbar: true, notesTile: { count: 5 } }), { tabbar: true, phone: { notesTile: { count: 5 } } });
  // Le texte gardé reste loin de sa limite (16 000 caractères), même au pire
  const worst = homeToKeep({
    tabbar: true, widths: Object.fromEntries(HOME_TILES.map((name) => [name, name === 'lists' ? 'full' : 'half'])),
    agendaTile: { appointments: false, tasks: true, counts: false, below: 'next', next: 5 },
    listsTile: { mode: 'chosen', listIds: [uuid(), uuid(), uuid(), uuid()] }, notesTile: { count: 5 }, giftsTile: { count: 5 },
  });
  assert.ok(JSON.stringify(worst).length < 600, JSON.stringify(worst).length);
  // Relue depuis la base (server/home.js), texte abîmé compris
  assert.equal(homeFromRow({ home_enabled: 1, home_options: '{"tabbar":true}' }).tabbar, true);
  assert.equal(homeFromRow({ home_enabled: 1, home_options: '{"tabbar":"oui"}' }).tabbar, false);
  assert.equal(homeFromRow({ home_enabled: 1, home_options: '{abîmé' }).tabbar, false);
});

test('refus : valeur qui n\'est pas un booléen ; Compte masquée sans la barre (sur le résultat)', () => {
  for (const value of ['oui', 1, null, {}]) assert.equal(homeChangeProblem({ tabbar: value }), 'ops.accueilBarreInvalide', JSON.stringify(value));
  assert.equal(homeChangeProblem({ tabbar: true }), null);
  assert.equal(homeChangeProblem({ tabbar: false }), null);
  // Compte masquée : seulement avec la barre (demandée, ou déjà là)
  assert.equal(homeChangeProblem({ hidden: ['account'] }), 'ops.accueilCompteToujours');
  assert.equal(homeChangeProblem({ hidden: ['account'] }, defaultHome()), 'ops.accueilCompteToujours');
  assert.equal(homeChangeProblem({ hidden: ['account'] }, { tabbar: true }), null);
  assert.equal(homeChangeProblem({ hidden: ['account'], tabbar: true }, defaultHome()), null);
  assert.equal(homeChangeProblem({ hidden: ['account', 'notes'], tabbar: false }, { tabbar: true }), 'ops.accueilCompteToujours');
  for (const key of ['ops.accueilBarreInvalide', 'ops.accueilCompteToujours']) assert.ok(fr[key] && en[key], key);
  assert.equal(fr['ops.accueilCompteToujours'], 'La tuile Compte est toujours affichée sans la barre de menu sur l\'Accueil.');
});

test('tuile Compte : masquée d\'office avec la barre, remise par la personne, ramenée à sa place sans la barre', () => {
  // L'ordre de la personne : Compte en deuxième
  const start = normalizeHome({ order: ['notes', 'account', 'deadlines', 'lists', 'gifts', 'projects'], hidden: ['gifts'] });
  assert.equal(accountLocked(start), true);
  // Barre activée : Compte masquée d'office, le reste gardé
  const on = applyHomeChange(start, { tabbar: true });
  assert.equal(on.tabbar, true);
  assert.deepEqual(on.hidden, ['gifts', 'account']);
  assert.deepEqual(on.order, start.order);
  assert.equal(accountLocked(on), false);
  assert.deepEqual(shownTiles(on), ['notes', 'deadlines', 'lists']);
  // La personne la remet : elle reste, la barre aussi
  const shown = applyHomeChange(on, { hidden: ['gifts'] });
  assert.deepEqual(shown.hidden, ['gifts']);
  assert.equal(shown.tabbar, true);
  // … et la masque de nouveau elle-même
  assert.deepEqual(applyHomeChange(shown, { hidden: ['gifts', 'account'] }).hidden, ['gifts', 'account']);
  // Une barre déjà activée (re-demandée) ne remasque rien
  assert.deepEqual(applyHomeChange(shown, { tabbar: true }).hidden, ['gifts']);
  // Barre désactivée : Compte revient, à sa place (deuxième), verrouillée
  const off = applyHomeChange(on, { tabbar: false });
  assert.equal(off.tabbar, false);
  assert.deepEqual(off.hidden, ['gifts']);
  assert.deepEqual(shownTiles(off), ['notes', 'account', 'deadlines', 'lists']);
  assert.equal(accountLocked(off), true);
  // Barre et tuiles dans la même opération : les tuiles d'abord, puis l'effet de la barre
  assert.deepEqual(applyHomeChange(start, { tabbar: true, hidden: ['lists'] }).hidden, ['lists', 'account']);
  assert.deepEqual(applyHomeChange(on, { tabbar: false, hidden: ['lists', 'account'] }).hidden, ['lists']);
  // Une Compte masquée gardée sans la barre (valeur ancienne, abîmée) est écartée sans rien dire
  assert.deepEqual(normalizeHome({ hidden: ['account', 'notes'] }).hidden, ['notes']);
  // Accueil désactivé : la règle de Compte ne change pas (option gardée)
  const disabled = applyHomeChange(on, { enabled: false });
  assert.equal(disabled.tabbar, true);
  assert.deepEqual(disabled.hidden, ['gifts', 'account']);
});

test('tabsOnHome : la barre sur l\'Accueil seulement quand il est le premier écran ET choisi ; boutons inchangés', () => {
  assert.equal(tabsOnHome(defaultHome()), false);
  assert.equal(tabsOnHome({ tabbar: true }), true);
  // Accueil désactivé : jamais (option cachée, valeur gardée sans effet)
  assert.equal(tabsOnHome({ tabbar: true, enabled: false, start: 'notes' }), false);
  // Invité sans fonction utilisée : l'Accueil reste le premier écran ; la
  // barre n'a que « Accueil » et « Réglages »
  const nothing = { lists: false, notes: false, projects: false, deadlines: false };
  assert.equal(firstScreen({ tabbar: true }, nothing), 'home');
  assert.equal(tabsOnHome({ tabbar: true }, nothing), true);
  assert.deepEqual(tabScreens({ tabbar: true }, nothing), ['home', 'settings']);
  // Mêmes boutons que sur les autres écrans
  assert.deepEqual(tabScreens({ tabbar: true }), tabScreens(defaultHome()));
  assert.deepEqual(tabScreens({ tabbar: true }, { projects: true }), ['home', 'deadlines', 'lists', 'notes', 'projects', 'settings']);
});

// --- Défilement (scroll-lock.js) ---

test('défilement : sous la barre, la marge du bas n\'est jamais comptée comme du vide', () => {
  // Zone de l'Accueil sans la barre : la marge du bas (vide) est tolérée
  assert.equal(contentFits(760, 742, 24), true);
  // Sous la barre (colonne .shell__col--tabs) : aucune marge tolérée
  const zone = (underBar) => ({
    scrollHeight: 760, clientHeight: 742,
    classList: { on: null, toggle(name, value) { this.on = value; } },
    closest: (selector) => (underBar && selector === '.shell__col--tabs' ? {} : null),
  });
  assert.equal(bottomSlack(zone(true)), 0);
  const under = zone(true);
  assert.equal(markFit(under), false, 'la dernière tuile peut passer au-dessus de la barre');
  assert.equal(under.classList.on, false);
  // (un objet sans closest, comme avant : règle d'avant)
  assert.equal(bottomSlack({}), 0);
  // CSS : la place de la barre seule (sans celle de la loupe), plus forte que la règle des autres écrans
  const section = read('public/css/listo.css').slice(read('public/css/listo.css').indexOf('/* 16.62'));
  assert.match(section, /\.shell__col--tabs > \.screen > \.scroll\.home-scroll \{ padding-bottom: calc\(var\(--dock-bottom\) \+ 66px \+ var\(--space-2\)\); \}/);
  assert.match(section, /\.tiles > \.home-empty \{ grid-column: 1 \/ -1;/);
  assert.ok(read('design/listo.css').includes(section.trim()), 'même section dans design/listo.css');
  assert.match(code('public/js/scroll-lock.js'), /const fits = contentFits\(el\.scrollHeight, el\.clientHeight, bottomSlack\(el\)\);/);
});

// --- Écrans ---

test('écrans : barre posée sur l\'Accueil (sans loupe), redessinée quand le réglage change ; Réglages › Accueil ; Accueil sans tuile', () => {
  assert.match(code('public/js/tabbar.js'), /export const hasTabs = \(routeName\) => \(routeName === 'home' \? tabsOnHome\(app\.data\.home, shownFeatures\(\)\) : tabOf\(routeName\) !== null\);/);
  const app = code('public/js/app.js');
  // La barre posée par mount, sans loupe tant que l'écran n'en branche pas (l'Accueil n'en branche jamais)
  assert.match(app, /const bar = !pc && Boolean\(app\.user\) && withSide && hasTabs\(tabs\);/);
  assert.match(app, /if \(bar\) tabBar\(\)\.loupe\.set\(null\);/);
  assert.doesNotMatch(code('public/js/screens/home.js'), /loupe|tabBar/);
  // Changée sur un autre appareil : l'Accueil est reposé avec ou sans elle
  assert.match(app, /if \(remounting \|\| !app\.user \|\| app\.route\?\.name !== 'home' \|\| !mountedOnPhone \|\| mountedBar === hasTabs\('home'\)\) return;/);
  // Réglages › Accueil : l'interrupteur, sous « Afficher l'Accueil », seulement Accueil affiché
  const settings = code('public/js/screens/home-settings.js');
  assert.match(settings, /home\.enabled \? h\('div', \{ class: 'toggle-row' \},\s*h\('div', \{ class: 'grow' \},\s*h\('span', \{ class: 'row__title', id: 'accueil-tabbar-titre' \}, t\('reglages\.accueil\.barre'\)\),\s*h\('span', \{ class: 'row__sub', id: 'accueil-tabbar-aide' \}, t\('reglages\.accueil\.barre\.detail'\)\)\),\s*switchButton\('tabbar', home\.tabbar, \{ onToggle: \(\) => actions\.setHome\(\{ tabbar: !home\.tabbar \}\) \}\)\) : null/);
  assert.match(settings, /sub: \(home\) => \(accountLocked\(home\) \? t\('reglages\.accueil\.compte\.detail'\) : t\('reglages\.accueil\.compte\.facultative'\)\)/);
  assert.equal(fr['reglages.accueil.barre'], 'Barre de menu sur l\'Accueil');
  assert.equal(fr['reglages.accueil.barre.detail'], 'Les boutons Agenda, Listes, Notes… aussi sur l\'Accueil.');
  assert.equal(fr['reglages.accueil.compte.facultative'], 'Facultative : la barre de menu mène aux réglages');
  assert.equal(en['reglages.accueil.barre'], 'Menu bar on Home');
  assert.equal(en['reglages.accueil.compte.facultative'], 'Optional: the menu bar leads to the settings');
  // Accueil sans aucune tuile : une phrase et « Choisir les tuiles » (sans curseur)
  const home = code('public/js/screens/home.js');
  assert.match(home, /replace\(tiles, updateBanner\(\), hint \? welcomeCard\(hint\) : null, present\.length \|\| hint \? present\.map\(\(\[, el\]\) => el\) : noTiles\(\)\);/);
  assert.match(home, /h\('button', \{ class: 'btn btn--secondary', type: 'button', onClick: \(\) => navigate\('homeSettings'\) \}, t\('accueil\.choisirTuiles'\)\)/);
  assert.equal(translate('fr', 'accueil.aucuneTuile'), 'Aucune tuile affichée');
  assert.equal(translate('en', 'accueil.choisirTuiles'), 'Choose tiles');
});

// --- Serveur (opération « account.home ») ---

test('serveur : barre activée puis désactivée, Compte masquée d\'office et ramenée ; chacun ne modifie que son réglage', async (t) => {
  const app = await startTestApp(t);
  const admin = await setupAdmin(app);
  await addUser(app.db, { username: 'lea', password: 'MotDePasseLea!' });
  const lea = app.client();
  await login(lea, 'lea', 'MotDePasseLea!');
  // (tout est gardé dans home_layouts depuis la migration 64)
  const row = (id) => JSON.parse(app.db.prepare('SELECT home_layouts FROM users WHERE id = ?').pluck().get(id) ?? 'null');
  // Refusés : rien n'est écrit
  for (const [change, key] of [[{ tabbar: 'oui' }, 'ops.accueilBarreInvalide'], [{ tabbar: 1 }, 'ops.accueilBarreInvalide'], [{ hidden: ['account'] }, 'ops.accueilCompteToujours']]) {
    const result = await run(admin, { type: 'account.home', ...change });
    assert.equal(result.status, 400, JSON.stringify(change));
    assert.equal(result.code, key);
  }
  assert.equal(row(1), null);
  // Activée : gardée, Compte masquée d'office (sur les deux Accueils :
  // celui de l'ordinateur suit encore celui du téléphone)
  assert.deepEqual(await run(admin, { type: 'account.home', tabbar: true }), { status: 200 });
  assert.deepEqual(row(1), { tabbar: true, phone: { hidden: ['account'] } });
  const synced = (await admin.get('/api/sync')).body.home;
  assert.equal(synced.tabbar, true);
  assert.deepEqual(synced.hidden, ['account']);
  assert.equal((await admin.get('/api/me')).body.user.home.tabbar, true);
  // Remise, puis masquée de nouveau par la personne : permis avec la barre
  assert.deepEqual(await run(admin, { type: 'account.home', hidden: [] }), { status: 200 });
  assert.deepEqual(await run(admin, { type: 'account.home', hidden: ['account', 'notes'] }), { status: 200 });
  // Désactivée : Compte ramenée (ordre de départ, rien d'autre de masqué
  // que Notes sur le téléphone ; l'ordinateur, séparé depuis le deuxième
  // changement, gardé au départ)
  assert.deepEqual(await run(admin, { type: 'account.home', tabbar: false }), { status: 200 });
  assert.deepEqual(row(1), { phone: { hidden: ['notes'] }, pc: {} });
  // Rien chez un autre compte ; Léa ne voit que son réglage
  assert.equal(row(2), null);
  assert.deepEqual(await run(lea, { type: 'account.home', tabbar: true, userId: 1 }), { status: 200 });
  assert.deepEqual(row(2), { tabbar: true, phone: { hidden: ['account'] } });
  assert.deepEqual(row(1), { phone: { hidden: ['notes'] }, pc: {} });
  assert.equal((await lea.get('/api/sync')).body.home.tabbar, true);
  assert.equal((await admin.get('/api/sync')).body.home.tabbar, false);
  // Le compte vient de la session (user.id), jamais de l'opération
  assert.match((read('server/lists.js') + read('server/list-fields.js') + read('server/list-handlers.js')), /giftsTile: op\.giftsTile,\s*tabbar: op\.tabbar, projectsTiles: op\.projectsTiles,/);
  assert.doesNotMatch((read('server/lists.js') + read('server/list-fields.js') + read('server/list-handlers.js')), /userId: op\.userId/);
  assert.match(code('server/home.js'), /const all = homeFor\(userId\);\s*const problem = homeChangeProblem\(change, all\);/);
});

// --- Copie locale et file d'attente ---

test('copie locale : mêmes règles hors ligne, barre puis tuiles dans l\'ordre, même résultat que le serveur', async (t) => {
  const state = emptyState();
  const ctx = { user: { id: 1 } };
  // Refusé hors ligne comme par le serveur : rien ne change
  applyOp(state, { type: 'account.home', hidden: ['account'] }, ctx);
  applyOp(state, { type: 'account.home', tabbar: 'oui' }, ctx);
  assert.deepEqual(state.home, defaultHome());
  // File d'attente : la barre, puis Compte remise, puis Notes masquée
  const ops = [{ type: 'account.home', tabbar: true }, { type: 'account.home', hidden: [] }, { type: 'account.home', hidden: ['notes', 'account'] }];
  for (const op of ops) applyOp(state, op, ctx);
  assert.equal(state.home.tabbar, true);
  assert.deepEqual(state.home.hidden, ['notes', 'account']);
  // Gardée sur le téléphone et relue à l'identique
  assert.deepEqual(fromSnapshot(JSON.parse(JSON.stringify(toSnapshot(state, '2026-12-03T10:00:00.000Z')))).home, state.home);
  // Le serveur, avec la même file, arrive au même résultat
  const app = await startTestApp(t);
  const admin = await setupAdmin(app);
  for (const op of ops) assert.deepEqual(await run(admin, op), { status: 200 });
  const server = (await admin.get('/api/sync')).body.home;
  assert.deepEqual(server, state.home);
  // Synchronisation reçue : remplace la copie (autre appareil)
  const other = emptyState();
  loadSync(other, { serverTime: 't', listIds: [], lists: [], items: [], stores: [], aisles: [], history: [], home: server });
  assert.deepEqual(other.home, state.home);
  // Puis désactivée hors ligne : Compte revient, partout pareil
  applyOp(state, { type: 'account.home', tabbar: false }, ctx);
  assert.deepEqual(await run(admin, { type: 'account.home', tabbar: false }), { status: 200 });
  assert.deepEqual((await admin.get('/api/sync')).body.home, state.home);
  assert.deepEqual(state.home.hidden, ['notes']);
});

// --- Garde-fous ---

test('ni les assistants IA, ni le lien public, ni l\'administration ne voient l\'option ; aucun HTML', () => {
  for (const file of ['server/mcp-tools.js', 'server/mcp.js', 'server/routes/public.js', 'server/routes/admin-users.js', 'server/shares.js', 'server/note-shares.js', 'server/audit.js']) {
    assert.doesNotMatch(read(file), /tabbar|home_options/, file);
  }
  for (const file of ['public/js/screens/home.js', 'public/js/screens/home-settings.js', 'public/js/parents.js']) {
    assert.doesNotMatch(code(file), /innerHTML|insertAdjacentHTML|outerHTML|style: /, file);
  }
});
