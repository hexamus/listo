// Point de départ de Listo : lit la configuration, ouvre la base, prépare la
// clé de chiffrement, puis démarre le serveur web.
//
// Lancement : npm start (ou « node server/index.js »)

import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, configProblem, consoleLocale } from './config.js';
import { openDatabase, schemaVersion, clearStartingData } from './db.js';
import { loadOrCreateKey } from './secrets.js';
import { createApp } from './app.js';
import { createJournalFile } from './audit.js';
import { preparePushKeys } from './push.js';
import { translate } from '../public/js/i18n.js';
import { readSecretFile } from './oidc-settings.js';

const config = loadConfig();
// Langue des messages de la console : celle de l'installation (LISTO_LANG,
// public/js/i18n/fr/demarrage.js), le français si elle n'est pas valable
const lang = consoleLocale(config);

// 0. Configuration incorrecte (adresse sans https en production…) : Listo
//    refuse de démarrer, avec un message clair dans docker logs
const problem = configProblem(config);
if (problem) {
  console.error(translate(lang, 'demarrage.refus', { problem }));
  process.exit(1);
}
// Contact pour Open Food Facts mal formé : ignoré (sans l'afficher), Listo démarre
if (process.env.LISTO_PRODUCT_CONTACT?.trim() && !config.productContact) {
  console.warn(translate(lang, 'demarrage.contactIgnore'));
}

// Signature de lecture des prix mal formée : ignorée (sans l'afficher), Listo démarre
if (process.env.LISTO_PRICE_USER_AGENT?.trim() && !config.priceUserAgent) {
  console.warn(translate(lang, 'demarrage.signaturePrixIgnoree'));
}

// Détection du prix des envies : dit au démarrage si elle est active et avec quelle
// signature (jamais la valeur de la signature elle-même)
if (config.priceWatch) {
  console.log(translate(lang, config.priceUserAgent ? 'demarrage.prixActifSignature' : 'demarrage.prixActif'));
}

// 1. Base de données (créée au premier démarrage, mise à jour ensuite).
// Base toute neuve : aucun magasin ni rayon au départ, quelle que soit la
// langue ; une base existante ne change jamais.
const freshDatabase = !fs.existsSync(config.dbPath);
const db = openDatabase(config.dbPath, { locale: lang });
if (freshDatabase) clearStartingData(db);
console.log(translate(lang, 'demarrage.base', { path: config.dbPath, version: schemaVersion(db) }));

// 2. Clé de chiffrement des secrets 2FA (créée au premier démarrage)
const { key, created } = loadOrCreateKey(config.keyPath, { locale: lang });
if (created) {
  console.log(translate(lang, 'demarrage.cle.creee', { path: config.keyPath }));
  console.log(translate(lang, 'demarrage.cle.copie'));
} else {
  console.log(translate(lang, 'demarrage.cle.chargee', { path: config.keyPath }));
}

// 2 bis. Notifications push (LISTO_PUSH=on seulement) : clés VAPID créées au
//    premier démarrage dans le dossier secrets/. Fonction coupée : rien
//    n'est lu ni créé. Jamais la clé elle-même dans les journaux.
let vapidKeys = null;
try {
  const prepared = preparePushKeys(config);
  if (prepared) {
    vapidKeys = prepared.keys;
    if (prepared.created) {
      console.log(translate(lang, 'demarrage.push.creees', { path: config.vapidPath }));
      console.log(translate(lang, 'demarrage.push.copie'));
    } else {
      console.log(translate(lang, 'demarrage.push.chargees', { path: config.vapidPath }));
    }
  }
} catch (err) {
  console.error(translate(lang, 'demarrage.refus', { problem: err.message }));
  process.exit(1);
}

// 2 ter. Connexion avec le fournisseur d'identité : la clé secrète du client
//    est lue dans secrets/oidc-client-secret (jamais dans une variable), même
//    sans LISTO_OIDC : l'Admin peut activer la connexion depuis
//    Administration › Connexion. Avec LISTO_OIDC=on dans le compose, une clé
//    absente ou vide empêche Listo de démarrer, avec un message clair.
//    Jamais la clé elle-même dans les journaux.
const oidcClientSecret = readSecretFile(config.oidcSecretPath);
if (config.oidc && !oidcClientSecret) {
  console.error(translate(lang, 'demarrage.refus', { problem: translate(lang, 'demarrage.oidc.secretManquant', { path: config.oidcSecretPath }) }));
  process.exit(1);
}

// 3. Tant qu'aucun compte n'existe : une ligne dans les journaux pour dire
//    d'ouvrir Listo et d'y créer le compte Admin (écran de première
//    configuration, sans code depuis le 10 décembre 2026, décision du
//    propriétaire : le premier venu crée l'Admin, aussi vite que possible
//    après l'installation)
if (db.prepare('SELECT COUNT(*) FROM users').pluck().get() === 0) {
  console.log(translate(lang, 'demarrage.premierAdmin', { url: config.publicUrl }));
}

// 4. Journal de sécurité, aussi écrit dans data/journal.log (à côté de la base)
const journalPath = path.join(path.dirname(config.dbPath), 'journal.log');
const journalFile = createJournalFile({ path: journalPath, locale: lang });
console.log(translate(lang, 'demarrage.journal', { path: journalPath }));

// 5. Serveur web
const app = createApp({ db, config, masterKey: key, journalFile, vapidKeys, oidcClientSecret });
const { ctx } = app.locals;
// Connexion par fournisseur d'identité (compose ou Administration ›
// Connexion) : active, ou activée mais empêchée (clé secrète absente,
// adresse refusée…), à corriger dans Administration › Connexion
if (ctx.oidc) {
  console.log(translate(lang, 'demarrage.oidc.active', { name: config.oidcName, issuer: config.oidcIssuer }));
} else if (ctx.oidcProblem) {
  console.warn(translate(lang, 'demarrage.oidc.empechee'));
}
const server = app.listen(config.port, () => {
  console.log(translate(lang, 'demarrage.port', { port: server.address().port }));
});

// 6. Sauvegarde de la base chaque nuit vers 3 h (data/backups, voir backup.js)
ctx.backups.start();
console.log(translate(lang, 'demarrage.sauvegardes', { path: ctx.backups.dir }));

// Arrêt propre (docker stop, mise à jour par « docker compose up -d »,
// Ctrl+C) : plus de nouvelle connexion, flux temps réel fermés, requêtes en
// cours terminées, notifications en attente envoyées, puis la base est
// fermée avant de quitter. Rien n'est coupé
// au milieu d'une écriture.
let stopping = false;
function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(translate(lang, 'demarrage.signal', { signal }));
  ctx.stop();                    // ménage, sauvegarde programmée, flux temps réel
  server.close(async () => {
    // Notifications regroupées encore en mémoire : envoyées avant de fermer
    // la base (3 s au plus), sinon une mise à jour les ferait perdre
    await ctx.notify?.flushAll(3000);
    db.close();
    console.log(translate(lang, 'demarrage.arret'));
    process.exit(0);
  });
  server.closeIdleConnections(); // connexions inactives fermées tout de suite
  // Une requête bloquée ne retient pas l'arrêt plus de 5 secondes (Docker
  // force l'arrêt au bout de 10)
  setTimeout(() => server.closeAllConnections(), 5000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
