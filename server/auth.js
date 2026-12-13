// Sessions de connexion et contrôles d'accès.
//
// Une session est un jeton aléatoire de 256 bits, donné au navigateur dans un
// cookie. La base ne garde que son empreinte (SHA-256) : même avec une copie
// de la base, on ne peut pas se faire passer pour quelqu'un.
//
// Contrôles faits à chaque requête, côté serveur :
// - requireSameOrigin : une modification doit venir de l'adresse de Listo
//   (en-tête Origin), contre les attaques « CSRF » depuis un autre site ;
// - requireAuth : il faut une session valide, sur un compte actif ;
// - requireAdmin : il faut en plus le rôle Admin.

import crypto from 'node:crypto';
import { homeFromRow } from './home.js';
import { featuresFromRow, allowedFromRow } from './features.js';
import { accountRole } from '../public/js/access.js';

// Noms des cookies de connexion : session, et connexion en attente du code
// 2FA. En production (HTTPS), ils portent le préfixe « __Host- » : le
// navigateur ne les accepte alors que Secure, sur le chemin / et sans
// domaine, si bien qu'un autre sous-domaine ne peut ni les lire ni les
// remplacer. En développement (http), ce préfixe est impossible : noms
// simples. (Le cookie du lien public, listo_lien, a un chemin propre à
// chaque lien : il ne peut pas porter ce préfixe.)
export function cookieNames(config) {
  const prefix = config.production ? '__Host-' : '';
  return { session: `${prefix}listo_session`, pending: `${prefix}listo_2fa` };
}
const DAY = 24 * 60 * 60 * 1000;
const PENDING_MS = 5 * 60 * 1000;            // 5 minutes pour saisir le code 2FA
// Durée maximale d'une session depuis la connexion, même utilisée tous les
// jours (audit du 12 décembre 2026, SEC-05 ; décision du propriétaire :
// 90 jours). Au-delà, il faut se reconnecter.
export const SESSION_MAX_DAYS = 90;

// --- Outils ---

// Empreinte SHA-256 d'un jeton (c'est elle qui est stockée)
export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// Nouveau jeton aléatoire de 256 bits
function newToken() {
  return crypto.randomBytes(32).toString('base64url');
}

// Lit les cookies envoyés par le navigateur (en-tête « Cookie »).
// Un cookie mal encodé (ex. « listo_session=% ») est simplement ignoré :
// la requête est alors traitée comme celle d'un visiteur non connecté.
export function parseCookies(header = '') {
  const cookies = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index <= 0) continue;
    try {
      cookies[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      // cookie illisible : ignoré
    }
  }
  return cookies;
}

