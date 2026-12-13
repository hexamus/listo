// Connexion avec un fournisseur d'identité OpenID Connect (Authelia, Authentik,
// Pocket ID… : tout fournisseur qui respecte le standard),
// facultative : LISTO_OIDC=on (décisions du 15 novembre 2026, voir le cahier
// des charges, « Connexion avec Authelia »). Désactivée (par défaut), ses
// adresses (/oidc/…) répondent comme une adresse inexistante (404) et
// l'écran de connexion ne montre aucun bouton.
//
// Déroulement (« code d'autorisation » avec PKCE, la méthode recommandée) :
// 1. GET /oidc/connexion : Listo prépare trois valeurs aléatoires (state,
//    nonce, code_verifier), garde les deux dernières en mémoire 10 minutes,
//    pose state dans un cookie de ce navigateur, puis envoie le navigateur
//    sur la page de connexion du fournisseur d'identité.
// 2. Le fournisseur d'identité renvoie le navigateur sur GET /oidc/retour?code=…&state=….
//    Listo vérifie que state est bien celui de CE navigateur (cookie), et
//    qu'il n'a jamais servi ; il échange le code contre des jetons, de
//    serveur à serveur, avec sa clé secrète (fichier dans secrets/) et le
//    code_verifier ; il vérifie le jeton d'identité (signature avec les clés
//    publiées par le fournisseur d'identité, émetteur, destinataire, expiration, nonce), puis
//    lit l'identifiant et le nom (userinfo).
// 3. Le compte Listo qui a le MÊME identifiant (sans tenir compte des
//    majuscules) s'ouvre. À la première connexion, Listo retient
//    l'identifiant interne du compte chez le fournisseur d'identité (« sub ») : plus tard, seul ce
//    compte chez le fournisseur d'identité ouvre ce compte Listo (un compte recréé chez le fournisseur d'identité avec
//    le même nom est refusé). Personne de ce nom : une demande de compte
//    est faite à l'Admin (account_requests), qui l'accepte ou la refuse.
//    Un compte pas encore relié qui a un mot de passe Listo (Admin depuis la
//    relecture de sécurité du 8 décembre 2026, tous les comptes depuis
//    l'audit du 12 décembre 2026, SEC-04 ; décisions du propriétaire) : le
//    même identifiant ne suffit pas ; Listo demande une fois le mot de passe
//    Listo de ce compte (POST /api/login/relier, écran « Relier votre
//    compte ») avant de le relier. Sinon, quelqu'un qui obtiendrait chez le
//    fournisseur un compte du même nom entrerait dans ce compte. Seulement
//    pour un compte qui se connecte avec son mot de passe
//    (passwordLoginAllowed) : un compte « … seulement », ou tous avec
//    LISTO_LOCAL_LOGIN=off, a été confié au fournisseur par l'Admin (même
//    identifiant), souvent sans mot de passe connu de personne ; il est
//    relié comme avant.
// 4. Double authentification : le fournisseur d'identité s'en charge. Seule exception : un
//    compte Listo qui a activé la sienne, quand le fournisseur d'identité ne l'a pas faite
//    (« amr » sans « mfa ») : Listo demande alors son code à 6 chiffres.
//
// Sécurité : l'adresse du fournisseur d'identité vient de la configuration seulement ;
// toutes ses adresses doivent être sur le même site que lui (pas de
// redirection suivie, réponses de taille limitée, délai limité). Aucun
// jeton du fournisseur d'identité n'est gardé : seule la session Listo habituelle est
// créée. Les messages d'erreur ne recopient jamais ce qu'envoie le fournisseur d'identité.

import crypto from 'node:crypto';
import express from 'express';
import { readJson } from './http-json.js';
import { startSession, parseCookies, hashToken, safeEqual, loadSession, attemptKeys, publicUser, passwordLoginAllowed } from './auth.js';
import { REQUEST_ID } from './oauth.js';
import { hashPassword, verifyPassword, PASSWORD_MAX } from './passwords.js';
import { accountRole } from '../public/js/access.js';
import { cleanName } from './validate.js';
import { ADMIN_ACTIONS_KEY } from './admin-confirm.js';
import { EXPORT_CONFIRM_KEY } from './routes/export.js';

const FLOW_MS = 10 * 60 * 1000;          // 10 minutes pour se connecter chez le fournisseur d'identité
const MAX_FLOWS = 200;                   // connexions en cours au plus (mémoire bornée)
const MAX_FLOWS_PER_IP = 5;              // connexions en cours au plus par adresse IP
const METADATA_MS = 60 * 60 * 1000;      // description du fournisseur d'identité et clés gardées 1 heure
const HTTP_TIMEOUT_MS = 10 * 1000;
const MAX_BYTES = 100 * 1024;
const CLOCK_SKEW_S = 120;                // tolérance d'horloge entre les deux serveurs
const LINK_MS = 10 * 60 * 1000;          // 10 minutes pour donner le mot de passe (compte Admin à relier)
const LINK_TRIES = 5;                    // mauvais mots de passe au plus pour une même liaison
const MAX_LINKS = 50;                    // liaisons en attente au plus (mémoire bornée)
export const MAX_PENDING_REQUESTS = 20;  // demandes de compte en attente au plus
export const REFUSED_DAYS = 30;          // une demande refusée est oubliée après 30 jours
const DAY_MS = 24 * 60 * 60 * 1000;

// Messages de l'écran de connexion (public/js/screens/login.js) : seul ce
// mot-clé passe dans l'adresse, jamais un texte venu du fournisseur d'identité
export const OIDC_OUTCOMES = ['annulee', 'erreur', 'expiree', 'indisponible', 'refuse', 'demande', 'attente', 'refusee', 'complet', 'code', 'relier', 'confirme', 'non-confirme'];
// Clé de la reconfirmation pour Administration › Connexion (jamais
// confondue avec une demande : « : » n'est pas permis dans REQUEST_ID)
export const ADMIN_CONFIRM_KEY = 'administration:oidc';
const CONFIRM_MS = 5 * 60 * 1000;      // reconfirmation pour un assistant IA : valable 5 minutes, une fois

