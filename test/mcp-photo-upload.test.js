// Envoi d'une photo par fichier, pour un assistant IA (10 décembre 2026,
// server/mcp-photo-upload.js) : start_photo_upload rend une adresse et un
// jeton à usage unique ; PUT /mcp/photo reçoit le fichier JPEG tel quel.
// Points sensibles : jeton à usage unique, expiré après 10 minutes, jamais
// dans le journal ; connexion, droits et place revérifiés à la réception ;
// fichier contrôlé (métadonnées retirées) ; taille limitée ; rien d'écrit
// sur un refus ; adresse absente sans LISTO_MCP.
//
// Foyer : Léa (propriétaire d'un projet et d'une liste de tâches), Zoé
// (« Peut modifier » le projet), Marc (« Lecture seule » sur les deux).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startTestApp, setupAdmin, addUser, login, ORIGIN } from './helpers.js';
import { uuid, connect, claude, data, raw } from './mcp-helpers.js';
import { UPLOAD_TTL_MS, UPLOADS_PER_GRANT } from '../server/mcp-photo-upload.js';
import { ITEM_HAS_PHOTO } from '../server/mcp-item-photos.js';
import { CARD_PHOTO_MAX_BYTES } from '../public/js/projects.js';
import { MAX_PHOTO_BYTES } from '../server/photos.js';

const toolError = (res) => (res.body.result?.isError ? res.body.result.content[0].text : null);

// Petit fichier JPEG (structure seulement), avec des métadonnées
const u16 = (n) => Buffer.from([n >> 8, n & 0xff]);
const block = (marker, payload) => Buffer.concat([Buffer.from([0xff, marker]), u16(payload.length + 2), payload]);
const EXIF = block(0xe1, Buffer.from('Exif\0\0MM\0*GPSLatitude=48.8566N;Model=Telephone-de-Lea', 'latin1'));
function jpeg({ width = 640, height = 480, scan = 0 } = {}) {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    EXIF,
    block(0xdb, Buffer.alloc(65, 1)),
    block(0xc0, Buffer.from([8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0])),
    block(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])), Buffer.from([0x12, 0x34]), Buffer.alloc(scan, 0x12),
    Buffer.from([0xff, 0xd9]),
  ]);
}

async function family(t, { mcp = true } = {}) {
  const app = await startTestApp(t, { config: { mcp } });
  await setupAdmin(app);
  const people = {};
  for (const [key, name] of [['lea', 'Léa'], ['zoe', 'Zoé'], ['marc', 'Marc']]) {
    const id = await addUser(app.db, { username: key, password: `MotDePasse-${key}` });
    app.db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(name, id);
    const client = app.client();
    await login(client, key, `MotDePasse-${key}`);
    people[key] = { client, id, password: `MotDePasse-${key}` };
  }
  app.db.prepare('UPDATE users SET projects_enabled = 1').run();
  const ops = async (who, list) => {
    const res = await people[who].client.post('/api/ops', { ops: list.map((op) => ({ id: uuid(), ...op })) });
    assert.equal(res.status, 200, res.text);
    for (const one of res.body.results) assert.equal(one.status, 200, JSON.stringify(one));
  };
  const ids = { project: uuid(), column: uuid(), card: uuid(), list: uuid(), item: uuid(), item2: uuid() };
  await ops('lea', [
    { type: 'project.create', projectId: ids.project, name: 'Salle de bain', columns: [{ columnId: ids.column, name: 'À faire' }] },
    { type: 'card.create', projectId: ids.project, cardId: ids.card, columnId: ids.column, title: 'Choisir le carrelage' },
    { type: 'list.create', listId: ids.list, name: 'Maison', listType: 'tasks' },
    { type: 'item.create', listId: ids.list, itemId: ids.item, name: 'Ampoule' },
    { type: 'item.create', listId: ids.list, itemId: ids.item2, name: 'Robinet' },
  ]);
  const shared = await people.lea.client.request('PUT', `/api/projects/${ids.project}/members`, {
    userIds: [people.zoe.id, people.marc.id], access: { [people.zoe.id]: 'modification', [people.marc.id]: 'lecture' },
  });
  assert.equal(shared.status, 200, shared.text);
  const sharedList = await people.lea.client.request('PUT', `/api/lists/${ids.list}/members`, { userIds: [people.marc.id], access: { [people.marc.id]: 'lecture' } });
  assert.equal(sharedList.status, 200, sharedList.text);
  let appNumber = 0;
  let clientId = null;
  const as = async (who, scope = 'write') => {
    const tokens = await connect({ app }, people[who].client, people[who].password, { scope }, clientId ? { clientId } : {});
    clientId = tokens.clientId;
    app.db.prepare("UPDATE oauth_grants SET app_key = ? WHERE app_key LIKE 'dcr:%'").run(`test-${++appNumber}`);
    return { ...claude({ app }, tokens.access_token), token: tokens.access_token };
  };
  const cardPhotos = () => app.db.prepare('SELECT * FROM card_photos WHERE card_id = ?').all(ids.card);
  const itemPhotoAt = (itemId) => app.db.prepare('SELECT photo_at FROM items WHERE id = ?').get(itemId).photo_at;
  return { app, people, ids, as, cardPhotos, itemPhotoAt, ops };
}