// Compare deux textes secrets en temps constant
export function safeEqual(a, b) {
  const hashA = crypto.createHash('sha256').update(String(a)).digest();
  const hashB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

// Clés de limitation des tentatives : l'adresse IP (bloquée après 5 échecs)
// et l'identifiant visé (bloqué après 50 échecs, venus forcément de
// plusieurs adresses : audit du 12 décembre 2026, SEC-08 ; avant, 5 mauvais
// mots de passe tapés par n'importe qui bloquaient le compte 15 minutes).
// code : la saisie d'un code à 6 chiffres (ou de secours) ; une clé de plus
// à son nom, bloquée après 5 échecs, pour que les essais de code restent
// aussi rares qu'avant, d'où qu'ils viennent.
export const ACCOUNT_ATTEMPTS_MAX = 50;
export function attemptKeys(req, username, { code = false } = {}) {
  const keys = [`ip:${req.ip}`];
  // Un identifiant de plus de 100 caractères n'existe pas (50 au plus) : pas
  // de clé à son nom, pour que des essais avec des identifiants énormes ne
  // remplissent pas la mémoire (relecture de sécurité du 8 décembre 2026)
  if (username && String(username).length <= 100) {
    const name = String(username).toLowerCase();
    keys.push(`u:${name}`);
    if (code) keys.push(`code:${name}`);
  }
  return keys;
}
// Seuil de chaque clé, pour le limiteur des connexions (createLimiter, maxFor)
export function attemptLimit(key) {
  return key.startsWith('u:') ? ACCOUNT_ATTEMPTS_MAX : undefined;
}

// Données d'un compte renvoyées au téléphone (jamais l'empreinte ni le secret)
// config : pour dire au téléphone si le mode scan (recherche du nom d'un
// produit) est activé sur ce serveur (LISTO_PRODUCT_LOOKUP)
// session : { method } de la session de la requête ('password' ou 'oidc'),
// quand elle est connue
export function publicUser(user, config, { method = null } = {}) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.display_name,
    // Rôle calculé (public/js/access.js) : 'admin', 'user' ou 'guest'
    role: accountRole(user),
    totpEnabled: user.totp_enabled === 1,
    mustChangePassword: user.must_change_password === 1,
    // Admin connecté avec son mot de passe, sans double authentification
    // (SEC-03) : écran « Activer la double authentification » avant tout
    mustSetupTwoFactor: mustSetupTwoFactor(user, method, config),
    productLookup: config?.productLookup !== false,
    // Accès depuis Claude (LISTO_MCP=on) : l'adresse à saisir dans Claude,
    // pour afficher l'écran « Connexions Claude » et l'aide ; null sinon
    // (null aussi pour un compte sans « Assistants IA », case de l'Admin :
    // ni « Assistants IA » dans Mon compte, ni écran des connexions)
    claudeUrl: config?.mcp && allowedFromRow(user).mcp ? `${new URL(config.publicUrl).origin}/mcp` : null,
    // Notifications push activées sur le serveur (LISTO_PUSH=on)
    push: config?.push === true,
    // Comment cette session a été ouverte : 'oidc' (fournisseur d'identité : mot de passe
    // et double authentification gérés par le fournisseur d'identité) ou 'password'
    loginMethod: method,
    // Connexion par mot de passe possible sur ce serveur (LISTO_LOCAL_LOGIN)
    localLogin: config?.localLogin !== false,
    // Connexion par mot de passe possible pour CE compte (passwordLoginAllowed) :
    // faux pour un compte « … seulement » (ni mot de passe ni double
    // authentification dans Mon compte)
    passwordLogin: passwordLoginAllowed(user, config),
    // Langue choisie dans « Mon compte » (« fr », « en »), ou null :
    // automatique (navigateur, sinon langue de l'installation)
    locale: user.locale ?? null,
    // Réglage « Accueil » (Réglages › Accueil, server/home.js) : le premier
    // écran est connu dès l'ouverture, avant la synchronisation
    home: homeFromRow(user),
    // Réglage « Fonctions » (Réglages › Fonctions, server/features.js) :
    // les fonctions utilisées (autorisées par l'Admin et allumées) ; les
    // boutons des autres n'apparaissent jamais, même un instant
    features: featuresFromRow(user),
    // Ce que l'Admin a autorisé à ce compte (docs/cadrage-comptes.md,
    // étape 2) : Notes, Projets, « Peut créer ses propres projets »,
    // « Assistants IA » (un Admin a tout)
    allowed: allowedFromRow(user),
  };
}

// --- Connexion par mot de passe : une seule règle ---

// Ce compte peut-il se connecter avec son mot de passe Listo ? Non quand la
// connexion par mot de passe est désactivée sur le serveur
// (LISTO_LOCAL_LOGIN=off), ni pour un compte « … seulement » (users.sso_only,
// migration 51, choisi par l'Admin), tant que la connexion avec le
// fournisseur d'identité est activée (LISTO_OIDC=on ; sans elle, le réglage
// est gardé mais sans effet). Lue partout : connexion, sessions ouvertes par
// mot de passe, Mon compte (mot de passe, double authentification),
// Administration (réinitialisation), réponse /api/me.
export function passwordLoginAllowed(user, config) {
  if (config?.localLogin === false) return false;
  return !(config?.oidc === true && user?.sso_only === 1);
}

// --- Sessions ---

// Options du cookie de session. « Secure » (HTTPS seulement) en production.
function cookieOptions(ctx, maxAge) {
  return { httpOnly: true, secure: ctx.config.production, sameSite: 'lax', path: '/', maxAge };
}

