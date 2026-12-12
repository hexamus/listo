// Prix d'une envie lu sur la page du lien (listes d'envies).
//
// Une envie peut avoir un lien web et un prix. Avec LISTO_PRICE_WATCH=on, le
// serveur peut lire le prix affiché sur la page du lien : à la demande
// (bouton « Détecter le prix ») et, si la personne l'a choisi pour cette
// envie, une fois par jour (« Mettre à jour automatiquement »).
//
// ATTENTION : c'est la seule fonction où le SERVEUR appelle une adresse écrite
// par un compte (partout ailleurs un lien n'est jamais appelé). Garde-fous
// contre le SSRF (faire appeler au serveur son propre réseau) :
// - DÉSACTIVÉ par défaut : LISTO_PRICE_WATCH=on pour l'activer ;
// - http ou https seulement, ports 80 et 443 seulement, sans identifiant ni
//   mot de passe dans l'adresse ;
// - seules des adresses IP PUBLIQUES sont jointes : l'adresse est vérifiée au
//   moment de la connexion (le nom n'est pas résolu deux fois : pas de
//   « DNS rebinding »), une adresse IP écrite en clair aussi ;
// - redirections suivies à la main (3 au plus), chaque étape revérifiée ;
// - délai de 8 secondes, réponse de 1,5 Mo au plus (compressions comprises),
//   page HTML seulement, aucun cookie ;
// - 20 recherches par minute et par compte, 30 par minute au total ;
// - cache en mémoire d'une heure par adresse ; une panne n'est pas gardée ;
// - le prix n'est jamais lu dans la page autrement qu'en nombre : aucun texte
//   de la page n'est renvoyé ni gardé ;
// - ni l'adresse ni le prix dans les journaux.

import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';
import { cleanLink, PRICE_MAX_CENTS } from '../public/js/wishes.js';
import { consoleLocale } from './config.js';
import { translate } from '../public/js/i18n.js';
import { userAgent as listoAgent } from './products.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
export const TIMEOUT_MS = 8000;
export const MAX_BYTES = 1.5 * 1024 * 1024;
export const MAX_REDIRECTS = 3;
export const ACCOUNT_PER_MINUTE = 20;
export const TOTAL_PER_MINUTE = 30;
export const CACHE_MS = HOUR;
export const CACHE_MAX = 300;
// Vérification automatique : une fois par jour par envie, quelques-unes par
// passage (le ménage de l'application passe toutes les heures)
export const REFRESH_EVERY_MS = 24 * HOUR;
export const REFRESH_BATCH = 10;

// --- Adresses autorisées ---

// Adresse IPv4 « a.b.c.d » -> quatre nombres
const v4 = (text) => text.split('.').map(Number);

