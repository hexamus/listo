// « Exporter mes données » (Mon compte › Mes données) :
//
//   GET  /api/me/export            ce que contiendra le fichier (nombres),
//                                  et comment se reconfirmer
//   POST /api/me/export/ticket     { password, code, photos } (ou { photos }
//                                  après une confirmation chez le fournisseur
//                                  d'identité) : un ticket de téléchargement,
//                                  à usage unique, valable 60 secondes
//   POST /api/me/export/download   formulaire { ticket } : le fichier .zip,
//                                  fabriqué au fil de l'eau
//
// Pourquoi un ticket puis un formulaire : le fichier est téléchargé par le
// navigateur lui-même (barre de téléchargement, aucune copie en mémoire du
// téléphone), et le mot de passe n'est envoyé qu'une fois, en JSON. Le
// ticket n'apparaît jamais dans une adresse (ni dans les journaux du
// serveur mandataire) : il voyage dans le corps du formulaire. Il est gardé
// en mémoire, haché, lié au compte et à la session.
//
// Limites : mot de passe et code (ou confirmation chez le fournisseur)
// avant chaque export ; 5 exports par heure et par compte, comptés à la
// remise du ticket. Journal : data_exported (compte, avec ou sans photos,
// adresse IP), jamais le contenu.

import express from 'express';
import crypto from 'node:crypto';
import { createPasswordCheck } from '../reconfirm.js';
import { exportSummary, writeExport } from '../export.js';
import { requestLocale } from '../locale.js';

export const EXPORTS_PER_HOUR = 5;
export const TICKET_MS = 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
// Clé de la reconfirmation chez le fournisseur d'identité
// (/oidc/connexion?export) ; les « : » la distinguent d'une demande
// d'assistant IA
export const EXPORT_CONFIRM_KEY = 'export:donnees';
const SCREEN = '/#/reglages/compte/export';

const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');

// Nom du fichier : listo-export-AAAA-MM-JJ.zip (date du serveur)
export function exportFileName(now) {
  const pad = (n) => String(n).padStart(2, '0');
  return `listo-export-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.zip`;
}

export function exportRoutes(ctx) {
  const router = express.Router();
  const passwordConfirmed = createPasswordCheck(ctx);
  const tickets = new Map(); // empreinte -> { userId, sessionId, photos, expiresAt }
  const uses = new Map();    // compte -> moments des derniers exports (une heure)
  const now = () => ctx.now();

  const prune = () => {
    for (const [key, ticket] of tickets) if (ticket.expiresAt <= now()) tickets.delete(key);
    for (const [userId, times] of uses) {
      const recent = times.filter((at) => at > now() - HOUR_MS);
      if (recent.length) uses.set(userId, recent);
      else uses.delete(userId);
    }
  };
  const usedThisHour = (userId) => (uses.get(userId) ?? []).filter((at) => at > now() - HOUR_MS).length;
  const viaProvider = (req) => req.sessionMethod === 'oidc' && !!ctx.oidc;

  router.get('/me/export', (req, res) => {
    prune();
    res.set('Cache-Control', 'no-store');
    res.json({
      ...exportSummary(ctx, req.user),
      fileName: exportFileName(new Date(now())),
      confirmWith: viaProvider(req) ? 'provider' : 'password',
      twoFactor: req.user.totp_enabled === 1,
      provider: viaProvider(req) ? ctx.config.oidcName : null,
      providerConfirmed: viaProvider(req) ? ctx.oidc.confirmed(EXPORT_CONFIRM_KEY, req.user.id) : false,
      limitReached: usedThisHour(req.user.id) >= EXPORTS_PER_HOUR,
    });
  });

  router.post('/me/export/ticket', async (req, res) => {
    prune();
    res.set('Cache-Control', 'no-store');
    const user = req.user;
    const photos = req.body?.photos === true;
    if (usedThisHour(user.id) >= EXPORTS_PER_HOUR) {
      ctx.audit('data_export_limited', { user: user.username, ip: req.ip });
      return res.status(429).json({ error: req.t('export.trop') });
    }
    if (viaProvider(req)) {
      // Session du fournisseur : sa reconfirmation (une fois)
      if (!ctx.oidc.confirmed(EXPORT_CONFIRM_KEY, user.id, { consume: true })) {
        return res.status(403).json({ error: req.t('export.fournisseur.requis', { provider: ctx.config.oidcName }), reconfirm: true, confirmWith: 'provider' });
      }
    } else if (!(await passwordConfirmed(req, res, 'data export'))) {
      return;
    }
    uses.set(user.id, [...(uses.get(user.id) ?? []), now()]);
    const ticket = crypto.randomBytes(32).toString('base64url');
    tickets.set(hash(ticket), { userId: user.id, sessionId: req.sessionId, photos, expiresAt: now() + TICKET_MS });
    res.json({ ticket, fileName: exportFileName(new Date(now())) });
  });

  // Formulaire envoyé par le navigateur : réponses en redirection vers
  // l'écran (jamais une page d'erreur JSON à la place du fichier)
  router.post('/me/export/download', express.urlencoded({ extended: false, limit: '1kb', parameterLimit: 2 }), async (req, res) => {
    prune();
    res.set('Cache-Control', 'no-store');
    const token = typeof req.body?.ticket === 'string' ? req.body.ticket : '';
    const key = token && token.length <= 100 ? hash(token) : null;
    const ticket = key ? tickets.get(key) : null;
    if (key) tickets.delete(key); // à usage unique, même refusé
    if (!ticket || ticket.userId !== req.user.id || ticket.sessionId !== req.sessionId || ticket.expiresAt <= now()) {
      return res.redirect(303, `${SCREEN}?erreur=expire`);
    }
    const at = new Date(now());
    ctx.audit('data_exported', { user: req.user.username, photos: ticket.photos, ip: req.ip });
    res.set({
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${exportFileName(at)}"`,
      'X-Content-Type-Options': 'nosniff',
    });
    try {
      await writeExport(ctx, req.user, res, { photos: ticket.photos, locale: requestLocale(req, ctx.config), now: at });
      res.end();
    } catch (err) {
      // Connexion coupée par le téléphone, ou panne au milieu : le fichier
      // est incomplet (le navigateur le signale) ; rien de plus à envoyer
      ctx.audit('data_export_failed', { user: req.user.username, reason: String(err?.message ?? err).slice(0, 100), ip: req.ip });
      if (!res.headersSent) return res.redirect(303, `${SCREEN}?erreur=echec`);
      res.destroy();
    }
  });

  return router;
}