// Ouvre une session pour un compte et envoie le cookie au navigateur
// method : 'password' (identifiant et mot de passe) ou 'oidc' (fournisseur d'identité)
export function startSession(ctx, res, userId, { method = 'password' } = {}) {
  const token = newToken();
  const now = ctx.now();
  const maxAge = Math.min(ctx.config.sessionDays, SESSION_MAX_DAYS) * DAY;
  ctx.db.prepare('INSERT INTO sessions (id, user_id, expires_at, created_at, method) VALUES (?, ?, ?, ?, ?)')
    .run(hashToken(token), userId, new Date(now + maxAge).toISOString(), new Date(now).toISOString(), method);
  res.cookie(cookieNames(ctx.config).session, token, cookieOptions(ctx, maxAge));
}

// Ferme la session de cette requête (déconnexion)
export function endSession(ctx, req, res) {
  if (req.sessionId) {
    ctx.db.prepare('DELETE FROM sessions WHERE id = ?').run(req.sessionId);
    ctx.events?.disconnectSession(req.sessionId); // flux temps réel coupé
  }
  res.clearCookie(cookieNames(ctx.config).session, cookieOptions(ctx));
}

// Ferme toutes les sessions d'un compte (changement de mot de passe…)
// Les flux temps réel du compte sont coupés aussi, et ses connexions Claude
// révoquées (reason : raison écrite dans le journal).
export function revokeAllSessions(ctx, userId, reason = 'account sessions closed') {
  ctx.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  ctx.events?.disconnectUser(userId);
  ctx.oauth?.revokeAllForUser(userId, reason);
}

// Ferme les autres sessions d'un compte (double authentification activée ou
// retirée : audit du 12 décembre 2026, SEC-06) ; celle de la requête reste
// ouverte. Leurs flux temps réel sont coupés. Les connexions des assistants
// IA restent : elles ont été accordées à part, avec mot de passe et code.
// Renvoie le nombre de sessions fermées.
export function closeOtherSessions(ctx, userId, keepSessionId) {
  const ids = ctx.db.prepare('SELECT id FROM sessions WHERE user_id = ? AND id != ?').pluck().all(userId, keepSessionId ?? '');
  const drop = ctx.db.prepare('DELETE FROM sessions WHERE id = ?');
  for (const id of ids) {
    drop.run(id);
    ctx.events?.disconnectSession(id);
  }
  return ids.length;
}

// Ferme les sessions d'un compte ouvertes par mot de passe (compte passé
// en « … seulement ») ; celles ouvertes par le fournisseur d'identité
// restent. Leurs flux temps réel sont coupés. Renvoie leur nombre.
export function closePasswordSessions(ctx, userId) {
  const ids = ctx.db.prepare("SELECT id FROM sessions WHERE user_id = ? AND method != 'oidc'").pluck().all(userId);
  const drop = ctx.db.prepare('DELETE FROM sessions WHERE id = ?');
  for (const id of ids) {
    drop.run(id);
    ctx.events?.disconnectSession(id);
  }
  return ids.length;
}

// Efface les sessions expirées (appelé au démarrage puis toutes les heures)
export function purgeExpiredSessions(ctx) {
  ctx.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date(ctx.now()).toISOString());
}

