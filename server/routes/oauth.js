// Routes de l'autorisation OAuth pour les assistants IA (étape A de docs/mcp-cadrage.md).
// Montées SEULEMENT si LISTO_MCP=on ; sinon, toutes ces adresses répondent
// comme une adresse inexistante (404).
//
// Sans session (appelées par l'assistant IA ou par le navigateur) :
//   GET  /.well-known/oauth-protected-resource/mcp   description de la ressource (RFC 9728)
//   GET  /.well-known/oauth-protected-resource       idem (adresse de repli)
//   GET  /.well-known/oauth-authorization-server     description du serveur d'autorisation (RFC 8414)
//   GET  /oauth/authorize    vérifie la demande, puis ouvre l'écran « Autoriser un assistant IA »
//   POST /oauth/token        échange du code, renouvellement (formulaire)
//   POST /oauth/revoke       révocation par l'application (RFC 7009)
//   POST /oauth/register     enregistrement automatique (DCR, RFC 7591)
// Aucune de ces routes ne lit le cookie de session : un navigateur connecté
// n'y obtient rien de plus.
//
// Avec la session (écrans « Autoriser un assistant IA » et « Assistants IA »,
// même origine exigée) :
//   GET    /api/oauth/demandes/:id         ce qu'il faut afficher
//   POST   /api/oauth/demandes/:id/accord  accord (mot de passe, et code 2FA)
//   POST   /api/oauth/demandes/:id/refus   refus
//   GET    /api/me/claude                  mes connexions actives (assistants IA)
//   DELETE /api/me/claude/:id              déconnecter une connexion
//   DELETE /api/me/claude                  tout déconnecter

import fs from 'node:fs';
import express from 'express';
import { createPasswordCheck } from '../reconfirm.js';
import { OAuthError, SCOPES, PKCE_CHALLENGE, parseScope, withParams, REQUEST_ID } from '../oauth.js';
import { requestLocale } from '../locale.js';
import { allowedFromRow } from '../features.js';

const PAGES = new URL('../pages/', import.meta.url);
// Noms des messages de l'écran « Autoriser un assistant IA »
// (public/js/i18n/fr/autorisation.js), traduits par req.t
const EXPIRED = 'autorisation.demandeExpiree';
const MAX_STATE = 500;
const MAX_LISTS = 200;

// Une seule valeur texte (un paramètre répété ou absent donne undefined)
const one = (value) => (typeof value === 'string' ? value : undefined);

// Réponse d'erreur OAuth (JSON), jamais mise en cache
function sendError(res, error) {
  res.status(error.status ?? 400).json({ error: error.error ?? 'invalid_request', error_description: error.message });
}

// Page « Demande d'autorisation invalide », avec le sprite d'icônes, dans
// chaque langue (server/pages/, server/pages/en/)
function invalidPages(publicDir) {
  const index = fs.readFileSync(`${publicDir}/index.html`, 'utf8');
  const sprite = index.slice(index.indexOf('<svg class="sprite"'), index.indexOf('</defs></svg>') + '</defs></svg>'.length);
  const page = (folder) => Buffer.from(fs.readFileSync(new URL(`${folder}autorisation-invalide.html`, PAGES), 'utf8').replace('<!-- sprite -->', sprite));
  return { fr: page(''), en: page('en/') };
}

