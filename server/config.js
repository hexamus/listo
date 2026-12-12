// Configuration de Listo, lue dans les variables d'environnement.
//
// Les valeurs par défaut servent au lancement direct sur un ordinateur
// (npm start). Dans Docker, elles sont fixées par docker-compose.yml.
// Aucune de ces variables ne contient de mot de passe ni de clé.

import path from 'node:path';
import { isLocale, validCurrency, translate, DEFAULT_LOCALE } from '../public/js/i18n.js';

export function loadConfig(env = process.env) {
  return {
    // Port d'écoute du serveur, à l'intérieur du conteneur
    port: env.PORT !== undefined ? Number(env.PORT) : 3000,

    // Adresse publique de l'application (servira à vérifier l'en-tête Origin)
    publicUrl: env.LISTO_PUBLIC_URL || 'http://localhost:3000',

    // Fichier de la base SQLite (dans le dossier data/)
    dbPath: path.resolve(env.LISTO_DB_PATH || 'data/listo.db'),

    // Fichier de la clé de chiffrement des secrets 2FA (dans le dossier secrets/)
    keyPath: path.resolve(env.LISTO_KEY_PATH || 'secrets/secret.key'),

    // Durée de validité d'une session, en jours (prolongée à chaque visite)
    sessionDays: Number(env.LISTO_SESSION_DAYS) || 30,

    // Vrai en production (cookies « Secure », messages d'erreur réduits…)
    production: env.NODE_ENV === 'production',

    // Commit Git de l'image installée (posé par la construction de l'image,
    // voir le Dockerfile), ou null s'il n'est pas connu
    commit: validCommit(env.LISTO_COMMIT),

    // Vérification de mise à jour (Réglages › À propos, Admin) : le serveur
    // demande à GitHub s'il existe une image plus récente. Activée par
    // défaut ; LISTO_UPDATE_CHECK=off la coupe (aucune demande vers GitHub).
    updateCheck: String(env.LISTO_UPDATE_CHECK ?? '').trim().toLowerCase() !== 'off',

    // Mode scan des listes de courses : le serveur cherche le nom d'un
    // produit dans Open Food Facts à partir de son code-barres. Activé par
    // défaut ; LISTO_PRODUCT_LOOKUP=off le coupe (aucune demande vers Open
    // Food Facts, bouton « Scanner » masqué).
    productLookup: String(env.LISTO_PRODUCT_LOOKUP ?? '').trim().toLowerCase() !== 'off',

    // Prix d'une envie lu sur la page de son lien (server/price-watch.js).
    // DÉSACTIVÉ par défaut : le serveur appelle alors des adresses écrites
    // par les comptes. LISTO_PRICE_WATCH=on l'active.
    priceWatch: String(env.LISTO_PRICE_WATCH ?? '').trim().toLowerCase() === 'on',
    // Signature (User-Agent) envoyée en lisant la page d'un lien. Facultative :
    // sans elle, Listo se présente honnêtement (« Listo/<version> (+adresse du
    // projet) »), ce que beaucoup de boutiques refusent (403, 429). Une valeur
    // mal formée est ignorée.
    priceUserAgent: validUserAgent(env.LISTO_PRICE_USER_AGENT),

    // Accès depuis Claude (serveur MCP et autorisation OAuth, voir
    // docs/mcp-cadrage.md). DÉSACTIVÉ par défaut : seul LISTO_MCP=on
    // l'active. Désactivé, toutes ses adresses (/.well-known/…, /oauth/…,
    // /api/oauth/…) répondent comme une adresse inexistante (404).
    mcp: String(env.LISTO_MCP ?? '').trim().toLowerCase() === 'on',
    // Sites des assistants IA acceptés (LISTO_MCP_SITES, facultatif) : noms
    // d'hôtes séparés par des virgules, par exemple « claude.ai,claude.com ».
    // Absent ou vide (liste vide) : tout assistant IA qui suit le standard
    // peut demander l'accès (toujours après l'accord de la personne). Avec
    // une liste : seuls ces sites (et les applications de l'ordinateur,
    // localhost). Une valeur mal formée empêche Listo de démarrer (voir
    // configProblem et validSite).
    mcpSites: siteList(env.LISTO_MCP_SITES),

    // Notifications push (voir server/push.js). DÉSACTIVÉES par défaut :
    // seul LISTO_PUSH=on les active. Désactivées : aucune clé créée, aucune
    // demande vers un service de push, leurs adresses (/api/push/…)
    // répondent comme une adresse inexistante (404).
    push: String(env.LISTO_PUSH ?? '').trim().toLowerCase() === 'on',

    // Clés VAPID des notifications (créées au premier démarrage avec
    // LISTO_PUSH=on), dans le même dossier que la clé de chiffrement
    vapidPath: path.resolve(path.dirname(path.resolve(env.LISTO_KEY_PATH || 'secrets/secret.key')), 'vapid.json'),

    // Connexion avec le fournisseur d'identité (OpenID Connect, voir server/oidc.js).
    // DÉSACTIVÉE par défaut : seul LISTO_OIDC=on l'active. Désactivée, ses
    // adresses (/oidc/…) répondent comme une adresse inexistante (404) et
    // l'écran de connexion ne montre pas de bouton.
    oidc: String(env.LISTO_OIDC ?? '').trim().toLowerCase() === 'on',
    // Connexion par identifiant et mot de passe Listo. Activée par défaut ;
    // LISTO_LOCAL_LOGIN=off la coupe (avec LISTO_OIDC=on seulement) : on
    // n'entre plus que par le fournisseur d'identité, et les sessions ouvertes par mot de
    // passe sont fermées.
    localLogin: String(env.LISTO_LOCAL_LOGIN ?? '').trim().toLowerCase() !== 'off',
    // Adresse du fournisseur d'identité (son « issuer »), par exemple https://auth.exemple.fr
    oidcIssuer: String(env.LISTO_OIDC_ISSUER ?? '').trim(),
    // Identifiant de Listo chez le fournisseur d'identité (client_id), « listo » par défaut
    oidcClientId: String(env.LISTO_OIDC_CLIENT_ID ?? '').trim() || 'listo',
    // Nom affiché sur le bouton (« Se connecter avec … »), « SSO » par défaut (nom neutre,
    // valable pour tout fournisseur)
    oidcName: validButtonName(env.LISTO_OIDC_NAME) ?? 'SSO',
    // Clé secrète du client (JAMAIS dans une variable) : fichier
    // oidc-client-secret, dans le même dossier que la clé de chiffrement
    oidcSecretPath: path.resolve(path.dirname(path.resolve(env.LISTO_KEY_PATH || 'secrets/secret.key')), 'oidc-client-secret'),
    // Réglages de la connexion par fournisseur écrits dans le compose (null
    // = pas écrit) : ils passent avant ceux choisis par l'Admin dans
    // Administration › Connexion (server/oidc-settings.js), et y sont
    // montrés verrouillés
    oidcCompose: {
      enabled: present(env.LISTO_OIDC) ? String(env.LISTO_OIDC).trim().toLowerCase() === 'on' : null,
      issuer: present(env.LISTO_OIDC_ISSUER) ? String(env.LISTO_OIDC_ISSUER).trim() : null,
      clientId: present(env.LISTO_OIDC_CLIENT_ID) ? String(env.LISTO_OIDC_CLIENT_ID).trim() : null,
      name: present(env.LISTO_OIDC_NAME) ? (validButtonName(env.LISTO_OIDC_NAME) ?? 'SSO') : null,
    },

    // Contact facultatif ajouté à l'en-tête User-Agent des demandes à Open
    // Food Facts (adresse e-mail ou URL), ou null. Une valeur mal formée est
    // ignorée (voir validContact).
    productContact: validContact(env.LISTO_PRODUCT_CONTACT),

    // Langue par défaut de l'installation (public/js/i18n.js) : « fr » ou
    // « en », le français sans réglage. Elle sert quand ni le compte ni le
    // navigateur ne donnent une langue connue (notifications comprises).
    // Une autre valeur empêche Listo de démarrer (voir configProblem).
    lang: String(env.LISTO_LANG ?? '').trim().toLowerCase() || DEFAULT_LOCALE,
    // Monnaie du prix des envies (code ISO 4217 : EUR, USD, CHF…), l'euro
    // sans réglage. Seule la présentation change (« 25,50 € », « $25.50 ») :
    // les prix gardés en base ne sont pas convertis.
    currency: String(env.LISTO_CURRENCY ?? '').trim().toUpperCase() || 'EUR',
  };
}

