// Relecture de sécurité complète (8 décembre 2026) : garde-fous des
// petits correctifs. Chaque test reprend un scénario trouvé pendant la
// relecture et vérifie qu'il est bien refusé.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startTestApp, setupAdmin } from './helpers.js';

// Réglages des notifications : seuls les cinq noms connus sont acceptés,
// jamais un nom hérité du prototype des objets (constructor, toString…)
test('réglages des notifications : noms hérités du prototype refusés', async (t) => {
  const app = await startTestApp(t);
  const admin = await setupAdmin(app);
  for (const key of ['constructor', 'toString', 'hasOwnProperty', '__proto__']) {
    const res = await admin.request('PUT', '/api/push/settings', JSON.parse(`{"${key}": true}`));
    assert.equal(res.status, 400, key);
  }
  const ok = await admin.request('PUT', '/api/push/settings', { detail: true });
  assert.equal(ok.status, 200);
  assert.deepEqual(Object.keys(ok.body.settings ?? ok.body).sort(), ['changes', 'detail', 'due', 'sharing', 'wishes']);
});

// --- Accès sans compte (relecture A) ---

import crypto from 'node:crypto';
import http from 'node:http';
import { createClient, login, ORIGIN } from './helpers.js';
import { fakeAuthelia, oidcApp, PEOPLE } from './oidc-helpers.js';
import { MAX_REQUESTS } from '../server/oauth.js';

const uuid = () => crypto.randomUUID();
const startOidc = (client) => client.request('GET', '/oidc/connexion', undefined, {}, { redirect: 'manual' });
const toProvider = (res) => /^https:\/\/auth\.exemple\.test\//.test(res.headers.get('location') ?? '');

// Connexion par le fournisseur : 200 départs envoyés par n'importe qui ne
// bloquent plus personne (le plus ancien départ est oublié, 5 par adresse)
test('fournisseur d\'identité : 250 départs anonymes ne bloquent pas une vraie connexion', async (t) => {
  const fake = fakeAuthelia({ users: PEOPLE });
  const app = await oidcApp(t, fake);
  for (let i = 0; i < 250; i++) assert.ok(toProvider(await startOidc(app.client({ ip: `198.51.100.${i % 250}` }))));
  // Une même adresse : jamais plus de 5 départs gardés
  const same = app.client({ ip: '203.0.113.20' });
  for (let i = 0; i < 12; i++) assert.ok(toProvider(await startOidc(same)));
  assert.ok(toProvider(await startOidc(app.client({ ip: '192.0.2.50' }))), 'une vraie personne part toujours chez le fournisseur');
  assert.equal(app.logs.filter((line) => line.includes('too many logins')).length, 0);
});

// Envoie une requête sans réutiliser la connexion (des essais vraiment simultanés)
function rawPost(base, path, body, ip) {
  const url = new URL(base + path);
  const data = JSON.stringify(body);
  return new Promise((resolve) => {
    const req = http.request({
      hostname: url.hostname, port: url.port, path: url.pathname, method: 'POST', agent: false,
      headers: { origin: ORIGIN, 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), 'x-forwarded-for': ip },
    }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.end(data);
  });
}

// Mot de passe d'un lien public : 60 essais envoyés en même temps ne passent
// pas tous le calcul ; le bon, glissé parmi eux, est refusé une fois le
// plafond atteint
test('lien public protégé : essais simultanés plafonnés comme la connexion', async (t) => {
  const app = await startTestApp(t);
  const gabriel = await setupAdmin(app);
  const listId = uuid();
  await gabriel.post('/api/ops', { ops: [{ id: uuid(), type: 'list.create', listId, name: 'Courses', listType: 'shopping', storeId: 1 }] });
  const share = (await gabriel.request('PUT', `/api/lists/${listId}/share`, { protect: true })).body.share;
  const token = share.url.split('/p/')[1];
  const statuses = await Promise.all(Array.from({ length: 60 }, (_, i) => rawPost(app.base, `/api/public/${token}/acces`, { password: i === 50 ? share.password : `faux-${i}` }, '203.0.113.7')));
  assert.equal(statuses.filter((s) => s === 200).length, 0, 'le bon mot de passe arrive après le plafond');
  assert.ok(statuses.filter((s) => s === 401).length <= 5);
  // Le bon mot de passe, seul (une fois le blocage du lien passé), passe,
  // et ne compte pas comme un échec : six entrées de suite
  app.clock.now += 16 * 60 * 1000;
  const visitor = app.client({ ip: '203.0.113.8' });
  for (let i = 0; i < 6; i++) assert.equal((await visitor.post(`/api/public/${token}/acces`, { password: share.password })).status, 200);
});

// Identifiant énorme : pas de compteur à son nom (mémoire bornée)
test('connexion : un identifiant de plus de 100 caractères ne crée pas de compteur', async (t) => {
  const app = await startTestApp(t);
  await setupAdmin(app);
  const client = app.client({ ip: '203.0.113.30' });
  assert.equal((await login(client, 'x'.repeat(5000), 'MotDePasseFaux!1')).status, 401);
  const { attemptKeys } = await import('../server/auth.js');
  assert.deepEqual(attemptKeys({ ip: '1.2.3.4' }, 'x'.repeat(101)), ['ip:1.2.3.4']);
  assert.deepEqual(attemptKeys({ ip: '1.2.3.4' }, 'Gabriel'), ['ip:1.2.3.4', 'u:gabriel']);
});

