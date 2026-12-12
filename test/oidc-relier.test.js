// Compte Admin pas encore relié au fournisseur d'identité (8 décembre 2026) :
// à la première connexion par le fournisseur, Listo demande une seule fois le
// mot de passe Listo de ce compte (écran « Relier votre compte », POST
// /api/login/relier) avant de le relier. Sans cela, quelqu'un qui obtiendrait
// chez le fournisseur un compte du même nom qu'un Admin entrerait comme Admin.
// Les autres comptes sont toujours reliés d'office par leur identifiant.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupAdmin, addUser } from './helpers.js';
import { fakeAuthelia, oidcApp, signIn, PEOPLE } from './oidc-helpers.js';

const journal = (app, event) => app.logs.filter((line) => line.includes('[journal]') && line.includes(` ${event} `));
const subOf = (app, username) => app.db.prepare('SELECT oidc_sub FROM users WHERE username = ?').get(username).oidc_sub;

test('Admin pas encore relié : jamais relié d\'office, l\'écran « Relier votre compte » est demandé, sans session', async (t) => {
  const fake = fakeAuthelia({ users: PEOPLE });
  const app = await oidcApp(t, fake);
  await setupAdmin(app);
  const browser = app.client();
  assert.equal(await signIn(browser, fake, 'adminmfa', { link: false }), '/#/connexion?authelia=relier');
  assert.equal(subOf(app, 'gabriel'), null, 'pas relié avant le mot de passe');
  assert.equal((await browser.get('/api/me')).status, 401, 'pas de session');
  assert.ok([...browser.jar.keys()].some((name) => name.endsWith('listo_oidc_lien')), 'liaison en attente dans ce navigateur');
  assert.equal(journal(app, 'oidc_link_password_requested').length, 1);
  assert.equal(journal(app, 'account_linked_oidc').length, 0);
});

test('bon mot de passe : compte relié, session « oidc » ouverte, journal ; la fois suivante, plus de mot de passe', async (t) => {
  const fake = fakeAuthelia({ users: PEOPLE });
  const app = await oidcApp(t, fake);
  await setupAdmin(app);
  const browser = app.client();
  assert.equal(await signIn(browser, fake, 'adminmfa', { link: false }), '/#/connexion?authelia=relier');
  const res = await browser.post('/api/login/relier', { password: 'MotDePasseAdmin!' });
  assert.equal(res.status, 200);
  assert.equal(res.body.user.username, 'gabriel');
  assert.equal(res.body.user.loginMethod, 'oidc');
  assert.equal(res.body.returnTo, null);
  assert.equal(subOf(app, 'gabriel'), 'sub-admin');
  assert.equal((await browser.get('/api/me')).status, 200);
  assert.equal(app.db.prepare("SELECT method FROM sessions ORDER BY rowid DESC LIMIT 1").get().method, 'oidc');
  assert.match(journal(app, 'account_linked_oidc')[0], /user="gabriel".*step="password confirmed"/);
  assert.ok(!app.logs.some((line) => line.includes('MotDePasseAdmin!')), 'jamais le mot de passe dans les journaux');
  // Lien à usage unique : déjà servi
  assert.equal((await browser.post('/api/login/relier', { password: 'MotDePasseAdmin!' })).status, 401);
  // Fois suivante : reconnu par son sub, sans mot de passe
  assert.equal(await signIn(app.client(), fake, 'adminmfa', { link: false }), '/#/listes');
});

test('mauvais mot de passe : refusé, rien de relié ; liaison oubliée après 5 essais ; limite des tentatives du compte', async (t) => {
  const fake = fakeAuthelia({ users: PEOPLE });
  const app = await oidcApp(t, fake);
  await setupAdmin(app);
  const browser = app.client();
  assert.equal(await signIn(browser, fake, 'adminmfa', { link: false }), '/#/connexion?authelia=relier');
  assert.equal((await browser.post('/api/login/relier', {})).status, 400, 'mot de passe absent');
  for (let i = 0; i < 5; i += 1) {
    const res = await browser.post('/api/login/relier', { password: `Faux-${i}` });
    assert.equal(res.status, 401);
    assert.equal(res.body.error, 'Mot de passe incorrect.');
  }
  assert.equal(subOf(app, 'gabriel'), null);
  assert.equal((await browser.post('/api/login/relier', { password: 'MotDePasseAdmin!' })).status, 401, 'liaison oubliée après 5 essais');
  assert.equal(journal(app, 'oidc_link_refused').length, 5);
  // Nouvelle liaison, même avec le bon mot de passe : la limite des
  // tentatives (comme la connexion par mot de passe) bloque
  const again = app.client();
  assert.equal(await signIn(again, fake, 'adminmfa', { link: false }), '/#/connexion?authelia=relier');
  assert.equal((await again.post('/api/login/relier', { password: 'MotDePasseAdmin!' })).status, 429);
  assert.equal(subOf(app, 'gabriel'), null);
  // Et la connexion par mot de passe de ce compte compte les mêmes échecs
  assert.equal((await app.client().post('/api/login', { username: 'gabriel', password: 'MotDePasseAdmin!' })).status, 429);
});

