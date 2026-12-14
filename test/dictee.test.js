// « Dictée vocale » (décision du propriétaire du 1er décembre 2026,
// maquettes validées ; migration 53). Option de chaque compte, désactivée au
// départ, dans Réglages › Fonctions (groupe « Saisie ») ; un choix de la
// personne seulement (aucune case de l'Admin), proposé avec les Listes ou
// les Notes ; montrée seulement si le navigateur sait reconnaître la voix.
// Un micro dans la barre d'ajout des listes (rien n'est ajouté avant « + »
// ou Entrée) et pour une note rapide (écran Notes, tuile de l'Accueil, menu
// de gauche de l'ordinateur) ; jamais dans une note ou une description de
// carte ouverte. La voix ne passe jamais par Listo (Web Speech API du
// navigateur) : seul le texte ajouté ou enregistré arrive, par les
// opérations habituelles. Règles : public/js/features.js, public/js/
// dictation.js ; écrans : public/js/screens/dictation.js ; serveur :
// server/features.js (seul lecteur de la colonne), en-tête Permissions-
// Policy (server/app.js, test/headers.test.js). Le rendu réel, avec une
// fausse reconnaissance vocale, est vérifié dans Chromium (captures).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { startTestApp, setupAdmin, addUser, login, databaseAt, tempDir } from './helpers.js';
import { openDatabase, schemaVersion, MIGRATIONS } from '../server/db.js';
import { featuresFromRow } from '../server/features.js';
import {
  FEATURES, PERSONAL_FEATURES, INPUT_FEATURES, SCREEN_FEATURES, FEATURE_ROUTES, defaultFeatures, featureAllowed, featuresChangeProblem,
  offeredFeatures, offeredInputFeatures, usedFeatures, dictationOn, screenFeatures, featureOf,
} from '../public/js/features.js';
import { PERMISSIONS, normalizeAllowed } from '../public/js/access.js';
import {
  recognitionOf, dictationSupported, recognitionLang, errorKey, joinDictated, transcriptOf, micState, createDictation, STOP_FALLBACK_MS,
} from '../public/js/dictation.js';
import { emptyState, applyOp, loadSync, toSnapshot, fromSnapshot } from '../public/js/store.js';
import { HOME_TILES, tabScreens } from '../public/js/home-tiles.js';
import fr from '../public/js/i18n/fr.js';
import en from '../public/js/i18n/en.js';
import { GUIDE } from '../public/js/help-content.js';
import { GUIDE as GUIDE_EN } from '../public/js/help-content-en.js';

const uuid = () => crypto.randomUUID();
const ROOT = new URL('..', import.meta.url).pathname;
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
// Code sans les commentaires de ligne
const code = (file) => read(file).split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
const pass = (name) => `MotDePasse-${name}`;

// --- Règles partagées (public/js/features.js) ---

test('règle : « Dictée vocale » désactivée au départ, groupe « Saisie », sans case de l\'Admin, proposée avec les Listes ou les Notes', () => {
  assert.deepEqual(FEATURES, ['deadlines', 'lists', 'notes', 'projects', 'dictation']);
  assert.equal(defaultFeatures().dictation, false);
  assert.ok(PERSONAL_FEATURES.includes('dictation'));
  assert.ok(!PERMISSIONS.includes('dictation'), 'aucune case « Dictée vocale » pour l\'Admin');
  assert.deepEqual(INPUT_FEATURES, ['dictation']);
  assert.ok(!SCREEN_FEATURES.includes('dictation'));
  // Aucun écran à elle : ni bandeau, ni tuile, ni adresse
  assert.deepEqual(FEATURE_ROUTES.dictation, []);
  assert.equal(featureOf('dictation'), null);
  assert.ok(!HOME_TILES.includes('dictation'));
  const shown = screenFeatures({ features: { ...defaultFeatures(), dictation: true } }, 'user');
  assert.deepEqual(tabScreens({}, shown), tabScreens({}, screenFeatures({ features: defaultFeatures() }, 'user')), 'le bandeau du bas ne change pas');
  // Jamais dans le premier groupe ni sous « Fonctions » dans Réglages
  for (const role of ['admin', 'user', 'guest']) {
    for (const lists of [true, false]) {
      for (const notes of [true, false]) {
        const allowed = normalizeAllowed({ lists, notes, projects: true }, role);
        assert.ok(!offeredFeatures(allowed, role).includes('dictation'), `${role} ${lists} ${notes}`);
        const expected = allowed.lists || allowed.notes;
        assert.deepEqual(offeredInputFeatures(allowed), expected ? ['dictation'] : [], `${role} ${lists} ${notes}`);
        assert.equal(featureAllowed('dictation', allowed), expected);
        assert.equal(featuresChangeProblem({ dictation: true }, allowed, role), expected ? null : 'ops.fonctionNonAutorisee');
      }
    }
  }
  // Un Admin et un Utilisateur ont toujours les Listes : toujours proposée
  for (const role of ['admin', 'user']) assert.deepEqual(offeredInputFeatures(normalizeAllowed({ notes: false, projects: false }, role)), ['dictation']);
  // Un invité « projets seulement » : rien à dicter
  assert.deepEqual(offeredInputFeatures(normalizeAllowed({ projects: true }, 'guest')), []);
  // Utilisée = son interrupteur, quand elle peut servir
  for (const on of [true, false]) {
    assert.equal(usedFeatures({ dictation: on }, normalizeAllowed({}, 'user'), 'user').dictation, on);
    assert.equal(usedFeatures({ dictation: on }, normalizeAllowed({ notes: true }, 'guest'), 'guest').dictation, on);
    assert.equal(usedFeatures({ dictation: on }, normalizeAllowed({ projects: true }, 'guest'), 'guest').dictation, false);
  }
  assert.equal(featuresChangeProblem({ dictation: 'oui' }), 'ops.fonctionsInvalides');
  assert.equal(dictationOn(null), false);
  assert.equal(dictationOn({ dictation: true }), true);
});