// L'envoi, comme le ferait curl depuis l'espace de travail de l'assistant
async function put(app, upload, body, { headers } = {}) {
  const res = await fetch(new URL(new URL(upload.url).pathname, app.base), {
    method: 'PUT', body, headers: headers ?? upload.headers,
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = null; }
  return { status: res.status, body: json, text };
}

test('carte : start_photo_upload puis le fichier tel quel ; jeton à usage unique, jamais au journal', async (t) => {
  const f = await family(t);
  const lea = await f.as('lea');
  const res = await lea.tool('start_photo_upload', { card_id: f.ids.card });
  assert.equal(toolError(res), null);
  const { upload, target } = data(res);
  assert.deepEqual(target, { card_id: f.ids.card });
  assert.equal(upload.method, 'PUT');
  assert.equal(upload.url, `${f.app.ctx.config.publicUrl}/mcp/photo`);
  assert.equal(upload.max_bytes, CARD_PHOTO_MAX_BYTES);
  assert.equal(upload.single_use, true);
  assert.match(upload.headers.Authorization, /^Bearer [A-Za-z0-9_-]{43}$/);
  assert.equal(Date.parse(upload.expires_at), f.app.clock.now + UPLOAD_TTL_MS);
  assert.ok(upload.example.includes('--data-binary @photo.jpg'));
  const token = upload.headers.Authorization.slice('Bearer '.length);

  const sent = await put(f.app, upload, jpeg({ width: 800, height: 600 }));
  assert.equal(sent.status, 200, sent.text);
  assert.deepEqual([sent.body.photo.card_id, sent.body.photo.width, sent.body.photo.height], [f.ids.card, 800, 600]);
  assert.equal(f.cardPhotos().length, 1);
  const file = fs.readFileSync(path.join(f.app.cardPhotosDir, `${sent.body.photo.id}.jpg`));
  for (const secret of ['Exif', 'GPS', 'Telephone']) assert.equal(file.includes(Buffer.from(secret)), false, `« ${secret} » retiré`);

  // Le même jeton une seconde fois : refusé, rien de plus
  const again = await put(f.app, upload, jpeg());
  assert.equal(again.status, 401);
  assert.match(again.body.error, /déjà utilisé ou expiré/);
  assert.equal(f.cardPhotos().length, 1);

  // Journal : l'outil et l'envoi, jamais le jeton (ni d'accès, ni d'envoi)
  const journal = f.app.logs.join('\n');
  assert.ok(journal.includes('photo_upload'));
  assert.ok(journal.includes('claude.upload_refused'));
  assert.equal(journal.includes(token), false);
  assert.equal(journal.includes(lea.token), false);
  // Historique de la carte : « (assistant IA) »
  const card = data(await lea.tool('read_card', { card_id: f.ids.card, history: true })).card;
  assert.ok(card.history.some((line) => /assistant IA/.test(line.text ?? JSON.stringify(line))));
});

test('élément de liste : envoi par fichier, puis plus jamais par-dessus la photo', async (t) => {
  const f = await family(t);
  const lea = await f.as('lea');
  const { upload, target } = data(await lea.tool('start_photo_upload', { list_id: f.ids.list, item_id: f.ids.item }));
  assert.deepEqual(target, { list_id: f.ids.list, item_id: f.ids.item });
  assert.equal(upload.max_bytes, MAX_PHOTO_BYTES);
  const sent = await put(f.app, upload, jpeg());
  assert.equal(sent.status, 200, sent.text);
  assert.ok(f.itemPhotoAt(f.ids.item));
  const file = fs.readFileSync(path.join(f.app.photosDir, `${f.ids.item}.jpg`));
  assert.equal(file.includes(Buffer.from('GPS')), false);
  // L'élément a maintenant une photo : refus dès start_photo_upload
  assert.equal(toolError(await lea.tool('start_photo_upload', { list_id: f.ids.list, item_id: f.ids.item })), ITEM_HAS_PHOTO);
});

test('refus avant tout jeton : lecture seule, rôle, arguments', async (t) => {
  const f = await family(t);
  const reader = await f.as('lea', 'read');
  assert.match(toolError(await reader.tool('start_photo_upload', { card_id: f.ids.card })), /Lecture seule|lecture seule/);
  const marc = await f.as('marc');
  assert.ok(toolError(await marc.tool('start_photo_upload', { card_id: f.ids.card })), 'Marc ne modifie pas la carte');
  assert.ok(toolError(await marc.tool('start_photo_upload', { list_id: f.ids.list, item_id: f.ids.item })), 'Marc ne modifie pas la liste');
  const lea = await f.as('lea');
  for (const args of [{}, { card_id: f.ids.card, list_id: f.ids.list, item_id: f.ids.item }, { list_id: f.ids.list }, { item_id: f.ids.item }, { card_id: 5 }]) {
    const res = await lea.tool('start_photo_upload', args);
    assert.equal(res.body.error?.code, -32602, JSON.stringify(args));
  }
  // Carte inconnue : comme add_card_photo
  assert.ok(toolError(await lea.tool('start_photo_upload', { card_id: uuid() })));
});

test('à la réception, tout est revérifié : expiration, connexion révoquée, droit retiré', async (t) => {
  const f = await family(t);
  const zoe = await f.as('zoe');
  const lea = await f.as('lea');

  // Expiré après 10 minutes
  const late = data(await lea.tool('start_photo_upload', { card_id: f.ids.card })).upload;
  f.app.clock.now += UPLOAD_TTL_MS + 1;
  assert.equal((await put(f.app, late, jpeg())).status, 401);

  // Connexion révoquée entre les deux
  const lea2 = await f.as('lea');
  const revoked = data(await lea2.tool('start_photo_upload', { card_id: f.ids.card })).upload;
  f.app.db.prepare("UPDATE oauth_grants SET revoked_at = '2026-10-16T12:00:00Z' WHERE app_key = 'test-3'").run();
  const refused = await put(f.app, revoked, jpeg());
  assert.equal(refused.status, 401);
  assert.match(refused.body.error, /Connexion révoquée/);

  // Zoé n'est plus membre du projet entre les deux
  const zoeUpload = data(await zoe.tool('start_photo_upload', { card_id: f.ids.card })).upload;
  const removed = await f.people.lea.client.request('PUT', `/api/projects/${f.ids.project}/members`, {
    userIds: [f.people.marc.id], access: { [f.people.marc.id]: 'lecture' },
  });
  assert.equal(removed.status, 200, removed.text);
  const lost = await put(f.app, zoeUpload, jpeg());
  assert.equal(lost.status, 400);
  assert.match(lost.body.error, /introuvable/i);
  assert.equal(f.cardPhotos().length, 0, 'rien n\'a été écrit');

  // Photo ajoutée entre-temps à l'élément : jamais remplacée
  const first = data(await (await f.as('lea')).tool('start_photo_upload', { list_id: f.ids.list, item_id: f.ids.item2 })).upload;
  const second = data(await (await f.as('lea')).tool('start_photo_upload', { list_id: f.ids.list, item_id: f.ids.item2 })).upload;
  assert.equal((await put(f.app, first, jpeg())).status, 200);
  const twice = await put(f.app, second, jpeg({ width: 100, height: 100 }));
  assert.equal(twice.status, 400);
  assert.equal(twice.body.error, ITEM_HAS_PHOTO);
});

test('fichier contrôlé : pas un JPEG, vide, trop lourd ; jeton brûlé même sur un refus', async (t) => {
  const f = await family(t);
  const lea = await f.as('lea');
  const start = async () => data(await lea.tool('start_photo_upload', { card_id: f.ids.card })).upload;

  const png = await start();
  const notJpeg = await put(f.app, png, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]));
  assert.equal(notJpeg.status, 400);
  assert.match(notJpeg.body.error, /Rien n'a été écrit/);
  assert.equal((await put(f.app, png, jpeg())).status, 401, 'jeton brûlé');

  const empty = await start();
  assert.equal((await put(f.app, empty, Buffer.alloc(0))).status, 400);

  const big = await start();
  const tooBig = await put(f.app, big, jpeg({ scan: CARD_PHOTO_MAX_BYTES + 10 }));
  assert.equal(tooBig.status, 413);
  assert.match(tooBig.body.error, /5 Mo au plus/);

  // Un élément : 2 Mo au plus
  const item = data(await lea.tool('start_photo_upload', { list_id: f.ids.list, item_id: f.ids.item })).upload;
  assert.equal((await put(f.app, item, jpeg({ scan: MAX_PHOTO_BYTES + 10 }))).status, 413);
  assert.equal(f.itemPhotoAt(f.ids.item), null);
  assert.equal(f.cardPhotos().length, 0);
});