test('quelqu\'un du même nom chez le fournisseur (autre sub), sans le mot de passe : n\'entre pas', async (t) => {
  const fake = fakeAuthelia({ users: { ...PEOPLE, faux: { sub: 'sub-pirate', username: 'gabriel', name: 'Pas Gabriel' } } });
  const app = await oidcApp(t, fake);
  await setupAdmin(app);
  const browser = app.client();
  assert.equal(await signIn(browser, fake, 'faux', { link: 'devine' }), 'relier:401');
  assert.equal(subOf(app, 'gabriel'), null);
  assert.equal((await browser.get('/api/me')).status, 401);
  // Le vrai Admin relie ensuite son compte ; le faux reste dehors
  assert.equal(await signIn(app.client(), fake, 'adminmfa'), '/#/listes');
  assert.equal(subOf(app, 'gabriel'), 'sub-admin');
  assert.equal(await signIn(app.client(), fake, 'faux', { link: false }), '/#/connexion?authelia=refuse');
});

test('double authentification Listo activée et pas faite chez le fournisseur : le code à 6 chiffres suit le mot de passe', async (t) => {
  const fake = fakeAuthelia({ users: PEOPLE });
  const app = await oidcApp(t, fake);
  await setupAdmin(app);
  app.db.prepare("UPDATE users SET totp_enabled = 1, totp_secret = 'x' WHERE username = 'gabriel'").run();
  const browser = app.client();
  assert.equal(await signIn(browser, fake, 'admin2fa', { link: false }), '/#/connexion?authelia=relier');
  const res = await browser.post('/api/login/relier', { password: 'MotDePasseAdmin!' });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { twoFactorRequired: true });
  assert.equal((await browser.get('/api/me')).status, 401, 'pas de session avant le code');
  assert.ok([...browser.jar.keys()].some((name) => name.endsWith('listo_2fa')));
});

test('liaison expirée (10 minutes), absente ou venue d\'un autre navigateur : 401, rien de relié', async (t) => {
  const fake = fakeAuthelia({ users: PEOPLE });
  const app = await oidcApp(t, fake);
  await setupAdmin(app);
  assert.equal((await app.client().post('/api/login/relier', { password: 'MotDePasseAdmin!' })).status, 401, 'sans liaison');
  const browser = app.client();
  assert.equal(await signIn(browser, fake, 'adminmfa', { link: false }), '/#/connexion?authelia=relier');
  assert.equal((await app.client().post('/api/login/relier', { password: 'MotDePasseAdmin!' })).status, 401, 'autre navigateur');
  app.clock.now += 10 * 60 * 1000 + 1;
  assert.equal((await browser.post('/api/login/relier', { password: 'MotDePasseAdmin!' })).status, 401, 'expirée');
  assert.equal(subOf(app, 'gabriel'), null);
  assert.equal(app.ctx.oidc.linkCount(), 0);
});

test('requête d\'un autre site (sans en-tête Origin de Listo) : refusée avant tout', async (t) => {
  const fake = fakeAuthelia({ users: PEOPLE });
  const app = await oidcApp(t, fake);
  await setupAdmin(app);
  const browser = app.client({ origin: 'https://ailleurs.test' });
  // Le départ et le retour sont des pages (GET) : l'origine n'y compte pas
  assert.equal(await signIn(browser, fake, 'adminmfa', { link: false }), '/#/connexion?authelia=relier');
  assert.equal((await browser.post('/api/login/relier', { password: 'MotDePasseAdmin!' })).status, 403);
  assert.equal(subOf(app, 'gabriel'), null);
});