// --- Base et serveur ---

test('migration 53 : colonne dictation_enabled, 0 pour tous (désactivée au départ), 0 ou 1 seulement ; rien d\'autre ne change', (t) => {
  const db = openDatabase(':memory:');
  assert.equal(MIGRATIONS.length, 67);
  assert.equal(schemaVersion(db), 67);
  const id = db.prepare("INSERT INTO users (username, display_name, password_hash, role) VALUES ('lea', 'Léa', 'x', 'user')").run().lastInsertRowid;
  assert.equal(db.prepare('SELECT dictation_enabled FROM users WHERE id = ?').pluck().get(id), 0);
  for (const bad of [2, -1, null]) assert.throws(() => db.prepare('UPDATE users SET dictation_enabled = ? WHERE id = ?').run(bad, id), /CHECK|NOT NULL/);
  db.prepare('UPDATE users SET dictation_enabled = 1 WHERE id = ?').run(id);
  assert.equal(featuresFromRow(db.prepare('SELECT * FROM users WHERE id = ?').get(id)).dictation, true);
  db.close();
  // Base en version 52 : tous les comptes l'ont désactivée, rien d'autre ne change
  const file = path.join(tempDir(t), 'listo.db');
  const old = databaseAt(file, 52);
  old.prepare("INSERT INTO users (username, display_name, password_hash, role, guest) VALUES ('a', 'A', 'x', 'admin', 0), ('b', 'B', 'y', 'user', 0), ('c', 'C', 'z', 'user', 1)").run();
  const before = old.prepare('SELECT * FROM users ORDER BY id').all();
  old.close();
  const migrated = openDatabase(file);
  t.after(() => migrated.close());
  assert.equal(schemaVersion(migrated), 67);
  const after = migrated.prepare('SELECT * FROM users ORDER BY id').all();
  assert.deepEqual(after.map(({ dictation_enabled, agenda_allowed, home_options, changelog_seen, changelog_dismissed, home_layouts, ...rest }) => rest), before);
  assert.deepEqual(after.map((row) => row.dictation_enabled), [0, 0, 0]);
  // Seul server/features.js lit ou écrit la colonne
  const serverFiles = fs.readdirSync(path.join(ROOT, 'server'), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => `server/${f}`);
  for (const f of serverFiles.filter((name) => !['server/features.js', 'server/db.js'].includes(name))) {
    assert.doesNotMatch(read(f), /dictation_enabled/, f);
  }
  assert.match(read('server/features.js'), /dictation: 'dictation_enabled'/);
});

// Gabriel (Admin), Léa (Utilisatrice)
async function family(t) {
  const app = await startTestApp(t);
  const gabriel = await setupAdmin(app);
  const leaId = await addUser(app.db, { username: 'lea', password: pass('lea'), displayName: 'Léa' });
  const lea = app.client();
  await login(lea, 'lea', pass('lea'));
  const run = async (client, op) => {
    const res = await client.post('/api/ops', { ops: [{ id: uuid(), ...op }] });
    const { id, ...result } = res.body.results?.[0] ?? { status: res.status };
    return result;
  };
  return { app, gabriel, lea, leaId, run };
}

