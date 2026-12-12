// Petits outils partagés par les tests.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import Database from 'better-sqlite3';
import { openDatabase, MIGRATIONS } from '../server/db.js';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { hashPassword, setScryptCostForTests } from '../server/passwords.js';

// Coût de scrypt abaissé pour les tests (2^15, celui d'avant l'audit du
// 12 décembre 2026) : les tests créent des centaines de comptes. Le vrai
// coût (2^17) est vérifié par test/audit-securite.test.js.
setScryptCostForTests(2 ** 15);

// Adresse publique utilisée par les tests (pour l'en-tête Origin)
export const ORIGIN = 'http://listo.test';

// Base « d'avant » pour tester une migration : un fichier où seules les
// migrations 1 à version sont appliquées (comme une ancienne installation
// ou une ancienne sauvegarde). La suivante s'appliquera à son ouverture par
// openDatabase.
export function databaseAt(file, version) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  for (let v = 0; v < version; v++) {
    db.transaction(() => {
      const migration = MIGRATIONS[v];
      if (typeof migration === 'function') migration(db);
      else db.exec(migration);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
  return db;
}

// Crée un dossier temporaire vide, effacé à la fin du test.
export function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'listo-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// Démarre Listo sur un port libre, avec une base en mémoire, une horloge
// réglable (clock.now) et un journal capturé (logs).
// Aucun test ne contacte GitHub, Open Food Facts, claude.ai ni un service de
// push : les demandes sont remplacées par des fausses (githubRequest,
// productRequest, clientMetadataRequest, pushRequest), qui échouent par
// défaut.
const noNetwork = async () => {
  throw new Error('réseau interdit dans les tests');
};

export async function startTestApp(t, { config = {}, journalFile = null, photosDir = tempDir(t), cardPhotosDir = tempDir(t), eventOptions = {}, backupDir = tempDir(t), githubRequest = noNetwork, productRequest = noNetwork, priceRequest = noNetwork, clientMetadataRequest = noNetwork, pushRequest = noNetwork, vapidKeys = null, oidcRequest = noNetwork, oidcClientSecret = '' } = {}) {
  const clock = { now: Date.UTC(2026, 9, 16, 12, 0, 0) };
  const logs = [];
  const db = openDatabase(':memory:');
  const app = createApp({
    db,
    // adminTwoFactor : double authentification imposée aux Admin (SEC-03),
    // toujours active en service ; coupée ici pour les tests qui ne portent
    // pas sur ce point (sinon chaque Admin des tests devrait l'activer).
    // test/audit-securite.test.js la remet avec { adminTwoFactor: true }.
    // adminReconfirm : de même pour la reconfirmation des gestes sensibles
    // d'un Admin (SEC-02, server/admin-confirm.js).
    config: { ...loadConfig({}), publicUrl: ORIGIN, adminTwoFactor: false, adminReconfirm: false, ...config },
    now: () => clock.now,
    log: (line) => logs.push(line),
    journalFile,
    photosDir,
    cardPhotosDir,
    eventOptions,
    backupDir,
    githubRequest,
    productRequest,
    priceRequest,
    clientMetadataRequest,
    pushRequest,
    vapidKeys,
    oidcRequest,
    oidcClientSecret,
  });
  const server = app.listen(0);
  await once(server, 'listening');
  t.after(() => {
    app.locals.ctx.events.closeAll(); // flux temps réel encore ouverts
    app.locals.ctx.notify?.stop();    // vérifications régulières des notifications (page Notifications)
    server.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return { db, clock, logs, base, photosDir, cardPhotosDir, backupDir, ctx: app.locals.ctx, client: (options) => createClient(base, options) };
}

// Client HTTP qui garde ses cookies, comme un navigateur. Il envoie l'en-tête
// Origin de Listo (sauf origin: null) et peut simuler une adresse IP (via
// X-Forwarded-For, comme le ferait Nginx Proxy Manager).
export function createClient(base, { origin = ORIGIN, ip } = {}) {
  const jar = new Map();

  // redirect : 'manual' pour lire une redirection sans la suivre (connexion
  // avec Authelia : elle mène vers un autre site)
  async function request(method, url, body, extraHeaders = {}, { redirect = 'follow' } = {}) {
    const headers = { ...extraHeaders };
    if (origin) headers.origin = origin;
    if (ip) headers['x-forwarded-for'] = ip;
    if (jar.size) headers.cookie = [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
    if (body !== undefined) headers['content-type'] = 'application/json';

    const res = await fetch(base + url, { method, headers, redirect, body: body === undefined ? undefined : JSON.stringify(body) });
    const setCookies = res.headers.getSetCookie();
    for (const cookie of setCookies) {
      const [pair] = cookie.split(';');
      const name = pair.slice(0, pair.indexOf('=')).trim();
      const value = pair.slice(pair.indexOf('=') + 1).trim();
      if (!value || /expires=Thu, 01 Jan 1970/i.test(cookie)) jar.delete(name);
      else jar.set(name, value);
    }
    const text = await res.text();
    // Réponse JSON lue ; autre chose (page HTML, photo) : body vaut null
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, body: json, text, headers: res.headers, setCookies };
  }

  return {
    jar,
    request,
    get: (url) => request('GET', url),
    post: (url, body = {}) => request('POST', url, body),
    del: (url) => request('DELETE', url),
  };
}

// Ajoute directement un compte en base (en attendant l'administration)
// guest : 1 pour un compte « Invité » (docs/cadrage-comptes.md, migration 47)
export async function addUser(db, { username, password, role = 'user', active = 1, guest = 0, displayName = username }) {
  const hash = await hashPassword(password);
  // (sans la colonne guest pour un compte ordinaire : sert aussi aux bases
  // d'avant la migration 47)
  if (!guest) {
    return db.prepare('INSERT INTO users (username, display_name, password_hash, role, active) VALUES (?, ?, ?, ?, ?)')
      .run(username, displayName, hash, role, active).lastInsertRowid;
  }
  return db.prepare('INSERT INTO users (username, display_name, password_hash, role, active, guest) VALUES (?, ?, ?, ?, ?, ?)')
    .run(username, displayName, hash, role, active, guest).lastInsertRowid;
}

// Crée le premier Admin par la route /api/setup et renvoie son client connecté
export async function setupAdmin(app, { username = 'gabriel', password = 'MotDePasseAdmin!' } = {}) {
  const client = app.client();
  const res = await client.post('/api/setup', { username, password, displayName: 'Gabriel' });
  if (res.status !== 201) throw new Error(`Création de l'Admin impossible : ${res.text}`);
  return client;
}

// Connecte un client avec identifiant et mot de passe
export async function login(client, username, password) {
  return client.post('/api/login', { username, password });
}
