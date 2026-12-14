// Application Express : les routes du serveur.
//
// Ce fichier construit l'application sans la démarrer, pour que les tests
// puissent l'utiliser directement. Le démarrage est dans index.js.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { loadConfig, consoleLocale } from './config.js';
import { translate } from '../public/js/i18n.js';
import { runSafely } from './safe-task.js';
import { deriveKeys, buildId } from './secrets.js';
import { createLimiter } from './limiter.js';
import { createAudit } from './audit.js';
import {
  loadSession, requireAuth, requirePasswordChanged, requireTwoFactorSetup, requireSameOrigin, createPendingLogins, purgeExpiredSessions, attemptLimit,
} from './auth.js';
import { publicAuthRoutes, logoutRoute } from './routes/auth.js';
import { meRoutes } from './routes/me.js';
import { adminRoutes } from './routes/admin.js';
import { listRoutes } from './routes/lists.js';
import { exportRoutes } from './routes/export.js';
import { calendarRoutes } from './routes/calendar.js';
import { IMPORT_BYTES_MAX } from './ics-import.js';
import { photoRoutes } from './routes/photos.js';
import { reservationRoutes } from './routes/reservations.js';
import { createPhotoStore, createUploadCounter } from './photos.js';
import { createEventHub, sameSiteOnly } from './events.js';
import { createDirectory } from './directory.js';
import { createFeatures, requireLists, LIST_ROUTE_PATHS } from './features.js';
import { createSaveCounter } from './notes.js';
import { PROJECT_CREATIONS_PER_HOUR, COMMENTS_PER_HOUR } from '../public/js/projects.js';
import { createShareService, createPublicAccess } from './shares.js';
import { shareRoutes } from './routes/shares.js';
import { createNoteShareService } from './note-shares.js';
import { noteRoutes } from './routes/notes.js';
import { projectRoutes } from './routes/projects.js';
import { appointmentRoutes } from './routes/appointments.js';
import { APPOINTMENT_WRITES_PER_HOUR } from '../public/js/appointments.js';
import { labelRoutes } from './routes/labels.js';
import { publicRoutes } from './routes/public.js';
import { createBackups } from './backup.js';
import { createUpdateCheck, fetchGithub } from './update-check.js';
import { loadChangelog } from './changelog.js';
import { newestVersion } from '../public/js/changelog.js';
import { createProductLookup, fetchProduct } from './products.js';
import { productRoutes } from './routes/products.js';
import { referenceRoutes } from './routes/references.js';
import { createOAuthService } from './oauth.js';
import { fetchClientMetadata } from './oauth-clients.js';
import { createOidc, fetchOidc } from './oidc.js';
import { createOidcSettings } from './oidc-settings.js';
import { localeMiddleware, requestLocale } from './locale.js';
import { oauthRoutes, oauthConsentRoutes } from './routes/oauth.js';
import { mcpRoutes } from './mcp.js';
import { createPushService, fetchPush } from './push.js';
import { createNotifier } from './notify.js';
import { createInbox } from './inbox.js';
import { inboxRoutes } from './routes/inbox.js';
import { pushRoutes, notificationSettingsRoutes } from './routes/push.js';
import { generateVapidKeys } from './webpush.js';

// Dossier des fichiers de l'interface (HTML, CSS, JavaScript, icônes)
const PUBLIC_DIR = fileURLToPath(new URL('../public', import.meta.url));
// Scripts de démarrage réunis dans /js/boot.js (voir plus bas), dans l'ordre
export const BOOT_FILES = ['theme-boot.js', 'viewport.js', 'app-height.js'];

// Politique de sécurité du contenu (CSP), envoyée avec chaque réponse : le
// navigateur n'accepte que les fichiers venant de Listo lui-même. Aucun script
// ni style écrit directement dans la page, aucune ressource d'un autre site,
// aucune image « data: ». Une injection de code serait donc bloquée par le
// navigateur, même si elle passait ailleurs.
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  // Trusted Types : aucune adresse de script ni aucun HTML venus d'un simple
  // texte ; seule la politique « listo » (public/js/trusted.js) peut en
  // fournir, et elle n'accepte que /sw.js et /js/barcode-worker.js
  "require-trusted-types-for 'script'",
  'trusted-types listo',
].join('; ');