// Cette adresse IP est-elle publique ? Refuse tout ce qui est local, privé,
// partagé (CGNAT), de documentation, de multidiffusion ou réservé, et les
// formes IPv6 qui cachent une adresse IPv4 (::ffff:10.0.0.1, 64:ff9b::…).
export function isPublicAddress(address) {
  if (typeof address !== 'string') return false;
  const kind = net.isIP(address);
  if (kind === 4) {
    const [a, b, c] = v4(address);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;      // réseau 0, privé, boucle locale, multidiffusion et réservé
    if (a === 100 && b >= 64 && b <= 127) return false;                  // partagé (CGNAT)
    if (a === 169 && b === 254) return false;                            // lien local (dont les services de métadonnées des clouds)
    if (a === 172 && b >= 16 && b <= 31) return false;                   // privé
    if (a === 192 && b === 168) return false;                            // privé
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;      // protocole IETF, documentation
    if (a === 192 && b === 88 && c === 99) return false;                 // ancien relais 6to4
    if (a === 198 && (b === 18 || b === 19)) return false;               // tests de débit
    if (a === 198 && b === 51 && c === 100) return false;                // documentation
    if (a === 203 && b === 0 && c === 113) return false;                 // documentation
    return true;
  }
  if (kind === 6) {
    const text = address.toLowerCase();
    // IPv4 écrite dans de l'IPv6 : « ::ffff:1.2.3.4 », « ::1.2.3.4 », « 64:ff9b::1.2.3.4 »
    const tail = text.match(/(\d+\.\d+\.\d+\.\d+)$/);
    if (tail) return isPublicAddress(tail[1]);
    const groups = text.split('::');
    const head = groups[0] ? groups[0].split(':').map((g) => parseInt(g || '0', 16)) : [];
    const first = head[0] ?? 0;
    if (text === '::' || text === '::1') return false;
    // « ::ffff:a00:1 » (forme en hexadécimal) : adresse IPv4 cachée
    if (/^(0*:)*:?ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(text) || /^64:ff9b::[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(text)) return false;
    if ((first & 0xfe00) === 0xfc00) return false;  // fc00::/7 : privé
    if ((first & 0xffc0) === 0xfe80) return false;  // fe80::/10 : lien local
    if ((first & 0xff00) === 0xff00) return false;  // multidiffusion
    if (first === 0x2001 && (head[1] ?? 0) === 0x0db8) return false; // documentation
    return true;
  }
  return false;
}

// Adresse du lien -> adresse acceptée (objet URL), ou null. Mêmes règles que
// partout (cleanLink), plus : ports 80 et 443 seulement, et une adresse IP
// écrite en clair doit être publique. Le nom, lui, est vérifié à la connexion.
export function allowedUrl(value) {
  const link = cleanLink(value);
  if (!link) return null;
  const url = new URL(link);
  if (url.port && url.port !== (url.protocol === 'https:' ? '443' : '80')) return null;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return isPublicAddress(host) ? url : null;
  // « localhost », noms sans point (« nas », « routeur ») et noms purement locaux
  if (!host.includes('.') || /\.(local|localhost|internal|lan|home|intranet|corp)$/i.test(host)) return null;
  return url;
}

// Recherche DNS qui refuse toute adresse non publique, au moment même de la
// connexion (même appel que celui qui sert à se connecter)
export function guardedLookup(hostname, options, callback) {
  const opts = typeof options === 'function' ? {} : options ?? {};
  const done = typeof options === 'function' ? options : callback;
  dns.lookup(hostname, { all: true, verbatim: true, family: opts.family }, (err, addresses) => {
    if (err) return done(err);
    if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address))) {
      return done(Object.assign(new Error('adresse non publique'), { code: 'ELISTOPRIVATE' }));
    }
    if (opts.all) return done(null, addresses);
    return done(null, addresses[0].address, addresses[0].family);
  });
}

// --- Lecture d'une page ---

// Signature envoyée : celle réglée par l'Admin (LISTO_PRICE_USER_AGENT), sinon
// « Listo/<version> (+adresse du projet) »
export const userAgent = (custom = null) => custom || listoAgent();

// Nom du serveur qui répond (en-tête « Server », ex. « cloudflare »), assaini
// et court : aide à comprendre un refus, ne contient jamais l'adresse demandée
const serverOf = (res) => String(res.headers.server ?? '').replace(/[^A-Za-z0-9 ._/-]/g, '').slice(0, 40).trim();

