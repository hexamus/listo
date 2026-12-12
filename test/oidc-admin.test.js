// Administration › Connexion : la connexion par fournisseur d'identité
// réglée depuis l'interface (décisions du propriétaire du 9 décembre 2026).
// Points vérifiés : réservé à l'Admin, reconfirmation avant d'enregistrer
// (mot de passe et code, ou fournisseur), clé secrète jamais renvoyée ni
// écrite dans le journal, compose prioritaire, appliqué sans redémarrer,
// comptes déliés quand le fournisseur change, bouton « Tester ».

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startTestApp, setupAdmin, addUser, login, tempDir } from './helpers.js';
import { fakeAuthelia, ISSUER, SECRET, PEOPLE, signIn, OIDC_CONFIG } from './oidc-helpers.js';

const PASSWORD = 'MotDePasseAdmin!';

// Application sans connexion par fournisseur au départ ; la clé secrète va
// dans un dossier temporaire (jamais dans secrets/ du dépôt)
async function app(t, { fake = fakeAuthelia({ users: PEOPLE }), config = {}, secret = '' } = {}) {
  const dir = tempDir(t);
  const started = await startTestApp(t, {
    config: { oidcSecretPath: path.join(dir, 'oidc-client-secret'), ...config },
    oidcRequest: fake.request,
    oidcClientSecret: secret,
  });
  return { ...started, fake, secretPath: path.join(dir, 'oidc-client-secret') };
}

const ENABLE = { enabled: true, issuer: ISSUER, clientId: 'listo', name: 'Authelia', secret: SECRET, password: PASSWORD };

test('Administration › Connexion : réservé à l\'Admin, jamais la clé secrète', async (t) => {
  const a = await app(t);
  const admin = await setupAdmin(a);
  await addUser(a.db, { username: 'lea', password: 'MotDePasseLea!' });
  const lea = a.client();
  await login(lea, 'lea', 'MotDePasseLea!');
  assert.equal((await lea.get('/api/admin/oidc')).status, 403);
  assert.equal((await lea.request('PUT', '/api/admin/oidc', { enabled: true })).status, 403);
  assert.equal((await lea.post('/api/admin/oidc/test', { issuer: ISSUER })).status, 403);

  const res = await admin.get('/api/admin/oidc');
  assert.equal(res.status, 200);
  const s = res.body.settings;
  assert.equal(s.enabled, false);
  assert.equal(s.active, false);
  assert.equal(s.secretSet, false);
  assert.equal(s.clientId, 'listo');
  assert.equal(s.name, 'SSO');
  assert.equal(s.returnUrl, 'http://listo.test/oidc/retour');
  assert.deepEqual(s.locked, { enabled: false, issuer: false, clientId: false, name: false });
  assert.equal(res.body.confirmWith, 'password');
  // Désactivée : ses adresses répondent 404, aucun bouton
  assert.equal((await a.client().request('GET', '/oidc/connexion', undefined, {}, { redirect: 'manual' })).status, 404);
  assert.equal((await a.client().get('/api/setup')).body.oidc, null);
});

test('Activer depuis l\'interface : reconfirmation, appliqué sans redémarrer, clé jamais renvoyée', async (t) => {
  const a = await app(t);
  const admin = await setupAdmin(a);
  await addUser(a.db, { username: 'lea', password: 'MotDePasseLea!' });

  // Sans mot de passe : refusé, rien d'enregistré
  const { password, ...withoutPassword } = ENABLE;
  assert.ok(password);
  const missing = await admin.request('PUT', '/api/admin/oidc', withoutPassword);
  assert.equal(missing.status, 400);
  assert.equal(fs.existsSync(a.secretPath), false);
  // Mauvais mot de passe : refusé
  const wrong = await admin.request('PUT', '/api/admin/oidc', { ...ENABLE, password: 'pas-le-bon' });
  assert.equal(wrong.status, 403);
  assert.equal((await admin.get('/api/admin/oidc')).body.settings.enabled, false);

  // Activée sans clé secrète : refusé
  const noSecret = await admin.request('PUT', '/api/admin/oidc', { enabled: true, issuer: ISSUER, password: PASSWORD });
  assert.equal(noSecret.status, 400);

  const ok = await admin.request('PUT', '/api/admin/oidc', ENABLE);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.settings.enabled, true);
  assert.equal(ok.body.settings.active, true);
  assert.equal(ok.body.settings.problem, null);
  assert.equal(ok.body.settings.secretSet, true);
  assert.equal(ok.body.settings.secretAt, '2026-10-16T12:00:00.000Z');
  // La clé secrète n'est jamais renvoyée, ni écrite en base ni au journal
  assert.ok(!ok.text.includes(SECRET));
  assert.ok(!(await admin.get('/api/admin/oidc')).text.includes(SECRET));
  assert.ok(!JSON.stringify(a.db.prepare('SELECT * FROM oidc_settings').all()).includes(SECRET));
  assert.ok(!a.logs.join('\n').includes(SECRET));
  assert.ok(!a.logs.join('\n').includes(ISSUER));
  assert.match(a.logs.join('\n'), /admin_oidc_changed/);
  // Fichier de la clé : lisible par Listo seul
  assert.equal(fs.readFileSync(a.secretPath, 'utf8').trim(), SECRET);
  assert.equal(fs.statSync(a.secretPath).mode & 0o777, 0o600);

  // Appliqué tout de suite : bouton, adresses, et la connexion marche
  assert.deepEqual((await a.client().get('/api/setup')).body.oidc, { name: 'Authelia' });
  const lea = a.client();
  assert.equal(await signIn(lea, a.fake, 'lea', { link: 'MotDePasseLea!' }), '/#/listes');
  assert.equal((await lea.get('/api/me')).status, 200);

  // Désactivée : de nouveau 404, sans redémarrer
  const off = await admin.request('PUT', '/api/admin/oidc', { enabled: false, password: PASSWORD });
  assert.equal(off.status, 200);
  assert.equal(off.body.settings.active, false);
  assert.equal((await a.client().request('GET', '/oidc/connexion', undefined, {}, { redirect: 'manual' })).status, 404);
  assert.equal((await a.client().get('/api/setup')).body.oidc, null);
  // Rien de changé : pas de reconfirmation demandée
  assert.equal((await admin.request('PUT', '/api/admin/oidc', { enabled: false })).status, 200);
});