// --- Routes sans session ---
export function oauthRoutes(ctx, { publicDir }) {
  const router = express.Router();
  const { oauth } = ctx;
  const invalidByLocale = invalidPages(publicDir);
  const noStore = (req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache' });
    next();
  };

  // Description de la ressource protégée (/mcp) : qui délivre les jetons
  const resourceMetadata = (req, res) => {
    res.set('Cache-Control', 'max-age=300');
    res.json({
      resource: oauth.resource,
      authorization_servers: [oauth.issuer],
      scopes_supported: SCOPES,
      bearer_methods_supported: ['header'],
      resource_name: 'Listo',
    });
  };
  router.get('/.well-known/oauth-protected-resource/mcp', resourceMetadata);
  router.get('/.well-known/oauth-protected-resource', resourceMetadata);

  // Description du serveur d'autorisation
  router.get('/.well-known/oauth-authorization-server', (req, res) => {
    res.set('Cache-Control', 'max-age=300');
    res.json({
      issuer: oauth.issuer,
      authorization_endpoint: `${oauth.issuer}/oauth/authorize`,
      token_endpoint: `${oauth.issuer}/oauth/token`,
      revocation_endpoint: `${oauth.issuer}/oauth/revoke`,
      registration_endpoint: `${oauth.issuer}/oauth/register`,
      scopes_supported: SCOPES,
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      revocation_endpoint_auth_methods_supported: ['none'],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    });
  });

  // Début d'une autorisation, dans le navigateur de la personne.
  // 1. Application et adresse de retour : si elles ne sont pas sûres, page
  //    d'erreur, et AUCUNE redirection (sinon Listo servirait de relais).
  // 2. Le reste : erreur renvoyée à l'application (avec state et iss),
  //    seulement vers l'ordinateur ou un site connu (oauth.canSendErrorTo) ;
  //    vers un autre site, la page d'erreur, sans redirection (sinon
  //    n'importe qui pourrait se servir de Listo comme relais).
  // 3. Demande gardée 10 minutes, puis écran « Autoriser un assistant IA ».
  router.get('/oauth/authorize', noStore, async (req, res, next) => {
    try {
      const params = req.query;
      const redirectUri = one(params.redirect_uri);
      const client = await oauth.resolveClient(one(params.client_id));
      const invalid = () => res.status(400).type('html').send(invalidByLocale[requestLocale(req, ctx.config)] ?? invalidByLocale.fr);
      if (!client || !redirectUri || !oauth.clientRedirect(client, redirectUri)) return invalid();
      const state = one(params.state);
      const back = (error, description) => (oauth.canSendErrorTo(redirectUri)
        ? res.redirect(302, withParams(redirectUri, {
          error, error_description: description, state: state && state.length <= MAX_STATE ? state : undefined, iss: oauth.issuer,
        }))
        : invalid());
      if (params.state !== undefined && (state === undefined || state.length > MAX_STATE)) return back('invalid_request', 'Paramètre state invalide.');
      if (one(params.response_type) !== 'code') return back('unsupported_response_type', 'Seul response_type=code est accepté.');
      if (one(params.code_challenge_method) !== 'S256' || !PKCE_CHALLENGE.test(one(params.code_challenge) ?? '')) {
        return back('invalid_request', 'PKCE obligatoire : code_challenge avec code_challenge_method=S256.');
      }
      if (params.resource !== undefined && one(params.resource) !== oauth.resource) return back('invalid_target', `Ressource inconnue : seule ${oauth.resource} est servie.`);
      const scope = params.scope === undefined || typeof params.scope === 'string' ? parseScope(params.scope) : null;
      if (!scope) return back('invalid_scope', `Portées connues : ${SCOPES.join(' ')}.`);
      const id = oauth.createRequest({ client, redirectUri, state, codeChallenge: params.code_challenge, scope });
      return res.redirect(303, `/#/autoriser/${id}`);
    } catch (error) {
      return next(error);
    }
  });

  // Échange de jetons : formulaire (application/x-www-form-urlencoded)
  // seulement, 10 ko au plus. Un paramètre répété est refusé.
  const form = express.urlencoded({ extended: false, limit: '10kb' });
  router.post('/oauth/token', noStore, form, (req, res) => {
    const body = req.body ?? {};
    const params = {};
    for (const [name, value] of Object.entries(body)) {
      if (typeof value !== 'string') return sendError(res, new OAuthError(400, 'invalid_request', `Paramètre répété : ${name}.`));
      params[name] = value;
    }
    try {
      if (params.grant_type === 'authorization_code') return res.json(oauth.exchangeCode(params));
      if (params.grant_type === 'refresh_token') return res.json(oauth.refresh(params));
      if (params.grant_type === undefined) throw new OAuthError(400, 'invalid_request', 'grant_type manquant (formulaire application/x-www-form-urlencoded attendu).');
      throw new OAuthError(400, 'unsupported_grant_type', 'grant_type : authorization_code ou refresh_token.');
    } catch (error) {
      if (!(error instanceof OAuthError)) throw error;
      return sendError(res, error);
    }
  });

  // Révocation demandée par l'application : toujours 200 (RFC 7009, §2.2)
  router.post('/oauth/revoke', noStore, form, (req, res) => {
    const body = req.body ?? {};
    oauth.revokeToken(one(body.token), one(body.client_id));
    res.status(200).end();
  });

  // Enregistrement automatique (DCR), corps JSON de 10 ko au plus
  router.post('/oauth/register', noStore, express.json({ limit: '10kb' }), (req, res) => {
    try {
      res.status(201).json(oauth.register(req.body, req.ip));
    } catch (error) {
      if (!(error instanceof OAuthError)) throw error;
      sendError(res, error);
    }
  });

  // Corps illisible (JSON mal formé, trop gros) : erreur OAuth, sans détail
  router.use((err, req, res, next) => {
    if (!req.path.startsWith('/oauth/')) return next(err);
    if (err.type === 'entity.too.large') return sendError(res, new OAuthError(413, 'invalid_request', 'Requête trop volumineuse.'));
    if (err.status >= 400 && err.status < 500) return sendError(res, new OAuthError(400, req.path === '/oauth/register' ? 'invalid_client_metadata' : 'invalid_request', 'Requête mal formée.'));
    return next(err);
  });

  return router;
}