test('opération en ligne : chacun son seul réglage ; /api/me et la synchronisation le donnent ; l\'Admin ne le voit pas ; invité selon la règle', async (t) => {
  const f = await family(t);
  assert.equal((await f.lea.get('/api/me')).body.user.features.dictation, false, 'désactivée au départ');
  assert.equal((await f.app.client().post('/api/ops', { ops: [{ id: uuid(), type: 'account.features', dictation: true }] })).status, 401);
  assert.deepEqual(await f.run(f.lea, { type: 'account.features', dictation: true }), { status: 200 });
  assert.equal((await f.lea.get('/api/me')).body.user.features.dictation, true);
  assert.equal((await f.lea.get('/api/sync')).body.features.dictation, true);
  assert.equal((await f.gabriel.get('/api/sync')).body.features.dictation, false, 'Gabriel : rien ne change');
  assert.deepEqual(f.app.db.prepare('SELECT dictation_enabled FROM users ORDER BY id').pluck().all(), [0, 1]);
  // Jamais le réglage d'un autre (le compte vient de la session) ; booléens seulement
  assert.equal((await f.run(f.lea, { type: 'account.features', dictation: false, userId: 1 })).status, 400);
  assert.equal((await f.run(f.lea, { type: 'account.features', dictation: 'non' })).status, 400);
  // L'Admin : la page du compte ne montre pas ce choix personnel
  const page = await f.gabriel.get('/api/admin/users');
  assert.equal(page.status, 200, page.text);
  const described = page.body.users.find((user) => user.id === f.leaId);
  assert.equal(described.used.dictation, undefined);
  assert.deepEqual(Object.keys(described.used).sort(), ['lists', 'notes', 'projects']);
  // Ni les assistants IA ni le lien public n'en savent rien
  for (const file of ['server/mcp-tools.js', 'server/mcp.js', 'server/mcp-notes.js', 'server/mcp-projects.js', 'server/routes/public.js', 'server/shares.js', 'server/note-shares.js', 'server/notify.js', 'server/inbox.js']) {
    assert.doesNotMatch(read(file), /dictation|dictee/i, file);
  }
  // Désactivée de nouveau : rien n'est effacé (il n'y a rien à effacer : aucune voix gardée)
  assert.deepEqual(await f.run(f.lea, { type: 'account.features', dictation: false }), { status: 200 });
  assert.equal((await f.lea.get('/api/sync')).body.features.dictation, false);
  // Invité : avec les Listes ou les Notes, sinon refusé (403)
  for (const [name, allowed, status] of [['max', { projects: true }, 403], ['ines', { notes: true }, 200], ['noe', { lists: true }, 200]]) {
    const res = await f.gabriel.post('/api/admin/users', { username: `${name}.login`, displayName: name, role: 'guest', password: pass(name), allowed });
    assert.equal(res.status, 201, res.text);
    f.app.db.prepare('UPDATE users SET must_change_password = 0 WHERE id = ?').run(res.body.user.id);
    assert.equal(f.app.db.prepare('SELECT dictation_enabled FROM users WHERE id = ?').pluck().get(res.body.user.id), 0, name);
    const client = f.app.client();
    await login(client, `${name}.login`, pass(name));
    assert.equal((await f.run(client, { type: 'account.features', dictation: true })).status, status, name);
  }
});

test('opération hors ligne : copie locale (mêmes règles), file d\'attente rejouée sans doublon, copie gardée sur le téléphone', async (t) => {
  // Copie locale : effet tout de suite, hors ligne compris
  const state = emptyState();
  assert.equal(state.features.dictation, false);
  loadSync(state, { serverTime: 't', listIds: [], lists: [], items: [], stores: [], aisles: [], history: [], features: defaultFeatures(), allowed: normalizeAllowed({}, 'user') });
  const op = { id: uuid(), type: 'account.features', dictation: true };
  applyOp(state, op, { user: { id: 2 } });
  assert.equal(state.features.dictation, true);
  applyOp(state, { id: uuid(), type: 'account.features', dictation: 'oui' }, { user: { id: 2 } });
  assert.equal(state.features.dictation, true, 'refusée par les mêmes règles : rien ne change');
  const back = fromSnapshot(JSON.parse(JSON.stringify(toSnapshot(state, '2026-12-01T10:00:00.000Z'))));
  assert.equal(back.features.dictation, true);
  // Invité « projets seulement » : refusée aussi sur le téléphone
  const guest = emptyState();
  loadSync(guest, { serverTime: 't', listIds: [], lists: [], items: [], stores: [], aisles: [], history: [], features: { ...defaultFeatures(), lists: false, notes: false, projects: true }, allowed: normalizeAllowed({ projects: true }, 'guest') });
  applyOp(guest, { id: uuid(), type: 'account.features', dictation: true }, { user: { id: 3 } });
  assert.equal(guest.features.dictation, false);
  // La même opération arrive plus tard au serveur (rejouée deux fois :
  // une seule écriture, même réponse)
  const f = await family(t);
  for (let i = 0; i < 2; i++) {
    const res = await f.lea.post('/api/ops', { ops: [op] });
    assert.equal(res.body.results[0].status, 200);
  }
  assert.equal((await f.lea.get('/api/sync')).body.features.dictation, true);
  assert.match(read('public/js/actions.js'), /export const setFeatures = \(change\) => perform\(\{ type: 'account\.features', \.\.\.change \}\);/);
});

// --- La machine à états (public/js/dictation.js), fausse reconnaissance vocale ---

// Fausse reconnaissance vocale : garde ses réglages et ses appels ; le test
// envoie les résultats et la fin
function fakeRecognition() {
  const made = [];
  class Fake {
    constructor() {
      this.calls = [];
      made.push(this);
    }
    start() { this.calls.push('start'); }
    stop() { this.calls.push('stop'); }
    abort() { this.calls.push('abort'); }
    say(text, isFinal = false) {
      this.onresult?.({ results: [Object.assign([{ transcript: text }], { isFinal })] });
    }
  }
  return { Fake, made };
}
// Fausses minuteries (le délai de secours après « arrêter »)
function fakeTimers() {
  const pending = new Map();
  let next = 1;
  return {
    set: (fn, ms) => { pending.set(next, { fn, ms }); return next++; },
    clear: (id) => pending.delete(id),
    run() { for (const [id, { fn }] of [...pending]) { pending.delete(id); fn(); } },
    get size() { return pending.size; },
  };
}