test('Valeurs refusées : adresse, https en production, identifiant, nom', async (t) => {
  const a = await app(t, { secret: SECRET });
  const admin = await setupAdmin(a);
  const put = (body) => admin.request('PUT', '/api/admin/oidc', { password: PASSWORD, ...body });
  assert.equal((await put({ enabled: true, issuer: 'pas une adresse' })).status, 400);
  assert.equal((await put({ enabled: true, issuer: 'https://u:p@auth.test' })).status, 400);
  assert.equal((await put({ clientId: 'a b' })).status, 400);
  assert.equal((await put({ name: '<b>' })).status, 400);
  assert.equal((await put({ secret: 'deux mots' })).status, 400);
  assert.equal((await put({ enabled: 'oui' })).status, 400);
  assert.equal((await put({ issuer: `https://a.test/${'x'.repeat(300)}` })).status, 400);

  const prod = await app(t, { secret: SECRET, config: { production: true, publicUrl: 'https://listo.test' } });
  assert.equal(prod.ctx.oidcSettings.check({ enabled: true, issuer: 'http://auth.test' }).error, 'administration.connexion.invalide.https');
});

test('Compose prioritaire : une valeur du compose est verrouillée', async (t) => {
  const a = await app(t, {
    secret: SECRET,
    config: { ...OIDC_CONFIG, oidcCompose: { enabled: true, issuer: ISSUER, clientId: null, name: null } },
  });
  const admin = await setupAdmin(a);
  const view = (await admin.get('/api/admin/oidc')).body.settings;
  assert.deepEqual(view.locked, { enabled: true, issuer: true, clientId: false, name: false });
  assert.equal(view.active, true);
  // Changer une valeur du compose : 409 ; la même valeur : sans effet
  assert.equal((await admin.request('PUT', '/api/admin/oidc', { enabled: false, password: PASSWORD })).status, 409);
  assert.equal((await admin.request('PUT', '/api/admin/oidc', { issuer: 'https://autre.test', password: PASSWORD })).status, 409);
  assert.equal((await admin.request('PUT', '/api/admin/oidc', { enabled: true, issuer: `${ISSUER}/` })).status, 200);
  // La clé secrète reste celle du fichier, posée avec le compose
  assert.equal((await admin.request('PUT', '/api/admin/oidc', { secret: 'autre-cle', password: PASSWORD })).status, 409);
  // Une valeur hors du compose se règle
  const renamed = await admin.request('PUT', '/api/admin/oidc', { name: 'Maison', password: PASSWORD });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.settings.name, 'Maison');
  assert.deepEqual((await a.client().get('/api/setup')).body.oidc, { name: 'Maison' });
  // La connexion ne s'est pas désactivée
  assert.equal(renamed.body.settings.active, true);
});

