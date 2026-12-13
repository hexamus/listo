// « Exporter mes données » (Mon compte › Mes données ; décisions du
// propriétaire des 11 et 13 décembre 2026) : un fichier .zip écrit par
// Listo (server/zip.js), avec tout ce que la personne voit et seulement
// cela (server/export.js), après son mot de passe et son code, ou une
// confirmation chez le fournisseur d'identité (server/routes/export.js).
//
// Points sensibles vérifiés :
// - rien d'une réservation, jamais, pour personne (bénéficiaire, réservant) ;
// - ni numéro de compte ni identifiant de connexion d'une autre personne ;
// - corbeille exclue, listes archivées comprises ;
// - fonctions désactivées ou non autorisées exclues ;
// - ticket à usage unique, lié au compte et à la session, 60 secondes ;
// - 5 exports par heure ; journal sans contenu.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { startTestApp, setupAdmin, addUser, login, ORIGIN } from './helpers.js';
import { fakeAuthelia, oidcApp, signIn, PEOPLE } from './oidc-helpers.js';
import { createZipWriter, readZip } from '../server/zip.js';
import { safeName, appointmentsIcs } from '../server/export.js';
import { EXPORTS_PER_HOUR } from '../server/routes/export.js';
import fr from '../public/js/i18n/fr.js';
import en from '../public/js/i18n/en.js';

const uuid = () => crypto.randomUUID();
const MINUTE = 60 * 1000;

// Petit JPEG valable (1 × 1 pixel)
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');

// Flux d'écriture en mémoire (pour le .zip sans serveur)
function memoryStream() {
  const chunks = [];
  const listeners = {};
  return {
    chunks,
    destroyed: false,
    write(buffer) {
      chunks.push(Buffer.from(buffer));
      return true;
    },
    once(event, fn) { (listeners[event] ??= []).push(fn); },
    on(event, fn) { (listeners[event] ??= []).push(fn); },
    off() {},
    buffer: () => Buffer.concat(chunks),
  };
}

// Téléchargement comme le ferait le navigateur (formulaire envoyé)
async function download(app, client, ticket, { origin = ORIGIN, site = null } = {}) {
  const headers = { 'content-type': 'application/x-www-form-urlencoded' };
  if (origin) headers.origin = origin;
  if (site) headers['sec-fetch-site'] = site;
  if (client.jar.size) headers.cookie = [...client.jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const res = await fetch(`${app.base}/api/me/export/download`, { method: 'POST', headers, body: new URLSearchParams({ ticket }).toString(), redirect: 'manual' });
  const body = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, body };
}

// Export complet d'un client : { fichiers, json }
async function exportOf(app, client, password, { photos = false } = {}) {
  const ticket = await client.post('/api/me/export/ticket', { password, photos });
  assert.equal(ticket.status, 200, ticket.text);
  const res = await download(app, client, ticket.body.ticket);
  assert.equal(res.status, 200, res.body.toString());
  assert.equal(res.headers.get('content-type'), 'application/zip');
  const files = readZip(res.body);
  return { files, json: JSON.parse(files['listo.json'].toString('utf8')), text: Object.entries(files).filter(([n]) => !n.endsWith('.jpg')).map(([, b]) => b.toString('utf8')).join('\n') };
}

// Foyer : Gabriel (Admin), Léa et Paul (Utilisateurs). Identifiants de
// connexion différents des prénoms, pour vérifier qu'ils n'apparaissent pas.
async function family(t, options = {}) {
  const app = await startTestApp(t, options);
  const gabriel = await setupAdmin(app);
  app.db.prepare("UPDATE users SET display_name = 'Gabriel' WHERE username = 'gabriel'").run();
  const ids = { gabriel: app.db.prepare("SELECT id FROM users WHERE username = 'gabriel'").pluck().get() };
  const people = { gabriel };
  for (const [login_, name] of [['lea.k42', 'Léa'], ['paul.x77', 'Paul']]) {
    const key = name === 'Léa' ? 'lea' : 'paul';
    ids[key] = await addUser(app.db, { username: login_, password: `MotDePasse-${key}`, displayName: name });
    people[key] = app.client();
    await login(people[key], login_, `MotDePasse-${key}`);
  }
  const ops = async (client, list) => {
    const results = (await client.post('/api/ops', { ops: list.map((op) => ({ id: uuid(), ...op })) })).body.results;
    assert.ok(results.every((r) => r.status === 200), JSON.stringify(results));
    return results;
  };
  return { app, ids, ops, ...people };
}

