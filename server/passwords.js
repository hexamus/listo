// Hachage des mots de passe avec scrypt (module crypto intégré à Node).
//
// Un mot de passe n'est jamais stocké : on garde seulement son « empreinte »,
// calculée avec un sel aléatoire propre à chaque compte. scrypt est volontairement
// lent et gourmand en mémoire, ce qui rend très coûteux de deviner un mot de
// passe à partir de son empreinte.
//
// Format stocké : scrypt$N$r$p$sel$empreinte (sel et empreinte en base64)

import crypto from 'node:crypto';
import fs from 'node:fs';
import { promisify } from 'node:util';

const scryptRaw = promisify(crypto.scrypt);

// Réglages de scrypt : N = coût, r = taille de bloc, p = parallélisme.
// N = 2^17 depuis l'audit du 12 décembre 2026 (SEC-10 : recommandation de
// l'OWASP ; 2^15 avant) : un calcul prend environ 128 Mo de mémoire et un
// tiers de seconde. Une empreinte plus ancienne reste valable ; elle est
// recalculée avec ces réglages à la prochaine connexion réussie
// (needsRehash).
export const SCRYPT_N = 2 ** 17;
let N = SCRYPT_N;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;
const MAX_MEMORY = 256 * 1024 * 1024;

// Deux calculs au plus en même temps (256 Mo au plus) : les suivants
// attendent leur tour. Évite qu'une rafale de connexions remplisse la
// mémoire du serveur.
const MAX_PARALLEL = 2;
let running = 0;
const waiting = [];
async function scrypt(...args) {
  if (running >= MAX_PARALLEL) await new Promise((resolve) => waiting.push(resolve));
  running += 1;
  try {
    return await scryptRaw(...args);
  } finally {
    running -= 1;
    waiting.shift()?.();
  }
}

// Pour les tests seulement (test/helpers.js) : un coût plus bas, pour que
// les centaines de comptes créés par les tests ne prennent pas des minutes.
// Jamais appelé par le serveur.
export function setScryptCostForTests(cost) {
  N = cost;
}

// Longueurs acceptées pour un mot de passe (en caractères)
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 200;

// Mots de passe trop courants (audit du 12 décembre 2026, SEC-11) : liste
// gardée sur le serveur (server/common-passwords.txt, environ 10 500 mots de
// passe d'au moins 10 caractères, en minuscules ; sources dans le fichier),
// lue une seule fois, au premier besoin. Rien n'est envoyé ailleurs.
let common = null;
function commonPasswords() {
  if (!common) {
    const text = fs.readFileSync(new URL('./common-passwords.txt', import.meta.url), 'utf8');
    common = new Set(text.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#')));
  }
  return common;
}

// Lettres seules, en minuscules (« Marie!2026 » → « marie »)
const lettersOf = (text) => text.toLowerCase().replace(/[^\p{L}]/gu, '');

// Vérifie un nouveau mot de passe : longueur, puis ni trop courant, ni
// l'identifiant du compte (ou « listo ») avec seulement des chiffres ou des
// signes autour (« marie123456 », « Listo-2026! »). Renvoie le message
// d'erreur sous forme { key, params } (traduit par la route avec req.t), ou
// null si le mot de passe convient.
// username : l'identifiant du compte, quand il est connu.
export function passwordProblem(password, { username = null } = {}) {
  if (typeof password !== 'string') return { key: 'comptes.motDePasse.manquant' };
  const length = [...password].length; // compte les caractères, accents compris
  if (length < PASSWORD_MIN) return { key: 'comptes.motDePasse.tropCourt', params: { min: PASSWORD_MIN } };
  if (length > PASSWORD_MAX) return { key: 'comptes.motDePasse.tropLong', params: { max: PASSWORD_MAX } };
  if (commonPasswords().has(password.normalize('NFC').toLowerCase())) return { key: 'comptes.motDePasse.tropCourant' };
  const letters = lettersOf(password.normalize('NFC'));
  const names = ['listo', typeof username === 'string' ? lettersOf(username) : ''].filter((name) => name.length >= 3);
  if (names.includes(letters)) return { key: 'comptes.motDePasse.identifiant' };
  return null;
}

// Calcule l'empreinte à stocker pour un mot de passe
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password.normalize('NFC'), salt, KEY_LENGTH, { N, r: R, p: P, maxmem: MAX_MEMORY });
  return ['scrypt', N, R, P, salt.toString('base64'), hash.toString('base64')].join('$');
}

// Vérifie un mot de passe saisi contre une empreinte stockée.
// La comparaison se fait en temps constant (timingSafeEqual) : sa durée ne
// révèle rien sur la ressemblance entre les deux.
// sameCost : pour une empreinte plus ancienne (coût plus bas), des calculs
// en plus, jetés, pour que la réponse prenne le même temps qu'avec une
// empreinte actuelle ou l'empreinte factice d'un identifiant inconnu (la
// durée ne dit pas si le compte existe, même avant son recalcul).
export async function verifyPassword(password, stored, { sameCost = false } = {}) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const [algo, n, r, p, saltB64, hashB64] = stored.split('$');
  if (algo !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const options = { N: Number(n), r: Number(r), p: Number(p), maxmem: MAX_MEMORY };
  const actual = await scrypt(password.normalize('NFC'), Buffer.from(saltB64, 'base64'), expected.length, options);
  if (sameCost && options.N > 0 && options.N < N) {
    for (let done = options.N; done < N; done += options.N) await scrypt('', crypto.randomBytes(16), expected.length, options);
  }
  return crypto.timingSafeEqual(actual, expected);
}

// Vrai si une empreinte a été calculée avec des réglages plus faibles que
// ceux d'aujourd'hui : à recalculer quand le mot de passe est connu
// (connexion réussie).
export function needsRehash(stored) {
  if (typeof stored !== 'string') return false;
  const [algo, n, r, p] = stored.split('$');
  return algo === 'scrypt' && (Number(n) < N || Number(r) < R || Number(p) < P);
}

// Empreinte d'un mot de passe aléatoire, utilisée quand l'identifiant saisi
// n'existe pas : on fait quand même le calcul, pour que la réponse prenne le
// même temps que l'identifiant existe ou non.
let dummyHash = null;
export async function getDummyHash() {
  dummyHash ??= hashPassword(crypto.randomBytes(16).toString('hex'));
  return dummyHash;
}