// Une demande, sans suivre de redirection : { status, location, html }
// (html : texte de la page, au plus MAX_BYTES octets décompressés)
export function getOnce(url, { agent, timeoutMs, maxBytes, json = false, lookup = guardedLookup, httpsImpl = https, httpImpl = http }) {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === 'https:' ? httpsImpl : httpImpl;
    const req = transport.request(url, {
      method: 'GET',
      lookup,
      timeout: timeoutMs,
      // En-têtes d'une navigation ordinaire (certains sites refusent les demandes qui n'en ont pas)
      headers: {
        'User-Agent': agent,
        Accept: json ? 'application/json' : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Encoding': 'gzip, deflate, br',
        'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8',
        ...(json ? {} : { 'Upgrade-Insecure-Requests': '1', 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Site': 'none', 'Sec-Fetch-User': '?1' }),
      },
    }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400) {
        res.resume();
        return resolve({ status, location: res.headers.location ?? null, html: '' });
      }
      if (status !== 200) {
        res.resume();
        return resolve({ status, location: null, html: '', server: serverOf(res) });
      }
      const type = String(res.headers['content-type'] ?? '').toLowerCase();
      if (!(json ? /^(application\/json|text\/javascript|application\/javascript)/ : /^(text\/html|application\/xhtml\+xml)/).test(type)) {
        res.resume();
        return resolve({ status: 415, location: null, html: '' });
      }
      const encoding = String(res.headers['content-encoding'] ?? '').toLowerCase();
      let stream = res;
      if (encoding === 'gzip') stream = res.pipe(zlib.createGunzip());
      else if (encoding === 'deflate') stream = res.pipe(zlib.createInflate());
      else if (encoding === 'br') stream = res.pipe(zlib.createBrotliDecompress());
      else if (encoding && encoding !== 'identity') {
        res.resume();
        return resolve({ status: 415, location: null, html: '' });
      }
      const chunks = [];
      let size = 0;
      const finish = () => resolve({ status, location: null, html: Buffer.concat(chunks).toString('utf8') });
      stream.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBytes) {
          // Page trop longue : on garde le début (le prix y est presque toujours)
          chunks.push(chunk.subarray(0, chunk.length - (size - maxBytes)));
          stream.destroy();
          res.destroy();
          return finish();
        }
        chunks.push(chunk);
      });
      stream.on('end', finish);
      stream.on('error', () => (size > 0 ? finish() : reject(new Error('lecture impossible'))));
    });
    req.on('timeout', () => req.destroy(new Error('délai dépassé')));
    // Délai TOTAL (le délai ci-dessus ne compte que le silence) : un serveur qui
    // distille sa réponse octet par octet est coupé lui aussi
    const deadline = setTimeout(() => req.destroy(new Error('délai dépassé')), timeoutMs);
    req.on('close', () => clearTimeout(deadline));
    req.on('error', reject);
    req.end();
  });
}

// Lit la page d'un lien : { html }, ou { notFound: true } (404, 410, redirection
// vers une adresse refusée…). Toute autre réponse est une erreur.
// Les tests remplacent `once` (aucun vrai réseau).
export async function fetchPage(link, { agent = userAgent(), timeoutMs = TIMEOUT_MS, maxBytes = MAX_BYTES, json = false, once = getOnce, lookup } = {}) {
  let url = allowedUrl(link);
  if (!url) return { notFound: true };
  for (let step = 0; step <= MAX_REDIRECTS; step += 1) {
    const res = await once(url, { agent, timeoutMs, maxBytes, json, lookup });
    if (res.status >= 300 && res.status < 400) {
      // Redirection : relue et revérifiée comme une adresse neuve
      let next = null;
      try {
        next = res.location ? allowedUrl(new URL(res.location, url).href) : null;
      } catch {
        next = null;
      }
      if (!next) return { notFound: true };
      url = next;
      continue;
    }
    if (res.status === 404 || res.status === 410) return { notFound: true };
    // Le site refuse les programmes (accès interdit, trop de demandes, protection
    // anti-robot) : un cas à part, annoncé tel quel à la personne
    const detail = res.server ? ` (${res.server})` : '';
    if ([401, 403, 429, 503].includes(res.status)) throw Object.assign(new Error(`HTTP ${res.status}${detail}`), { blocked: true });
    if (res.status !== 200) throw new Error(`HTTP ${res.status}${detail}`);
    if (!json) return { html: res.html };
    try {
      return { json: JSON.parse(res.html) };
    } catch {
      return { notFound: true };
    }
  }
  return { notFound: true }; // trop de redirections
}