// --- Appels vers le fournisseur d'identité (les tests les remplacent : aucun vrai réseau) ---

// Renvoie { status, json } ; jamais de redirection suivie
export async function fetchOidc(url, { method = 'GET', headers = {}, body = null, fetchImpl = fetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('timeout')), HTTP_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      method,
      body,
      redirect: 'manual',
      credentials: 'omit',
      signal: controller.signal,
      headers: { 'User-Agent': 'Listo', Accept: 'application/json', ...headers },
    });
    const json = res.status >= 200 && res.status < 500 ? await readJson(res, MAX_BYTES).catch(() => null) : null;
    if (json === null) await res.body?.cancel().catch(() => {});
    return { status: res.status, json };
  } finally {
    clearTimeout(timer);
  }
}

// --- Petits outils ---

const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const sha256url = (text) => crypto.createHash('sha256').update(text).digest('base64url');
const withoutSlash = (url) => String(url).replace(/\/+$/, '');

// Adresse publiée par le fournisseur d'identité : https (http seulement hors production),
// sur le même site (origine) que l'émetteur configuré
function sameOriginUrl(value, issuer) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.origin === new URL(issuer).origin && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

// Message fixe en cas d'échec : celui de JSON.parse peut recopier un bout du
// jeton reçu, qui finirait dans le journal (reason)
function decodePart(part) {
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch {
    throw new Error('malformed token');
  }
}

// Description du fournisseur d'identité (/.well-known/openid-configuration),
// vérifiée : même émetteur que celui réglé, toutes ses adresses sur son site.
// Renvoie { authorization_endpoint, token_endpoint, jwks_uri,
// userinfo_endpoint } ou lance une erreur (message en anglais, pour le
// journal ; jamais un texte venu du fournisseur).
export async function discoverProvider(request, issuerUrl) {
  const issuer = withoutSlash(issuerUrl);
  const { status, json } = await request(`${issuer}/.well-known/openid-configuration`);
  if (status !== 200 || !json || typeof json !== 'object') throw new ProviderError('unreachable', `unreadable identity provider metadata (HTTP ${status})`);
  if (withoutSlash(json.issuer) !== issuer) throw new ProviderError('issuer', 'issuer differs from LISTO_OIDC_ISSUER');
  const value = {};
  for (const key of ['authorization_endpoint', 'token_endpoint', 'jwks_uri', 'userinfo_endpoint']) {
    const url = sameOriginUrl(json[key], issuer);
    if (!url) throw new ProviderError('addresses', `${key} missing or outside the identity provider site`);
    value[key] = url.href;
  }
  return value;
}

// Erreur de description du fournisseur : kind (unreachable, issuer,
// addresses, keys) sert au bouton « Tester » de l'Administration
export class ProviderError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

// Bouton « Tester » (Administration › Connexion) : description du
// fournisseur et ses clés publiques lisibles ? Renvoie null si tout va
// bien, sinon unreachable, issuer, addresses ou keys. Rien n'est gardé.
export async function probeProvider(request, issuerUrl) {
  try {
    const meta = await discoverProvider(request, issuerUrl);
    const { status, json } = await request(meta.jwks_uri);
    if (status !== 200 || !Array.isArray(json?.keys) || !json.keys.length) return 'keys';
    return null;
  } catch (err) {
    return err instanceof ProviderError ? err.kind : 'unreachable';
  }
}

// Algorithmes de signature acceptés (jamais « none » ni les HS*, qui
// reposent sur un secret partagé)
const ALGORITHMS = {
  RS256: (key) => ({ key }),
  PS256: (key) => ({ key, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }),
  ES256: (key) => ({ key, dsaEncoding: 'ieee-p1363' }),
};

// Vérifie un jeton d'identité (JWT signé). Renvoie ses informations
// (claims), ou lance une erreur. keys : clés publiques du fournisseur d'identité (JWKS).
export function verifyIdToken(token, { keys, issuer, clientId, nonce, nowS }) {
  if (typeof token !== 'string' || token.length > 16384) throw new Error('token missing or too long');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('malformed token');
  const header = decodePart(parts[0]);
  const claims = decodePart(parts[1]);
  const options = ALGORITHMS[header?.alg];
  if (!options) throw new Error('signature algorithm refused');
  const candidates = keys.filter((jwk) => (!header.kid || jwk.kid === header.kid) && (!jwk.use || jwk.use === 'sig') && (!jwk.alg || jwk.alg === header.alg));
  if (!candidates.length) throw new Error('unknown signing key');
  const data = Buffer.from(`${parts[0]}.${parts[1]}`);
  const signature = Buffer.from(parts[2], 'base64url');
  const valid = candidates.some((jwk) => {
    try {
      const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
      return crypto.verify('sha256', data, options(key), signature);
    } catch {
      return false;
    }
  });
  if (!valid) throw new Error('invalid signature');
  if (!claims || typeof claims !== 'object') throw new Error('unreadable claims');
  if (withoutSlash(claims.iss) !== withoutSlash(issuer)) throw new Error('unexpected issuer');
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audience.includes(clientId)) throw new Error('unexpected audience');
  if (audience.length > 1 && claims.azp !== clientId) throw new Error('unexpected audience');
  if (typeof claims.exp !== 'number' || claims.exp + CLOCK_SKEW_S < nowS) throw new Error('token expired');
  if (typeof claims.iat === 'number' && claims.iat - CLOCK_SKEW_S > nowS) throw new Error('token issued in the future');
  if (typeof claims.nonce !== 'string' || !safeEqual(claims.nonce, nonce)) throw new Error('unexpected nonce');
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255) throw new Error('invalid subject');
  return claims;
}