// Même politique pour les pages de l'application, avec une seule différence :
// 'wasm-unsafe-eval' permet de lancer le lecteur de codes-barres du mode scan
// (zxing-wasm, un programme WebAssembly copié dans public/vendor/, chargé
// depuis Listo seulement). Il autorise uniquement la compilation de
// WebAssembly, jamais l'exécution de texte comme du JavaScript ('unsafe-eval'
// reste interdit). La page du lien public (/p/…) et son API gardent la
// politique stricte ci-dessus, sans cette exception.
export const APP_CONTENT_SECURITY_POLICY = CONTENT_SECURITY_POLICY.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'");

// Adresses du lien public (page et API du visiteur sans compte)
const isPublicLinkPath = (pathname) => /^\/(p|api\/public)(\/|$)/.test(pathname);

// Fonctions du navigateur que Listo n'utilise jamais : interdites à la page
// (Permissions-Policy). Politique du lien public (/p/…, /api/public/…) :
// tout est interdit, micro et caméra compris (un visiteur sans compte ne
// dicte ni ne scanne rien). La prise de photo par le sélecteur de fichier
// du téléphone (photo d'un article) n'en dépend pas.
export const PERMISSIONS_POLICY = [
  'accelerometer=()', 'autoplay=()', 'camera=()', 'display-capture=()', 'geolocation=()',
  'gyroscope=()', 'hid=()', 'magnetometer=()', 'microphone=()', 'midi=()', 'payment=()',
  'serial=()', 'usb=()', 'xr-spatial-tracking=()',
].join(', ');

// Même politique pour les pages de l'application, avec une seule différence :
// le micro est permis à Listo lui-même, et à lui seul (« (self) » : jamais à
// un cadre ni à un autre site), pour la « Dictée vocale » (décision du 1er
// décembre 2026, migration 53 ; désactivée au départ, choix de chacun dans
// Réglages › Fonctions). Le téléphone demande quand même l'autorisation à
// la personne la première fois. Listo ne reçoit jamais la voix : la
// reconnaissance vocale du navigateur (Web Speech API) l'envoie elle-même
// au service d'Apple, de Google ou de Microsoft, sans passer par une
// requête de la page ; la CSP (connect-src 'self') n'a donc pas à changer.
// Deuxième différence (décision du propriétaire du 14 décembre 2026) : la
// caméra est permise à Listo lui-même, et à lui seul, pour le viseur du scan
// des codes-barres (comme Popote & Cellier) ; ouverte seulement après un
// appui sur « Scanner », avec l'autorisation demandée par le téléphone. Les
// images restent dans le navigateur : seul le numéro du code est envoyé.
export const APP_PERMISSIONS_POLICY = PERMISSIONS_POLICY
  .replace('microphone=()', 'microphone=(self)')
  .replace('camera=()', 'camera=(self)');