// --- Prix dans la page ---

// Monnaie lue dans la page : trois lettres (code ISO 4217), sinon inconnue
// (null) : jamais un texte de la page
const currencyOf = (value) => (typeof value === 'string' && /^[A-Za-z]{3}$/.test(value.trim()) ? value.trim().toUpperCase() : null);

// « 1 299,00 », « 1,299.00 », « 12.99 », « 12,5 », 12.99 (nombre) -> centimes,
// ou null (absent, négatif, nul, ou plus de 100 000)
export function parseAmount(value) {
  let text;
  if (typeof value === 'number') text = Number.isFinite(value) ? String(value) : '';
  else if (typeof value === 'string') text = value.trim().startsWith('-') ? '' : value.replace(/[\s  ]/g, '').replace(/[^\d.,]/g, '');
  else return null;
  if (!text || !/\d/.test(text)) return null;
  // Le dernier séparateur est décimal s'il n'est pas répété et n'est pas suivi
  // d'exactement 3 chiffres ; sinon il sépare les milliers (« 1.299 », « 1,299,000 »)
  let whole = text;
  let fraction = '';
  const split = Math.max(text.lastIndexOf(','), text.lastIndexOf('.'));
  if (split >= 0) {
    const after = text.slice(split + 1);
    const repeated = text.split(text[split]).length - 1 > 1;
    if (after.length > 0 && after.length !== 3 && !repeated) {
      whole = text.slice(0, split);
      fraction = after;
    }
  }
  whole = whole.replace(/[.,]/g, '');
  if (!/^\d{1,7}$/.test(whole) || !/^\d{0,4}$/.test(fraction)) return null;
  const cents = Math.round(Number(`${whole}.${fraction || '0'}`) * 100);
  return cents > 0 && cents <= PRICE_MAX_CENTS ? cents : null;
}

// Valeur d'un attribut d'une balise (guillemets doubles ou simples)
function attribute(tag, name) {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'));
  return match ? (match[1] ?? match[2]) : null;
}

// Prix de la page, dans cet ordre : (1) données structurées JSON-LD
// (Product / Offer : le plus répandu), (2) balises meta Open Graph et
// product:price:amount, (3) microdonnées itemprop="price".
// Renvoie { cents, currency } ou null. Jamais d'erreur, jamais de texte de la page.
export function extractPrice(html) {
  if (typeof html !== 'string' || !html) return null;
  return fromJsonLd(html) ?? fromMeta(html) ?? fromMicrodata(html);
}