// Contact pour Open Food Facts : 1 à 100 caractères imprimables simples
// (lettres sans accent, chiffres, @ . : / - _ + ~ et espaces), sans
// parenthèse ni point-virgule : la valeur va dans un en-tête HTTP, elle ne
// doit rien pouvoir y casser. Toute autre valeur donne null (pas de contact).
export function validContact(value) {
  if (typeof value !== 'string') return null;
  const contact = value.trim();
  return /^[A-Za-z0-9@.:/\-_+~ ]{1,100}$/.test(contact) ? contact : null;
}

// Signature (User-Agent) facultative pour la lecture des prix : 8 à 200
// caractères ASCII imprimables, sans rien d'autre (pas de saut de ligne :
// jamais d'en-tête en plus). Toute autre valeur donne null (signature d'origine).
export function validUserAgent(value) {
  if (typeof value !== 'string') return null;
  const agent = value.trim();
  return /^[\x20-\x7e]{8,200}$/.test(agent) ? agent : null;
}

// Identifiant du client chez le fournisseur d'identité (client_id)
export const OIDC_CLIENT_ID = /^[A-Za-z0-9._~-]{1,100}$/;

// Adresse du fournisseur d'identité (issuer) : une adresse web simple, en
// https en production, sans nom, mot de passe, « ? » ni « # ». Renvoie null
// si elle convient, sinon le nom du problème (oidcAdresse, oidcHttps,
// oidcSimple), le même au démarrage et dans Administration › Connexion.
export function issuerProblem(value, production) {
  let issuer;
  try {
    issuer = new URL(value);
  } catch {
    return 'oidcAdresse';
  }
  if (issuer.protocol !== 'https:' && issuer.protocol !== 'http:') return 'oidcAdresse';
  if (production && issuer.protocol !== 'https:') return 'oidcHttps';
  if (issuer.username || issuer.password || issuer.search || issuer.hash) return 'oidcSimple';
  return null;
}