// Contenu de départ, du point de vue de Léa
async function household(t, options) {
  const f = await family(t, options);
  const L = { maison: uuid(), courses: uuid(), vieille: uuid(), jetee: uuid(), envies: uuid(), cadeaux: uuid() };
  const I = { arroser: uuid(), cafe: uuid(), velo: uuid(), livre: uuid() };
  const note = uuid();
  const trashedNote = uuid();
  const project = uuid();
  const columns = [{ columnId: uuid(), name: 'À faire' }, { columnId: uuid(), name: 'Fait' }];
  const card = uuid();
  const rdv = uuid();
  await f.ops(f.lea, [{ type: 'account.features', projects: true }]);
  await f.ops(f.lea, [
    { type: 'list.create', listId: L.maison, name: 'Maison', listType: 'tasks', dueEnabled: true },
    { type: 'item.create', listId: L.maison, itemId: I.arroser, name: 'Arroser les plantes', dueDate: '2026-10-20', repeat: 'day' },
    { type: 'list.create', listId: L.courses, name: 'Courses', listType: 'shopping' },
    { type: 'item.create', listId: L.courses, itemId: I.cafe, name: 'Café en grains', quantity: '2' },
    { type: 'list.create', listId: L.vieille, name: 'Vieille liste', listType: 'tasks' },
    { type: 'list.archive', listId: L.vieille, archived: true },
    { type: 'list.create', listId: L.jetee, name: 'Liste jetée', listType: 'tasks' },
    { type: 'list.delete', listId: L.jetee },
    { type: 'note.create', noteId: note, title: 'Recette crêpes', body: 'Farine, œufs, lait' },
    { type: 'note.create', noteId: trashedNote, title: 'Brouillon effacé', body: 'secret' },
    { type: 'note.delete', noteId: trashedNote },
    { type: 'project.create', projectId: project, name: 'Rénovation', columns },
    { type: 'card.create', projectId: project, cardId: card, columnId: columns[0].columnId, title: 'Peinture' },
    { type: 'comment.create', cardId: card, commentId: uuid(), text: 'Blanc cassé' },
    { type: 'appointment.create', appointmentId: rdv, fields: { title: 'Judo', date: '2026-10-19', allDay: false, start: '18:30', end: '19:30', place: 'Gymnase', repeat: 'week' } },
  ]);
  // La liste Maison est partagée avec Paul (« Peut modifier »)
  assert.equal((await f.lea.request('PUT', `/api/lists/${L.maison}/members`, { userIds: [f.ids.paul], access: { [f.ids.paul]: 'modification' } })).status, 200);
  // Photo du café (fichier et marque en base, comme après un envoi)
  fs.writeFileSync(path.join(f.app.photosDir, `${I.cafe}.jpg`), JPEG);
  f.app.db.prepare('UPDATE items SET photo_at = ? WHERE id = ?').run(new Date(f.app.clock.now).toISOString(), I.cafe);
  // Envies de Gabriel pour Léa, partagées avec Paul ; envies de Paul (pour
  // lui), partagées avec Léa
  await f.ops(f.gabriel, [
    { type: 'list.create', listId: L.envies, name: 'Envies de Léa', listType: 'wishes', forUserId: f.ids.lea },
    { type: 'item.create', listId: L.envies, itemId: I.velo, name: 'Vélo' },
  ]);
  assert.equal((await f.gabriel.request('PUT', `/api/lists/${L.envies}/members`, { userIds: [f.ids.lea, f.ids.paul], access: { [f.ids.paul]: 'modification' } })).status, 200);
  await f.ops(f.paul, [
    { type: 'list.create', listId: L.cadeaux, name: 'Envies de Paul', listType: 'wishes', forMe: true },
    { type: 'item.create', listId: L.cadeaux, itemId: I.livre, name: 'Livre' },
  ]);
  assert.equal((await f.paul.request('PUT', `/api/lists/${L.cadeaux}/members`, { userIds: [f.ids.lea], access: { [f.ids.lea]: 'lecture' } })).status, 200);
  return { ...f, L, I, note, trashedNote, project, card, rdv };
}

