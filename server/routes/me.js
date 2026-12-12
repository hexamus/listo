// Routes du compte connecté :
//   GET  /api/me              qui suis-je ?
//   POST /api/me/password     changer son mot de passe (l'ancien est demandé)
//   POST /api/me/2fa/enable   commencer l'activation de la 2FA (clé à recopier)
//   GET  /api/me/2fa/qr.png   image du QR code de l'activation en cours
//   POST /api/me/2fa/verify   confirmer l'activation avec un premier code
//   POST /api/me/2fa/disable  désactiver sa 2FA (mot de passe + code)
//   PUT  /api/me/locale       choisir sa langue (« fr », « en », ou null : automatique)

import express from 'express';
import QRCode from 'qrcode';
import { hashPassword, verifyPassword, passwordProblem, PASSWORD_MAX } from '../passwords.js';
import { startSession, revokeAllSessions, closeOtherSessions, attemptKeys, publicUser, passwordLoginAllowed, mustSetupTwoFactor } from '../auth.js';
import { isLocale } from '../../public/js/i18n.js';
import { accountRole } from '../../public/js/access.js';
import { generateTotpSecret, toBase32, otpauthUri } from '../totp.js';
import {
  sealTotpSecret, openTotpSecret, useTotpCode, createRecoveryCodes, checkSecondFactor, disableTwoFactor,
} from '../twofactor.js';

const BLOCKED = 'comptes.tropDeTentatives'; // nom du texte