// La double authentification a-t-elle été faite chez le fournisseur d'identité ?
export const didMfa = (claims) => Array.isArray(claims.amr) && claims.amr.includes('mfa');

// Identifiant Listo proposé à partir de celui du fournisseur d'identité : minuscules, et
// seulement les caractères permis par Listo (l'Admin peut le changer en
// acceptant une demande)
export function usernameFrom(value) {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return text.replace(/[^a-z0-9._-]/g, '').slice(0, 50);
}

// --- Service ---

export function createOidc(ctx, { request = fetchOidc, clientSecret = '' } = {}) {
  const { db, config, audit } = ctx;
  const issuer = withoutSlash(config.oidcIssuer);
  const redirectUri = `${withoutSlash(config.publicUrl)}/oidc/retour`;
  const cookieName = `${config.production ? '__Host-' : ''}listo_oidc`;
  const cookieOptions = { httpOnly: true, secure: config.production, sameSite: 'lax', path: '/' };
  const flows = new Map(); // empreinte de state -> { ip, nonce, verifier, expiresAt, confirm, returnTo }
  // Reconfirmations par le fournisseur d'identité pour autoriser un assistant IA : « demande:compte » -> fin de validité
  const confirmations = new Map();
  // Comptes Admin à relier : empreinte du jeton (cookie de ce navigateur)
  // -> { userId, sub, mfa, returnTo, tries, expiresAt }. En mémoire seulement.
  const links = new Map();
  const linkCookie = `${config.production ? '__Host-' : ''}listo_oidc_lien`;
  const linkCookieOptions = { httpOnly: true, secure: config.production, sameSite: 'strict', path: '/' };
  let metadata = null;     // { value, expiresAt }
  let jwks = null;         // { keys, expiresAt }

  const nowMs = () => ctx.now();

  // Description du fournisseur d'identité (/.well-known/openid-configuration),
  // vérifiée (discoverProvider), gardée une heure
  async function discover() {
    if (metadata && metadata.expiresAt > nowMs()) return metadata.value;
    const value = await discoverProvider(request, issuer);
    metadata = { value, expiresAt: nowMs() + METADATA_MS };
    return value;
  }

  // Clés publiques du fournisseur d'identité (relues si une clé inconnue apparaît, une
  // fois par minute au plus)
  let lastKeyRefresh = 0;
  async function signingKeys(meta, { refresh = false } = {}) {
    if (jwks && jwks.expiresAt > nowMs() && !refresh) return jwks.keys;
    if (refresh && nowMs() - lastKeyRefresh < 60 * 1000 && jwks) return jwks.keys;
    lastKeyRefresh = nowMs();
    const { status, json } = await request(meta.jwks_uri);
    if (status !== 200 || !Array.isArray(json?.keys)) throw new Error(`unreadable identity provider keys (HTTP ${status})`);
    jwks = { keys: json.keys.filter((key) => key && typeof key === 'object').slice(0, 20), expiresAt: nowMs() + METADATA_MS };
    return jwks.keys;
  }

  function pruneFlows() {
    for (const [key, flow] of flows) if (flow.expiresAt <= nowMs()) flows.delete(key);
  }

  // Fin du parcours : retour à l'application, avec un mot-clé pour l'écran
  // de connexion (jamais de texte venu du fournisseur d'identité)
  // returnTo : écran « Autoriser un assistant IA » (#/autoriser/<demande>) à retrouver
  // après la connexion, seule adresse de retour possible
  const finish = (res, outcome, returnTo = null) => res.redirect(303, outcome ? `/#/connexion?authelia=${outcome}` : `/#/${returnTo ?? 'listes'}`);
  const confirmKey = (requestId, userId) => `${requestId}:${userId}`;
  const pruneConfirmations = () => {
    for (const [key, expiresAt] of confirmations) if (expiresAt <= nowMs()) confirmations.delete(key);
  };

  // Échange du code contre les jetons, puis vérifications. Renvoie
  // { sub, username, name, mfa }.
  async function identify(meta, code, flow) {
    const credentials = Buffer.from(`${encodeURIComponent(config.oidcClientId)}:${encodeURIComponent(clientSecret)}`).toString('base64');
    const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: flow.verifier }).toString();
    const tokens = await request(meta.token_endpoint, {
      method: 'POST',
      headers: { Authorization: `Basic ${credentials}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (tokens.status !== 200 || typeof tokens.json?.id_token !== 'string' || typeof tokens.json?.access_token !== 'string') {
      throw new Error(`code exchange refused (HTTP ${tokens.status})`);
    }
    if (String(tokens.json.token_type ?? 'Bearer').toLowerCase() !== 'bearer') throw new Error('unexpected token type');
    const check = (keys) => verifyIdToken(tokens.json.id_token, { keys, issuer, clientId: config.oidcClientId, nonce: flow.nonce, nowS: Math.floor(nowMs() / 1000) });
    let claims;
    try {
      claims = check(await signingKeys(meta));
    } catch (err) {
      if (err.message !== 'unknown signing key') throw err;
      claims = check(await signingKeys(meta, { refresh: true })); // Le fournisseur d'identité a changé de clé
    }
    const info = await request(meta.userinfo_endpoint, { headers: { Authorization: `Bearer ${tokens.json.access_token}` } });
    if (info.status !== 200 || !info.json || typeof info.json !== 'object') throw new Error(`unreadable userinfo (HTTP ${info.status})`);
    if (info.json.sub !== claims.sub) throw new Error('userinfo for another account');
    const username = info.json.preferred_username ?? claims.preferred_username;
    const name = info.json.name ?? claims.name;
    return { sub: claims.sub, username: typeof username === 'string' ? username : '', name: typeof name === 'string' ? name : '', mfa: didMfa(claims) };
  }

  const q = {
    bySub: db.prepare('SELECT * FROM users WHERE oidc_sub = ?'),
    byName: db.prepare('SELECT * FROM users WHERE username = ?'),
    bind: db.prepare('UPDATE users SET oidc_sub = ? WHERE id = ? AND oidc_sub IS NULL'),
    request: db.prepare('SELECT * FROM account_requests WHERE oidc_sub = ?'),
    pendingCount: db.prepare("SELECT COUNT(*) FROM account_requests WHERE status = 'pending'").pluck(),
    purge: db.prepare("DELETE FROM account_requests WHERE status = 'refused' AND refused_at < ?"),
    addRequest: db.prepare("INSERT INTO account_requests (oidc_sub, username, display_name, created_at) VALUES (?, ?, ?, ?)"),
    byId: db.prepare('SELECT * FROM users WHERE id = ?'),
    // Demande ordinaire : en attente, sans lien vers le compte d'un autre Admin
    openRequest: db.prepare("SELECT * FROM account_requests WHERE id = ? AND status = 'pending' AND link_user_id IS NULL"),
    // Lien en attente vers ce compte (migration 62)
    linkWaiting: db.prepare("SELECT 1 FROM account_requests WHERE link_user_id = ? AND status = 'pending'").pluck(),
    clearLink: db.prepare('UPDATE account_requests SET link_user_id = NULL WHERE id = ?'),
    forgetRequest: db.prepare('DELETE FROM account_requests WHERE oidc_sub = ?'),
  };

  // Compte Admin qui se connecte avec son mot de passe : n'est relié à un
  // compte du fournisseur qu'après avoir tapé une fois son mot de passe Listo
  // (lien préparé par un Admin, relier sa propre demande)
  const needsLinkPassword = (row) => accountRole(row) === 'admin' && passwordLoginAllowed(row, config);
  // Rattachement automatique par le même identifiant : tout compte qui a un
  // mot de passe Listo le tape une fois (audit du 12 décembre 2026, SEC-04 ;
  // décision du propriétaire : vérifier que c'est bien le bon compte, même
  // avec un fournisseur sans inscription libre). Un compte « … seulement »
  // n'a pas de mot de passe que la personne connaît : relié par
  // l'identifiant, comme avant (choix de l'Admin pour ce compte).
  const nameLinkNeedsPassword = (row) => passwordLoginAllowed(row, config);

  // Personne inconnue de Listo : demande de compte à l'Admin
  function accountRequest(identity, ip) {
    q.purge.run(new Date(nowMs() - REFUSED_DAYS * DAY_MS).toISOString());
    const existing = q.request.get(identity.sub);
    if (existing?.status === 'pending') return 'attente';
    if (existing?.status === 'refused') return 'refusee';
    if (q.pendingCount.get() >= MAX_PENDING_REQUESTS) {
      audit('account_request_refused', { reason: 'too many pending requests', ip });
      return 'complet';
    }
    const username = usernameFrom(identity.username) || 'compte';
    const name = cleanName(identity.name) || username;
    q.addRequest.run(identity.sub, username, name, new Date(nowMs()).toISOString());
    audit('account_request', { username, ip });
    return 'demande';
  }

  const router = express.Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  // 1. Départ vers le fournisseur d'identité
  // Échecs de vérification (state, jeton…) comptés par adresse IP : au-delà
  // de 5 en 15 minutes, la connexion avec le fournisseur d'identité est bloquée 15 minutes
  // pour cette adresse (une annulation chez le fournisseur d'identité ne compte pas)
  const failKeys = (req) => [`oidc:${req.ip}`];
  const failed = (req) => ctx.limiter.fail(failKeys(req));

  // Paramètres du départ (facultatifs) :
  // - retour=autoriser/<demande> : revenir sur l'écran « Autoriser un assistant IA »
  //   après la connexion (seule adresse de retour acceptée) ;
  // - confirmer=<demande> : reconfirmation pour autoriser un assistant IA, depuis une
  //   session ouverte avec le fournisseur d'identité ; le fournisseur d'identité vérifie sa
  //   propre session (plus de prompt=login ni de max_age=0, qui faisaient échouer
  //   la reconfirmation chez Authelia 4.39 : décision du 4 décembre 2026),
  //   puis l'écran d'autorisation reprend ;
  // - modifier=<connexion> : même reconfirmation, pour élargir une connexion
  //   d'assistant IA (écran « Modifier la connexion », 4 décembre 2026),
  //   puis cet écran reprend ;
  // - administration : même reconfirmation, pour un compte Admin qui règle
  //   la connexion par fournisseur (Administration › Connexion), puis cet
  //   écran reprend ;
  // - gestion=<écran> : même reconfirmation, avant un geste sensible sur les
  //   comptes (SEC-02), puis Administration › Comptes ou la page du compte ;
  // - export : même reconfirmation, avant « Exporter mes données », puis
  //   cette page.
  router.get('/oidc/connexion', loadSession(ctx), async (req, res) => {
    const returnMatch = typeof req.query.retour === 'string' ? /^autoriser\/([A-Za-z0-9_-]+)$/.exec(req.query.retour) : null;
    const returnTo = returnMatch && REQUEST_ID.test(returnMatch[1]) ? `autoriser/${returnMatch[1]}` : null;
    let confirm = null;
    if (req.query.confirmer !== undefined) {
      const requestId = typeof req.query.confirmer === 'string' && REQUEST_ID.test(req.query.confirmer) ? req.query.confirmer : null;
      if (!requestId || !req.user || req.sessionMethod !== 'oidc' || !req.user.oidc_sub) return finish(res, 'erreur');
      confirm = { key: requestId, userId: req.user.id, returnTo: `autoriser/${requestId}`, step: 'ai assistant authorization' };
    } else if (req.query.modifier !== undefined) {
      // Clé « connexion:<numéro> » : jamais confondue avec une demande
      // (les « : » ne sont pas permis dans REQUEST_ID)
      const grantId = typeof req.query.modifier === 'string' && /^\d{1,15}$/.test(req.query.modifier) ? req.query.modifier : null;
      if (!grantId || !req.user || req.sessionMethod !== 'oidc' || !req.user.oidc_sub) return finish(res, 'erreur');
      confirm = { key: `connexion:${grantId}`, userId: req.user.id, returnTo: `reglages/assistants/${grantId}`, step: 'ai assistant change' };
    } else if (req.query.administration !== undefined) {
      // Réglage de la connexion par fournisseur (Administration ›
      // Connexion, 9 décembre 2026) : un compte Admin seulement, depuis une
      // session ouverte avec le fournisseur
      if (!req.user || accountRole(req.user) !== 'admin' || req.sessionMethod !== 'oidc' || !req.user.oidc_sub) return finish(res, 'erreur');
      confirm = { key: ADMIN_CONFIRM_KEY, userId: req.user.id, returnTo: 'administration/connexion', step: 'identity provider settings' };
    } else if (req.query.gestion !== undefined) {
      // Gestes sensibles sur les comptes (SEC-02, server/admin-confirm.js) :
      // un compte Admin, depuis une session ouverte avec le fournisseur ;
      // retour sur Administration › Comptes, ou sur la page d'un compte
      const back = typeof req.query.gestion === 'string' && /^administration\/comptes(\/\d{1,15})?$/.test(req.query.gestion) ? req.query.gestion : 'administration/comptes';
      if (!req.user || accountRole(req.user) !== 'admin' || req.sessionMethod !== 'oidc' || !req.user.oidc_sub) return finish(res, 'erreur');
      confirm = { key: ADMIN_ACTIONS_KEY, userId: req.user.id, returnTo: back, step: 'admin action' };
    } else if (req.query.export !== undefined) {
      // « Exporter mes données » (Mon compte › Mes données) : tout compte,
      // depuis une session ouverte avec le fournisseur ; retour sur la page
      if (!req.user || req.sessionMethod !== 'oidc' || !req.user.oidc_sub) return finish(res, 'erreur');
      confirm = { key: EXPORT_CONFIRM_KEY, userId: req.user.id, returnTo: 'reglages/compte/export', step: 'data export' };
    }
    if (ctx.limiter.isBlocked(failKeys(req))) {
      audit('oidc_login_blocked', { ip: req.ip });
      return finish(res, 'erreur');
    }
    pruneFlows();
    // Place pour cette connexion : au-delà de 5 connexions en cours pour la
    // même adresse, ou de 200 en tout, la plus ancienne est oubliée (avant :
    // refus de toute nouvelle connexion, si bien que 200 départs envoyés par
    // n'importe qui bloquaient tout le monde pendant 10 minutes ; relecture
    // de sécurité du 8 décembre 2026)
    const mine = [...flows].filter(([, flow]) => flow.ip === req.ip);
    if (mine.length >= MAX_FLOWS_PER_IP) flows.delete(mine[0][0]);
    if (flows.size >= MAX_FLOWS) flows.delete(flows.keys().next().value);
    let meta;
    try {
      meta = await discover();
    } catch (err) {
      audit('oidc_login_unavailable', { reason: err.message, ip: req.ip });
      return finish(res, 'indisponible');
    }
    const state = randomToken();
    const nonce = randomToken();
    const verifier = randomToken(48);
    flows.set(hashToken(state), { ip: req.ip, nonce, verifier, expiresAt: nowMs() + FLOW_MS, confirm, returnTo: confirm ? confirm.returnTo : returnTo });
    res.cookie(cookieName, state, { ...cookieOptions, maxAge: FLOW_MS });
    const url = new URL(meta.authorization_endpoint);
    for (const [key, value] of Object.entries({
      response_type: 'code',
      client_id: config.oidcClientId,
      redirect_uri: redirectUri,
      scope: 'openid profile',
      state,
      nonce,
      code_challenge: sha256url(verifier),
      code_challenge_method: 'S256',
    })) url.searchParams.set(key, value);
    res.redirect(303, url.href);
  });

  // 2. Retour du fournisseur d'identité
  router.get('/oidc/retour', async (req, res) => {
    const fromCookie = parseCookies(req.headers.cookie)[cookieName];
    res.clearCookie(cookieName, cookieOptions);
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    // state : celui de CE navigateur, et jamais déjà utilisé. Sans cookie
    // de départ, rien n'est compté : une page web quelconque peut faire
    // ouvrir cette adresse (image…) et aurait sinon bloqué la connexion de
    // toute la maison (relecture de sécurité du 8 décembre 2026)
    if (!fromCookie || !state || state.length > 200 || !safeEqual(fromCookie, state)) {
      if (fromCookie) failed(req);
      audit('oidc_login_refused', { reason: 'state missing or mismatched', ip: req.ip });
      return finish(res, 'erreur');
    }
    const key = hashToken(state);
    const flow = flows.get(key);
    flows.delete(key);
    if (!flow || flow.expiresAt <= nowMs()) return finish(res, 'expiree');
    if (typeof req.query.error === 'string') {
      audit('oidc_login_refused', { reason: 'denied or cancelled at the identity provider', ip: req.ip });
      return finish(res, req.query.error === 'access_denied' ? 'annulee' : 'erreur');
    }
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    if (!code || code.length > 2048) return finish(res, 'erreur');

    let identity;
    try {
      identity = await identify(await discover(), code, flow);
    } catch (err) {
      failed(req);
      audit('oidc_login_refused', { reason: err.message, ip: req.ip });
      return finish(res, 'erreur');
    }

    // Reconfirmation pour autoriser un assistant IA : le même compte chez le fournisseur
    // d'identité que la session, avec une double authentification faite chez lui (« amr »
    // contient « mfa ») ; valable 5 minutes, pour cette demande seulement. Un cookie de
    // Listo volé ne suffit pas : il faut aussi la session du fournisseur, sur son site.
    if (flow.confirm) {
      const owner = db.prepare('SELECT * FROM users WHERE id = ? AND active = 1').get(flow.confirm.userId);
      const sameAccount = !!owner && owner.oidc_sub === identity.sub;
      if (!sameAccount || !identity.mfa) {
        failed(req);
        audit('oidc_confirmation_refused', { user: owner?.username ?? '(unknown)', reason: !sameAccount ? 'other account' : 'no two-factor authentication at the identity provider', ip: req.ip });
        return res.redirect(303, `/#/${flow.returnTo}?authelia=non-confirme`);
      }
      pruneConfirmations();
      confirmations.set(confirmKey(flow.confirm.key, owner.id), nowMs() + CONFIRM_MS);
      audit('oidc_confirmation', { user: owner.username, ip: req.ip, step: flow.confirm.step });
      return res.redirect(303, `/#/${flow.returnTo}?authelia=confirme`);
    }

    // Quel compte Listo ? D'abord celui qui est déjà relié à ce compte du
    // fournisseur d'identité ; sinon celui qui porte le même identifiant, s'il n'est
    // relié à aucun autre (il est alors relié à celui-ci)
    // Compte pas encore relié, qui se connecte avec son mot de passe (tout
    // compte trouvé par l'identifiant, SEC-04 ; un Admin pour un lien
    // préparé) : le mot de passe Listo d'abord (une seule fois ; ensuite, le
    // « sub » suffit). Écran « Relier votre compte » (POST /api/login/relier).
    const askLinkPassword = (target, step) => {
      if (target.active !== 1) {
        audit('oidc_login_refused', { user: target.username, reason: 'account disabled', ip: req.ip });
        return finish(res, 'refuse');
      }
      pruneLinks();
      const token = randomToken();
      links.set(hashToken(token), { userId: target.id, sub: identity.sub, mfa: identity.mfa, returnTo: flow.returnTo, tries: 0, expiresAt: nowMs() + LINK_MS });
      res.cookie(linkCookie, token, { ...linkCookieOptions, maxAge: LINK_MS });
      audit('oidc_link_password_requested', { user: target.username, ip: req.ip, ...(step ? { step } : {}) });
      return finish(res, 'relier');
    };
    let user = q.bySub.get(identity.sub);
    // Demande reliée par l'Admin à un compte existant, en attente (migration
    // 62 : le compte d'un autre Admin) : c'est ce compte-là, quel que soit
    // l'identifiant chez le fournisseur
    const waiting = user ? null : q.request.get(identity.sub);
    const target = waiting?.status === 'pending' && waiting.link_user_id ? q.byId.get(waiting.link_user_id) : null;
    if (target && target.oidc_sub) {
      // Relié entre-temps à un autre compte du fournisseur : le lien en
      // attente est oublié, la demande redevient ordinaire
      q.clearLink.run(waiting.id);
      return finish(res, 'attente');
    }
    if (target && needsLinkPassword(target)) return askLinkPassword(target, 'prepared by an admin');
    if (target) {
      // Plus un Admin qui se connecte avec son mot de passe : relié aussitôt
      if (q.bind.run(identity.sub, target.id).changes === 1) {
        q.forgetRequest.run(identity.sub);
        user = q.bySub.get(identity.sub);
        audit('account_linked_oidc', { user: user.username, ip: req.ip, step: 'prepared by an admin' });
      }
    }
    if (!user && !target) {
      // Même identifiant, majuscules ignorées ; un identifiant chez le fournisseur d'identité avec
      // des caractères que Listo n'accepte pas ne correspond à aucun compte
      const wanted = identity.username.trim().toLowerCase();
      const sameName = wanted && usernameFrom(wanted) === wanted ? q.byName.get(wanted) : null;
      if (sameName && sameName.oidc_sub && sameName.oidc_sub !== identity.sub) {
        audit('oidc_login_refused', { user: sameName.username, reason: 'account linked to another identity provider account', ip: req.ip });
        return finish(res, 'refuse');
      }
      if (sameName && nameLinkNeedsPassword(sameName)) return askLinkPassword(sameName, accountRole(sameName) === 'admin' ? null : 'same username');
      if (sameName) {
        q.bind.run(identity.sub, sameName.id);
        user = q.bySub.get(identity.sub);
        if (user) audit('account_linked_oidc', { user: user.username, ip: req.ip });
      }
    }
    if (!user) return finish(res, accountRequest(identity, req.ip));
    if (user.active !== 1) {
      audit('oidc_login_refused', { user: user.username, reason: 'account disabled', ip: req.ip });
      return finish(res, 'refuse');
    }
    const next = await openSession(req, res, user, identity.mfa);
    if (next === 'code') return finish(res, 'code');
    finish(res, null, flow.returnTo);
  });

  // Fin de la connexion d'un compte relié, actif : session ouverte avec le
  // fournisseur d'identité, ou code à 6 chiffres demandé. Renvoie 'code' ou
  // 'session'. Partagée par le retour du fournisseur et par « Relier votre
  // compte ».
  async function openSession(req, res, user, mfa) {
    // Mot de passe provisoire donné par l'Admin, jamais changé : avec le
    // fournisseur d'identité, la personne n'en a pas besoin. Il est remplacé par un mot de
    // passe aléatoire que personne ne connaît (l'Admin, qui connaissait le
    // provisoire, ne peut plus s'en servir), sans écran « Nouveau mot de passe ».
    if (user.must_change_password === 1) {
      const hash = await hashPassword(randomToken());
      db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ? AND must_change_password = 1').run(hash, user.id);
      audit('temporary_password_cleared', { user: user.username, reason: 'login with the identity provider', ip: req.ip });
    }
    // Compte avec double authentification Listo, que le fournisseur d'identité n'a pas faite :
    // le code à 6 chiffres est demandé (même écran que pour le mot de passe)
    if (user.totp_enabled === 1 && !mfa) {
      ctx.pending.start(ctx, res, user.id, { method: 'oidc' });
      audit('login_2fa_code_requested', { user: user.username, ip: req.ip, method: 'oidc' });
      return 'code';
    }
    startSession(ctx, res, user.id, { method: 'oidc' });
    audit('login_success', { user: user.username, ip: req.ip, method: 'oidc' });
    return 'session';
  }

  // --- Relier un compte (mot de passe Listo, une seule fois) ---

  function pruneLinks() {
    for (const [key, entry] of links) if (entry.expiresAt <= nowMs()) links.delete(key);
    // Mémoire bornée : la plus ancienne liaison en attente est oubliée
    while (links.size >= MAX_LINKS) links.delete(links.keys().next().value);
  }
  const forgetLink = (res, key) => {
    links.delete(key);
    res.clearCookie(linkCookie, linkCookieOptions);
  };

  // POST /api/login/relier { password } : monté par app.js dans l'API (même
  // origine exigée, corps JSON borné). Le jeton vient du cookie posé au
  // retour du fournisseur (ce navigateur seulement, 10 minutes). Mêmes
  // limites d'essais que la connexion (compte et adresse), plus 5 mauvais
  // mots de passe au plus pour cette liaison. Réponses : { user, returnTo },
  // { twoFactorRequired: true }, ou une erreur.
  const apiRouter = express.Router();
  apiRouter.post('/login/relier', async (req, res) => {
    const token = parseCookies(req.headers.cookie)[linkCookie];
    const key = token ? hashToken(token) : null;
    const entry = key ? links.get(key) : null;
    if (!entry || entry.expiresAt <= nowMs()) {
      if (key) forgetLink(res, key);
      return res.status(401).json({ error: req.t('comptes.connexion.expiree') });
    }
    const password = req.body?.password;
    if (typeof password !== 'string' || !password) return res.status(400).json({ error: req.t('comptes.connexion.requis') });
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(entry.userId);
    if (!user) {
      forgetLink(res, key);
      return res.status(401).json({ error: req.t('comptes.connexion.expiree') });
    }
    const keys = attemptKeys(req, user.username);
    if (ctx.limiter.isBlocked(keys)) return res.status(429).json({ error: req.t('comptes.tropDeTentatives') });
    // Compté avant le calcul (comme la connexion), pardonné si c'est le bon
    ctx.limiter.fail(keys);
    const ok = [...password].length <= PASSWORD_MAX && await verifyPassword(password, user.password_hash);
    if (!ok) {
      entry.tries += 1;
      if (entry.tries >= LINK_TRIES) forgetLink(res, key);
      audit('oidc_link_refused', { user: user.username, reason: 'wrong password', ip: req.ip });
      return res.status(401).json({ error: req.t('comptes.relier.incorrect') });
    }
    forgetLink(res, key);
    // Relu après le calcul : désactivé ou relié entre-temps, ou ce compte du
    // fournisseur déjà relié à un autre compte : rien n'est relié
    const current = db.prepare('SELECT * FROM users WHERE id = ?').get(entry.userId);
    if (!current || current.active !== 1) {
      audit('oidc_link_refused', { user: user.username, reason: 'account disabled', ip: req.ip });
      return res.status(401).json({ error: req.t('comptes.connexion.expiree') });
    }
    if (current.oidc_sub || q.bySub.get(entry.sub) || q.bind.run(entry.sub, current.id).changes !== 1) {
      audit('oidc_link_refused', { user: user.username, reason: 'already linked', ip: req.ip });
      return res.status(409).json({ error: req.t('comptes.fournisseur.dejaRelie', { provider: config.oidcName }) });
    }
    ctx.limiter.reset(keys);
    // Demande de compte de ce compte du fournisseur (lien préparé par l'Admin) : traitée
    q.forgetRequest.run(entry.sub);
    audit('account_linked_oidc', { user: current.username, ip: req.ip, step: 'password confirmed' });
    const linked = db.prepare('SELECT * FROM users WHERE id = ?').get(current.id);
    if (await openSession(req, res, linked, entry.mfa) === 'code') return res.json({ twoFactorRequired: true });
    const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(current.id);
    res.json({ user: publicUser(fresh, config, { method: 'oidc' }), returnTo: entry.returnTo ?? null });
  });

  // Demande acceptée par l'Admin : création du compte, relié à ce compte du
  // fournisseur d'identité, avec un mot de passe aléatoire que personne ne connaît, et
  // « … seulement » (l'Admin peut choisir ensuite « Mot de passe ou … »,
  // puis lui donner un mot de passe provisoire). Renvoie l'identifiant du compte, ou une erreur
  // { key, params, status } (texte traduit par la route avec req.t).
  // role, guest : colonnes du rôle choisi (roleColumns, public/js/access.js :
  // Utilisateur, Invité ou Admin)
  async function acceptRequest(requestId, { username, displayName, role, guest = 0 }) {
    const hash = await hashPassword(randomToken());
    return db.transaction(() => {
      const pending = q.openRequest.get(requestId);
      if (!pending) return { key: 'comptes.demande.introuvable', status: 404 };
      if (q.byName.get(username)) return { key: 'comptes.identifiant.pris', status: 409 };
      if (q.bySub.get(pending.oidc_sub)) return { key: 'comptes.fournisseur.dejaRelie', params: { provider: config.oidcName }, status: 409 };
      // « … seulement » d'office (sso_only, migration 51 : décision du
      // 25 novembre 2026) : ce compte n'a pas de mot de passe Listo
      const id = db.prepare('INSERT INTO users (username, display_name, password_hash, role, guest, oidc_sub, sso_only) VALUES (?, ?, ?, ?, ?, ?, 1)')
        .run(username, displayName, hash, role, guest, pending.oidc_sub).lastInsertRowid;
      db.prepare('DELETE FROM account_requests WHERE id = ?').run(requestId);
      return { id };
    })();
  }

  // Demande reliée par l'Admin à un compte Listo qui existe déjà (décision du
  // propriétaire du 10 décembre 2026), au lieu d'en créer un nouveau : le
  // compte garde tout (rôle, mot de passe, façon de se connecter) et s'ouvre
  // ensuite avec ce compte du fournisseur d'identité. Un compte Admin qui se
  // connecte avec son mot de passe n'est relié qu'avec le mot de passe Listo
  // de CE compte (même règle que l'écran « Relier votre compte ») :
  // - son propre compte : l'Admin tape son mot de passe ici, compté dans les
  //   limites d'essais du compte et de l'adresse ; le lien est fait aussitôt ;
  // - le compte d'un AUTRE Admin, dont il ne connaît pas le mot de passe : le
  //   lien reste en attente (account_requests.link_user_id, migration 62) ;
  //   cet Admin le confirme avec son mot de passe à sa première connexion par
  //   le fournisseur (écran « Relier votre compte »). Rien n'est ouvert avant.
  // Renvoie { id } du compte relié, { id, waiting: true } pour un lien en
  // attente, ou une erreur { key, params, status }.
  async function linkRequest(req, requestId, userId, password) {
    const alreadyLinked = { key: 'comptes.relier.compteDejaRelie', params: { provider: config.oidcName }, status: 409 };
    if (!q.openRequest.get(requestId)) return { key: 'comptes.demande.introuvable', status: 404 };
    const user = userId ? q.byId.get(userId) : null;
    if (!user) return { key: 'comptes.introuvable', status: 404 };
    if (user.oidc_sub) return alreadyLinked;
    const own = user.id === req.user.id;
    // Son propre compte Admin : son mot de passe d'abord
    const checked = own && needsLinkPassword(user);
    if (checked) {
      if (typeof password !== 'string' || !password) return { key: 'comptes.relier.motDePasseRequis', status: 400 };
      const keys = attemptKeys(req, user.username);
      if (ctx.limiter.isBlocked(keys)) return { key: 'comptes.tropDeTentatives', status: 429 };
      // Compté avant le calcul (comme la connexion), pardonné si c'est le bon
      ctx.limiter.fail(keys);
      const ok = [...password].length <= PASSWORD_MAX && await verifyPassword(password, user.password_hash);
      if (!ok) {
        audit('oidc_link_refused', { admin: req.user.username, user: user.username, reason: 'wrong password', ip: req.ip });
        // 403 et pas 401 : la session de l'Admin, elle, est valable
        return { key: 'comptes.relier.incorrect', status: 403 };
      }
      ctx.limiter.reset(keys);
    }
    // Tout est relu après le calcul du mot de passe : demande traitée,
    // compte relié, devenu Admin ou mot de passe changé entre-temps = rien de relié
    return db.transaction(() => {
      const pending = q.openRequest.get(requestId);
      if (!pending) return { key: 'comptes.demande.introuvable', status: 404 };
      const current = q.byId.get(user.id);
      if (!current) return { key: 'comptes.introuvable', status: 404 };
      if (current.oidc_sub) return alreadyLinked;
      if (q.bySub.get(pending.oidc_sub)) return { key: 'comptes.fournisseur.dejaRelie', params: { provider: config.oidcName }, status: 409 };
      if (needsLinkPassword(current)) {
        if (own) {
          if (!checked || current.password_hash !== user.password_hash) return { key: 'comptes.relier.motDePasseRequis', status: 400 };
        } else {
          // Un autre Admin : lien en attente de sa confirmation (une demande à la fois par compte)
          if (q.linkWaiting.get(current.id)) return { key: 'comptes.relier.dejaEnAttente', params: { name: current.display_name }, status: 409 };
          db.prepare('UPDATE account_requests SET link_user_id = ? WHERE id = ?').run(current.id, requestId);
          return { id: current.id, waiting: true };
        }
      }
      if (q.bind.run(pending.oidc_sub, current.id).changes !== 1) return alreadyLinked;
      db.prepare('DELETE FROM account_requests WHERE id = ?').run(requestId);
      return { id: current.id };
    })();
  }

  // Lien en attente annulé par l'Admin : la demande redevient une demande
  // ordinaire (accepter, relier ou refuser). Vrai si un lien était en attente.
  function cancelLink(requestId) {
    return db.prepare("UPDATE account_requests SET link_user_id = NULL WHERE id = ? AND status = 'pending' AND link_user_id IS NOT NULL").run(requestId).changes === 1;
  }

  // Reconfirmation encore valable pour cette demande et ce compte ?
  // consume : la reconfirmation sert une seule fois (accord donné)
  function confirmed(requestId, userId, { consume = false } = {}) {
    pruneConfirmations();
    const key = confirmKey(requestId, userId);
    const ok = confirmations.has(key);
    if (ok && consume) confirmations.delete(key);
    return ok;
  }

  return { router, apiRouter, acceptRequest, linkRequest, cancelLink, confirmed, flowCount: () => flows.size, linkCount: () => links.size };
}