test('déjà relié entre-temps à un autre compte du fournisseur : 409, rien de changé ; compte désactivé : refusé', async (t) => {
  const fake = fakeAuthelia({ users: PEOPLE });
  const app = await oidcApp(t, fake);
  await setupAdmin(app);
  const browser = app.client();
  assert.equal(await signIn(browser, fake, 'adminmfa', { link: false }), '/#/connexion?authelia=relier');
  app.db.prepare("UPDATE users SET oidc_sub = 'sub-autre-chose' WHERE username = 'gabriel'").run();
  assert.equal((await browser.post('/api/login/relier', { password: 'MotDePasseAdmin!' })).status, 409);
  assert.equal(subOf(app, 'gabriel'), 'sub-autre-chose');
  assert.equal((await browser.get('/api/me')).status, 401);

  // Admin désactivé : jamais l'écran « Relier », refusé tout de suite
  await addUser(app.db, { username: 'lea', password: 'MotDePasse-lea', role: 'admin', active: 0 });
  assert.equal(await signIn(app.client(), fake, 'lea', { link: false }), '/#/connexion?authelia=refuse');
  assert.equal(subOf(app, 'lea'), null);
});

test('SEC-04 : Utilisateur et Invité qui se connectent avec leur mot de passe tapent aussi une fois leur mot de passe Listo', async (t) => {
  const fake = fakeAuthelia({ users: PEOPLE });
  const app = await oidcApp(t, fake);
  await setupAdmin(app);
  await addUser(app.db, { username: 'lea', password: 'MotDePasse-lea' });
  const browser = app.client();
  assert.equal(await signIn(browser, fake, 'lea', { link: false }), '/#/connexion?authelia=relier');
  assert.equal(subOf(app, 'lea'), null, 'pas relié avant le mot de passe');
  assert.equal((await browser.get('/api/me')).status, 401);
  assert.equal((await browser.post('/api/login/relier', { password: 'MotDePasseAdmin!' })).status, 401, 'mot de passe d\'un autre compte');
  assert.equal(subOf(app, 'lea'), null);
  const ok = await browser.post('/api/login/relier', { password: 'MotDePasse-lea' });
  assert.equal(ok.status, 200);
  assert.equal(subOf(app, 'lea'), 'sub-lea');
  assert.equal((await browser.get('/api/me')).body.user.loginMethod, 'oidc');
  assert.equal(journal(app, 'oidc_link_password_requested').length, 1);
  // Une fois relié : plus jamais de mot de passe demandé
  assert.equal(await signIn(app.client(), fake, 'lea', { link: false }), '/#/listes');

  // Invité : même règle
  const guestFake = fakeAuthelia({ users: { invite: { sub: 'sub-invite', username: 'invite', name: 'Invité' } } });
  const other = await oidcApp(t, guestFake);
  await setupAdmin(other);
  await addUser(other.db, { username: 'invite', password: 'MotDePasse-invite', guest: 1 });
  assert.equal(await signIn(other.client(), guestFake, 'invite', { link: false }), '/#/connexion?authelia=relier');
  assert.equal(await signIn(other.client(), guestFake, 'invite', { link: 'MotDePasse-invite' }), '/#/listes');
  assert.equal(subOf(other, 'invite'), 'sub-invite');
});

test('SEC-04 : un compte « … seulement » (sans mot de passe utilisable) reste relié d\'office par son identifiant', async (t) => {
  const fake = fakeAuthelia({ users: PEOPLE });
  const app = await oidcApp(t, fake);
  await setupAdmin(app);
  await addUser(app.db, { username: 'lea', password: 'MotDePasse-lea' });
  app.db.prepare("UPDATE users SET sso_only = 1 WHERE username = 'lea'").run();
  assert.equal(await signIn(app.client(), fake, 'lea', { link: false }), '/#/listes');
  assert.equal(subOf(app, 'lea'), 'sub-lea');
  assert.equal(journal(app, 'oidc_link_password_requested').length, 0);
});

test('Admin confié au fournisseur (« … seulement » ou LISTO_LOCAL_LOGIN=off, souvent sans mot de passe connu) : relié d\'office, comme avant', async (t) => {
  const fake = fakeAuthelia({ users: PEOPLE });
  const app = await oidcApp(t, fake);
  await setupAdmin(app);
  await addUser(app.db, { username: 'lea', password: 'MotDePasse-lea', role: 'admin' });
  app.db.prepare("UPDATE users SET sso_only = 1 WHERE username = 'lea'").run();
  assert.equal(await signIn(app.client(), fake, 'lea', { link: false }), '/#/listes');
  assert.equal(subOf(app, 'lea'), 'sub-lea');

  const off = await oidcApp(t, fake, { localLogin: false });
  await setupAdmin(off);
  const browser = off.client();
  assert.equal(await signIn(browser, fake, 'adminmfa', { link: false }), '/#/listes');
  assert.equal(subOf(off, 'gabriel'), 'sub-admin');
  assert.equal((await browser.get('/api/me')).body.user.loginMethod, 'oidc');
  assert.equal(journal(app, 'oidc_link_password_requested').length + journal(off, 'oidc_link_password_requested').length, 0);
});