// --- Fichier .zip ---

test('zip : noms en UTF-8, textes compressés, photos rangées telles quelles, sommes de contrôle', async () => {
  const out = memoryStream();
  const zip = createZipWriter(out, { date: new Date(2026, 11, 13, 10, 30) });
  await zip.add('listes/Crêpes et café.md', '# Crêpes\n'.repeat(50));
  await zip.add('photos/x.jpg', JPEG, { store: true });
  await zip.finish();
  const files = readZip(out.buffer());
  assert.deepEqual(Object.keys(files), ['listes/Crêpes et café.md', 'photos/x.jpg']);
  assert.equal(files['listes/Crêpes et café.md'].toString(), '# Crêpes\n'.repeat(50));
  assert.ok(files['photos/x.jpg'].equals(JPEG));
  // Texte compressé : 500 octets au départ, bien moins dans le .zip
  const small = memoryStream();
  const textOnly = createZipWriter(small);
  await textOnly.add('a.md', '# Crêpes\n'.repeat(50));
  await textOnly.finish();
  assert.ok(small.buffer().length < 200, `${small.buffer().length} octets`);
  // Noms dangereux ou en double : refusés
  const zip2 = createZipWriter(memoryStream());
  await assert.rejects(zip2.add('../evasion.txt', 'x'));
  await assert.rejects(zip2.add('/racine.txt', 'x'));
  await zip2.add('a.txt', 'x');
  await assert.rejects(zip2.add('a.txt', 'y'));
});

test('noms de fichiers sûrs : caractères interdits, points, noms réservés, longueur, nom vide', () => {
  assert.equal(safeName('Courses / Bricolage: "été"?', 'X'), 'Courses Bricolage été');
  assert.equal(safeName('..\\..\\etc', 'X'), 'etc');
  assert.equal(safeName('...', 'Sans titre'), 'Sans titre');
  assert.equal(safeName('CON', 'X'), '_CON');
  assert.equal(safeName('a\u0000b\nc', 'X'), 'a b c');
  assert.equal([...safeName('é'.repeat(200), 'X')].length, 80);
});

test('Agenda au format .ics : répétition, fin de mois, fois supprimée ou déplacée, texte protégé', () => {
  const ics = appointmentsIcs([
    { id: 'a1', title: 'Judo; ceinture, jaune', date: '2026-10-19', allDay: false, start: '18:30', end: '19:30', place: 'Gymnase\rDTSTART:20000101T000000', note: 'Ligne 1\nLigne 2', repeat: 'week', repeatInterval: 2, repeatCount: 10,
      exceptions: [{ date: '2026-11-02', deleted: true }, { date: '2026-11-16', newDate: '2026-11-17', start: '17:00' }] },
    { id: 'a2', title: 'Loyer', date: '2026-01-31', allDay: true, repeat: 'month', repeatUntil: '2026-12-31', exceptions: [] },
  ], new Date(Date.UTC(2026, 11, 13)));
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=10\r\n/);
  assert.match(ics, /EXDATE:20261102T183000\r\n/);
  assert.match(ics, /RECURRENCE-ID:20261116T183000\r\nDTSTART:20261117T170000\r\n/);
  assert.match(ics, /SUMMARY:Judo\\; ceinture\\, jaune\r\n/);
  assert.match(ics, /DESCRIPTION:Ligne 1\\nLigne 2\r\n/);
  // Un « \r » seul ne crée jamais une ligne du fichier
  assert.match(ics, /LOCATION:Gymnase\\nDTSTART:20000101T000000\r\n/);
  assert.doesNotMatch(ics, /\r(?!\n)/);
  assert.match(ics, /RRULE:FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=31,-1;BYSETPOS=1;UNTIL=20261231\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20260131\r\nDTEND;VALUE=DATE:20260201\r\n/);
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
});

