// Reconfirmation avant les gestes sensibles d'un Admin sur les comptes
// (audit de sécurité du 12 décembre 2026, SEC-02 ; choix du propriétaire :
// valable 5 minutes). Créer un compte, accepter ou relier une demande de
// compte, changer un rôle, réinitialiser un mot de passe ou une double
// authentification, délier un compte du fournisseur d'identité, changer sa
// façon de se connecter, supprimer un compte : un cookie de session volé ne
// suffit plus, il faut retaper son mot de passe (et son code), ou, pour une
// session ouverte avec le fournisseur d'identité, se reconfirmer chez lui.
//
// Une reconfirmation vaut 5 minutes pour CETTE session seulement (gardée en
// mémoire : un redémarrage de Listo l'oublie, elle est alors redemandée).
//
//   requireAdminConfirmation  à placer devant chaque route sensible : 403
//                             { reconfirm: true, confirmWith, twoFactor }
//                             tant que la session n'est pas reconfirmée
//   POST /api/admin/confirm   { password, code } : reconfirmer (mot de passe)
//
// config.adminReconfirm : toujours vrai en service (jamais lu dans
// l'environnement) ; seuls les tests qui ne portent pas sur ce point le
// mettent à faux (test/helpers.js).

import { createPasswordCheck } from './reconfirm.js';

export const ADMIN_CONFIRM_MS = 5 * 60 * 1000;
// Clé de la reconfirmation par le fournisseur d'identité (server/oidc.js,
// /oidc/connexion?gestion=…) ; jamais confondue avec une demande
// d'assistant IA (les « : » n'y sont pas permis)
export const ADMIN_ACTIONS_KEY = 'administration:comptes';

export function createAdminConfirmation(ctx) {
  const passwordConfirmed = createPasswordCheck(ctx);
  // Session (son identifiant en base, déjà haché) -> fin de validité
  const windows = new Map();
  const prune = () => {
    for (const [key, until] of windows) if (until <= ctx.now()) windows.delete(key);
  };
  const viaProvider = (req) => req.sessionMethod === 'oidc' && !!ctx.oidc;
  const open = (req) => {
    prune();
    windows.set(req.sessionId, ctx.now() + ADMIN_CONFIRM_MS);
  };
  const isOpen = (req) => {
    prune();
    return windows.has(req.sessionId);
  };

  function requireAdminConfirmation(req, res, next) {
    if (ctx.config.adminReconfirm === false || isOpen(req)) return next();
    // Retour du fournisseur d'identité : sa reconfirmation (une fois) ouvre
    // les 5 minutes pour cette session
    if (viaProvider(req) && ctx.oidc.confirmed(ADMIN_ACTIONS_KEY, req.user.id, { consume: true })) {
      open(req);
      return next();
    }
    res.status(403).json({
      error: req.t('administration.reconfirmer.requis'),
      reconfirm: true,
      confirmWith: viaProvider(req) ? 'provider' : 'password',
      twoFactor: req.user.totp_enabled === 1,
    });
  }

  async function confirmRoute(req, res) {
    // Session du fournisseur : la reconfirmation se fait chez lui
    if (viaProvider(req)) return res.status(409).json({ error: req.t('administration.reconfirmer.fournisseur', { provider: ctx.config.oidcName }) });
    if (!(await passwordConfirmed(req, res, 'admin action'))) return;
    open(req);
    ctx.audit('admin_reconfirmed', { admin: req.user.username, ip: req.ip });
    res.json({ ok: true, minutes: ADMIN_CONFIRM_MS / 60000 });
  }

  // Fin d'une session : sa reconfirmation est oubliée
  const forget = (sessionId) => windows.delete(sessionId);

  return { requireAdminConfirmation, confirmRoute, forget, size: () => windows.size };
}
