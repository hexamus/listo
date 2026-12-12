// Photos des cartes d'un projet (8 décembre 2026, migration 60) : envoi
// (PUT /api/cards/:cardId/photos/:photoId), lecture (GET), retrait par la
// file (opération photo.delete). Contrôle du fichier comme pour les photos
// des articles (JPEG seulement, métadonnées retirées), 10 photos par carte,
// 5 Mo par fichier, droits des quatre rôles, non-membre et Admin non
// membre (404), carte supprimée, restaurée, effacée pour de bon (fichier
// effacé), synchronisation et historique sans numéro de compte.
//
// Foyer : Léa (propriétaire), Zoé (« Peut modifier »), Hugo (Contributeur),
// Marc (« Lecture seule »), Paul (n'a rien), Gabriel (Admin, n'a rien).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { startTestApp, setupAdmin, addUser, login, tempDir, databaseAt, ORIGIN } from './helpers.js';
import { openDatabase, schemaVersion } from '../server/db.js';
import { PHOTOS_PER_CARD_MAX, CARD_PHOTO_MAX_BYTES, CARD_EVENT_TYPES } from '../public/js/projects.js';

const uuid = () => crypto.randomUUID();
const PEOPLE = [['lea', 'Léa'], ['zoe', 'Zoé'], ['hugo', 'Hugo'], ['marc', 'Marc'], ['paul', 'Paul']];

// --- Petit fichier JPEG (structure seulement), avec des métadonnées ---
const u16 = (n) => Buffer.from([n >> 8, n & 0xff]);
const block = (marker, payload) => Buffer.concat([Buffer.from([0xff, marker]), u16(payload.length + 2), payload]);
const EXIF = block(0xe1, Buffer.from('Exif\0\0MM\0*GPSLatitude=48.8566N;Model=Telephone-de-Lea', 'latin1'));
function jpeg({ width = 640, height = 480, padding = 0 } = {}) {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    block(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')),
    EXIF,
    ...(padding ? [block(0xfe, Buffer.alloc(Math.min(padding, 65000), 0x41))] : []),
    block(0xdb, Buffer.alloc(65, 1)),
    block(0xc0, Buffer.from([8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0])),
    block(0xc4, Buffer.alloc(20, 2)),
    block(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])), Buffer.from([0x12, 0xff, 0x00, 0x34]),
    Buffer.from([0xff, 0xd9]),
  ]);
}

async function household(t) {
  const app = await startTestApp(t);
  const gabriel = await setupAdmin(app);
  gabriel.base = app.base;
  const people = { gabriel: { client: gabriel, id: 1 } };
  for (const [key, name] of PEOPLE) {
    const id = await addUser(app.db, { username: key, password: `MotDePasse-${key}` });
    app.db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(name, id);
    const client = app.client();
    client.base = app.base;
    await login(client, key, `MotDePasse-${key}`);
    people[key] = { client, id };
  }
  app.db.prepare('UPDATE users SET projects_enabled = 1').run();
  const ops = async (who, list) => {
    const res = await people[who].client.post('/api/ops', { ops: list.map((op) => ({ id: uuid(), ...op })) });
    assert.equal(res.status, 200, res.text);
    return res.body.results;
  };
  const one = async (who, op) => (await ops(who, [op]))[0];
  const projectId = uuid();
  assert.equal((await one('lea', { type: 'project.create', projectId, name: 'Salle de bain' })).status, 200);
  const shared = await people.lea.client.request('PUT', `/api/projects/${projectId}/members`, {
    userIds: [people.zoe.id, people.hugo.id, people.marc.id],
    access: { [people.zoe.id]: 'modification', [people.hugo.id]: 'contribution', [people.marc.id]: 'lecture' },
  });
  assert.equal(shared.status, 200, shared.text);
  const col = app.db.prepare('SELECT id FROM project_columns WHERE project_id = ? ORDER BY position').pluck().get(projectId);
  const card = async (who = 'lea') => {
    const cardId = uuid();
    assert.equal((await one(who, { type: 'card.create', projectId, cardId, columnId: col, title: 'Choisir le carrelage' })).status, 200);
    return cardId;
  };
  // Envoi et lecture d'une photo (corps brut, comme le téléphone)
  const headers = (who, extra = {}) => ({ origin: ORIGIN, cookie: [...people[who].client.jar].map(([n, v]) => `${n}=${v}`).join('; '), ...extra });
  const upload = async (who, cardId, photoId = uuid(), body = jpeg()) => {
    const res = await fetch(`${app.base}/api/cards/${cardId}/photos/${photoId}`, { method: 'PUT', headers: headers(who, { 'content-type': 'image/jpeg' }), body });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = null; }
    return { status: res.status, body: json, photoId };
  };
  const download = async (who, cardId, photoId) => {
    const res = await fetch(`${app.base}/api/cards/${cardId}/photos/${photoId}`, { headers: headers(who) });
    return { status: res.status, headers: res.headers, body: Buffer.from(await res.arrayBuffer()) };
  };
  const sync = async (who) => (await people[who].client.get('/api/sync')).body;
  return { app, people, ops, one, projectId, card, upload, download, sync };
}