export function meRoutes(ctx) {
  const router = express.Router();
  const { db, limiter, audit } = ctx;
  const reloadUser = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);

  // accountRequests (Admin, connexion avec le fournisseur d'identité) : nombre de demandes de
  // compte en attente, pour la pastille de Réglages › Administration (sans
  // celles qui attendent la confirmation d'un Admin : rien à faire pour l'Admin)
  const pendingRequests = ctx.db.prepare("SELECT COUNT(*) FROM account_requests WHERE status = 'pending' AND link_user_id IS NULL").pluck();
  router.get('/me', (req, res) => {
    const user = publicUser(req.user, ctx.config, { method: req.sessionMethod });
    if (ctx.oidc && accountRole(req.user) === 'admin') user.accountRequests = pendingRequests.get();
    res.json({ user });
  });

  // Langue du compte (Mon compte › Langue) : « fr », « en », ou null pour
  // automatique. Enregistrée sur le compte : la même sur tous ses appareils.
  router.put('/me/locale', (req, res) => {
    const { locale } = req.body ?? {};
    if (locale !== null && !isLocale(locale)) return res.status(400).json({ error: req.t('comptes.langue.inconnue') });
    db.prepare('UPDATE users SET locale = ? WHERE id = ?').run(locale, req.user.id);
    res.json({ locale });
  });

  // Changement de mot de passe. Toutes les sessions du compte sont fermées
  // (les autres appareils devront se reconnecter), puis une nouvelle session
  // est ouverte pour l'appareil qui a fait le changement.
  // Session ouverte avec le fournisseur d'identité : le mot de passe et la double
  // authentification se gèrent chez le fournisseur d'identité, pas ici (décision du
  // 15 novembre 2026) ; refusé aussi par le serveur, pas seulement masqué.
  // De même pour un compte « … seulement » (passwordLoginAllowed : choisi
  // par l'Admin), quelle que soit la session
  router.use(['/me/password', '/me/2fa'], (req, res, next) => {
    if (req.sessionMethod === 'oidc' || !passwordLoginAllowed(req.user, ctx.config)) return res.status(403).json({ error: req.t('comptes.fournisseur.gere', { provider: ctx.config.oidcName }) });
    next();
  });

  router.post('/me/password', async (req, res) => {
    const { currentPassword, newPassword } = req.body ?? {};
    const keys = attemptKeys(req, req.user.username);
    if (limiter.isBlocked(keys)) return res.status(429).json({ error: req.t(BLOCKED) });

    const problem = passwordProblem(newPassword, { username: req.user.username });
    if (problem) return res.status(400).json({ error: req.t(problem.key, problem.params) });

    limiter.fail(keys); // compté d'avance, remis à zéro en cas de succès
    if (!(await verifyPassword(currentPassword, req.user.password_hash))) {
      audit('password_refused', { user: req.user.username, ip: req.ip });
      return res.status(403).json({ error: req.t('comptes.motDePasse.actuelIncorrect') });
    }
    limiter.reset(keys);

    // Mot de passe donné par un Admin : il faut vraiment en choisir un autre
    if (req.user.must_change_password === 1 && newPassword === currentPassword) {
      return res.status(400).json({ error: req.t('comptes.motDePasse.different') });
    }

    const hash = await hashPassword(newPassword);
    // Compte relu après les calculs du mot de passe : passé en « … seulement »
    // ou désactivé entre-temps par un Admin, plus de mot de passe ni de session
    const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!fresh || fresh.active !== 1 || !passwordLoginAllowed(fresh, ctx.config)) {
      return res.status(403).json({ error: req.t('comptes.fournisseur.gere', { provider: ctx.config.oidcName }) });
    }
    db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(hash, req.user.id);
    revokeAllSessions(ctx, req.user.id, 'password changed');
    startSession(ctx, res, req.user.id);
    audit('password_changed', { user: req.user.username, ip: req.ip });
    res.json({ ok: true });
  });

  // Étape 1 de l'activation : un nouveau secret est créé (pas encore actif)
  // et renvoyé en texte, pour une saisie à la main dans l'application
  // d'authentification. Le QR code à scanner est l'image /api/me/2fa/qr.png.
  router.post('/me/2fa/enable', async (req, res) => {
    if (req.user.totp_enabled === 1) return res.status(409).json({ error: req.t('comptes.deuxFacteurs.dejaActive') });
    const secret = generateTotpSecret();
    db.prepare('UPDATE users SET totp_secret = ?, totp_last_step = NULL WHERE id = ?')
      .run(sealTotpSecret(ctx, req.user.id, secret), req.user.id);
    const uri = otpauthUri(secret, req.user.username);
    res.json({ secret: toBase32(secret), uri });
  });

  // Image du QR code de l'activation en cours (PNG). Servie par Listo
  // lui-même, pour que la politique de sécurité (CSP) reste stricte : aucune
  // image « data: » n'est autorisée dans la page.
  router.get('/me/2fa/qr.png', async (req, res) => {
    const user = reloadUser(req.user.id);
    if (user.totp_enabled === 1 || !user.totp_secret) {
      return res.status(404).json({ error: req.t('comptes.deuxFacteurs.aucuneActivation') });
    }
    const uri = otpauthUri(openTotpSecret(ctx, user), user.username);
    const png = await QRCode.toBuffer(uri, { type: 'png', margin: 1, width: 320 });
    res.type('png').send(png);
  });

  // Étape 2 de l'activation : le mot de passe actuel (relecture de sécurité
  // du 8 décembre 2026 : une session seule ne suffit plus, sinon quelqu'un
  // qui a eu le téléphone déverrouillé pouvait activer la double
  // authentification et bloquer le titulaire) et le premier code, qui prouve
  // que l'application d'authentification est bien réglée. Les 10 codes de
  // secours sont alors créés et affichés, une seule fois.
  router.post('/me/2fa/verify', async (req, res) => {
    const first = reloadUser(req.user.id);
    if (first.totp_enabled === 1) return res.status(409).json({ error: req.t('comptes.deuxFacteurs.dejaActive') });
    if (!first.totp_secret) return res.status(400).json({ error: req.t('comptes.deuxFacteurs.demanderQr') });

    const keys = attemptKeys(req, first.username, { code: true });
    if (limiter.isBlocked(keys)) return res.status(429).json({ error: req.t(BLOCKED) });
    limiter.fail(keys); // compté d'avance, remis à zéro en cas de succès
    const password = req.body?.password;
    const passwordOk = typeof password === 'string' && password.length <= PASSWORD_MAX
      && await verifyPassword(password, first.password_hash);
    if (!passwordOk) {
      audit('2fa_enable_refused', { user: first.username, reason: 'wrong password', ip: req.ip });
      return res.status(403).json({ error: req.t('comptes.motDePasse.actuelIncorrect') });
    }
    // Compte relu après le calcul : dernier code utilisé, activation faite entre-temps
    const user = reloadUser(req.user.id);
    if (user.totp_enabled === 1 || !user.totp_secret) return res.status(409).json({ error: req.t('comptes.deuxFacteurs.dejaActive') });
    if (!useTotpCode(ctx, user.id, openTotpSecret(ctx, user), user.totp_last_step, req.body?.code)) {
      return res.status(400).json({ error: req.t('comptes.deuxFacteurs.codeIncorrect') });
    }
    limiter.reset(keys);

    db.prepare('UPDATE users SET totp_enabled = 1 WHERE id = ?').run(user.id);
    const recoveryCodes = createRecoveryCodes(ctx, user.id);
    // Les autres appareils devront se reconnecter, avec le code (SEC-06)
    const closed = closeOtherSessions(ctx, user.id, req.sessionId);
    audit('2fa_enabled', { user: user.username, ip: req.ip, ...(closed ? { closed_sessions: closed } : {}) });
    res.json({ recoveryCodes });
  });

  // Désactivation de sa propre 2FA : mot de passe ET code (de l'application
  // ou de secours) demandés.
  router.post('/me/2fa/disable', async (req, res) => {
    const { password, code } = req.body ?? {};
    if (req.user.totp_enabled !== 1) return res.status(409).json({ error: req.t('comptes.deuxFacteurs.inactive') });
    // Double authentification imposée aux Admin qui se connectent avec leur
    // mot de passe (SEC-03, server/auth.js) : elle ne se retire pas tant que
    // le compte est Admin. Pour en changer de téléphone : un autre Admin la
    // réinitialise, ou la commande de secours ; elle est redemandée ensuite.
    if (mustSetupTwoFactor({ ...req.user, totp_enabled: 0 }, 'password', ctx.config)) {
      return res.status(409).json({ error: req.t('comptes.deuxFacteurs.obligatoireAdmin') });
    }

    const keys = attemptKeys(req, req.user.username, { code: true });
    if (limiter.isBlocked(keys)) return res.status(429).json({ error: req.t(BLOCKED) });
    limiter.fail(keys); // compté d'avance, remis à zéro en cas de succès

    const passwordOk = await verifyPassword(password, req.user.password_hash);
    // Le compte est relu juste avant de vérifier le code (dernier code utilisé)
    const codeOk = passwordOk && checkSecondFactor(ctx, reloadUser(req.user.id), code);
    if (!codeOk) {
      audit('2fa_disable_refused', { user: req.user.username, ip: req.ip });
      return res.status(403).json({ error: req.t('comptes.deuxFacteurs.refus') });
    }
    limiter.reset(keys);

    disableTwoFactor(ctx, req.user.id);
    // Les autres appareils sont déconnectés (SEC-06) : une session restée
    // ouverte ailleurs ne profite pas du retrait
    const closed = closeOtherSessions(ctx, req.user.id, req.sessionId);
    audit('2fa_disabled', { user: req.user.username, ip: req.ip, ...(closed ? { closed_sessions: closed } : {}) });
    res.json({ ok: true });
  });

  return router;
}