// --- Contenu ---

test('contenu : tout ce que je vois (partagé compris, archives comprises), jamais la corbeille', async (t) => {
  const h = await household(t);
  const summary = await h.lea.get('/api/me/export');
  assert.equal(summary.status, 200);
  assert.equal(summary.body.lists, 5, 'Maison, Courses, Vieille liste, Envies de Léa, Envies de Paul');
  assert.equal(summary.body.archived, 1);
  assert.equal(summary.body.notes, 1);
  assert.equal(summary.body.projects, 1);
  assert.equal(summary.body.cards, 1);
  assert.equal(summary.body.appointments, 1);
  assert.equal(summary.body.photos, 1);
  assert.equal(summary.body.photoBytes, JPEG.length);
  assert.equal(summary.body.confirmWith, 'password');
  assert.match(summary.body.fileName, /^listo-export-\d{4}-\d{2}-\d{2}\.zip$/);

  const { files, json, text } = await exportOf(h.app, h.lea, 'MotDePasse-lea');
  const names = Object.keys(files);
  assert.equal(names[0], 'LISEZMOI.txt');
  for (const name of ['listes/Maison.md', 'listes/Courses.md', 'listes/Vieille liste.md', 'notes/Recette crêpes.md', 'projets/Rénovation.md', 'agenda.md', 'agenda.ics', 'listo.json']) {
    assert.ok(names.includes(name), `${name} dans ${names.join(', ')}`);
  }
  assert.ok(!names.some((n) => n.endsWith('.jpg')), 'pas de photo sans les demander');
  assert.equal(json.format, 'listo-export');
  assert.equal(json.version, 1);
  assert.equal(json.account.name, 'Léa');
  assert.ok(json.lists.find((l) => l.name === 'Vieille liste').archivedAt, 'archivée comprise');
  assert.ok(!text.includes('Liste jetée') && !text.includes('Brouillon effacé') && !text.includes('secret'), 'corbeille exclue');
  const maison = files['listes/Maison.md'].toString();
  assert.match(maison, /^# Maison\n/);
  assert.match(maison, /Partagé avec Paul \(Peut modifier\)/);
  assert.match(maison, /- \[ \] Arroser les plantes · pour le 20 octobre 2026 · Chaque jour/);
  assert.match(files['projets/Rénovation.md'].toString(), /### Peinture[\s\S]*#### Commentaires\n\n- Léa, le \d+ octobre 2026 : Blanc cassé/);
  assert.match(files['agenda.ics'].toString(), /SUMMARY:Judo/);
  assert.match(files['notes/Recette crêpes.md'].toString(), /Farine, œufs, lait/);
  assert.equal(json.lists.find((l) => l.name === 'Maison').sharedWith[0].name, 'Paul');
  assert.equal(json.projects[0].columns[0].cards[0].comments[0].text, 'Blanc cassé');
});

test('photos au choix : rangées par liste, au nom de l\'élément, et citées dans la liste', async (t) => {
  const h = await household(t);
  const { files, json } = await exportOf(h.app, h.lea, 'MotDePasse-lea', { photos: true });
  assert.ok(files['photos/listes/Courses/Café en grains.jpg'].equals(JPEG));
  assert.match(files['listes/Courses.md'].toString(), /photo : \.\.\/photos\/listes\/Courses\/Café en grains\.jpg/);
  assert.equal(json.lists.find((l) => l.name === 'Courses').items[0].photo, 'photos/listes/Courses/Café en grains.jpg');
});

test('ni numéro de compte ni identifiant de connexion d\'une autre personne', async (t) => {
  const h = await household(t);
  const { text, json } = await exportOf(h.app, h.lea, 'MotDePasse-lea');
  assert.ok(!text.includes('paul.x77'), 'identifiant de Paul');
  assert.ok(!text.includes('lea.k42'), 'mon identifiant non plus');
  assert.ok(!text.includes('gabriel"') && !/"username"/.test(text));
  // Aucun numéro de compte : les seuls nombres sont des prix, des pas de
  // répétition, des nombres de fois et des versions
  const NUMBERS = new Set(['version', 'cents', 'interval', 'count']);
  const walk = (value, where) => {
    if (Array.isArray(value)) return value.forEach((v, i) => walk(v, `${where}[${i}]`));
    if (value && typeof value === 'object') {
      for (const [key, v] of Object.entries(value)) {
        if (typeof v === 'number') assert.ok(NUMBERS.has(key), `${where}.${key} = ${v}`);
        walk(v, `${where}.${key}`);
      }
    }
  };
  walk({ ...json, account: { name: json.account.name } }, 'json');
});

test('envies : rien d\'une réservation ni d\'une marque « Acheté », pour le bénéficiaire comme pour le réservant', async (t) => {
  const h = await household(t);
  const clean = (exp) => {
    const json = { ...exp.json, exportedAt: null };
    return JSON.stringify(json);
  };
  const leaBefore = clean(await exportOf(h.app, h.lea, 'MotDePasse-lea'));
  const paulBefore = clean(await exportOf(h.app, h.paul, 'MotDePasse-paul'));
  // Paul réserve le vélo de Léa et le marque « Acheté » ; Léa réserve le livre de Paul
  assert.equal((await h.paul.post(`/api/items/${h.I.velo}/reservation`, {})).status, 200);
  await h.ops(h.paul, [{ type: 'gift.bought', itemId: h.I.velo, bought: true }]);
  assert.equal((await h.lea.post(`/api/items/${h.I.livre}/reservation`, {})).status, 200);
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM reservations').pluck().get(), 2);
  const leaAfter = clean(await exportOf(h.app, h.lea, 'MotDePasse-lea'));
  const paulAfter = clean(await exportOf(h.app, h.paul, 'MotDePasse-paul'));
  assert.equal(leaAfter, leaBefore, 'bénéficiaire (et réservante du livre) : identique');
  assert.equal(paulAfter, paulBefore, 'réservant : identique, même pas ses propres réservations');
  assert.ok(!/reserv|bought|achet/i.test(leaAfter));
});

test('fonctions désactivées : rien de ces fonctions ; listes d\'un invité sans « Listes » : rien', async (t) => {
  const h = await household(t);
  await h.ops(h.lea, [{ type: 'account.features', notes: false, projects: false }]);
  const summary = (await h.lea.get('/api/me/export')).body;
  assert.equal(summary.notes, 0);
  assert.equal(summary.projects, 0);
  const { files, json } = await exportOf(h.app, h.lea, 'MotDePasse-lea');
  assert.equal(json.notes.length, 0);
  assert.equal(json.projects.length, 0);
  assert.ok(!Object.keys(files).some((n) => n.startsWith('notes/') || n.startsWith('projets/')));
  // Invité sans Listes (case de l'Admin décochée) : aucune liste
  const guestId = await addUser(h.app.db, { username: 'max.g1', password: 'MotDePasse-max', guest: 1, displayName: 'Max' });
  h.app.db.prepare('UPDATE users SET lists_allowed = 0 WHERE id = ?').run(guestId);
  const max = h.app.client();
  await login(max, 'max.g1', 'MotDePasse-max');
  const guest = await exportOf(h.app, max, 'MotDePasse-max');
  assert.equal(guest.json.lists.length, 0);
  assert.ok(!Object.keys(guest.files).some((n) => n.startsWith('listes/')));
});

test('l\'Admin n\'exporte que ce qu\'il voit lui-même', async (t) => {
  const h = await household(t);
  const { json, text } = await exportOf(h.app, h.gabriel, 'MotDePasseAdmin!');
  assert.deepEqual(json.lists.map((l) => l.name), ['Envies de Léa']);
  assert.ok(!text.includes('Recette crêpes') && !text.includes('Rénovation') && !text.includes('Judo'));
});

test('anglais : dossiers et textes dans la langue du compte', async (t) => {
  const h = await household(t);
  assert.equal((await h.lea.request('PUT', '/api/me/locale', { locale: 'en' })).status, 200);
  const { files } = await exportOf(h.app, h.lea, 'MotDePasse-lea');
  assert.ok(files['README.txt']);
  assert.ok(files['lists/Maison.md']);
  assert.match(files['lists/Maison.md'].toString(), /Shared with Paul \(Can edit\)/);
  assert.match(files['lists/Maison.md'].toString(), /due October 20, 2026/);
});

// --- Confirmation, ticket, limite, journal ---

test('mot de passe exigé ; ticket à usage unique, lié au compte et à la session, 60 secondes ; journal sans contenu', async (t) => {
  const h = await household(t);
  assert.equal((await h.lea.post('/api/me/export/ticket', {})).status, 400, 'sans mot de passe');
  assert.equal((await h.lea.post('/api/me/export/ticket', { password: 'faux' })).status, 403);
  const ok = await h.lea.post('/api/me/export/ticket', { password: 'MotDePasse-lea' });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  // Ticket de Léa présenté par Paul : refusé, et brûlé
  const stolen = await download(h.app, h.paul, ok.body.ticket);
  assert.equal(stolen.status, 303);
  assert.equal(stolen.headers.get('location'), '/#/reglages/compte/export?erreur=expire');
  assert.equal((await download(h.app, h.lea, ok.body.ticket)).status, 303, 'brûlé par l\'essai de Paul');
  // Ticket utilisé une fois seulement
  const second = await h.lea.post('/api/me/export/ticket', { password: 'MotDePasse-lea' });
  assert.equal((await download(h.app, h.lea, second.body.ticket)).status, 200);
  assert.equal((await download(h.app, h.lea, second.body.ticket)).status, 303);
  // Autre session du même compte : refusé
  const other = h.app.client();
  await login(other, 'lea.k42', 'MotDePasse-lea');
  const third = await h.lea.post('/api/me/export/ticket', { password: 'MotDePasse-lea' });
  assert.equal((await download(h.app, other, third.body.ticket)).status, 303);
  // Expiré après 60 secondes
  const fourth = await h.lea.post('/api/me/export/ticket', { password: 'MotDePasse-lea' });
  h.app.clock.now += 61 * 1000;
  assert.equal((await download(h.app, h.lea, fourth.body.ticket)).status, 303);
  // Sans session, ou depuis un autre site : refusé
  assert.equal((await download(h.app, h.app.client(), 'x')).status, 401);
  assert.equal((await download(h.app, h.lea, 'x', { origin: 'https://ailleurs.test' })).status, 403);
  // Formulaire de Listo avec Referrer-Policy: no-referrer : le navigateur
  // écrit « null » à la place de l'origine, mais Sec-Fetch-Site: same-origin
  const fifth = await h.lea.post('/api/me/export/ticket', { password: 'MotDePasse-lea' });
  assert.equal((await download(h.app, h.lea, fifth.body.ticket, { origin: 'null', site: 'same-origin' })).status, 200);
  // « null » venu d'un autre site, ou sans Sec-Fetch-Site : refusé
  assert.equal((await download(h.app, h.lea, 'x', { origin: 'null', site: 'cross-site' })).status, 403);
  assert.equal((await download(h.app, h.lea, 'x', { origin: 'null' })).status, 403);
  assert.equal((await download(h.app, h.lea, 'x', { origin: null, site: 'same-origin' })).status, 403);
  // L'exception ne vaut que pour ce téléchargement : ailleurs, « null » est refusé
  const cookie = [...h.lea.jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const elsewhere = await fetch(`${h.app.base}/api/me/export/ticket`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'null', 'sec-fetch-site': 'same-origin', cookie },
    body: JSON.stringify({ password: 'MotDePasse-lea' }),
  });
  assert.equal(elsewhere.status, 403);
  // Journal : une ligne par export réussi, sans contenu ni ticket
  const lines = h.app.logs.filter((l) => l.includes('data_exported'));
  assert.equal(lines.length, 2);
  assert.match(lines[0], /lea\.k42/);
  assert.ok(!lines.join('\n').includes(second.body.ticket));
  assert.ok(!h.app.logs.join('\n').includes('Recette'));
});

test('double authentification : le code est demandé aussi', async (t) => {
  const h = await household(t);
  h.app.db.prepare('UPDATE users SET totp_enabled = 1 WHERE id = ?').run(h.ids.lea);
  assert.equal((await h.lea.get('/api/me/export')).body.twoFactor, true);
  assert.equal((await h.lea.post('/api/me/export/ticket', { password: 'MotDePasse-lea' })).status, 400);
  assert.equal((await h.lea.post('/api/me/export/ticket', { password: 'MotDePasse-lea', code: '000000' })).status, 403);
});

test(`au plus ${EXPORTS_PER_HOUR} exports par heure et par compte`, async (t) => {
  const h = await household(t);
  for (let i = 0; i < EXPORTS_PER_HOUR; i++) assert.equal((await h.lea.post('/api/me/export/ticket', { password: 'MotDePasse-lea' })).status, 200);
  const refused = await h.lea.post('/api/me/export/ticket', { password: 'MotDePasse-lea' });
  assert.equal(refused.status, 429);
  assert.equal(refused.body.error, fr['export.trop']);
  assert.equal((await h.lea.get('/api/me/export')).body.limitReached, true);
  assert.equal((await h.paul.post('/api/me/export/ticket', { password: 'MotDePasse-paul' })).status, 200, 'les autres comptes : non concernés');
  h.app.clock.now += 61 * MINUTE;
  assert.equal((await h.lea.post('/api/me/export/ticket', { password: 'MotDePasse-lea' })).status, 200, 'une heure plus tard');
});

test('session ouverte avec le fournisseur d\'identité : confirmation chez lui, à usage unique', async (t) => {
  const fake = fakeAuthelia({ users: PEOPLE });
  const app = await oidcApp(t, fake);
  await setupAdmin(app);
  const browser = app.client();
  assert.equal(await signIn(browser, fake, 'adminmfa'), '/#/listes');
  const summary = await browser.get('/api/me/export');
  assert.equal(summary.body.confirmWith, 'provider');
  assert.equal(summary.body.providerConfirmed, false);
  const refused = await browser.post('/api/me/export/ticket', { photos: false });
  assert.equal(refused.status, 403);
  assert.equal(refused.body.confirmWith, 'provider');
  assert.equal((await browser.post('/api/me/export/ticket', { password: 'MotDePasseAdmin!' })).status, 403, 'pas de mot de passe Listo dans une session du fournisseur');
  const start = await browser.request('GET', '/oidc/connexion?export', undefined, {}, { redirect: 'manual' });
  assert.equal(start.status, 303);
  const back = fake.authorize(start.headers.get('location'), 'adminmfa');
  const ret = await browser.request('GET', `/oidc/retour?code=${back.code}&state=${back.state}`, undefined, {}, { redirect: 'manual' });
  assert.equal(ret.headers.get('location'), '/#/reglages/compte/export?authelia=confirme');
  assert.equal((await browser.get('/api/me/export')).body.providerConfirmed, true);
  const ticket = await browser.post('/api/me/export/ticket', { photos: false });
  assert.equal(ticket.status, 200);
  assert.equal((await browser.post('/api/me/export/ticket', { photos: false })).status, 403, 'confirmation utilisée');
  const res = await download(app, browser, ticket.body.ticket);
  assert.equal(res.status, 200);
  assert.ok(readZip(res.body)['listo.json']);
  // Sans double authentification chez le fournisseur : refusé
  const weak = await browser.request('GET', '/oidc/connexion?export', undefined, {}, { redirect: 'manual' });
  const back2 = fake.authorize(weak.headers.get('location'), 'admin2fa');
  const ret2 = await browser.request('GET', `/oidc/retour?code=${back2.code}&state=${back2.state}`, undefined, {}, { redirect: 'manual' });
  assert.match(ret2.headers.get('location'), /non-confirme/);
  // Sans session : erreur
  const anonymous = await app.client().request('GET', '/oidc/connexion?export', undefined, {}, { redirect: 'manual' });
  assert.match(anonymous.headers.get('location'), /authelia=erreur/);
});

test('textes : mêmes noms en français et en anglais', () => {
  const frKeys = Object.keys(fr).filter((k) => k.startsWith('export.')).sort();
  const enKeys = Object.keys(en).filter((k) => k.startsWith('export.')).sort();
  assert.deepEqual(enKeys, frKeys);
});