// Cherche des offres dans un objet JSON-LD (tableaux, @graph, objets imbriqués)
function offersIn(node, found = [], depth = 0) {
  if (!node || typeof node !== 'object' || depth > 8 || found.length > 20) return found;
  if (Array.isArray(node)) {
    for (const child of node) offersIn(child, found, depth + 1);
    return found;
  }
  const types = [].concat(node['@type'] ?? []).map(String);
  if (types.some((type) => /Offer$/.test(type))) {
    const raw = node.price ?? node.lowPrice ?? node.priceSpecification?.price ?? (Array.isArray(node.priceSpecification) ? node.priceSpecification[0]?.price : undefined);
    const currency = node.priceCurrency ?? node.priceSpecification?.priceCurrency ?? (Array.isArray(node.priceSpecification) ? node.priceSpecification[0]?.priceCurrency : undefined);
    const cents = parseAmount(raw);
    if (cents !== null) found.push({ cents, currency: currencyOf(currency) });
  }
  for (const key of ['@graph', 'offers', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item', 'hasVariant']) offersIn(node[key], found, depth + 1);
  return found;
}

function fromJsonLd(html) {
  const blocks = html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi);
  for (const block of blocks) {
    let data;
    try {
      data = JSON.parse(block[1].trim());
    } catch {
      continue;
    }
    const offers = offersIn(data);
    if (offers.length) return offers[0]; // la première offre du premier produit
  }
  return null;
}

function fromMeta(html) {
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
  const content = (names) => {
    for (const tag of metas) {
      const key = (attribute(tag, 'property') ?? attribute(tag, 'name') ?? attribute(tag, 'itemprop') ?? '').toLowerCase();
      if (names.includes(key)) return attribute(tag, 'content');
    }
    return null;
  };
  const cents = parseAmount(content(['product:price:amount', 'og:price:amount', 'twitter:data1', 'price']));
  if (cents === null) return null;
  const currency = content(['product:price:currency', 'og:price:currency', 'pricecurrency']);
  return { cents, currency: currencyOf(currency) };
}

function fromMicrodata(html) {
  const tags = [...html.matchAll(/<(?:meta|span|div|p|data|strong|b)\b[^>]*\bitemprop\s*=\s*["']price["'][^>]*>/gi)];
  for (const [tag] of tags) {
    const cents = parseAmount(attribute(tag, 'content') ?? attribute(tag, 'value'));
    if (cents === null) continue;
    const near = html.slice(Math.max(0, html.indexOf(tag) - 400), html.indexOf(tag) + 800);
    const currency = near.match(/itemprop\s*=\s*["']priceCurrency["'][^>]*content\s*=\s*["']([A-Za-z]{3})["']/i)
      ?? near.match(/content\s*=\s*["']([A-Za-z]{3})["'][^>]*itemprop\s*=\s*["']priceCurrency["']/i);
    return { cents, currency: currency ? currency[1].toUpperCase() : null };
  }
  return null;
}

// --- Boutiques Shopify ---
// Beaucoup de boutiques (« …/products/<nom> ») tournent sur Shopify, qui
// publie chaque produit en JSON à l'adresse « <produit>.js » (prix en
// centimes, un prix par déclinaison). Utilisé quand la page elle-même est
// refusée ou n'a pas de prix lisible.

// Adresse du produit -> adresse JSON, ou null (ce n'est pas une adresse de produit)
export function shopifyUrl(link) {
  let url;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  const match = url.pathname.match(/^((?:\/[A-Za-z]{2}(?:-[A-Za-z]{2})?)?\/(?:collections\/[^/]+\/)?products\/[^/.]+)\/?$/);
  if (!match) return null;
  const alt = new URL(`${url.origin}${match[1]}.js`);
  const variant = url.searchParams.get('variant');
  if (variant && /^\d{1,20}$/.test(variant)) alt.searchParams.set('variant', variant);
  return alt.href;
}

// JSON d'un produit Shopify -> prix en centimes de la déclinaison choisie
// (?variant=…), sinon du produit ; null si rien de lisible
export function shopifyPrice(data, link) {
  if (!data || typeof data !== 'object') return null;
  let variant = null;
  try {
    variant = new URL(link).searchParams.get('variant');
  } catch {
    variant = null;
  }
  const chosen = variant && Array.isArray(data.variants) ? data.variants.find((v) => String(v?.id) === variant) : null;
  const raw = chosen ? chosen.price : data.price ?? data.variants?.[0]?.price;
  // .js : entier en centimes ; sinon texte « 24.90 »
  const cents = Number.isInteger(raw) ? raw : parseAmount(raw);
  return Number.isInteger(cents) && cents > 0 && cents <= PRICE_MAX_CENTS ? { cents, currency: null } : null;
}

// --- Limites de débit ---

function createWindow({ max, now }) {
  const hits = new Map();
  const recent = (key) => (hits.get(key) ?? []).filter((time) => time > now() - MINUTE);
  return {
    take(key) {
      const times = recent(key);
      if (times.length >= max) {
        hits.set(key, times);
        return false;
      }
      times.push(now());
      hits.set(key, times);
      return true;
    },
    prune() {
      for (const key of hits.keys()) {
        const times = recent(key);
        if (times.length) hits.set(key, times);
        else hits.delete(key);
      }
    },
  };
}

// --- Service ---

// Options :
// - config : interrupteur (config.priceWatch) et monnaie (config.currency)
// - now : horloge
// - request : fonction qui lit une page (par défaut fetchPage ; les tests la remplacent)
// - log : ligne discrète en cas d'échec (jamais l'adresse ni le prix)
export function createPriceWatch({ config, now = Date.now, request = fetchPage, log = (line) => console.warn(line) }) {
  const cache = new Map();   // adresse -> { result, until }
  const running = new Map(); // adresse -> demande en cours (partagée)
  const accounts = createWindow({ max: ACCOUNT_PER_MINUTE, now });
  const total = createWindow({ max: TOTAL_PER_MINUTE, now });
  const lang = consoleLocale(config);
  const agent = userAgent(config.priceUserAgent);
  const UNAVAILABLE = { status: 'unavailable' };

  const enabled = () => config.priceWatch === true;

  async function ask(link) {
    if (!total.take('all')) return UNAVAILABLE;
    try {
      // 1) la page ; 2) à défaut, l'adresse JSON d'une boutique Shopify
      let price = null;
      let failure = null;
      try {
        const page = await request(link, { agent });
        price = page?.html ? extractPrice(page.html) : null;
      } catch (err) {
        failure = err;
      }
      if (!price) {
        const alt = shopifyUrl(link);
        if (alt) {
          try {
            price = shopifyPrice((await request(alt, { agent, json: true }))?.json, link);
          } catch (err) {
            failure ??= err;
          }
        }
      }
      if (!price && failure) throw failure;
      let result;
      if (!price) result = { status: 'notfound' };
      else if (price.currency && price.currency !== (config.currency ?? 'EUR')) result = { status: 'currency', currency: price.currency };
      else result = { status: 'found', priceCents: price.cents };
      cache.delete(link);
      cache.set(link, { result, until: now() + CACHE_MS });
      while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
      return result;
    } catch (err) {
      log(translate(lang, 'demarrage.prixImpossible', { reason: err?.message ?? err }));
      return err?.blocked ? { status: 'blocked' } : UNAVAILABLE;
    }
  }

  return {
    enabled,

    // Limite par compte (20 recherches par minute) : false au-delà
    allow: (userId) => accounts.take(`u${userId}`),

    // link : adresse déjà nettoyée (cleanLink). Ne lève jamais d'erreur.
    // Réponses : found { priceCents }, notfound, currency { currency },
    // unavailable, disabled
    async detect(link) {
      if (!enabled()) return { status: 'disabled' };
      if (!allowedUrl(link)) return { status: 'notfound' };
      const kept = cache.get(link);
      if (kept && kept.until > now()) return kept.result;
      if (kept) cache.delete(link);
      if (!running.has(link)) running.set(link, ask(link).finally(() => running.delete(link)));
      return running.get(link);
    },

    // Vérification automatique : les envies cochées « Mettre à jour
    // automatiquement » dont le dernier contrôle date de plus d'un jour.
    // lists : { autoPriceDue(limit, olderThanIso), autoPriceApply(id, result) }
    async refreshDue(lists) {
      if (!enabled()) return 0;
      const due = lists.autoPriceDue(REFRESH_BATCH, new Date(now() - REFRESH_EVERY_MS).toISOString());
      for (const row of due) {
        const result = await this.detect(row.link);
        // Panne : on garde l'ancien prix et on réessaiera au prochain tour du jour suivant
        lists.autoPriceApply(row.id, result.status === 'found' ? result.priceCents : null);
      }
      return due.length;
    },

    prune() {
      for (const [link, kept] of cache) if (kept.until <= now()) cache.delete(link);
      accounts.prune();
      total.prune();
    },

    cacheSize: () => cache.size,
  };
}