// Lit la session de la requête, si elle existe. Remplit req.user et
// req.sessionId. La session est « glissante » : chaque jour d'utilisation la
// prolonge de nouveau de 30 jours (une fois par jour au plus, pour ne pas
// écrire dans la base à chaque requête), jamais au-delà de 90 jours après
// la connexion (SESSION_MAX_DAYS).
export function loadSession(ctx) {
  const findSession = ctx.db.prepare(`
    SELECT sessions.id AS session_id, sessions.expires_at, sessions.created_at AS session_created_at, sessions.method AS session_method, users.*
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.id = ? AND sessions.expires_at > ? AND users.active = 1
  `);
  const drop = ctx.db.prepare('DELETE FROM sessions WHERE id = ?');
  const extend = ctx.db.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?');

  return (req, res, next) => {
    // Déjà lue pour cette requête (lot d'opérations) : une seule lecture
    if (req.sessionLoaded) return next();
    req.sessionLoaded = true;
    const token = parseCookies(req.headers.cookie)[cookieNames(ctx.config).session];
    if (!token) return next();
    const now = ctx.now();
    const row = findSession.get(hashToken(token), new Date(now).toISOString());
    if (!row) return next();
    // Connexion par mot de passe désactivée (LISTO_LOCAL_LOGIN=off), ou compte
    // « … seulement » (users.sso_only) : une session ouverte par mot de passe
    // est fermée ; il faut passer par le fournisseur d'identité. Revérifié à
    // chaque requête (même règle que la connexion : passwordLoginAllowed).
    if (row.session_method !== 'oidc' && !passwordLoginAllowed(row, ctx.config)) {
      drop.run(row.session_id);
      return next();
    }

    // Fin absolue : 90 jours après la connexion (une session d'avant cette
    // règle, sans date de connexion lisible, part de maintenant)
    const created = Date.parse(row.session_created_at);
    const hardEnd = (Number.isFinite(created) ? created : now) + SESSION_MAX_DAYS * DAY;
    if (hardEnd <= now) {
      drop.run(row.session_id);
      return next();
    }
    const maxAge = ctx.config.sessionDays * DAY;
    const until = Math.min(now + maxAge, hardEnd);
    if (Date.parse(row.expires_at) - now < maxAge - DAY && until > Date.parse(row.expires_at)) {
      extend.run(new Date(until).toISOString(), row.session_id);
      res.cookie(cookieNames(ctx.config).session, token, cookieOptions(ctx, until - now));
    }
    req.sessionId = row.session_id;
    req.sessionMethod = row.session_method;
    req.user = row;
    next();
  };
}

// Compte de la session de la requête, LU SEULEMENT (routes publiques d'une
// liste d'envies : reconnaître le bénéficiaire) : la session n'est ni
// prolongée, ni renvoyée en cookie, et rien n'est écrit. Renvoie { id } ou null.
export function createSessionPeek(ctx) {
  const find = ctx.db.prepare(`
    SELECT users.id FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.id = ? AND sessions.expires_at > ? AND users.active = 1
  `);
  return (req) => {
    const token = parseCookies(req.headers.cookie)[cookieNames(ctx.config).session];
    if (!token) return null;
    return find.get(hashToken(token), new Date(ctx.now()).toISOString()) ?? null;
  };
}

// --- Contrôles d'accès ---

// Refuse un visiteur non connecté (401)
export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: req.t('comptes.connexionRequise') });
  next();
}

// Mot de passe choisi par un Admin (création du compte ou réinitialisation) :
// tant que l'utilisateur ne l'a pas changé, il ne peut que voir son compte,
// changer son mot de passe ou se déconnecter (403 partout ailleurs).
const ALLOWED_BEFORE_CHANGE = new Set(['GET /me', 'POST /me/password', 'POST /logout']);
export function requirePasswordChanged(req, res, next) {
  if (req.user.must_change_password === 1 && !ALLOWED_BEFORE_CHANGE.has(`${req.method} ${req.path}`)) {
    return res.status(403).json({ error: req.t('comptes.motDePasse.aChanger'), mustChangePassword: true });
  }
  next();
}

// Double authentification imposée aux Admin (audit du 12 décembre 2026,
// SEC-03, choix du propriétaire « Imposée tout de suite ») : un Admin qui
// s'est connecté avec son mot de passe Listo et n'a pas encore la double
// authentification ne peut que voir son compte, l'activer ou se déconnecter
// (403 partout ailleurs). Pas pour une session ouverte avec le fournisseur
// d'identité (la double authentification est faite chez lui), ni pour un
// compte « … seulement ». Revérifié à chaque requête : un compte qui devient
// Admin y passe dès sa requête suivante.
// config.adminTwoFactor : toujours vrai en service (jamais lu dans
// l'environnement) ; seuls les tests qui ne portent pas sur ce point le
// mettent à faux (test/helpers.js).
export function mustSetupTwoFactor(user, method, config) {
  return config?.adminTwoFactor !== false
    && accountRole(user) === 'admin'
    && method === 'password'
    && user.totp_enabled !== 1
    && passwordLoginAllowed(user, config);
}
const ALLOWED_BEFORE_TWO_FACTOR = new Set(['GET /me', 'POST /me/2fa/enable', 'GET /me/2fa/qr.png', 'POST /me/2fa/verify', 'POST /logout']);
export function requireTwoFactorSetup(ctx) {
  return (req, res, next) => {
    // Mot de passe provisoire : d'abord le changer (requirePasswordChanged)
    if (req.user.must_change_password !== 1
      && mustSetupTwoFactor(req.user, req.sessionMethod, ctx.config)
      && !ALLOWED_BEFORE_TWO_FACTOR.has(`${req.method} ${req.path}`)) {
      return res.status(403).json({ error: req.t('comptes.deuxFacteurs.obligatoire'), mustSetupTwoFactor: true });
    }
    next();
  };
}

