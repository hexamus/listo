// Écran « Assistants IA » (autrefois « Connexions Claude », étape D de
// docs/mcp-cadrage.md) : un compte voit et déconnecte SES connexions
// d'assistants IA, et seulement les siennes ; une
// connexion déconnectée ne marche plus sur /mcp à l'appel suivant.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createClient, ORIGIN } from './helpers.js';
import { PASSWORD, MARIE_PASSWORD, household, connect, claude } from './mcp-helpers.js';
import { GUIDE } from '../public/js/help-content.js';
import { matchRoute, pathFor } from '../public/js/router.js';
import fr from '../public/js/i18n/fr.js';
import { frenchHelpSource } from './help-source.js';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const ping = async (h, token) => (await claude(h, token).rpc('ping')).status;

test('/api/me : claudeUrl seulement si LISTO_MCP est activé ; sinon routes inconnues', async (t) => {
  const on = await household(t);
  assert.equal((await on.gabriel.get('/api/me')).body.user.claudeUrl, `${ORIGIN}/mcp`);
  const off = await household(t, { mcp: false });
  assert.equal((await off.gabriel.get('/api/me')).body.user.claudeUrl, null);
  for (const [method, url] of [['GET', '/api/me/claude'], ['DELETE', '/api/me/claude'], ['DELETE', '/api/me/claude/1']]) {
    const res = await off.gabriel.request(method, url);
    assert.equal(res.status, 404, url);
    assert.equal(res.body.error, 'Route inconnue.');
  }
});

test('liste : seulement mes connexions, champ par champ, sans jeton ni empreinte ni identifiant d\'application', async (t) => {
  const h = await household(t);
  const read1 = await connect(h, h.gabriel, PASSWORD, { lists: [h.ids.maison, h.ids.courses] });
  const write1 = await connect(h, h.gabriel, PASSWORD, { scope: 'write' });
  await connect(h, h.marie, MARIE_PASSWORD);
  const res = await h.gabriel.get('/api/me/claude');
  assert.equal(res.status, 200);
  assert.equal(res.body.url, `${ORIGIN}/mcp`);
  const { connections } = res.body;
  assert.equal(connections.length, 1, 'même application réautorisée : la plus récente remplace l\'ancienne');
  // Deux applications différentes pour Gabriel : ajouter une connexion Claude Code
  await h.app.db.prepare("UPDATE oauth_grants SET app_key = 'autre' WHERE revoked_at IS NULL AND user_id = 1").run();
  const again = await connect(h, h.gabriel, PASSWORD, { lists: [h.ids.maison, h.ids.courses] });
  const list = (await h.gabriel.get('/api/me/claude')).body.connections;
  assert.equal(list.length, 2);
  for (const c of list) {
    assert.deepEqual(Object.keys(c).sort(), ['access', 'allLists', 'app', 'createdAt', 'id', 'lastUsedAt', 'lists', 'redirect']);
    assert.deepEqual(Object.keys(c.app).sort(), ['host', 'name', 'nameFromApp']);
    assert.deepEqual(c.app, { host: 'claude.ai', name: 'Claude', nameFromApp: true });
    assert.deepEqual(c.redirect, { host: 'claude.ai', local: false });
    assert.equal(c.lastUsedAt, null, 'jamais utilisée');
  }
  const limited = list.find((c) => !c.allLists);
  assert.equal(limited.access, 'read');
  assert.deepEqual(limited.lists, ['Courses', 'Maison']);
  assert.equal(list.find((c) => c.allLists).access, 'write');
  // Rien de secret dans la réponse
  const text = JSON.stringify(res.body) + JSON.stringify(list);
  for (const secret of [read1.access_token, write1.access_token, again.access_token, again.refresh_token, read1.clientId, write1.clientId]) {
    assert.equal(text.includes(secret), false);
  }
  for (const hash of h.app.db.prepare('SELECT token_hash FROM oauth_tokens').pluck().all()) assert.equal(text.includes(hash), false);
  assert.equal(/client_id|token|hash|user_id/.test(text), false);
  // Marie ne voit que la sienne
  assert.equal((await h.marie.get('/api/me/claude')).body.connections.length, 1);
  // Dernière utilisation : renseignée au premier appel de /mcp
  await claude(h, again.access_token).rpc('ping');
  assert.ok((await h.gabriel.get('/api/me/claude')).body.connections.some((c) => c.lastUsedAt));
  // Liste supprimée : son nom disparaît
  await h.gabriel.post('/api/ops', { ops: [{ id: crypto.randomUUID(), type: 'list.delete', listId: h.ids.maison }] });
  assert.deepEqual((await h.gabriel.get('/api/me/claude')).body.connections.find((c) => !c.allLists).lists, ['Courses']);
});

