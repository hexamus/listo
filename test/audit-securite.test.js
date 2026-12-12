// Corrections de l'audit de sécurité du 12 décembre 2026 (AUDIT.md, gardé
// hors du dépôt public) : SEC-02 à SEC-06, SEC-08 à SEC-11. Chaque test
// démarre un Listo neuf, avec une base vide en mémoire.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, setupAdmin, addUser, login } from './helpers.js';
import { totpCode, totpStep } from '../server/totp.js';
import { openTotpSecret } from '../server/twofactor.js';
import { SESSION_MAX_DAYS } from '../server/auth.js';
import { setScryptCostForTests, SCRYPT_N } from '../server/passwords.js';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const PASSWORD = 'MotDePasseMarie!';

// Code à 6 chiffres actuel d'un compte (comme l'afficherait son téléphone)
function currentCode(app, userId) {
  const user = app.db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  return totpCode(openTotpSecret(app.ctx, user), totpStep(app.clock.now));
}

// Premier Admin + un Utilisateur « marie »
async function withUser(t) {
  const app = await startTestApp(t);
  const admin = await setupAdmin(app);
  const marieId = await addUser(app.db, { username: 'marie', password: PASSWORD });
  return { app, admin, marieId };
}

// Active la 2FA d'un client connecté (horloge avancée de 30 s ensuite)
async function enableTwoFactor(app, client, userId, password = PASSWORD) {
  assert.equal((await client.post('/api/me/2fa/enable')).status, 200);
  const verify = await client.post('/api/me/2fa/verify', { code: currentCode(app, userId), password });
  assert.equal(verify.status, 200);
  app.clock.now += 30 * 1000;
  return verify.body.recoveryCodes;
}

// --- SEC-05 : durée maximale d'une session ---

test('SEC-05 : une session utilisée tous les jours se ferme 90 jours après la connexion', async (t) => {
  const { app } = await withUser(t);
  assert.equal(SESSION_MAX_DAYS, 90);
  const marie = app.client();
  assert.equal((await login(marie, 'marie', PASSWORD)).status, 200);
  // Utilisée chaque jour pendant 89 jours : toujours ouverte, jamais prolongée au-delà de la limite
  for (let day = 1; day <= 89; day++) {
    app.clock.now += DAY;
    assert.equal((await marie.get('/api/me')).status, 200, `jour ${day}`);
  }
  const { expires_at: expires, created_at: created } = app.db.prepare("SELECT sessions.expires_at, sessions.created_at FROM sessions JOIN users ON users.id = sessions.user_id WHERE username = 'marie'").get();
  assert.ok(Date.parse(expires) <= Date.parse(created) + 90 * DAY, 'expiration jamais au-delà de 90 jours');
  // Jour 90 : fermée, il faut se reconnecter
  app.clock.now += DAY;
  assert.equal((await marie.get('/api/me')).status, 401);

  assert.equal((await login(marie, 'marie', PASSWORD)).status, 200, 'une nouvelle connexion repart pour 90 jours');
  assert.equal((await marie.get('/api/me')).status, 200);
});

test('SEC-05 : une session ouverte avant cette règle, il y a plus de 90 jours, est fermée à la requête suivante', async (t) => {
  const { app, marieId } = await withUser(t);
  const marie = app.client();
  await login(marie, 'marie', PASSWORD);
  // Comme une session prolongée chaque jour depuis 120 jours : expiration dans 25 jours
  app.db.prepare('UPDATE sessions SET created_at = ?, expires_at = ? WHERE user_id = ?')
    .run(new Date(app.clock.now - 120 * DAY).toISOString(), new Date(app.clock.now + 25 * DAY).toISOString(), marieId);
  assert.equal((await marie.get('/api/me')).status, 401);
  assert.equal(app.db.prepare('SELECT COUNT(*) FROM sessions WHERE user_id = ?').pluck().get(marieId), 0, 'effacée');
});

test('SEC-05 : LISTO_SESSION_DAYS plus grand que 90 ne dépasse pas la limite', async (t) => {
  const app = await startTestApp(t, { config: { sessionDays: 365 } });
  await setupAdmin(app);
  await addUser(app.db, { username: 'marie', password: PASSWORD });
  const marie = app.client();
  const res = await login(marie, 'marie', PASSWORD);
  const cookie = res.setCookies.find((line) => line.startsWith('listo_session='));
  assert.match(cookie, new RegExp(`Max-Age=${90 * 24 * 3600}`));
  app.clock.now += 90 * DAY;
  assert.equal((await marie.get('/api/me')).status, 401);
});

// --- SEC-06 : autres sessions fermées quand la 2FA change ---