test('photos d\'une carte : envoi, métadonnées retirées, lecture par les membres seulement', async (t) => {
  const h = await household(t);
  const cardId = await h.card();
  const sent = await h.upload('lea', cardId);
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  assert.equal(sent.body.photo.id, sent.photoId);
  assert.equal(sent.body.photo.byName, 'Léa');
  assert.deepEqual([sent.body.photo.width, sent.body.photo.height], [640, 480]);
  assert.equal(JSON.stringify(sent.body).includes(String(h.people.lea.id) + ','), false);

  const file = path.join(h.app.cardPhotosDir, `${sent.photoId}.jpg`);
  const stored = fs.readFileSync(file);
  for (const secret of ['Exif', 'GPS', 'Telephone']) assert.equal(stored.includes(Buffer.from(secret)), false, `« ${secret} » retiré`);

  // Tous les membres la voient (Lecture seule comprise) ; les autres : 404
  for (const who of ['lea', 'zoe', 'hugo', 'marc']) {
    const got = await h.download(who, cardId, sent.photoId);
    assert.equal(got.status, 200, who);
    assert.equal(got.headers.get('content-type'), 'image/jpeg');
    assert.equal(got.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(got.body.equals(stored));
  }
  for (const who of ['paul', 'gabriel']) assert.equal((await h.download(who, cardId, sent.photoId)).status, 404, who);
  // Une photo d'une autre carte, même visible : 404 (cherchée DANS la carte)
  const other = await h.card();
  assert.equal((await h.download('lea', other, sent.photoId)).status, 404);
  assert.equal((await h.download('lea', cardId, 'pas-un-uuid')).status, 404);
});

test('photos d\'une carte : droits d\'ajout et de retrait des quatre rôles', async (t) => {
  const h = await household(t);
  const leaCard = await h.card('lea');
  const hugoCard = await h.card('hugo');
  // Propriétaire et « Peut modifier » : toute carte ; Contributeur : ses cartes
  assert.equal((await h.upload('lea', leaCard)).status, 200);
  assert.equal((await h.upload('zoe', leaCard)).status, 200);
  assert.equal((await h.upload('hugo', hugoCard)).status, 200);
  const refused = await h.upload('hugo', leaCard);
  assert.equal(refused.status, 403);
  assert.equal(refused.body.code, 'ops.carteModifierSiennes');
  assert.equal((await h.upload('marc', leaCard)).status, 403);
  assert.equal((await h.upload('paul', leaCard)).status, 404);
  assert.equal((await h.upload('gabriel', leaCard)).status, 404);
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM card_photos').pluck().get(), 3);
  assert.equal(fs.readdirSync(h.app.cardPhotosDir).filter((n) => n.endsWith('.jpg')).length, 3, 'aucun fichier pour un refus');

  // Retrait par la file : mêmes droits que modifier la carte
  const photoId = h.app.db.prepare('SELECT id FROM card_photos WHERE card_id = ? ORDER BY created_at LIMIT 1').pluck().get(leaCard);
  assert.equal((await h.one('marc', { type: 'photo.delete', cardId: leaCard, photoId })).status, 403);
  assert.equal((await h.one('hugo', { type: 'photo.delete', cardId: leaCard, photoId })).status, 403);
  assert.equal((await h.one('paul', { type: 'photo.delete', cardId: leaCard, photoId })).status, 404);
  assert.equal((await h.one('zoe', { type: 'photo.delete', cardId: hugoCard, photoId })).status, 404, 'cherchée dans la carte');
  assert.equal((await h.one('zoe', { type: 'photo.delete', cardId: leaCard, photoId })).status, 200);
  assert.equal(fs.existsSync(path.join(h.app.cardPhotosDir, `${photoId}.jpg`)), false, 'fichier effacé');
  // Rejouée : rien ne change
  assert.equal((await h.one('zoe', { type: 'photo.delete', cardId: leaCard, photoId })).status, 200);
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM card_photos').pluck().get(), 2);
});

test('photos d\'une carte : fichier contrôlé, 5 Mo, 10 par carte, envoi rejoué', async (t) => {
  const h = await household(t);
  const cardId = await h.card();
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  assert.equal((await h.upload('lea', cardId, uuid(), png)).status, 400);
  assert.equal((await h.upload('lea', cardId, uuid(), jpeg({ width: 5000 }))).status, 400, 'dimensions plafonnées');
  assert.equal((await h.upload('lea', cardId, uuid(), Buffer.alloc(CARD_PHOTO_MAX_BYTES + 10, 0xff))).status, 413);
  assert.equal((await h.upload('lea', cardId, 'pas-un-uuid')).status, 400);
  // Une photo plus lourde que celle d'un article (2 Mo) passe : 3 Mo
  const big = Buffer.concat([jpeg().subarray(0, 20), ...Array.from({ length: 52 }, () => block(0xfe, Buffer.alloc(65000, 0x41))), jpeg().subarray(20)]);
  assert.ok(big.length > 3 * 1024 * 1024);
  const heavy = await h.upload('lea', cardId, uuid(), big);
  assert.equal(heavy.status, 200, JSON.stringify(heavy.body));
  assert.ok(heavy.body.photo.bytes < 10000, 'les commentaires du fichier sont retirés');

  // Rejouée (même identifiant, même carte) : rien de plus ; autre carte : 409
  const first = await h.upload('lea', cardId);
  assert.equal((await h.upload('lea', cardId, first.photoId)).status, 200);
  const other = await h.card();
  assert.equal((await h.upload('lea', other, first.photoId)).status, 409);
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM card_photos WHERE card_id = ?').pluck().get(cardId), 2);

  for (let i = 2; i < PHOTOS_PER_CARD_MAX; i += 1) assert.equal((await h.upload('lea', cardId)).status, 200);
  const full = await h.upload('lea', cardId);
  assert.equal(full.status, 400);
  assert.equal(full.body.code, 'ops.photosCarteLimite');
});

test('photos d\'une carte : synchronisation, historique, carte supprimée, restaurée, effacée', async (t) => {
  const h = await household(t);
  const cardId = await h.card();
  const sent = await h.upload('zoe', cardId);
  // Synchronisation : la photo, avec le prénom de qui l'a ajoutée ; jamais un numéro de compte
  const synced = (await h.sync('marc')).cards.find((c) => c.id === cardId);
  assert.deepEqual(synced.photos.map((p) => [p.id, p.byName, p.byMe, p.width]), [[sent.photoId, 'Zoé', false, 640]]);
  assert.equal(Object.keys(synced.photos[0]).sort().join(), 'at,byMe,byName,bytes,height,id,width');
  assert.equal((await h.sync('zoe')).cards.find((c) => c.id === cardId).photos[0].byMe, true);
  // Historique : « a ajouté une photo », puis « a retiré une photo »
  const types = () => h.app.db.prepare('SELECT type FROM card_events WHERE card_id = ? ORDER BY id').pluck().all(cardId);
  assert.deepEqual(types(), ['create', 'photo']);
  const history = await h.people.marc.client.get(`/api/projects/${h.projectId}/cards/${cardId}/history`);
  assert.equal(history.status, 200);
  assert.ok(history.body.lines.some((line) => line.type === 'photo'));

  // Carte supprimée : la photo n'est plus servie ; restaurée : elle revient
  assert.equal((await h.one('lea', { type: 'card.delete', cardId })).status, 200);
  assert.equal((await h.download('lea', cardId, sent.photoId)).status, 404);
  assert.equal((await h.upload('lea', cardId)).status, 404);
  assert.equal((await h.one('lea', { type: 'card.restore', cardId })).status, 200);
  assert.equal((await h.download('marc', cardId, sent.photoId)).status, 200);

  // Effacée pour de bon : la ligne et le fichier partent
  assert.equal((await h.one('lea', { type: 'card.delete', cardId })).status, 200);
  const purged = await h.people.lea.client.post(`/api/projects/${h.projectId}/cards/purge`, { cardIds: [cardId] });
  assert.equal(purged.status, 200, purged.text);
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM card_photos').pluck().get(), 0);
  assert.equal(fs.existsSync(path.join(h.app.cardPhotosDir, `${sent.photoId}.jpg`)), false);
});

test('photos d\'une carte : projets désactivés, refus sans rien écrire', async (t) => {
  const h = await household(t);
  const cardId = await h.card();
  const sent = await h.upload('lea', cardId);
  h.app.db.prepare('UPDATE users SET projects_enabled = 0 WHERE id = ?').run(h.people.marc.id);
  assert.equal((await h.download('marc', cardId, sent.photoId)).status, 403);
  h.app.db.prepare('UPDATE users SET projects_enabled = 0 WHERE id = ?').run(h.people.zoe.id);
  assert.equal((await h.upload('zoe', cardId)).status, 403);
  assert.equal(h.app.db.prepare('SELECT COUNT(*) FROM card_photos').pluck().get(), 1);
});

test('migration 60 : card_photos, historique gardé, types photo et unphoto acceptés', (t) => {
  const file = path.join(tempDir(t), 'listo.db');
  const db = databaseAt(file, 59);
  db.prepare("INSERT INTO users (username, display_name, password_hash) VALUES ('lea', 'Léa', 'x')").run();
  db.prepare("INSERT INTO projects (id, owner_id, name, created_at, updated_at, changed_at) VALUES ('p', 1, 'P', 'x', 'x', 'x')").run();
  db.prepare("INSERT INTO project_columns VALUES ('c', 'p', 'C', 'c', 'gris', 1, 'x', 'x')").run();
  db.prepare("INSERT INTO cards (id, project_id, column_id, position, title, created_at, updated_at) VALUES ('k', 'p', 'c', 1, 'T', 'x', 'x')").run();
  db.prepare("INSERT INTO card_events (id, project_id, card_id, user_id, type, created_at) VALUES (41, 'p', 'k', 1, 'link', 'x')").run();
  assert.throws(() => db.prepare("INSERT INTO card_events (project_id, card_id, type, created_at) VALUES ('p', 'k', 'photo', 'x')").run(), /CHECK/);
  db.close();
  const migrated = openDatabase(file);
  t.after(() => migrated.close());
  assert.equal(schemaVersion(migrated), 66);
  assert.deepEqual(migrated.prepare('SELECT id, type FROM card_events').all(), [{ id: 41, type: 'link' }]);
  for (const type of ['photo', 'unphoto']) migrated.prepare("INSERT INTO card_events (project_id, card_id, type, created_at) VALUES ('p', 'k', ?, 'x')").run(type);
  assert.ok(migrated.prepare('SELECT MAX(id) FROM card_events').pluck().get() > 41, 'numéros suivants après les anciens');
  migrated.prepare("INSERT INTO card_photos (id, card_id, created_by, created_at, width, height, bytes) VALUES ('f', 'k', 1, 'x', 640, 480, 1000)").run();
  assert.throws(() => migrated.prepare("INSERT INTO card_photos (id, card_id, created_at, width, height, bytes) VALUES ('g', 'k', 'x', 5000, 480, 1000)").run(), /CHECK/);
  migrated.prepare("DELETE FROM cards WHERE id = 'k'").run();
  assert.equal(migrated.prepare('SELECT COUNT(*) FROM card_photos').pluck().get(), 0, 'effacée avec sa carte');
  assert.ok(CARD_EVENT_TYPES.includes('photo') && CARD_EVENT_TYPES.includes('unphoto'));
});

// --- Pièces jointes (maquette B du 9 décembre 2026, carte plus compacte) ---
test('pièces jointes : photos et liens dans une seule section, un seul « + Ajouter » selon les droits et les limites', async () => {
  const read = (file) => fs.readFileSync(path.join(import.meta.dirname, '..', file), 'utf8');
  const attach = read('public/js/screens/card-photos.js');
  // Section cachée pour qui ne peut pas modifier et n'a rien à voir
  assert.match(attach, /el\.hidden = !found \|\| \(!photos\.length && !links\.length && !can\);/);
  // Nombre : photos et liens ensemble
  assert.match(attach, /const total = photos\.length \+ links\.length;/);
  // « + Ajouter » : rien sans le droit de modifier ; Photo tant qu'il y a
  // moins de 10 photos, Lien tant qu'il y a moins de 20 liens ; caché sinon
  assert.match(attach, /if \(!canEdit\(found\) \|\| busy\) return \[\];/);
  assert.match(attach, /if \(photosOf\(found\)\.length < PHOTOS_PER_CARD_MAX\) \{/);
  assert.match(attach, /if \(linksOf\(found\)\.length < LINKS_PER_CARD_MAX\) \{/);
  assert.match(attach, /add\.hidden = !addChoices\(found\)\.length;/);
  // Lien : modifier et retirer seulement pour qui peut modifier ; copier pour tous
  assert.match(attach, /can \? \{ icon: 'pencil', label: t\('projets\.lien\.modifier'\)/);
  assert.match(attach, /can \? \{ icon: 'trash', label: t\('projets\.lien\.retirer'\)/);
  // Les deux écrans (téléphone et fenêtre de l'ordinateur) : la section dans
  // la partie principale, jamais dans la colonne de droite
  const card = read('public/js/screens/project-card.js');
  assert.equal(card.match(/cardAttachmentsPart\(\{ getFound: found, links: LINK_ACTIONS \}\)/g).length, 2);
  assert.match(card, /replace\(body, title\.el, head, fields, description\.el, attachments\.el, activity\.el\);/);
  assert.match(card, /replace\(main, title\.el, sub, readonly, description\.el, attachments\.el, activity\.el\);/);
  assert.doesNotMatch(card, /kc__links|linksPart/);
  const { translate } = await import('../public/js/i18n.js');
  assert.equal(translate('fr', 'projets.piecesJointes'), 'Pièces jointes');
  assert.equal(translate('en', 'projets.piecesJointes'), 'Attachments');
});