test('déconnecter UNE connexion : refusée sur /mcp tout de suite, les autres restent ; celle d\'un autre compte = inconnue', async (t) => {
  const h = await household(t);
  const first = await connect(h, h.gabriel, PASSWORD);
  await h.app.db.prepare("UPDATE oauth_grants SET app_key = 'autre'").run();
  const second = await connect(h, h.gabriel, PASSWORD);
  const marie = await connect(h, h.marie, MARIE_PASSWORD);
  const mine = (await h.gabriel.get('/api/me/claude')).body.connections;
  const marieId = (await h.marie.get('/api/me/claude')).body.connections[0].id;

  // Identifiant d'un autre compte, inconnu, mal formé : même réponse, rien ne change
  for (const id of [marieId, 99999, 'abc', '1.5']) {
    const res = await h.gabriel.del(`/api/me/claude/${id}`);
    assert.equal(res.status, 404, String(id));
    assert.deepEqual(res.body, { error: 'Connexion introuvable.' });
  }
  assert.equal(await ping(h, marie.access_token), 200);

  const target = mine.find((c) => c.id === Math.min(...mine.map((x) => x.id)));
  assert.deepEqual((await h.gabriel.del(`/api/me/claude/${target.id}`)).body, { ok: true });
  assert.equal(await ping(h, first.access_token), 401, 'refusée à l\'appel suivant');
  assert.equal(await ping(h, second.access_token), 200, 'l\'autre reste valable');
  assert.equal((await h.gabriel.get('/api/me/claude')).body.connections.length, 1);
  assert.equal((await h.gabriel.del(`/api/me/claude/${target.id}`)).status, 404, 'déjà déconnectée');
  // Renouvellement refusé aussi
  const refreshed = await fetch(`${h.app.base}/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: first.refresh_token, client_id: first.clientId }) });
  assert.equal((await refreshed.json()).error, 'invalid_grant');
  const line = h.app.logs.find((l) => /claude\.revoked/.test(l) && /AI assistants/.test(l));
  assert.match(line, /by="account"/);
  assert.match(line, /user="gabriel"/);
});

test('« Tout déconnecter » : toutes mes connexions, pas celles des autres', async (t) => {
  const h = await household(t);
  const first = await connect(h, h.gabriel, PASSWORD);
  await h.app.db.prepare("UPDATE oauth_grants SET app_key = 'autre'").run();
  const second = await connect(h, h.gabriel, PASSWORD);
  const marie = await connect(h, h.marie, MARIE_PASSWORD);
  assert.deepEqual((await h.gabriel.del('/api/me/claude')).body, { count: 2 });
  assert.equal(await ping(h, first.access_token), 401);
  assert.equal(await ping(h, second.access_token), 401);
  assert.equal(await ping(h, marie.access_token), 200, 'Marie n\'est pas touchée');
  assert.deepEqual((await h.gabriel.get('/api/me/claude')).body.connections, []);
  assert.deepEqual((await h.gabriel.del('/api/me/claude')).body, { count: 0 });
});

test('refus sans session et depuis une autre origine', async (t) => {
  const h = await household(t);
  await connect(h, h.gabriel, PASSWORD);
  const id = (await h.gabriel.get('/api/me/claude')).body.connections[0].id;
  const anonymous = h.app.client();
  assert.equal((await anonymous.get('/api/me/claude')).status, 401);
  assert.equal((await anonymous.del(`/api/me/claude/${id}`)).status, 401);
  const elsewhere = createClient(h.app.base, { origin: 'https://pirate.example' });
  for (const [name, value] of h.gabriel.jar) elsewhere.jar.set(name, value);
  assert.equal((await elsewhere.del(`/api/me/claude/${id}`)).status, 403);
  assert.equal((await elsewhere.del('/api/me/claude')).status, 403);
  assert.equal((await h.gabriel.get('/api/me/claude')).body.connections.length, 1, 'rien n\'a changé');
});

test('écran et aide : entrée de Mon compte et rubrique d\'aide seulement si l\'accès est activé ; adresse jamais écrite en dur', () => {
  assert.deepEqual(matchRoute('#/reglages/assistants'), { name: 'claudeConnections', params: {} });
  assert.equal(pathFor('claudeConnections'), '#/reglages/assistants');
  // Ancienne adresse (favoris, anciens liens) : remplacée par la nouvelle
  assert.deepEqual(matchRoute('#/reglages/claude'), { name: 'oldClaudeConnections', params: {} });
  const account = read('public/js/screens/account.js');
  assert.match(account, /user\.claudeUrl && allowedNow\(\)\.mcp \? \[\s*h\('h2', \{ class: 'section-title' \}, t\('compte\.claude'\)\),/);
  assert.match(account, /navigate\('claudeConnections'\)/);
  const app = read('public/js/app.js');
  assert.match(app, /case 'claudeConnections':\s*if \(app\.user\.claudeUrl && allowedNow\(\)\.mcp\) mount\(\(\) => renderClaudeConnections\(\)\);\s*else navigate\('account', \{\}, \{ replace: true \}\);/);
  assert.match(app, /case 'oldClaudeConnections': navigate\('claudeConnections', \{\}, \{ replace: true \}\); break;/);
  assert.equal(fr['compte.claude'], 'Assistants IA');
  assert.equal(fr['compte.claude.connexions'], 'Assistants IA');
  assert.equal(fr['claude.connexions.titre'], 'Assistants IA');
  const screen = read('public/js/screens/claude-connections.js');
  assert.match(screen, /del\(`\/api\/me\/claude\/\$\{encodeURIComponent\(connection\.id\)\}`\)/);
  assert.match(screen, /del\('\/api\/me\/claude'\)/);
  assert.match(screen, /confirmDialog\(\{\s*title: t\('claude\.connexions\.deconnecter\.question', \{ name: titleOf\(connection\) \}\)/);
  assert.equal(fr['claude.connexions.deconnecter.question'], 'Déconnecter {name} ?');
  assert.match(screen, /confirmDialog\(\{\s*title: t\('claude\.connexions\.tout\.question'\)/);
  assert.equal(fr['claude.connexions.tout.question'], 'Tout déconnecter ?');
  assert.match(screen, /'aria-label': t\('claude\.connexions\.deconnecter\.nom', \{ name: titleOf\(connection\) \}\)/);
  assert.equal(fr['claude.connexions.deconnecter.nom'], 'Déconnecter {name}');
  assert.match(screen, /t\('claude\.application\.nonVerifie'\)/);
  assert.equal(fr['claude.application.nonVerifie'], 'nom donné par l\'application, non vérifié');
  assert.doesNotMatch(screen, /innerHTML|\.focus\(|https:\/\//);
  assert.ok(read('public/sw.js').includes("'/js/screens/claude-connections.js'"));
  // Aide : le chapitre « Assistants IA (MCP) » du guide, le même pour tous ;
  // il renvoie à « Assistants IA » pour l'adresse réelle, et ne donne qu'une
  // adresse d'exemple inventée
  const claude = GUIDE.find((c) => c.id === 'claude');
  const connect = JSON.stringify(claude.sections.find((s) => s.id === 'claude-connecter'));
  assert.match(connect, /« Mon compte », section « Assistants IA », « Assistants IA »/);
  assert.match(connect, /« Copier l'adresse »/);
  assert.match(connect, /claude mcp add --transport http listo https:\/\/listo\.exemple\.fr\/mcp/);
  const addresses = [...frenchHelpSource().matchAll(/https:\/\/([a-z.-]+)\/mcp/g)].map((m) => m[1]);
  assert.ok(addresses.length && addresses.every((host) => host === 'listo.exemple.fr'), 'seulement l\'adresse d\'exemple');
  assert.doesNotMatch(frenchHelpSource(), /\{adresse\}|claudeUrl/);
});