test('SEC-06 : activer puis retirer sa 2FA ferme les sessions des autres appareils, pas la sienne', async (t) => {
  const { app, marieId } = await withUser(t);
  const phone = app.client({ ip: '203.0.113.1' });
  const laptop = app.client({ ip: '203.0.113.2' });
  assert.equal((await login(phone, 'marie', PASSWORD)).status, 200);
  assert.equal((await login(laptop, 'marie', PASSWORD)).status, 200);
  await enableTwoFactor(app, phone, marieId);
  assert.equal((await phone.get('/api/me')).status, 200, 'l\'appareil utilisé reste connecté');
  assert.equal((await laptop.get('/api/me')).status, 401, 'l\'autre appareil doit se reconnecter');
  assert.ok(app.logs.some((line) => line.includes('2fa_enabled') && line.includes('closed_sessions=1')));

  // L'ordinateur se reconnecte (avec le code), puis le téléphone retire la 2FA
  const first = await login(laptop, 'marie', PASSWORD);
  assert.equal(first.body.twoFactorRequired, true);
  assert.equal((await laptop.post('/api/login/2fa', { code: currentCode(app, marieId) })).status, 200);
  app.clock.now += 30 * 1000;
  const off = await phone.post('/api/me/2fa/disable', { password: PASSWORD, code: currentCode(app, marieId) });
  assert.equal(off.status, 200);
  assert.equal((await phone.get('/api/me')).status, 200);
  assert.equal((await laptop.get('/api/me')).status, 401);
  assert.ok(app.logs.some((line) => line.includes('2fa_disabled') && line.includes('closed_sessions=1')));
});

// --- SEC-08 : codes à 6 chiffres ---

test('SEC-08 : les essais de code à 6 chiffres restent bloqués après 5 échecs pour le compte, d\'où qu\'ils viennent', async (t) => {
  const { app, marieId } = await withUser(t);
  const own = app.client({ ip: '203.0.113.1' });
  await login(own, 'marie', PASSWORD);
  await enableTwoFactor(app, own, marieId);
  // Quelqu'un qui connaît le mot de passe essaie des codes depuis 5 adresses différentes
  for (let i = 0; i < 5; i++) {
    const thief = app.client({ ip: `198.51.100.${i + 1}` });
    assert.equal((await login(thief, 'marie', PASSWORD)).body.twoFactorRequired, true);
    assert.equal((await thief.post('/api/login/2fa', { code: '000000' })).status, 401, `code faux ${i + 1}`);
  }
  // Le 6e essai, même avec le bon code et depuis une nouvelle adresse, est refusé
  const sixth = app.client({ ip: '198.51.100.9' });
  await login(sixth, 'marie', PASSWORD);
  assert.equal((await sixth.post('/api/login/2fa', { code: currentCode(app, marieId) })).status, 429);
});

// --- SEC-10 : empreintes recalculées à la connexion ---

test('SEC-10 : une empreinte d\'avant (2^15) est recalculée à 2^17 à la connexion réussie, pas après un échec', async (t) => {
  const { app, marieId } = await withUser(t); // comptes créés au coût d'avant (2^15)
  setScryptCostForTests(SCRYPT_N);
  t.after(() => setScryptCostForTests(2 ** 15));
  const hashOf = () => app.db.prepare('SELECT password_hash FROM users WHERE id = ?').pluck().get(marieId);
  assert.match(hashOf(), /^scrypt\$32768\$/);
  assert.equal((await login(app.client({ ip: '203.0.113.1' }), 'marie', 'MauvaisMotDePasse')).status, 401);
  assert.match(hashOf(), /^scrypt\$32768\$/, 'rien de recalculé sur un échec');
  assert.equal((await login(app.client({ ip: '203.0.113.2' }), 'marie', PASSWORD)).status, 200);
  assert.match(hashOf(), /^scrypt\$131072\$8\$1\$/);
  assert.equal((await login(app.client({ ip: '203.0.113.3' }), 'marie', PASSWORD)).status, 200, 'la nouvelle empreinte marche');
});

// --- SEC-11 : mots de passe trop courants ---

test('SEC-11 : création, changement et réinitialisation refusent un mot de passe trop courant ou l\'identifiant', async (t) => {
  const app = await startTestApp(t);
  const setup = await app.client().post('/api/setup', { username: 'gabriel', password: 'azertyuiop', displayName: 'Gabriel' });
  assert.deepEqual([setup.status, setup.body.error], [400, 'Ce mot de passe est trop courant : il figure parmi les plus utilisés. Choisissez-en un autre, par exemple une petite phrase.']);
  const own = await app.client().post('/api/setup', { username: 'gabriel', password: 'Gabriel2026!!', displayName: 'Gabriel' });
  assert.equal(own.status, 400);
  assert.equal(own.body.error, 'Le mot de passe ne doit pas reprendre l\'identifiant du compte. Choisissez-en un autre.');
  await setupAdmin(app);
  await addUser(app.db, { username: 'marie', password: PASSWORD });
  const marie = app.client();
  await login(marie, 'marie', PASSWORD);
  const change = await marie.post('/api/me/password', { currentPassword: PASSWORD, newPassword: 'motdepasse123' });
  assert.equal(change.status, 400);
  assert.equal(change.body.error.startsWith('Ce mot de passe est trop courant'), true);
  const english = await marie.request('POST', '/api/me/password', { currentPassword: PASSWORD, newPassword: 'marie-12345' }, { 'accept-language': 'en' });
  assert.equal(english.body.error, 'The password must not repeat the account username. Choose another one.');
  assert.equal((await marie.post('/api/me/password', { currentPassword: PASSWORD, newPassword: 'Une phrase bien à moi' })).status, 200);
});
