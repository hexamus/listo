// Mot de passe (et code 2FA) redemandés avant un geste sensible : accord
// d'un assistant IA, élargissement d'une connexion, réglage de la connexion
// par fournisseur d'identité (Administration › Connexion, 9 décembre 2026).
// Même limitation des tentatives que la connexion (5 échecs en 15 min).
//
// passwordConfirmed(req, res, step) renvoie true, ou a déjà répondu (400,
// 403 ou 429). step : étape écrite dans le journal (en anglais). Les
// messages viennent de l'écran « Autoriser un assistant IA »
// (public/js/i18n/fr/autorisation.js), communs à ces écrans.

import { verifyPassword, PASSWORD_MAX } from './passwords.js';
import { attemptKeys } from './auth.js';
import { checkSecondFactor } from './twofactor.js';

const BLOCKED = 'autorisation.tropDeTentatives';

export function createPasswordCheck(ctx) {
  const { limiter, audit } = ctx;
  return async function passwordConfirmed(req, res, step) {
    const { password, code } = req.body ?? {};
    const user = req.user;
    if (typeof password !== 'string' || !password || password.length > PASSWORD_MAX) {
      res.status(400).json({ error: req.t('autorisation.saisirMotDePasse') });
      return false;
    }
    if (user.totp_enabled === 1 && (typeof code !== 'string' || !code.trim())) {
      res.status(400).json({ error: req.t('autorisation.saisirCode') });
      return false;
    }
    const keys = attemptKeys(req, user.username, { code: user.totp_enabled === 1 });
    if (limiter.isBlocked(keys)) {
      audit('login_blocked', { user: user.username, ip: req.ip, step });
      res.status(429).json({ error: req.t(BLOCKED) });
      return false;
    }
    limiter.fail(keys); // compté d'avance, remis à zéro en cas de succès
    if (!(await verifyPassword(password, user.password_hash))) {
      audit('password_refused', { user: user.username, ip: req.ip, step });
      res.status(403).json({ error: req.t('autorisation.motDePasseIncorrect') });
      return false;
    }
    if (user.totp_enabled === 1 && !checkSecondFactor(ctx, user, code)) {
      audit('login_failure', { user: user.username, ip: req.ip, step: `${step}, 2fa` });
      res.status(403).json({ error: req.t('autorisation.codeIncorrect') });
      return false;
    }
    limiter.reset(keys);
    return true;
  };
}