// Options :
// - db : base ouverte (obligatoire)
// - config : configuration (voir config.js)
// - masterKey : clé de secrets/secret.key
// - now : horloge (les tests la remplacent pour « avancer le temps »)
// - log : où écrire le journal de sécurité (par défaut : docker logs)
// - journalFile : écriture du journal dans un fichier (voir audit.js)
// - photosDir : dossier des photos (par défaut data/photos, à côté de la base)
// - cardPhotosDir : dossier des photos des cartes (par défaut data/card-photos)
// - eventOptions : réglages du temps réel (les tests raccourcissent le délai
//   du signal de maintien)
// - backupDir : dossier des sauvegardes nocturnes (par défaut data/backups,
//   à côté de la base). La sauvegarde est programmée par index.js.
// - githubRequest : demande à l'API de GitHub (vérification de mise à jour ;
//   les tests la remplacent : aucun vrai réseau)
// - productRequest : demande à Open Food Facts (mode scan ; les tests la
//   remplacent : aucun vrai réseau)
// - clientMetadataRequest : lecture du document d'identification (CIMD)
//   d'une application, sur une liste courte de sites seulement (claude.ai,
//   claude.com, ou ceux de LISTO_MCP_SITES ; autorisation des assistants
//   IA ; les tests la remplacent : aucun vrai réseau)
// - vapidKeys : clés des notifications push (secrets/vapid.json, lues par
//   index.js), seulement avec LISTO_PUSH=on ; absentes : une paire
//   temporaire (tests)
// - pushRequest : envoi vers un service de push (notifications ; les tests
//   la remplacent : aucun vrai réseau)
// - oidcRequest : appels vers le fournisseur d'identité (connexion OIDC ; les tests la
//   remplacent : aucun vrai réseau) ; oidcClientSecret : clé secrète du
//   client (secrets/oidc-client-secret, lue par index.js ; '' si elle manque)
export function createApp({
  db,
  config = loadConfig({}),
  masterKey = crypto.randomBytes(32),
  now = Date.now,
  log,
  journalFile = null,
  photosDir = path.join(path.dirname(config.dbPath), 'photos'),
  cardPhotosDir = path.join(path.dirname(config.dbPath), 'card-photos'),
  eventOptions = {},
  backupDir = path.join(path.dirname(config.dbPath), 'backups'),
  githubRequest = fetchGithub,
  productRequest = fetchProduct,
  clientMetadataRequest = fetchClientMetadata,
  vapidKeys = null,
  pushRequest = fetchPush,
  oidcRequest = fetchOidc,
  oidcClientSecret = '',
}) {
  // « ctx » regroupe tout ce dont les routes ont besoin
  const ctx = {
    db,
    config,
    now,
    keys: deriveKeys(masterKey),
    limiter: createLimiter({ now, maxFor: attemptLimit }),
    pending: createPendingLogins(now, config),
    audit: createAudit({ now, write: log, file: journalFile }),
    photos: createPhotoStore(photosDir),
    // Photos des cartes des projets (data/card-photos ; migration 60)
    cardPhotos: createPhotoStore(cardPhotosDir),
    uploads: createUploadCounter({ now }),
    // Duplications de listes : 20 par heure et par compte au plus
    duplicates: createUploadCounter({ limit: 20, now }),
    // Magasins et rayons créés par les comptes : 20 par heure et par compte au plus
    referenceCreations: createUploadCounter({ limit: 20, now }),
    // Étiquettes des notes créées par les comptes : 20 par heure et par compte au plus
    labelCreations: createUploadCounter({ limit: 20, now }),
    // Enregistrements de notes : 3 600 par heure et par compte au plus
    // (le téléphone en envoie au plus un par seconde ; voir server/notes.js)
    noteSaves: createSaveCounter({ now }),
    // Créations et duplications de projets : 20 par heure et par compte au
    // plus (server/projects.js, compté par la route POST /api/ops)
    projectCreations: createSaveCounter({ limit: PROJECT_CREATIONS_PER_HOUR, now }),
    // Enregistrements de la description des cartes et cases cochées : 3 600
    // par heure et par compte au plus, comme les notes
    cardSaves: createSaveCounter({ now }),
    // Commentaires des cartes : 120 par heure et par compte au plus
    // (server/projects.js, compté par la route POST /api/ops)
    commentWrites: createSaveCounter({ limit: COMMENTS_PER_HOUR, now }),
    // Écritures des rendez-vous de l'Agenda : 600 par heure et par compte
    // au plus (server/appointments.js, compté par la route POST /api/ops)
    appointmentWrites: createSaveCounter({ limit: APPOINTMENT_WRITES_PER_HOUR, now }),
  };
  // Annuaire de chaque compte (server/directory.js) : qui il peut choisir
  // pour partager ; un invité n'y apparaît que pour les Admin
  ctx.directory = createDirectory(db);
  // Fonctions de chaque compte (server/features.js) : autorisées par
  // l'Admin, allumées par la personne ; relues en base à chaque demande
  ctx.features = createFeatures(db);
  // Temps réel (flux SSE) : connexions ouvertes et envoi des messages
  ctx.events = createEventHub(ctx, eventOptions);
  // Liens publics (étape 10) et cookies de consultation des visiteurs
  ctx.publicAccess = createPublicAccess(now);
  ctx.shares = createShareService(ctx);
  // Liens publics des notes (étape 3 des notes, server/note-shares.js)
  ctx.noteShares = createNoteShareService(ctx);
  // Sauvegarde nocturne de la base (voir backup.js)
  ctx.backups = createBackups({ db, dir: backupDir, now, audit: ctx.audit });
  // Vérification de mise à jour sur GitHub (Admin, voir update-check.js)
  // (et, pour « Quoi de neuf », ce qu'apporte la version suivante)
  ctx.updates = createUpdateCheck({ config, now, request: githubRequest, installed: newestVersion(loadChangelog()) });
  // Nom d'un produit à partir de son code-barres (mode scan, voir products.js)
  ctx.products = createProductLookup({ config, now, request: productRequest });
  // Autorisation OAuth pour les assistants IA (voir oauth.js). Le service existe
  // toujours, même si LISTO_MCP est désactivé : un mot de passe changé ou un
  // compte désactivé doit révoquer ses connexions dans tous les cas. Seules
  // les ROUTES dépendent de LISTO_MCP (plus bas).
  ctx.oauth = createOAuthService(ctx, { fetchMetadata: clientMetadataRequest });
  // Notifications push (voir push.js) : seulement avec LISTO_PUSH=on.
  // Coupées : aucun service, aucune clé, aucune demande sortante.
  ctx.push = config.push ? createPushService(ctx, { keys: vapidKeys ?? generateVapidKeys(), request: pushRequest }) : null;
  ctx.pushCounters = [];
  // Page Notifications (étape 4 du cadrage, voir inbox.js) : toujours là,
  // même sans LISTO_PUSH (rien n'est envoyé ailleurs que sur ce serveur)
  ctx.inbox = createInbox(ctx);
  // Qui reçoit quoi (modifications, échéances, envies, partage ; voir
  // notify.js) : toujours actif, pour remplir la page Notifications ; le
  // téléphone n'est prévenu qu'avec LISTO_PUSH=on (ctx.push)
  ctx.notify = createNotifier(ctx);
  // Connexion avec le fournisseur d'identité (voir oidc.js) : réglée dans le
  // compose (LISTO_OIDC=on…) ou par l'Admin (Administration › Connexion,
  // server/oidc-settings.js, le compose passant d'abord). Désactivée : aucun
  // service, aucune demande sortante, ses adresses en 404.
  // ctx.reloadOidc() recopie les réglages dans config et refait le service,
  // sans redémarrer Listo (les connexions en cours chez le fournisseur sont
  // alors à recommencer). Renvoie le problème qui l'empêche de marcher, ou null.
  ctx.oidcRequest = oidcRequest;
  ctx.oidcSettings = createOidcSettings(ctx, { secret: oidcClientSecret });
  ctx.reloadOidc = () => {
    const problem = ctx.oidcSettings.apply();
    ctx.oidc = config.oidc ? createOidc(ctx, { request: oidcRequest, clientSecret: ctx.oidcSettings.secret() }) : null;
    return problem;
  };
  ctx.oidcProblem = ctx.reloadOidc();
  // Identifiant opaque de la version installée (null en développement) : le
  // téléphone le compare à celui de son code pour savoir s'il doit recharger
  // la page (voir public/js/freshness.js). Jamais le commit lui-même.
  const build = config.commit ? buildId(ctx.keys.build, config.commit) : null;
  // Aussi donné avant la connexion (GET /api/setup), pour que l'écran de
  // connexion se mette à jour : il n'apprend rien de plus, /sw.js et
  // /js/version.js le portent déjà pour tout le monde
  ctx.build = build;

  const app = express();
  app.locals.ctx = ctx;

  // Ne pas annoncer « Express » dans les réponses
  app.disable('x-powered-by');

  // En-têtes de sécurité sur toutes les réponses
  // Langue des réponses : req.t(nom, valeurs) (server/locale.js)
  app.use(localeMiddleware(config));
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': isPublicLinkPath(req.path) ? CONTENT_SECURITY_POLICY : APP_CONTENT_SECURITY_POLICY,
      'X-Content-Type-Options': 'nosniff',     // pas de « devinette » du type de fichier
      'Referrer-Policy': 'no-referrer',        // l'adresse de Listo n'est pas transmise ailleurs
      'X-Frame-Options': 'DENY',               // Listo ne peut pas être affiché dans un cadre
      // ni position, ni paiement… ; le micro pour Listo seul (dictée), jamais
      // sur le lien public
      'Permissions-Policy': isPublicLinkPath(req.path) ? PERMISSIONS_POLICY : APP_PERMISSIONS_POLICY,
      // Listo n'a rien à faire dans un moteur de recherche : aucune page, aucun
      // fichier ni réponse de l'API n'est indexé ni suivi
      'X-Robots-Tag': 'noindex, nofollow',
      // Isolement vis-à-vis des autres sites : une fenêtre ouverte depuis un
      // autre site ne peut pas piloter Listo (COOP), et aucun autre site ne
      // peut charger les fichiers ou les photos de Listo dans ses pages (CORP)
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-origin',
    });
    next();
  });

  // Listo est derrière un seul proxy inverse (HTTPS) : on ne croit son
  // en-tête X-Forwarded-For que pour un seul intermédiaire, ce qui donne la
  // vraie adresse IP du téléphone (utile pour limiter les tentatives).
  app.set('trust proxy', 1);

  // Route de surveillance : répond « ok » si le serveur et la base répondent.
  // Aucune donnée n'est renvoyée.
  app.get('/healthz', (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      db.prepare('SELECT 1').get();
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({ status: 'error' });
    }
  });

  // --- Lien public (sans compte, lecture seule) ---
  // Monté AVANT l'API : ces routes ne lisent jamais la session d'un compte, et
  // leur cookie de consultation n'est reconnu nulle part ailleurs.
  const visitor = publicRoutes(ctx, { publicDir: PUBLIC_DIR });
  app.use('/p', visitor.pageRouter);
  app.use('/api/public', visitor.apiRouter);

  // --- Autorisation OAuth pour les assistants IA (seulement avec LISTO_MCP=on) ---
  // /.well-known/… et /oauth/… : appelées par l'assistant IA ou par le navigateur,
  // sans session (le cookie n'y est jamais lu). Désactivées : 404.
  if (config.mcp) app.use(oauthRoutes(ctx, { publicDir: PUBLIC_DIR }));
  // /mcp : serveur MCP en lecture seule (jeton Bearer seulement, voir mcp.js)
  const mcp = config.mcp ? mcpRoutes(ctx) : null;
  if (mcp) app.use(mcp.router);

  // /oidc/connexion et /oidc/retour : connexion avec le fournisseur d'identité (navigateur,
  // sans session). Désactivée : 404.
  // Relues à chaque demande : le service change quand l'Admin règle la connexion.
  app.use((req, res, next) => (ctx.oidc ? ctx.oidc.router(req, res, next) : next()));

  // --- API ---
  const api = express.Router();
  // Réponses de l'API jamais gardées en cache
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.use(requireSameOrigin(config.publicUrl));    // protection CSRF, toujours en premier
  // Lot d'opérations (file d'attente du téléphone, jusqu'à 2 Mo : une note
  // peut avoir 20 000 caractères, voir queue.js) : la
  // connexion est vérifiée AVANT de lire le corps. Un visiteur non connecté
  // reçoit 401 sans que Listo lise ni analyse ce qu'il envoie.
  api.use('/ops', loadSession(ctx), requireAuth, requirePasswordChanged, requireTwoFactorSetup(ctx), express.json({ limit: '2mb' }));
  // Importer un fichier .ics dans l'Agenda : le fichier tel quel (texte,
  // 1 Mo au plus), lu seulement après la vérification de la connexion
  api.use('/agenda/import', loadSession(ctx), requireAuth, requirePasswordChanged, requireTwoFactorSetup(ctx), express.text({ type: () => true, limit: IMPORT_BYTES_MAX }));
  // Tout le reste : corps JSON de 20 ko au plus (la connexion et la création
  // du premier Admin en ont besoin avant toute session)
  api.use(express.json({ limit: '20kb' }));
  api.use(loadSession(ctx));                       // qui est connecté ? (déjà fait pour /ops)

  // Routes ouvertes à tous : premier Admin et connexion
  api.use(publicAuthRoutes(ctx));
  // « Relier votre compte » (compte Admin, première connexion avec le
  // fournisseur d'identité ; LISTO_OIDC=on seulement)
  api.use((req, res, next) => (ctx.oidc ? ctx.oidc.apiRouter(req, res, next) : next()));

  // Tout le reste exige d'être connecté, avec un mot de passe à jour (et,
  // pour un Admin connecté avec son mot de passe, la double authentification)
  api.use(requireAuth);
  api.use(requirePasswordChanged);
  api.use(requireTwoFactorSetup(ctx));
  api.use(logoutRoute(ctx));
  api.use(meRoutes(ctx));
  // Listes non utilisées par ce compte (un invité sans « Listes »,
  // docs/cadrage-comptes.md, étape 3) : toutes les routes des listes et de
  // ce qui en dépend (articles, photos, réservations, lien public, mode
  // scan, suggestions, magasins et rayons, sourdine d'une liste) répondent
  // 403 avant tout traitement. Un seul contrôle (server/features.js).
  api.use(LIST_ROUTE_PATHS, requireLists(ctx));
  api.use(listRoutes(ctx));
  api.use(productRoutes(ctx)); // mode scan (après listRoutes : utilise ctx.lists)
  api.use(referenceRoutes(ctx)); // nouveau magasin ou rayon (après listRoutes : utilise ctx.lists)
  // Écran « Autoriser un assistant IA » (LISTO_MCP=on seulement ; sinon « Route inconnue »)
  if (config.mcp) api.use(oauthConsentRoutes(ctx));
  api.use(photoRoutes(ctx));
  api.use(reservationRoutes(ctx)); // listes d'envies (après listRoutes : utilise ctx.reservations)
  api.use(shareRoutes(ctx));   // lien public, côté propriétaire
  api.use(noteRoutes(ctx));    // partage et lien public d'une note (après listRoutes : utilise ctx.notes)
  api.use(labelRoutes(ctx));   // nouvelle étiquette de note (après listRoutes : utilise ctx.labels)
  api.use(projectRoutes(ctx)); // partage, départ, effacements définitifs des projets (après listRoutes : utilise ctx.projects)
  api.use(appointmentRoutes(ctx)); // partage d'un rendez-vous de l'Agenda (après listRoutes : utilise ctx.appointments)
  api.use(exportRoutes(ctx));  // « Exporter mes données » (après listRoutes : utilise ctx.lists)
  api.use(calendarRoutes(ctx)); // L'Agenda dans le calendrier du téléphone (fichier .ics)
  // Page Notifications (GET /api/inbox…) et réglages des notifications
  // (catégories, sourdines par liste et par note) : toujours, car ils
  // valent pour la page comme pour le téléphone
  api.use(inboxRoutes(ctx));
  api.use(notificationSettingsRoutes(ctx));
  // Notifications push de cet appareil (LISTO_PUSH=on seulement ; sinon « Route inconnue »)
  if (ctx.push) api.use(pushRoutes(ctx));
  // Version installée (Réglages › À propos) : comptes connectés seulement
  // (jamais public : une version publique aiderait un attaquant). build :
  // identifiant opaque, pour que le téléphone sache si son code est périmé.
  api.get('/about', (req, res) => res.json({ commit: config.commit ?? 'non précisé', build }));
  // Flux temps réel : « la liste X a changé » (voir events.js)
  api.get('/events', sameSiteOnly(config.publicUrl), (req, res) => ctx.events.connect(req, res));
  api.use('/admin', adminRoutes(ctx));

  // Route inconnue
  api.use((req, res) => res.status(404).json({ error: req.t('reseau.routeInconnue') }));

  // Erreurs : JSON mal formé, ou problème inattendu (sans détail technique
  // dans la réponse ; le détail va dans les journaux du serveur)
  api.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: req.t('reseau.requeteMalFormee') });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: req.t('reseau.requeteTropVolumineuse') });
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: req.t('reseau.requeteInvalide') }); // adresse mal formée…
    console.error(translate(consoleLocale(config), 'demarrage.erreur'), err.message);
    res.status(500).json({ error: req.t('reseau.erreurInterne') });
  });

  app.use('/api', api);

  // sw.js et js/version.js portent l'identifiant de la version installée,
  // écrit ici au démarrage (voir public/sw.js et public/js/version.js) :
  // chaque mise à jour donne un nouveau sw.js, que le navigateur installe.
  // Jamais gardés en cache sans revalidation.
  const withBuild = (file, line) => {
    const source = fs.readFileSync(path.join(PUBLIC_DIR, file), 'utf8');
    if (!source.includes(line)) throw new Error(`${file} : ligne « ${line} » introuvable`);
    return source.replace(line, line.replace('null', JSON.stringify(build)));
  };
  const builtFiles = {
    '/sw.js': withBuild('sw.js', 'const BUILD = null;'),
    '/js/version.js': withBuild('js/version.js', 'export const BUILD = null;'),
  };
  // Démarrage de l'application (audit PERF-04) : les trois petits scripts
  // classiques qui doivent passer AVANT le premier affichage (thème choisi,
  // viewport d'Android, hauteur visible de l'écran) sont réunis en un seul
  // fichier, /js/boot.js, dans cet ordre : une seule requête au lieu de trois
  // à l'ouverture. Les fichiers restent séparés dans public/js (plus lisibles,
  // et la page du lien public charge encore viewport.js et app-height.js).
  // Chacun est une fonction appelée tout de suite : les mettre bout à bout ne
  // change rien à leur fonctionnement.
  builtFiles['/js/boot.js'] = BOOT_FILES
    .map((file) => `// --- js/${file} ---\n${fs.readFileSync(path.join(PUBLIC_DIR, 'js', file), 'utf8')}`)
    .join('\n');
  for (const [url, source] of Object.entries(builtFiles)) {
    app.get(url, (req, res) => res.type('js').set('Cache-Control', 'no-cache').send(source));
  }

  // Manifeste de l'application (nom et description à l'installation sur le
  // téléphone) dans la langue du navigateur : description et « lang »
  // traduites, le reste identique (public/manifest.webmanifest)
  const manifest = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'manifest.webmanifest'), 'utf8'));
  const MANIFEST_TEXTS = { fr: { description: manifest.description, lang: 'fr' }, en: { description: 'Shared lists: shopping, tasks…', lang: 'en' } };
  app.get('/manifest.webmanifest', (req, res) => {
    const texts = MANIFEST_TEXTS[requestLocale(req, config)] ?? MANIFEST_TEXTS.fr;
    res.type('application/manifest+json').set('Cache-Control', 'no-cache').set('Vary', 'Accept-Language').send(JSON.stringify({ ...manifest, ...texts }, null, 2));
  });

  // Fichiers de l'interface. Ils sont revalidés à chaque chargement (le
  // navigateur demande « ai-je la dernière version ? » et reçoit « 304, pas
  // changé » grâce à l'ETag), pour qu'une mise à jour de Listo soit vue tout
  // de suite. « no-cache » dit exactement cela (audit PERF-02) : en
  // production, « public, max-age=0 » arrivait réécrit en « no-store » (rien
  // gardé, tout retéléchargé), alors que « no-cache » de sw.js passait tel quel.
  // Seule exception : le lecteur de codes-barres (public/vendor/), dont
  // l'adresse contient la version (zxing-wasm-3.1.4) et dont le contenu ne
  // change donc jamais à la même adresse : gardé un an par le navigateur
  // (« immutable » : jamais redemandé), utile quand Listo n'est pas installé
  // et que le service worker ne le garde pas déjà (13 décembre 2026).
  const VENDOR_DIR = path.join(PUBLIC_DIR, 'vendor') + path.sep;
  app.use(express.static(PUBLIC_DIR, {
    cacheControl: false,
    setHeaders: (res, filePath) => res.set('Cache-Control', filePath.startsWith(VENDOR_DIR)
      ? 'public, max-age=31536000, immutable'
      : 'no-cache'),
  }));

  // Adresse inconnue (hors API) : réponse courte en français
  app.use((req, res) => res.status(404).type('text').send(req.t('reseau.pageIntrouvable')));

  // Erreur hors API (adresse mal formée, problème inattendu) : jamais de
  // trace ni de chemin de fichier dans la réponse ; le détail d'une erreur
  // inattendue va dans les journaux du serveur
  app.use((err, req, res, next) => {
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(translate(consoleLocale(config), 'demarrage.erreur'), err.message);
    // req.t existe dès la première étape ; par prudence, le français sinon
    const say = req.t ?? ((key) => translate('fr', key));
    res.status(status).type('text').send(status === 500 ? say('reseau.erreurInterne') : say('reseau.requeteInvalide'));
  });

  // Ménage régulier : sessions expirées, compteurs de tentatives et d'envois
  // périmés, listes et articles supprimés depuis plus de 30 jours (avec leurs
  // photos), liens publics arrêtés ou expirés depuis plus de 30 jours.
  // « unref » : ce minuteur n'empêche pas Listo de s'arrêter.
  // Chaque étape est protégée (audit OPS-02) : une erreur est écrite dans
  // la console et les autres étapes, puis Listo, continuent
  const step = (fn) => runSafely(config, 'cleanup', fn);
  const cleanup = () => {
    step(() => purgeExpiredSessions(ctx));
    step(() => ctx.lists.purgeDeleted());
    step(() => ctx.notes.purgeDeleted());     // notes dans la corbeille depuis plus de 30 jours
    step(() => ctx.projects.purgeDeleted());  // projets et cartes dans une corbeille depuis plus de 30 jours
    step(() => ctx.appointments.purgeDeleted()); // rendez-vous dans la corbeille depuis plus de 30 jours
    step(() => ctx.noteSaves.prune());
    step(() => ctx.projectCreations.prune());
    step(() => ctx.cardSaves.prune());
    step(() => ctx.commentWrites.prune());
    step(() => ctx.appointmentWrites.prune());
    step(() => ctx.lists.news.purgeOld());   // nouveautés : journal de plus de 30 jours, 500 événements par liste
    step(() => ctx.limiter.prune());
    step(() => ctx.uploads.prune());
    step(() => ctx.duplicates.prune());
    step(() => ctx.referenceCreations.prune());
    step(() => ctx.labelCreations.prune());
    step(() => ctx.pending.prune());
    step(() => ctx.shares.purgeOld());       // liens arrêtés ou expirés depuis plus de 30 jours
    step(() => ctx.noteShares.purgeOld());   // (même chose pour les liens des notes)
    step(() => ctx.publicAccess.prune());
    step(() => ctx.products.prune());        // produits périmés du cache du mode scan
    step(() => { for (const limiter of ctx.publicLimiters) limiter.prune(); });
    step(() => ctx.oauth.purge());           // autorisations des assistants IA : demandes, codes, jetons expirés
    step(() => mcp?.prune());                // compteurs d'appels de /mcp
    step(() => { for (const counter of ctx.pushCounters) counter.prune(); }); // notifications : compteurs de demandes
    step(() => ctx.notify?.prune());         // notifications : plafonds par heure
    step(() => ctx.inbox.purgeOld());        // page Notifications : lignes de plus de 30 jours
  };
  cleanup();
  const cleanupTimer = setInterval(cleanup, 60 * 60 * 1000);
  cleanupTimer.unref();

  // Arrêt de Listo (index.js) : plus de ménage ni de sauvegarde, flux temps
  // réel fermés
  ctx.stop = () => {
    clearInterval(cleanupTimer);
    ctx.backups.stop();
    ctx.notify?.stop();
    ctx.events.closeAll();
  };

  return app;
}