test('dictée : réglages de la reconnaissance, texte provisoire puis final, rien d\'autre que le texte', () => {
  const { Fake, made } = fakeRecognition();
  const changes = [];
  const errors = [];
  const d = createDictation({ Recognition: Fake, onChange: (c) => changes.push(c), onError: (k) => errors.push(k), timers: fakeTimers() });
  assert.equal(d.state, 'idle');
  assert.equal(d.start({ lang: 'fr-FR', base: '' }), true);
  const rec = made[0];
  assert.deepEqual([rec.lang, rec.interimResults, rec.continuous, rec.maxAlternatives], ['fr-FR', true, false, 1], 'une phrase, texte provisoire affiché');
  assert.deepEqual(rec.calls, ['start']);
  assert.equal(d.listening, true);
  assert.equal(d.start({ lang: 'fr-FR' }), false, 'une seule écoute à la fois');
  rec.say('deux litres');
  rec.say('deux litres de lait');
  assert.deepEqual(changes.slice(-1)[0], { state: 'listening', text: 'deux litres de lait', done: false });
  // Arrêt : le navigateur donne le texte final, puis la fin
  d.stop();
  assert.deepEqual(rec.calls, ['start', 'stop']);
  rec.say('deux litres de lait', true);
  rec.onend();
  assert.deepEqual(changes.at(-1), { state: 'idle', text: 'deux litres de lait', done: true });
  assert.equal(d.state, 'idle');
  // Évènements d'une dictée finie : ignorés
  const count = changes.length;
  rec.say('autre chose');
  rec.onend();
  assert.equal(changes.length, count);
  assert.deepEqual(errors, []);
  // Le texte déjà dans le champ est gardé devant (reprise d'une note dictée)
  d.start({ lang: 'fr-FR', base: 'Penser à acheter' });
  made[1].say('des ampoules', true);
  made[1].onend();
  assert.equal(changes.at(-1).text, 'Penser à acheter des ampoules');
  // La machine n'appelle rien d'autre que la reconnaissance (aucun envoi,
  // aucun enregistrement) : pas de fetch, de MediaRecorder ni de stockage
  const source = code('public/js/dictation.js');
  assert.doesNotMatch(source, /fetch\(|XMLHttpRequest|sendBeacon|MediaRecorder|getUserMedia|localStorage|indexedDB|WebSocket/);
});

test('dictée : erreurs en messages courts, jamais de nouvel essai tout seul ; arrêt de secours ; « + » et départ de l\'écran', () => {
  const { Fake, made } = fakeRecognition();
  const changes = [];
  const errors = [];
  const timers = fakeTimers();
  const d = createDictation({ Recognition: Fake, onChange: (c) => changes.push(c), onError: (k) => errors.push(k), timers });
  for (const [code, key] of [['not-allowed', 'dictee.erreur.micro'], ['no-speech', 'dictee.erreur.silence'], ['network', 'dictee.erreur.reseau'], ['aborted', null]]) {
    const before = made.length;
    d.start({ lang: 'fr-FR', base: 'lait' });
    const rec = made.at(-1);
    rec.say('pain');
    rec.onerror({ error: code });
    rec.onend();
    assert.equal(made.length, before + 1, `${code} : une seule reconnaissance (aucun nouvel essai)`);
    assert.deepEqual(rec.calls, ['start'], code);
    if (key) assert.equal(errors.at(-1), key, code);
    // Le texte provisoire n'est pas gardé après une erreur : le champ revient à son texte d'avant
    assert.deepEqual(changes.at(-1), { state: 'idle', text: 'lait', done: true }, code);
  }
  assert.deepEqual(errors, ['dictee.erreur.micro', 'dictee.erreur.silence', 'dictee.erreur.reseau'], '« aborted » (arrêt voulu) : rien');
  for (const [code, key] of [['service-not-allowed', 'dictee.erreur.micro'], ['audio-capture', 'dictee.erreur.micro'], ['language-not-supported', 'dictee.erreur.langue'], ['inconnu', 'dictee.erreur.autre']]) assert.equal(errorKey(code), key);
  // Sans reconnaissance : un message, rien ne démarre
  const none = createDictation({ Recognition: null, onError: (k) => errors.push(k) });
  assert.equal(none.start({ lang: 'fr-FR' }), false);
  assert.equal(errors.at(-1), 'dictee.erreur.indisponible');
  // Le navigateur refuse de démarrer : un message, état remis au repos
  class Broken extends Fake { start() { throw new Error('déjà pris'); } }
  const broken = createDictation({ Recognition: Broken, onError: (k) => errors.push(k) });
  assert.equal(broken.start({ lang: 'fr-FR' }), false);
  assert.equal(broken.state, 'idle');
  assert.equal(errors.at(-1), 'dictee.erreur.autre');
  // Arrêt demandé mais le navigateur ne finit jamais : fin de secours, texte affiché gardé
  d.start({ lang: 'fr-FR', base: '' });
  made.at(-1).say('yaourts');
  d.stop();
  assert.equal(timers.size, 1);
  assert.equal(STOP_FALLBACK_MS, 3000);
  timers.run();
  assert.deepEqual(changes.at(-1), { state: 'idle', text: 'yaourts', done: true });
  // « + » pendant l'écoute : fin tout de suite, le texte affiché est gardé ;
  // la fin envoyée ensuite par le navigateur ne change plus rien
  d.start({ lang: 'fr-FR', base: '' });
  const rec = made.at(-1);
  rec.say('appeler le plombier');
  assert.equal(d.commit(), 'appeler le plombier');
  assert.deepEqual(rec.calls, ['start', 'abort']);
  const count = changes.length;
  rec.say('autre', true);
  rec.onend();
  assert.equal(changes.length, count);
  assert.equal(d.commit(), null, 'rien à finir');
  // Écran quitté, « Annuler » : abandon sans rien garder ni prévenir
  d.start({ lang: 'fr-FR', base: '' });
  const last = made.at(-1);
  const seen = changes.length;
  d.cancel();
  assert.deepEqual(last.calls, ['start', 'abort']);
  last.say('perdu', true);
  last.onend();
  assert.equal(changes.length, seen, 'rien après l\'abandon');
  assert.equal(d.state, 'idle');
  // toggle : écoute, puis arrêt
  d.toggle({ lang: 'fr-FR', base: '' });
  assert.equal(d.listening, true);
  d.toggle();
  assert.deepEqual(made.at(-1).calls, ['start', 'stop']);
});

test('dictée : minuteries du navigateur appelées comme il faut (sinon « Illegal invocation ») ; le micro rouge et la fermeture de « Note dictée » arrêtent l\'écoute', async () => {
  // Comme un navigateur : setTimeout et clearTimeout refusent d'être
  // appelés comme méthode d'un autre objet (c'est ce qui bloquait l'arrêt,
  // trouvé sur iPhone le 1er décembre 2026)
  const realSet = globalThis.setTimeout;
  const realClear = globalThis.clearTimeout;
  function strictSet(fn, ms) {
    if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
    return realSet(fn, ms);
  }
  function strictClear(id) {
    if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
    return realClear(id);
  }
  globalThis.setTimeout = strictSet;
  globalThis.clearTimeout = strictClear;
  try {
    const { Fake, made } = fakeRecognition();
    const changes = [];
    // Minuteries par défaut (celles du navigateur)
    const d = createDictation({ Recognition: Fake, onChange: (c) => changes.push(c) });
    // Micro rouge : arrêt demandé, puis fin donnée par le navigateur
    d.start({ lang: 'fr-FR', base: '' });
    made[0].say('du pain', true);
    assert.doesNotThrow(() => d.toggle(), 'le micro rouge ne plante pas');
    assert.deepEqual(made[0].calls, ['start', 'stop']);
    made[0].onend();
    assert.equal(d.listening, false);
    assert.deepEqual(changes.at(-1), { state: 'idle', text: 'du pain', done: true });
    // Navigateur qui ignore stop() : le délai de secours coupe l'écoute et garde le texte
    d.start({ lang: 'fr-FR', base: '' });
    made[1].say('des œufs');
    d.stop();
    await new Promise((resolve) => realSet(resolve, STOP_FALLBACK_MS + 50));
    assert.equal(d.listening, false, 'arrêt de secours');
    assert.deepEqual(made[1].calls, ['start', 'stop', 'abort']);
    assert.deepEqual(changes.at(-1), { state: 'idle', text: 'des œufs', done: true });
    // Fermeture de « Note dictée » (cancel) : l'écoute s'arrête aussitôt
    d.start({ lang: 'fr-FR', base: '' });
    assert.doesNotThrow(() => d.cancel(), 'fermer la feuille ne plante pas');
    assert.equal(d.listening, false);
    assert.deepEqual(made[2].calls, ['start', 'abort']);
  } finally {
    globalThis.setTimeout = realSet;
    globalThis.clearTimeout = realClear;
  }
  // Micro dans le cadre du champ d'une liste (un <label>) : l'appui ne doit
  // jamais passer au champ (Safari sur iPhone : curseur, clavier, articles
  // récents, écoute arrêtée)
  const screen = fs.readFileSync(path.join(ROOT, 'public/js/screens/dictation.js'), 'utf8');
  assert.match(screen, /onClick: \(event\) => \{[\s\S]{0,400}event\.preventDefault\(\);\s*event\.stopPropagation\(\);/);
  // La feuille « Note dictée » arrête l'écoute à sa fermeture
  assert.match(fs.readFileSync(path.join(ROOT, 'public/js/screens/dictation.js'), 'utf8'), /onClose: \(\) => dictation\.cancel\(\),/);
});

test('dictée : prise en charge du navigateur, langue du compte, état du micro hors ligne, texte', () => {
  // Prise en charge : SpeechRecognition, ou webkitSpeechRecognition (Safari, Chrome)
  class A {}
  class B {}
  assert.equal(recognitionOf({ SpeechRecognition: A, webkitSpeechRecognition: B }), A);
  assert.equal(recognitionOf({ webkitSpeechRecognition: B }), B);
  assert.equal(recognitionOf({}), null);
  assert.equal(dictationSupported({}), false);
  assert.equal(dictationSupported({ webkitSpeechRecognition: B }), true);
  // Langue : celle du compte, ou sa variante du navigateur
  assert.equal(recognitionLang('fr', []), 'fr-FR');
  assert.equal(recognitionLang('en', []), 'en-US');
  assert.equal(recognitionLang('fr', ['en-GB', 'fr-CA']), 'fr-CA');
  assert.equal(recognitionLang('en', ['fr-FR', 'en-GB']), 'en-GB');
  assert.equal(recognitionLang('en', ['fr-FR', 'fr']), 'en-US', 'aucune variante anglaise : en-US');
  assert.equal(recognitionLang('fr', ['fr']), 'fr-FR', 'langue sans région : la variante de Listo');
  assert.equal(recognitionLang('fr', ['fr_be']), 'fr-BE');
  assert.equal(recognitionLang('fr', ['<script>', null, 'fr-FR-x-y']), 'fr-FR', 'valeurs étranges ignorées');
  // Micro : écoute, hors ligne (grisé), repos
  assert.equal(micState({ listening: true, online: true }), 'listening');
  assert.equal(micState({ listening: false, online: false }), 'offline');
  assert.equal(micState({ listening: false, online: true }), 'idle');
  assert.equal(micState(), 'idle');
  // Texte : espaces en trop retirés ; ce qui était déjà là, puis ce qui est dit
  assert.equal(joinDictated('', '  deux  litres '), 'deux litres');
  assert.equal(joinDictated('lait,', 'pain'), 'lait, pain');
  assert.equal(joinDictated('lait', ''), 'lait');
  assert.deepEqual(transcriptOf([Object.assign([{ transcript: 'deux litres' }], { isFinal: true }), Object.assign([{ transcript: ' de lait' }], { isFinal: false })]), { final: 'deux litres', interim: 'de lait' });
  assert.deepEqual(transcriptOf(null), { final: '', interim: '' });
});

// --- Écrans (lecture du code ; le rendu réel est vérifié dans Chromium) ---

test('micro montré seulement si la dictée est activée ET reconnue par le navigateur ; Réglages › Fonctions : groupe « Saisie », ligne grisée sinon, confirmation à l\'activation', () => {
  const ui = code('public/js/screens/dictation.js');
  assert.match(ui, /export const dictationAvailable = \(\) => dictationOn\(app\.data\.features\) && dictationSupported\(window\);/);
  // Chaque micro suit cette règle (liste, écran Notes, menu de gauche) ;
  // plus aucun micro sur l'Accueil depuis le 2 décembre 2026 (ni ligne
  // « Dicter » dans la tuile Notes : son « + » la remplace)
  assert.match(ui, /const shown = dictationAvailable\(\) && canUse\(\);\s*mic\.el\.hidden = !shown;/);
  assert.match(ui, /mic\.el\.hidden = !dictationAvailable\(\);/);
  assert.doesNotMatch(code('public/js/screens/home.js'), /dictat|dictee|mic\b|'mic'/i);
  // Réglages › Fonctions
  const screen = code('public/js/screens/features.js');
  assert.match(screen, /const UNAVAILABLE = \{ dictation: \(\) => \(dictationSupported\(window\) \? null : t\('reglages\.fonctions\.dictee\.indisponible'\)\) \};/);
  assert.match(screen, /disabled: Boolean\(unavailable\),/);
  assert.match(screen, /const ASK_BEFORE_ON = \{ dictation: askDictationConsent \};/);
  assert.match(screen, /if \(!on && ASK_BEFORE_ON\[name\] && !\(await ASK_BEFORE_ON\[name\]\(\)\)\) return;\s*actions\.setFeatures\(\{ \[name\]: !on \}\);/);
  assert.match(screen, /inputs\.length \? h\('h2', \{ class: 'section-title' \}, t\('reglages\.fonctions\.saisie'\)\) : null,/);
  // Réglages : le résumé sous « Fonctions » ne nomme jamais la dictée (offeredFeatures, premier groupe)
  assert.match(code('public/js/screens/settings.js'), /offeredFeatures\(allowedNow\(\), app\.user\?\.role\)/);
  // Feuille de confirmation : téléphone ou navigateur ; ce que Listo garde, Internet, micro
  for (const key of ['dictee.activer.texte.pc', 'dictee.activer.texte.telephone', 'dictee.activer.garde', 'dictee.activer.internet', 'dictee.activer.micro.pc', 'dictee.activer.micro.telephone']) assert.match(ui, new RegExp(key.replace(/\./g, '\\.')), key);
  assert.equal(fr['dictee.activer.texte.telephone'], 'Pour écrire ce que vous dites, votre téléphone envoie votre voix à Apple (iPhone) ou à Google (Android), qui la transforme en texte.');
  assert.match(fr['dictee.activer.texte.pc'], /votre navigateur envoie votre voix/);
  assert.equal(fr['reglages.fonctions.dictee.indisponible'], 'Non disponible sur ce navigateur');
});

test('listes : rien n\'est ajouté sans « + » ou Entrée ; « + » pendant l\'écoute ajoute le texte affiché ; pas de curseur ni de clavier', () => {
  const ui = code('public/js/screens/dictation.js');
  // La dictée n'écrit que dans le champ : aucune opération, aucun ajout
  const list = ui.slice(ui.indexOf('export function listDictation'), ui.indexOf('export function noteDictationButton'));
  assert.doesNotMatch(list, /actions\.|addTyped|createItem|perform\(|submit|requestSubmit|dispatchEvent/);
  assert.match(list, /const dictation = newDictation\(\(\{ text, done \}\) => \{\s*const value = input\.maxLength > 0 \? text\.slice\(0, input\.maxLength\) : text;\s*input\.value = value;/);
  // (jamais plus long qu'une note dans la feuille « Note dictée »)
  assert.match(ui, /const value = said\.slice\(0, NOTE_BODY_MAX\);/);
  // Jamais de curseur : le champ perd le sien s'il l'avait
  assert.match(list, /if \(document\.activeElement === input\) input\.blur\(\);/);
  assert.doesNotMatch(ui, /\.focus\(|autofocus|\.select\(/);
  // Le bouton ne prend pas le focus à l'appui
  assert.match(ui, /onMousedown: \(event\) => event\.preventDefault\(\),/);
  // L'écran de la liste : « + » et Entrée finissent l'écoute, puis ajoutent ce qui est dans le champ
  const screen = (code('public/js/screens/list.js') + code('public/js/screens/item-sheet.js'));
  assert.match(screen, /const plus = taps\.button\(\(\) => \{\s*dictation\.commit\(\);\s*return input\.value\.trim\(\) \? addTyped\(input\.value\) : openHabitual\(\);\s*\}, \{ persistent: true \}\);/);
  assert.match(screen, /addForm\.addEventListener\('submit', \(event\) => \{\s*event\.preventDefault\(\);\s*dictation\.commit\(\);\s*addTyped\(input\.value\);/);
  // Le micro est dans le champ, avant « Scanner » et « + » ; écran quitté : écoute abandonnée
  assert.match(screen, /addField\.append\(dictation\.el\);/);
  assert.match(screen, /const addForm = h\('form', \{ class: 'addbar__row', novalidate: true \},\s*addField,\s*scanner\.button,/);
  assert.match(screen, /onLeave\(\(\) => dictation\.dispose\(\)\);/);
  // Lecture seule, barre cachée : ni micro ni écoute
  assert.match(screen, /dictation\.refresh\(\); \/\/ barre cachée ou lecture seule : ni micro ni écoute/);
  assert.match(screen, /canUse: \(\) => editable\(\) && !addbar\.hidden,/);
  // « 3 articles seront ajoutés » : courses et tâches seulement (jamais les envies)
  assert.match(list, /list && !isWishList\(list\) \? splitItems\(input\.value, \{ commas: commasFor\(list\) \}\)\.length : 0;/);
  assert.equal(fr['dictee.plusieurs'], '{items} seront ajoutés');
  assert.equal(en['dictee.plusieurs'], '{items} will be added');
});

test('note rapide : « Enregistrer la note » grisé pendant l\'écoute et tant que rien n\'est dit ; création par note.create, sans titre ; « Note créée » avec « Ouvrir »', () => {
  const ui = code('public/js/screens/dictation.js');
  // La règle (réécrite ici : le module des écrans demande un navigateur)
  const rule = ui.match(/export const saveAllowed = (\(\{ listening, text \}\) => .*);/)[1];
  assert.equal(rule, "({ listening, text }) => !listening && String(text ?? '').trim() !== ''");
  const saveAllowed = new Function(`return ${rule}`)();
  assert.equal(saveAllowed({ listening: true, text: 'lait' }), false);
  assert.equal(saveAllowed({ listening: false, text: '   ' }), false);
  assert.equal(saveAllowed({ listening: false, text: '' }), false);
  assert.equal(saveAllowed({ listening: false, text: 'Penser aux ampoules' }), true);
  assert.match(ui, /save\.disabled = !saveAllowed\(\{ listening, text \}\);/);
  assert.match(ui, /if \(!saveAllowed\(\{ listening: dictation\.listening, text \}\)\) return;/);
  // Création par l'opération habituelle (file d'attente : hors ligne compris), sans titre
  assert.match(ui, /const noteId = await actions\.createNote\(\{ title: '', body \}\);/);
  assert.match(ui, /toast\(t\('dictee\.note\.creee'\), \{ action: t\('notes\.ouvrir'\), onAction: \(\) => navigate\('note', \{ id: noteId \}\) \}\);/);
  assert.match(read('public/js/actions.js'), /export async function createNote\(\{ title = '', body = '', pinned = false, noteId = uuid\(\) \} = \{\}\) \{\s*await perform\(\{ type: 'note\.create'/);
  // Texte lu seulement (aucun clavier), fermée : écoute abandonnée
  assert.match(ui, /h\('textarea', \{ class: 'input dictee-text', readonly: true,/);
  assert.match(ui, /onClose: \(\) => dictation\.cancel\(\),/);
  // Seulement quand les notes sont utilisées : l'écran Notes, la tuile Notes et
  // « Nouvelle note » du menu de gauche n'existent pas sans elles
  assert.match(code('public/js/screens/notes.js'), /quickMic\.el,\s*iconButton\('plus', t\('notes\.nouvelle'\)/);
  const side = code('public/js/screens/pc-side.js');
  assert.match(side, /newNoteRow\.hidden = newNote\.hidden;/);
  assert.match(side, /newNote\.hidden = onProjects \|\| !\(notesUsed && NOTE_SCREENS\.includes\(selected\.name\)\);/);
  assert.doesNotMatch(code('public/js/screens/home.js'), /dictee\.note/);
  assert.equal(fr['dictee.note.dicter'], 'Dicter une note');
  assert.equal(fr['dictee.note.tuile'], undefined);
});

test('note rapide côté serveur : note.create sans titre, texte dicté gardé ; rejouée deux fois, une seule note', async (t) => {
  const f = await family(t);
  const noteId = uuid();
  const op = { id: uuid(), type: 'note.create', noteId, title: '', body: 'Penser à acheter des ampoules pour le couloir' };
  for (let i = 0; i < 2; i++) assert.equal((await f.lea.post('/api/ops', { ops: [op] })).body.results[0].status, 200);
  const rows = f.app.db.prepare('SELECT title, body FROM notes WHERE owner_id = ?').all(f.leaId);
  assert.deepEqual(rows, [{ title: '', body: 'Penser à acheter des ampoules pour le couloir' }]);
});

test('aucun micro dans une note ou une description de carte ouverte : la barre de mise en forme garde ses dix boutons', () => {
  for (const file of ['public/js/screens/note.js', 'public/js/screens/note-toolbar.js', 'public/js/screens/card-description.js', 'public/js/screens/project-card.js']) {
    assert.doesNotMatch(read(file), /dictation|dictee|i-mic|'mic'/i, file);
  }
  const css = read('public/css/listo.css');
  assert.doesNotMatch(css, /note-tool[^{]*dictee|dictee[^{]*note-tool|note-tools__sep/);
});

test('kit : section 16.55 identique dans design/ et public/, couleurs du kit seulement, mouvement réduit ; icônes i-mic et i-mic-off dans les sprites ; fichiers gardés hors ligne', () => {
  const css = read('public/css/listo.css');
  const start = css.indexOf('/* 16.55 Dictée vocale');
  assert.ok(start > 0);
  const section = css.slice(start);
  assert.ok(read('design/listo.css').includes(section.trim()), 'même section dans design/listo.css');
  assert.doesNotMatch(section, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'couleurs du kit seulement');
  assert.match(section, /@media \(prefers-reduced-motion: reduce\) \{\s*\.dictee-btn\[aria-pressed="true"\] \{ animation: none; \}/);
  for (const name of ['mic', 'mic-off']) {
    const symbol = (file) => read(file).match(new RegExp(`<symbol id="i-${name}" [^]*?</symbol>`))?.[0];
    assert.ok(symbol('design/icons-sprite.html'), name);
    assert.doesNotMatch(symbol('design/icons-sprite.html'), /stroke="#|fill="#|style=|stroke-width/);
    assert.equal(symbol('public/index.html'), symbol('design/icons-sprite.html'), name);
    assert.equal(symbol('design/components.html'), symbol('design/icons-sprite.html'), name);
  }
  const sw = read('public/sw.js');
  for (const file of ['/js/dictation.js', '/js/screens/dictation.js', '/js/i18n/fr/dictee.js', '/js/i18n/en/dictee.js']) assert.ok(sw.includes(`'${file}'`), file);
});

test('textes : français et anglais, mêmes noms ; vocabulaire « Activer »', () => {
  const keys = Object.keys(fr).filter((key) => key.startsWith('dictee.') || key.startsWith('reglages.fonctions.dictee') || key === 'reglages.fonctions.saisie');
  assert.ok(keys.length > 30);
  for (const key of keys) assert.ok(typeof en[key] === 'string' && en[key] !== fr[key], key);
  assert.deepEqual(Object.keys(en).filter((key) => key.startsWith('dictee.')).sort(), keys.filter((key) => key.startsWith('dictee.')).sort());
  assert.equal(fr['dictee.activer.titre'], 'Activer la dictée vocale ?');
  assert.equal(en['dictee.activer.titre'], 'Enable voice dictation?');
  assert.equal(fr['dictee.horsLigne'], 'Dictée indisponible hors ligne');
  assert.equal(fr['dictee.ecoute'], 'Je vous écoute…');
});

// (2 décembre 2026 : plus de dictée sur l'Accueil ; l'aide le dit)
test('aide : dictée vocale (Fonctions, barre d\'ajout, Notes, pas sur l\'Accueil, confidentialité), dans les deux langues', () => {
  const text = (guide) => JSON.stringify(guide);
  for (const pattern of [/Dictée vocale/, /Dicter une note/, /Note dictée/, /Apple|Google/, /rien n'est ajouté/i]) assert.match(text(GUIDE), pattern);
  for (const pattern of [/Voice dictation/, /Dictate a note/, /Dictated note/, /Apple|Google/, /nothing is added/i]) assert.match(text(GUIDE_EN), pattern);
  assert.match(text(GUIDE), /Il n'y a pas de dictée sur l'Accueil/);
  assert.match(text(GUIDE_EN), /There is no dictation on Home/);
  assert.doesNotMatch(text(GUIDE), /« Dicter » sous « Nouvelle note »/);
});