// Essais bloqués : une ligne de journal par minute, pas une par essai
test('journal : essais de connexion bloqués écrits une fois par minute', async (t) => {
  const app = await startTestApp(t);
  await setupAdmin(app);
  const client = app.client({ ip: '203.0.113.10' });
  for (let i = 0; i < 40; i++) await login(client, 'gabriel', `faux-mot-${i}xx`);
  assert.equal(app.logs.filter((line) => line.includes('login_blocked')).length, 1);
  app.clock.now += 61 * 1000;
  await login(client, 'gabriel', 'faux-mot-xx');
  assert.equal(app.logs.filter((line) => line.includes('login_blocked')).length, 2);
});

// Assistant IA (LISTO_MCP=on) : demandes d'autorisation plafonnées,
// origines refusées et documents CIMD en échec écrits une fois
test('assistants IA : demandes plafonnées, journal et appels CIMD bornés', async (t) => {
  let calls = 0;
  const app = await startTestApp(t, { config: { mcp: true }, clientMetadataRequest: async () => { calls++; throw new Error('HTTP response 404'); } });
  await setupAdmin(app);
  const reg = await fetch(`${app.base}/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: ['https://attaquant.example/cb'] }) });
  const client = await reg.json();
  const challenge = crypto.createHash('sha256').update('v'.repeat(43)).digest('base64url');
  const anon = createClient(app.base, { origin: null, ip: '203.0.113.9' });
  for (let i = 0; i < MAX_REQUESTS + 50; i++) {
    const q = new URLSearchParams({ response_type: 'code', client_id: client.client_id, redirect_uri: 'https://attaquant.example/cb', code_challenge: challenge, code_challenge_method: 'S256', state: 'x'.repeat(500) });
    assert.equal((await anon.request('GET', `/oauth/authorize?${q}`, undefined, {}, { redirect: 'manual' })).status, 303);
  }
  assert.equal(app.db.prepare('SELECT COUNT(*) FROM oauth_requests').pluck().get(), MAX_REQUESTS);

  for (let i = 0; i < 50; i++) await fetch(`${app.base}/mcp`, { method: 'POST', headers: { origin: `http://x${i}.example`, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(app.logs.filter((line) => line.includes('claude.origin_refused')).length, 1);

  for (let i = 0; i < 40; i++) {
    await fetch(`${app.base}/oauth/authorize?${new URLSearchParams({ client_id: `https://claude.ai/x${i}`, redirect_uri: 'https://claude.ai/api/mcp/auth_callback' })}`, { redirect: 'manual' });
    await fetch(`${app.base}/oauth/authorize?${new URLSearchParams({ client_id: 'https://claude.ai/meme', redirect_uri: 'https://claude.ai/api/mcp/auth_callback' })}`, { redirect: 'manual' });
  }
  assert.ok(calls <= 10, `${calls} appels vers le site de l'application`);
  assert.equal(app.logs.filter((line) => line.includes('claude.client_refused')).length, 1);
});

// Service worker : seule la vraie page de l'application est gardée comme
// page de l'application
test('service worker : une autre adresse ouverte ne remplace pas la page de l\'application', () => {
  const sw = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /function keepable\(response, key\)/);
  assert.match(sw, /response\.ok && keepable\(response, key\)/);
  assert.match(sw, /startsWith\('text\/html'\)/);
});

// --- Droits des comptes connectés (relecture B) ---

// Double authentification : la session seule ne suffit plus pour
// l'activer, le mot de passe actuel est demandé avec le premier code
// (décision du propriétaire, 8 décembre 2026)
test('double authentification : activation refusée sans le mot de passe actuel', async (t) => {
  const { openTotpSecret } = await import('../server/twofactor.js');
  const { totpCode, totpStep } = await import('../server/totp.js');
  const app = await startTestApp(t);
  const admin = await setupAdmin(app);
  const user = () => app.db.prepare('SELECT * FROM users WHERE username = ?').get('gabriel');
  const code = () => totpCode(openTotpSecret(app.ctx, user()), totpStep(app.clock.now));
  assert.equal((await admin.post('/api/me/2fa/enable')).status, 200);
  for (const password of [undefined, '', 'MauvaisMotDePasse', 'x'.repeat(5000)]) {
    const res = await admin.post('/api/me/2fa/verify', { code: code(), password });
    assert.equal(res.status, 403, String(password).slice(0, 20));
    assert.equal(res.body.recoveryCodes, undefined);
  }
  assert.equal(user().totp_enabled, 0);
  assert.ok(app.logs.some((line) => line.includes('2fa_enable_refused')));
  // Un essai de plus : bloqué (5 échecs), même avec le bon mot de passe
  assert.equal((await admin.post('/api/me/2fa/verify', { code: code(), password: 'Faux' })).status, 403);
  assert.equal((await admin.post('/api/me/2fa/verify', { code: code(), password: 'MotDePasseAdmin!' })).status, 429);
  // Plus tard, le bon mot de passe et le bon code : activée
  app.clock.now += 16 * 60 * 1000;
  const ok = await admin.post('/api/me/2fa/verify', { code: code(), password: 'MotDePasseAdmin!' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.recoveryCodes.length, 10);
  assert.equal(user().totp_enabled, 1);
});

test('double authentification : l\'écran d\'activation demande le mot de passe actuel', () => {
  const settings = fs.readFileSync(new URL('../public/js/screens/settings.js', import.meta.url), 'utf8');
  const form = settings.slice(settings.indexOf('function enableForm('), settings.indexOf('function recoveryScreen('));
  assert.match(form, /passwordInput\(\{ autocomplete: 'current-password' \}\)/);
  assert.match(form, /post\('\/api\/me\/2fa\/verify', \{ code: value, password: password\.input\.value \}\)/);
});