// Message d'une erreur de l'accord (oauth.approve) pour l'écran : son texte
// dans la langue de la requête s'il porte un nom, sinon son explication
const consentError = (req, error) => (error.key ? req.t(error.key, error.params) : error.message);

// --- Écran « Autoriser un assistant IA » (session exigée, montée dans /api) ---
export function oauthConsentRoutes(ctx) {
  const router = express.Router();
  const { oauth } = ctx;

  const findRequest = (req, res) => {
    const request = REQUEST_ID.test(req.params.id) ? oauth.findRequest(req.params.id) : null;
    if (!request) res.status(404).json({ error: req.t(EXPIRED) });
    return request;
  };

  // Compte sans « Assistants IA » (case de l'Admin, docs/cadrage-comptes.md,
  // étape 2) : l'écran d'autorisation le dit, et l'accord est refusé (403)
  const mcpAllowed = (req, res) => {
    if (allowedFromRow(req.user).mcp) return true;
    res.status(403).json({ error: req.t('autorisation.compteNonAutorise') });
    return false;
  };

  // Mot de passe (et code 2FA) redemandés : accord d'une demande, ou
  // élargissement d'une connexion (server/reconfirm.js)
  const passwordConfirmed = createPasswordCheck(ctx);

  // Choix des listes envoyé par l'écran : 'all', ou des identifiants de
  // listes dont le compte est membre. Renvoie { allLists, listIds } ou une
  // clé de message d'erreur (400).
  function listsChoice(user, lists) {
    if (lists === 'all') return { allLists: true, listIds: [] };
    if (!Array.isArray(lists) || !lists.length || lists.length > MAX_LISTS || !lists.every((id) => typeof id === 'string')) {
      return { error: 'autorisation.choisirListe' };
    }
    const mine = new Set(ctx.lists.myLists(user).map((list) => list.id));
    const listIds = [...new Set(lists)];
    if (!listIds.every((id) => mine.has(id))) return { error: 'autorisation.listeIntrouvable' };
    return { allLists: false, listIds };
  }

  // Ce qu'il faut afficher : application, adresse de retour, portées
  // possibles, compte connecté, ses listes (identifiant, nom, icône et type)
  router.get('/oauth/demandes/:id', (req, res) => {
    if (!mcpAllowed(req, res)) return;
    const request = findRequest(req, res);
    if (!request) return;
    const lists = ctx.lists.myLists(req.user).map((list) => ({
      id: list.id, name: list.name, icon: list.icon, type: list.type,
    }));
    res.json({
      request: oauth.describeRequest(request),
      account: { username: req.user.username, displayName: req.user.display_name },
      twoFactor: req.user.totp_enabled === 1,
      // Session ouverte avec le fournisseur d'identité : confirmation par le fournisseur d'identité (pas de mot
      // de passe Listo), et déjà faite ou non pour cette demande
      confirmWith: req.sessionMethod === 'oidc' && ctx.oidc ? 'authelia' : 'password',
      confirmed: req.sessionMethod === 'oidc' && ctx.oidc ? ctx.oidc.confirmed(request.id, req.user.id) : false,
      lists,
      // Listes utilisées par ce compte (un invité sans « Listes » : l'écran
      // ne propose pas « Certaines listes », docs/cadrage-comptes.md, 4.3)
      listsUsed: ctx.features.listsUsed(req.user.id),
    });
  });

  // Accord : portée, listes, puis mot de passe (et code 2FA) redemandés
  router.post('/oauth/demandes/:id/accord', async (req, res) => {
    if (!mcpAllowed(req, res)) return;
    const request = findRequest(req, res);
    if (!request) return;
    const { scope, lists } = req.body ?? {};
    const user = req.user;
    const described = oauth.describeRequest(request);

    if (scope !== 'read' && scope !== 'write') return res.status(400).json({ error: req.t('autorisation.choisirNiveau') });
    if (scope === 'write' && !described.write) return res.status(400).json({ error: req.t('autorisation.lectureSeulementDemandee') });
    const choice = listsChoice(user, lists);
    if (choice.error) return res.status(400).json({ error: req.t(choice.error) });
    const { allLists, listIds } = choice;
    // Session ouverte avec le fournisseur d'identité : la confirmation vient du fournisseur d'identité
    // (reconnexion redemandée, voir oidc.js), à la place du mot de passe et
    // du code ; elle ne sert qu'une fois
    if (req.sessionMethod === 'oidc') {
      if (!ctx.oidc?.confirmed(request.id, user.id, { consume: true })) {
        return res.status(403).json({ error: req.t('autorisation.confirmerAvecFournisseur', { provider: ctx.config.oidcName }) });
      }
      const fresh = oauth.findRequest(request.id);
      if (!fresh) return res.status(404).json({ error: req.t(EXPIRED) });
      try {
        return res.json({ redirect: oauth.approve(fresh, user, { scope, allLists, listIds }, req.ip) });
      } catch (error) {
        if (!(error instanceof OAuthError)) throw error;
        return res.status(error.status).json({ error: consentError(req, error) });
      }
    }
    if (!(await passwordConfirmed(req, res, 'ai assistant authorization'))) return undefined;

    // La demande a pu expirer pendant la vérification du mot de passe
    const still = oauth.findRequest(request.id);
    if (!still) return res.status(404).json({ error: req.t(EXPIRED) });
    try {
      res.json({ redirect: oauth.approve(still, user, { scope, allLists, listIds }, req.ip) });
    } catch (error) {
      if (!(error instanceof OAuthError)) throw error;
      res.status(error.status).json({ error: consentError(req, error) });
    }
  });

  // Refus : retour vers l'application avec error=access_denied
  router.post('/oauth/demandes/:id/refus', (req, res) => {
    const request = findRequest(req, res);
    if (!request) return;
    res.json({ redirect: oauth.refuse(request, req.user, req.ip) });
  });

  // --- Écran « Assistants IA » : mes connexions, et les déconnecter ---
  // Aucun mot de passe demandé : déconnecter est une mesure de sécurité,
  // toujours permise. Une connexion d'un autre compte répond comme une
  // connexion inconnue (404).
  router.get('/me/claude', (req, res) => {
    res.json({ url: oauth.resource, connections: oauth.listGrants(req.user) });
  });

  // --- Modifier une connexion (4 décembre 2026, migration 59) ---
  // Niveau et listes. Restreindre ne redemande rien ; élargir (passer en
  // écriture, passer à « Toutes mes listes… », ajouter une liste) redemande
  // le mot de passe et le code, ou, depuis une session ouverte avec le
  // fournisseur d'identité, sa confirmation (/oidc/connexion?modifier=<id>),
  // comme une nouvelle autorisation. L'écriture n'est possible que si
  // l'application l'avait demandée. Une connexion d'un autre compte répond
  // comme une connexion inconnue (404).
  const grantId = (req) => (/^\d{1,15}$/.test(req.params.id) ? Number(req.params.id) : null);
  const viaProvider = (req) => req.sessionMethod === 'oidc' && !!ctx.oidc;
  const confirmKey = (id) => `connexion:${id}`;

  router.get('/me/claude/:id', (req, res) => {
    if (!mcpAllowed(req, res)) return undefined;
    const id = grantId(req);
    const connection = id === null ? null : oauth.describeOwnGrant(req.user, id);
    if (!connection) return res.status(404).json({ error: req.t('autorisation.connexionIntrouvable') });
    const lists = ctx.lists.myLists(req.user).map((list) => ({ id: list.id, name: list.name, icon: list.icon, type: list.type }));
    return res.json({
      connection,
      lists,
      listsUsed: ctx.features.listsUsed(req.user.id),
      twoFactor: req.user.totp_enabled === 1,
      confirmWith: viaProvider(req) ? 'authelia' : 'password',
      confirmed: viaProvider(req) ? ctx.oidc.confirmed(confirmKey(id), req.user.id) : false,
    });
  });

  router.patch('/me/claude/:id', async (req, res) => {
    if (!mcpAllowed(req, res)) return undefined;
    const id = grantId(req);
    const user = req.user;
    const current = id === null ? null : oauth.describeOwnGrant(user, id);
    if (!current) return res.status(404).json({ error: req.t('autorisation.connexionIntrouvable') });
    const { scope, lists } = req.body ?? {};
    if (scope !== 'read' && scope !== 'write') return res.status(400).json({ error: req.t('autorisation.choisirNiveau') });
    if (scope === 'write' && !current.askedWrite) return res.status(400).json({ error: req.t('autorisation.lectureSeulementDemandee') });
    // Compte sans « Listes » (un invité) : les listes ne se choisissent pas,
    // la sélection reste telle quelle
    const choice = ctx.features.listsUsed(user.id)
      ? listsChoice(user, lists)
      : { allLists: current.allLists, listIds: current.listIds };
    if (choice.error) return res.status(400).json({ error: req.t(choice.error) });
    const change = { scope, allLists: choice.allLists, listIds: choice.listIds };
    const widened = oauth.widensGrant(user, id, change);
    if (widened === null) return res.status(404).json({ error: req.t('autorisation.connexionIntrouvable') });
    if (widened) {
      if (viaProvider(req)) {
        if (!ctx.oidc.confirmed(confirmKey(id), user.id, { consume: true })) {
          return res.status(403).json({ error: req.t('autorisation.confirmerAvecFournisseur', { provider: ctx.config.oidcName }), confirm: true });
        }
      } else if (!(await passwordConfirmed(req, res, 'ai assistant change'))) {
        return undefined;
      }
    }
    // La connexion a pu être déconnectée pendant la vérification du mot de passe
    if (!oauth.updateOwnGrant(user, id, change, { widened, ip: req.ip })) {
      return res.status(404).json({ error: req.t('autorisation.connexionIntrouvable') });
    }
    return res.json({ connection: oauth.describeOwnGrant(user, id) });
  });

  router.delete('/me/claude/:id', (req, res) => {
    const id = /^\d{1,15}$/.test(req.params.id) ? Number(req.params.id) : null;
    if (id === null || !oauth.revokeOwnGrant(req.user, id)) return res.status(404).json({ error: req.t('autorisation.connexionIntrouvable') });
    return res.json({ ok: true });
  });

  router.delete('/me/claude', (req, res) => {
    res.json({ count: oauth.revokeAllOwn(req.user) });
  });

  return router;
}