test(`${UPLOADS_PER_GRANT} jetons en attente au plus par connexion : le plus ancien part`, async (t) => {
  const f = await family(t);
  const lea = await f.as('lea');
  const uploads = [];
  for (let i = 0; i <= UPLOADS_PER_GRANT; i += 1) uploads.push(data(await lea.tool('start_photo_upload', { card_id: f.ids.card })).upload);
  assert.equal((await put(f.app, uploads[0], jpeg())).status, 401, 'le plus ancien est parti');
  assert.equal((await put(f.app, uploads.at(-1), jpeg())).status, 200);
});

test('adresse d\'envoi : PUT seulement, jeton exigé, origine de Listo refusée, absente sans LISTO_MCP', async (t) => {
  const f = await family(t);
  assert.equal((await raw(f.app, 'GET', '/mcp/photo')).status, 405);
  assert.equal((await raw(f.app, 'POST', '/mcp/photo', { body: {} })).status, 405);
  assert.equal((await put(f.app, { url: `${ORIGIN}/mcp/photo`, headers: {} }, jpeg())).status, 401);
  assert.equal((await put(f.app, { url: `${ORIGIN}/mcp/photo`, headers: { authorization: 'Bearer abc' } }, jpeg())).status, 401);
  // Le jeton d'accès de /mcp n'est pas un jeton d'envoi
  const lea = await f.as('lea');
  assert.equal((await put(f.app, { url: `${ORIGIN}/mcp/photo`, headers: { authorization: `Bearer ${lea.token}` } }, jpeg())).status, 401);
  // Le cookie de session n'ouvre rien
  const cookie = [...f.people.lea.client.jar].map(([n, v]) => `${n}=${v}`).join('; ');
  assert.equal((await put(f.app, { url: `${ORIGIN}/mcp/photo`, headers: { cookie } }, jpeg())).status, 401);
  // Origine de Listo elle-même : refusée (aucune page de Listo n'envoie ici)
  const upload = data(await lea.tool('start_photo_upload', { card_id: f.ids.card })).upload;
  assert.equal((await put(f.app, upload, jpeg(), { headers: { ...upload.headers, origin: ORIGIN } })).status, 403);

  const off = await family(t, { mcp: false });
  assert.equal((await raw(off.app, 'PUT', '/mcp/photo', { body: {} })).status, 404);
});