// Message de démarrage pour chaque problème d'adresse (noms écrits en entier)
const ISSUER_MESSAGES = {
  oidcAdresse: 'demarrage.config.oidcAdresse',
  oidcHttps: 'demarrage.config.oidcHttps',
  oidcSimple: 'demarrage.config.oidcSimple',
};

// Variable écrite dans le compose, avec une valeur (une ligne vide ne compte pas)
const present = (value) => value !== undefined && value !== null && String(value).trim() !== '';

// Nom du bouton de connexion : 1 à 30 caractères simples (lettres, chiffres,
// espaces, . - ' ), sinon null (le nom par défaut est gardé)
export function validButtonName(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return /^[\p{L}\p{N} .'-]{1,30}$/u.test(name) ? name : null;
}

// LISTO_MCP_SITES découpée : noms en minuscules, sans espaces autour ;
// liste vide si la variable est absente ou vide. Les noms invalides sont
// gardés tels quels : configProblem les refuse au démarrage.
export function siteList(value) {
  const text = String(value ?? '').trim();
  return text ? text.split(',').map((entry) => entry.trim().toLowerCase()) : [];
}

// Un site de LISTO_MCP_SITES : un nom d'hôte simple, comme « claude.ai ».
// Refusés : vide, schéma (https://), chemin, port, adresse IP, joker (*),
// nom sans point (localhost). Chaque partie : lettres sans accent,
// chiffres et tirets (pas au début ni à la fin), 63 caractères au plus.
export function validSite(value) {
  if (typeof value !== 'string' || value.length > 253) return false;
  const label = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
  if (!new RegExp(`^${label}(?:\\.${label})+$`).test(value)) return false;
  // Dernière partie entièrement en chiffres : une adresse IP (1.2.3.4)
  return !/^[0-9]+$/.test(value.split('.').at(-1));
}

// Un commit Git est exactement 40 caractères hexadécimaux. Toute autre
// valeur (vide, trop courte, caractères interdits, texte injecté…) est
// ignorée : elle ne sera jamais affichée.
export function validCommit(value) {
  return typeof value === 'string' && /^[0-9a-f]{40}$/.test(value) ? value : null;
}

// Langue des messages de la console (docker logs) : celle de l'installation
// (LISTO_LANG) quand elle est valable, sinon le français (LISTO_LANG
// absente ou fausse, configuration partielle des tests…). Jamais celle d'un
// compte : la console sert à la personne qui gère le serveur.
export function consoleLocale(config) {
  return isLocale(config?.lang) ? config.lang : DEFAULT_LOCALE;
}

// Vérifie la configuration avant le démarrage. Renvoie un message clair si
// quelque chose empêche Listo de démarrer, sinon null. Le message est dans
// la langue de la console (consoleLocale), le français si LISTO_LANG est
// elle-même fausse.
// En production, l'adresse publique doit être en https:// : sans HTTPS, les
// cookies « Secure » ne passent pas, le service worker (hors ligne) ne
// marche pas, et les mots de passe circuleraient en clair.
export function configProblem(config) {
  const lang = consoleLocale(config);
  let url;
  try {
    url = new URL(config.publicUrl);
  } catch {
    return translate(lang, 'demarrage.config.adresse', { value: config.publicUrl });
  }
  if (config.production && url.protocol !== 'https:') {
    return translate(lang, 'demarrage.config.https', { value: config.publicUrl });
  }
  if (config.lang !== undefined && !isLocale(config.lang)) {
    return translate(lang, 'demarrage.config.langue', { value: config.lang });
  }
  if (config.currency !== undefined && !validCurrency(config.currency)) {
    return translate(lang, 'demarrage.config.monnaie', { value: config.currency });
  }
  if (config.localLogin === false && !config.oidc) {
    return translate(lang, 'demarrage.config.connexionLocale');
  }
  if (config.oidc) {
    const issuerKey = issuerProblem(config.oidcIssuer, config.production);
    if (issuerKey) return translate(lang, ISSUER_MESSAGES[issuerKey], { value: config.oidcIssuer });
    if (!OIDC_CLIENT_ID.test(config.oidcClientId)) {
      return translate(lang, 'demarrage.config.oidcClient', { value: config.oidcClientId });
    }
  }
  const badSite = (config.mcpSites ?? []).find((site) => !validSite(site));
  if (badSite !== undefined) {
    return translate(lang, 'demarrage.config.sites', { value: badSite.slice(0, 100) });
  }
  if (!Number.isInteger(config.port) || config.port < 0 || config.port > 65535) {
    return translate(lang, 'demarrage.config.port', { value: config.port });
  }
  return null;
}