test('Autre fournisseur : comptes déliés, demandes oubliées', async (t) => {
  const a = await app(t);
  const admin = await setupAdmin(a);
  await addUser(a.db, { username: 'lea', password: 'MotDePasseLea!' });
  assert.equal((await admin.request('PUT', '/api/admin/oidc', ENABLE)).status, 200);
  assert.equal(await signIn(a.client(), a.fake, 'lea', { link: 'MotDePasseLea!' }), '/#/listes');
  await signIn(a.client(), a.fake, 'nouveau');
  assert.equal(a.db.prepare('SELECT oidc_sub FROM users WHERE username = ?').pluck().get('lea'), 'sub-lea');
  assert.equal(a.db.prepare('SELECT COUNT(*) FROM account_requests').pluck().get(), 1);

  // Le même fournisseur, renommé : rien ne change
  assert.equal((await admin.request('PUT', '/api/admin/oidc', { name: 'Maison', password: PASSWORD })).status, 200);
  assert.equal(a.db.prepare('SELECT oidc_sub FROM users WHERE username = ?').pluck().get('lea'), 'sub-lea');

  // Une autre adresse : plus aucun compte relié, plus de demande
  const moved = await admin.request('PUT', '/api/admin/oidc', { issuer: 'https://autre.exemple.test', password: PASSWORD });
  assert.equal(moved.status, 200);
  assert.equal(a.db.prepare('SELECT COUNT(*) FROM users WHERE oidc_sub IS NOT NULL').pluck().get(), 0);
  assert.equal(a.db.prepare('SELECT COUNT(*) FROM account_requests').pluck().get(), 0);
  assert.match(a.logs.join('\n'), /admin_oidc_changed.*unlinked/);
});

test('Session ouverte avec le fournisseur : reconfirmation chez lui, une seule fois', async (t) => {
  const fake = fakeAuthelia({ users: PEOPLE });
  const a = await app(t, { fake, config: OIDC_CONFIG, secret: SECRET });
  const first = await setupAdmin(a);
  assert.ok(first);
  const admin = a.client();
  assert.equal(await signIn(admin, fake, 'adminmfa'), '/#/listes');
  const view = (await admin.get('/api/admin/oidc')).body;
  assert.equal(view.confirmWith, 'provider');
  assert.equal(view.confirmed, false);
  // Sans confirmation chez le fournisseur : refusé, même avec le mot de passe
  const refused = await admin.request('PUT', '/api/admin/oidc', { name: 'Maison', password: PASSWORD });
  assert.equal(refused.status, 403);
  assert.equal(refused.body.confirm, true);

  // Confirmation chez le fournisseur, puis retour sur l'écran
  const start = await admin.request('GET', '/oidc/connexion?administration', undefined, {}, { redirect: 'manual' });
  assert.equal(start.status, 303);
  const back = fake.authorize(start.headers.get('location'), 'adminmfa');
  const ret = await admin.request('GET', `/oidc/retour?code=${back.code}&state=${back.state}`, undefined, {}, { redirect: 'manual' });
  assert.equal(ret.headers.get('location'), '/#/administration/connexion?authelia=confirme');
  assert.equal((await admin.get('/api/admin/oidc')).body.confirmed, true);
  assert.equal((await admin.request('PUT', '/api/admin/oidc', { name: 'Maison' })).status, 200);
  // Valable une fois
  assert.equal((await admin.request('PUT', '/api/admin/oidc', { name: 'Autre' })).status, 403);

  // Un compte qui n'est pas Admin ne peut pas demander cette confirmation
  await addUser(a.db, { username: 'lea', password: 'MotDePasseLea!' });
  const lea = a.client();
  await signIn(lea, fake, 'lea', { link: 'MotDePasseLea!' });
  const leaStart = await lea.request('GET', '/oidc/connexion?administration', undefined, {}, { redirect: 'manual' });
  assert.equal(leaStart.headers.get('location'), '/#/connexion?authelia=erreur');
});

test('Bouton « Tester » : réponse du fournisseur, limites', async (t) => {
  const a = await app(t);
  const admin = await setupAdmin(a);
  const ok = await admin.post('/api/admin/oidc/test', { issuer: ISSUER });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, { ok: true });
  // Rien n'est enregistré par un test
  assert.equal((await admin.get('/api/admin/oidc')).body.settings.issuer, '');

  a.fake.tweak.metadata = { issuer: 'https://ailleurs.test', authorization_endpoint: `${ISSUER}/a`, token_endpoint: `${ISSUER}/t`, jwks_uri: `${ISSUER}/jwks.json`, userinfo_endpoint: `${ISSUER}/u` };
  assert.deepEqual((await admin.post('/api/admin/oidc/test', { issuer: ISSUER })).body, { ok: false, problem: 'issuer' });
  a.fake.tweak.metadata = { issuer: ISSUER, authorization_endpoint: 'https://ailleurs.test/a', token_endpoint: `${ISSUER}/t`, jwks_uri: `${ISSUER}/jwks.json`, userinfo_endpoint: `${ISSUER}/u` };
  assert.deepEqual((await admin.post('/api/admin/oidc/test', { issuer: ISSUER })).body, { ok: false, problem: 'addresses' });
  assert.deepEqual((await admin.post('/api/admin/oidc/test', { issuer: 'https://inconnu.test' })).body, { ok: false, problem: 'unreachable' });
  assert.equal((await admin.post('/api/admin/oidc/test', { issuer: 'ftp://x' })).status, 400);
  // 20 essais par heure
  for (let i = 4; i < 20; i += 1) await admin.post('/api/admin/oidc/test', { issuer: ISSUER });
  assert.equal((await admin.post('/api/admin/oidc/test', { issuer: ISSUER })).status, 429);
});