// Refuse un compte qui n'est pas Admin (403)
export function requireAdmin(req, res, next) {
  if (!req.user || accountRole(req.user) !== 'admin') return res.status(403).json({ error: req.t('comptes.reserveAdmin') });
  next();
}

// Protection CSRF : une requête qui modifie des données (POST, PUT, PATCH,
// DELETE) doit porter un en-tête Origin égal à l'adresse publique de Listo.
// Les navigateurs ajoutent cet en-tête tout seuls et un autre site ne peut
// pas le falsifier.
//
// Exception étroite : les formulaires envoyés par l'application elle-même
// (FORM_POSTS, aujourd'hui le seul téléchargement de l'export). Listo
// demande aux navigateurs de ne jamais dire d'où vient une requête
// (Referrer-Policy: no-referrer) ; pour un formulaire envoyé, ils écrivent
// alors « null » à la place de l'origine. On l'accepte seulement si le
// navigateur affirme aussi que la requête vient du même site
// (Sec-Fetch-Site: same-origin, qu'un autre site ne peut pas falsifier).
// La vraie protection de ces adresses reste leur ticket à usage unique,
// lié à la session.
export const FORM_POSTS = new Set(['POST /me/export/download']);
export function requireSameOrigin(publicUrl) {
  const allowed = new URL(publicUrl).origin;
  return (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    const ownForm = origin === 'null'
      && req.get('sec-fetch-site') === 'same-origin'
      && FORM_POSTS.has(`${req.method} ${req.path}`);
    if (origin !== allowed && !ownForm) {
      return res.status(403).json({ error: req.t('comptes.origineInconnue') });
    }
    next();
  };
}

// --- Connexion en attente du code 2FA ---
//
// Après un mot de passe correct sur un compte avec 2FA, aucune session n'est
// ouverte : on donne seulement un jeton temporaire (5 minutes, cookie
// listo_2fa, ou __Host-listo_2fa en production) qui permet de saisir le code.
// Gardé en mémoire uniquement. Le cookie est sur le chemin / (exigé par le
// préfixe __Host-), mais seule la route du code 2FA le lit.

export function createPendingLogins(now, config) {
  const pending = new Map(); // empreinte du jeton -> { userId, expiresAt }
  const name = cookieNames(config).pending;
  const options = { httpOnly: true, secure: config.production, sameSite: 'strict', path: '/' };

  return {
    // Crée une connexion en attente et envoie son cookie
    start(ctx, res, userId, { method = 'password' } = {}) {
      const token = newToken();
      pending.set(hashToken(token), { userId, method, expiresAt: now() + PENDING_MS });
      res.cookie(name, token, { ...options, maxAge: PENDING_MS });
    },

    // Renvoie { key, userId } pour la requête, ou null si absent ou expiré
    find(req) {
      const token = parseCookies(req.headers.cookie)[name];
      if (!token) return null;
      const key = hashToken(token);
      const entry = pending.get(key);
      if (!entry || entry.expiresAt <= now()) {
        pending.delete(key);
        return null;
      }
      return { key, userId: entry.userId, method: entry.method };
    },

    // Termine une connexion en attente (code accepté)
    finish(ctx, res, key) {
      pending.delete(key);
      res.clearCookie(name, options);
    },

    // Supprime les connexions en attente expirées
    prune() {
      for (const [key, entry] of pending) if (entry.expiresAt <= now()) pending.delete(key);
    },
  };
}
