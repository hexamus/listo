// Archiver une liste (décisions du propriétaire du 11 décembre 2026,
// maquettes design/archives/, migration 65) : seul le propriétaire archive
// et désarchive ; la liste disparaît de Listes pour tous ses membres et
// passe en lecture seule pour tout le monde ; elle ne compte plus nulle
// part (Agenda, tuiles, nouveautés, notifications, rappels) ; lien public
// suspendu (réponse d'une liste inconnue), qui revient tel quel ; assistants
// IA en lecture seule ; corbeille et « Quitter » permis ; « Dupliquer »
// permis ; tout revient au désarchivage.
//
// Foyer : Gabriel (Admin, propriétaire), Léa (« Peut modifier »), Paul
// (« Lecture seule »).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { startTestApp, setupAdmin, addUser, login, createClient } from './helpers.js';
import { emptyState, loadSync, applyOp, computeSummaries, listCountsByType, computeArchived, canEditList, canCopyList } from '../public/js/store.js';
import { listHasDeadlines } from '../public/js/deadlines.js';
import { MIGRATIONS } from '../server/db.js';
import fr from '../public/js/i18n/fr.js';
import en from '../public/js/i18n/en.js';
import * as mcp from './mcp-helpers.js';

const uuid = () => crypto.randomUUID();
const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const code = (file) => read(file).split('\n').map((line) => line.replace(/\/\/.*$/, '')).join('\n');

async function family(t, options = {}) {
  const app = await startTestApp(t, options);
  const gabriel = await setupAdmin(app);
  const people = { gabriel };
  for (const name of ['lea', 'paul']) {
    people[`${name}Id`] = await addUser(app.db, { username: name, password: `MotDePasse-${name}` });
    app.db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(name[0].toUpperCase() + name.slice(1), people[`${name}Id`]);
    people[name] = app.client();
    await login(people[name], name, `MotDePasse-${name}`);
  }
  app.db.prepare("UPDATE users SET display_name = 'Gabriel' WHERE username = 'gabriel'").run();
  const ops = async (client, list) => (await client.post('/api/ops', { ops: list.map((op) => ({ id: uuid(), ...op })) })).body.results;
  const one = async (client, op) => (await ops(client, [op]))[0];
  const ids = { maison: uuid(), envies: uuid(), vis: uuid(), velo: uuid() };
  const created = await ops(gabriel, [
    { type: 'list.create', listId: ids.maison, name: 'Maison', listType: 'tasks', dueEnabled: true },
    { type: 'item.create', listId: ids.maison, itemId: ids.vis, name: 'Vis' },
    { type: 'list.create', listId: ids.envies, name: 'Noël', listType: 'wishes' },
    { type: 'item.create', listId: ids.envies, itemId: ids.velo, name: 'Vélo' },
  ]);
  assert.ok(created.every((r) => r.status === 200), JSON.stringify(created));
  for (const listId of [ids.maison, ids.envies]) {
    const res = await gabriel.request('PUT', `/api/lists/${listId}/members`, { userIds: [people.leaId, people.paulId], access: { [people.leaId]: 'modification', [people.paulId]: 'lecture' } });
    assert.equal(res.status, 200, res.text);
  }
  const archive = (client, listId, archived = true) => one(client, { type: 'list.archive', listId, archived });
  const listOf = async (client, listId) => (await client.get('/api/sync')).body.lists.find((l) => l.id === listId);
  return { app, ...people, ids, ops, one, archive, listOf };
}

test('migration 65 : lists.archived_at, vide au départ', async (t) => {
  const f = await family(t);
  assert.equal(MIGRATIONS.length, 66);
  const columns = f.app.db.prepare('PRAGMA table_info(lists)').all().map((c) => c.name);
  assert.ok(columns.includes('archived_at'));
  assert.ok(!columns.includes('archived_by'), 'archivée par : toujours le propriétaire');
  assert.equal(f.app.db.prepare('SELECT COUNT(*) FROM lists WHERE archived_at IS NOT NULL').pluck().get(), 0);
});

test('seul le propriétaire archive et désarchive ; demande invalide refusée ; rien ne change sans changement', async (t) => {
  const f = await family(t);
  assert.equal((await f.archive(f.lea, f.ids.maison)).status, 403, 'Léa (Peut modifier)');
  assert.equal((await f.archive(f.paul, f.ids.maison)).status, 403, 'Paul (Lecture seule)');
  assert.equal((await f.one(f.gabriel, { type: 'list.archive', listId: f.ids.maison, archived: 'oui' })).status, 400);
  assert.equal(f.app.db.prepare('SELECT archived_at FROM lists WHERE id = ?').pluck().get(f.ids.maison), null);
  assert.equal((await f.archive(f.gabriel, f.ids.maison)).status, 200);
  const row = f.app.db.prepare('SELECT archived_at FROM lists WHERE id = ?').get(f.ids.maison);
  assert.ok(row.archived_at);
  // Archiver deux fois : rien ne change (date gardée)
  assert.equal((await f.archive(f.gabriel, f.ids.maison)).status, 200);
  assert.equal(f.app.db.prepare('SELECT archived_at FROM lists WHERE id = ?').pluck().get(f.ids.maison), row.archived_at);
  // Désarchiver : un autre membre non, le propriétaire oui
  assert.equal((await f.archive(f.lea, f.ids.maison, false)).status, 403);
  assert.equal((await f.archive(f.gabriel, f.ids.maison, false)).status, 200);
  assert.equal(f.app.db.prepare('SELECT archived_at FROM lists WHERE id = ?').pluck().get(f.ids.maison), null);
});

test('synchronisation : archivedAt, qui a archivé, lecture seule pour tout le monde, « Dupliquer » gardé à qui pouvait modifier', async (t) => {
  const f = await family(t);
  const before = await f.listOf(f.lea, f.ids.maison);
  assert.equal(before.archivedAt, null);
  assert.ok(!('archivedBy' in before) && !('archivedByMe' in before));
  await f.archive(f.gabriel, f.ids.maison);
  const mine = await f.listOf(f.gabriel, f.ids.maison);
  assert.ok(mine.archivedAt);
  assert.equal(mine.archivedByMe, true);
  assert.equal(mine.canEdit, false, 'le propriétaire aussi en lecture seule');
  assert.equal(mine.canCopy, true);
  const lea = await f.listOf(f.lea, f.ids.maison);
  assert.deepEqual([lea.archivedByMe, lea.archivedBy, lea.canEdit, lea.canCopy], [false, 'Gabriel', false, true]);
  const paul = await f.listOf(f.paul, f.ids.maison);
  assert.deepEqual([paul.canEdit, paul.canCopy], [false, false]);
  await f.archive(f.gabriel, f.ids.maison, false);
  const back = await f.listOf(f.lea, f.ids.maison);
  assert.deepEqual([back.archivedAt, back.canEdit, 'archivedBy' in back], [null, true, false]);
});

test('lecture seule pour tout le monde : éléments, réglages, personnes, lien et conversion refusés ; corbeille, Quitter et Dupliquer permis', async (t) => {
  const f = await family(t);
  await f.archive(f.gabriel, f.ids.maison);
  for (const [who, client] of [['gabriel', f.gabriel], ['lea', f.lea]]) {
    for (const op of [
      { type: 'item.create', listId: f.ids.maison, itemId: uuid(), name: 'Clou' },
      { type: 'item.check', itemId: f.ids.vis, checked: true },
      { type: 'item.update', itemId: f.ids.vis, name: 'Écrous' },
      { type: 'item.delete', itemId: f.ids.vis },
    ]) {
      const res = await f.one(client, op);
      assert.equal(res.status, 403, `${who} ${op.type}`);
      assert.equal(res.error, fr['ops.listeArchivee'], `${who} ${op.type}`);
    }
  }
  assert.equal((await f.one(f.gabriel, { type: 'list.update', listId: f.ids.maison, name: 'Autre' })).status, 403);
  assert.equal((await f.gabriel.request('PUT', `/api/lists/${f.ids.maison}/members`, { userIds: [] })).status, 403);
  assert.equal((await f.gabriel.request('PUT', `/api/lists/${f.ids.maison}/share`, {})).status, 404, 'pas de nouveau lien public');
  const item = f.app.db.prepare('SELECT name, checked, deleted_at FROM items WHERE id = ?').get(f.ids.vis);
  assert.deepEqual({ ...item }, { name: 'Vis', checked: 0, deleted_at: null });
  assert.equal(f.app.db.prepare('SELECT name FROM lists WHERE id = ?').pluck().get(f.ids.maison), 'Maison');
  // Dupliquer : le propriétaire et Léa (Peut modifier) ; Paul (Lecture seule) non
  assert.equal((await f.gabriel.post(`/api/lists/${f.ids.maison}/duplicate`, { name: 'Maison (copie)', withItems: true })).status, 201);
  assert.equal((await f.lea.post(`/api/lists/${f.ids.maison}/duplicate`, { name: 'Maison (copie)', withItems: true })).status, 201);
  assert.equal((await f.paul.post(`/api/lists/${f.ids.maison}/duplicate`, { name: 'Maison (copie)', withItems: true })).status, 403);
  const copy = (await f.lea.get('/api/sync')).body.lists.find((l) => l.name === 'Maison (copie)');
  assert.equal(copy.archivedAt, null, 'la copie n\'est pas archivée');
  // Quitter (Paul) puis mettre à la corbeille (propriétaire)
  assert.equal((await f.paul.post(`/api/lists/${f.ids.maison}/leave`)).status, 200);
  assert.equal((await f.one(f.gabriel, { type: 'list.delete', listId: f.ids.maison })).status, 200);
  assert.ok(f.app.db.prepare('SELECT deleted_at FROM lists WHERE id = ?').pluck().get(f.ids.maison));
});

test('lien public suspendu pendant l\'archivage (réponse d\'une liste inconnue), revenu tel quel ensuite', async (t) => {
  const f = await family(t);
  const share = await f.gabriel.request('PUT', `/api/lists/${f.ids.maison}/share`, {});
  assert.equal(share.status, 201, share.text);
  const token = share.body.share.url.split('/p/')[1];
  const visitor = createClient(f.app.base, { ip: '203.0.113.40' });
  assert.equal((await visitor.get(`/api/public/${token}`)).status, 200);
  await f.archive(f.gabriel, f.ids.maison);
  const hidden = await visitor.get(`/api/public/${token}`);
  const unknown = await visitor.get(`/api/public/${'x'.repeat(token.length)}`);
  assert.equal(hidden.status, unknown.status);
  assert.equal(hidden.text, unknown.text);
  await f.archive(f.gabriel, f.ids.maison, false);
  const back = await visitor.get(`/api/public/${token}`);
  assert.equal(back.status, 200);
  assert.equal(back.body.list.name, 'Maison');
});

test('envies archivées : plus de réservation ; « À offrir » ne les montre plus', async (t) => {
  const f = await family(t);
  assert.equal((await f.lea.post(`/api/items/${f.ids.velo}/reservation`, {})).status, 200);
  await f.archive(f.gabriel, f.ids.envies);
  assert.notEqual((await f.paul.post(`/api/items/${f.ids.velo}/reservation`, {})).status, 200);
  const gifts = (await f.lea.get('/api/sync')).body.gifts ?? [];
  assert.ok(!JSON.stringify(gifts).includes(f.ids.velo), 'plus dans « À offrir »');
});

test('rappels : aucun pendant l\'archivage ; au désarchivage, les moments passés ne sont pas rattrapés', async (t) => {
  const f = await family(t);
  const date = new Date(f.app.clock.now);
  date.setDate(date.getDate() + 1);
  date.setHours(9, 0, 0, 0);
  const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const itemId = uuid();
  assert.equal((await f.one(f.gabriel, { type: 'item.create', listId: f.ids.maison, itemId, name: 'Dentiste', dueDate: day, dueTime: '10:00', reminders: ['b15'] })).status, 200);
  await f.archive(f.gabriel, f.ids.maison);
  const reminders = async (client) => (await client.get('/api/inbox')).body.rows.filter((row) => row.kind === 'reminder');
  date.setHours(9, 50);
  f.app.clock.now = date.getTime();
  await f.app.ctx.notify.runReminders();
  await f.app.ctx.notify.runDigest();
  assert.equal((await reminders(f.gabriel)).length, 0, 'propriétaire');
  assert.equal((await reminders(f.lea)).length, 0, 'Léa');
  // Désarchivée après le moment du rappel : il n'est pas envoyé en retard
  date.setHours(9, 52);
  f.app.clock.now = date.getTime();
  await f.archive(f.gabriel, f.ids.maison, false);
  await f.app.ctx.notify.runReminders();
  assert.equal((await reminders(f.lea)).length, 0, 'pas de rattrapage');
});

test('notifications : rien d\'une liste archivée (membres non trouvés)', async (t) => {
  const f = await family(t);
  await f.archive(f.gabriel, f.ids.maison);
  assert.equal(f.app.ctx.notify.isMember(f.leaId, f.ids.maison), false);
  await f.archive(f.gabriel, f.ids.maison, false);
  assert.equal(f.app.ctx.notify.isMember(f.leaId, f.ids.maison), true);
});

test('assistants IA : la liste archivée est lue, marquée « archived », et rien n\'y est écrit', async (t) => {
  const h = await mcp.household(t);
  const listId = h.ids.maison;
  await h.gabriel.post('/api/ops', { ops: [{ id: uuid(), type: 'list.archive', listId, archived: true }] });
  const { access_token: token } = await mcp.connect(h, h.gabriel, mcp.PASSWORD, { scope: 'write' });
  const claude = mcp.claude(h, token);
  const lists = mcp.data(await claude.tool('list_lists')).lists;
  assert.equal(lists.find((l) => l.name === 'Maison').archived, true);
  assert.ok(!('archived' in lists.find((l) => l.name === 'Courses')));
  const read = mcp.data(await claude.tool('read_list', { list_id: listId }));
  assert.equal(read.list.archived, true);
  const add = await claude.tool('add_items', { list_id: listId, items: [{ name: 'Clou' }] });
  assert.equal(add.body.result.isError, true);
  assert.match(add.body.result.content[0].text, /archivée/);
  assert.equal(h.app.db.prepare("SELECT COUNT(*) FROM items WHERE name = 'Clou'").pluck().get(), 0);
  assert.equal((await claude.tool('update_list', { list_id: listId, name: 'Autre' })).body.result.isError, true);
  assert.equal(h.app.db.prepare('SELECT name FROM lists WHERE id = ?').pluck().get(listId), 'Maison');
});

test('téléphone : l\'archivage s\'applique tout de suite ; Listes, nombres et Agenda l\'oublient ; Archives la montre', async (t) => {
  const f = await family(t);
  const user = { id: f.app.db.prepare("SELECT id FROM users WHERE username = 'gabriel'").pluck().get() };
  const state = loadSync(emptyState(), (await f.gabriel.get('/api/sync')).body);
  const maison = () => state.lists.get(f.ids.maison);
  assert.ok(computeSummaries(state).some((l) => l.id === f.ids.maison));
  const tasks = () => listCountsByType(state).find((e) => e.type === 'tasks')?.count ?? 0;
  const tasksBefore = tasks();
  assert.equal(listHasDeadlines(maison()), true);
  applyOp(state, { type: 'list.archive', listId: f.ids.maison, archived: true }, { user });
  assert.ok(maison().archivedAt);
  assert.equal(canEditList(maison()), false);
  assert.equal(canCopyList(maison()), true);
  assert.ok(!computeSummaries(state).some((l) => l.id === f.ids.maison));
  assert.equal(tasks(), tasksBefore - 1);
  assert.equal(listHasDeadlines(maison()), false);
  assert.deepEqual(computeArchived(state).map((l) => [l.id, l.itemCount]), [[f.ids.maison, 1]]);
  applyOp(state, { type: 'list.archive', listId: f.ids.maison, archived: false }, { user });
  assert.equal(canEditList(maison()), true);
  assert.ok(computeSummaries(state).some((l) => l.id === f.ids.maison));
  assert.deepEqual(computeArchived(state), []);
  // Un autre membre ne peut pas archiver depuis son téléphone (rien ne change)
  const leaState = loadSync(emptyState(), (await f.lea.get('/api/sync')).body);
  applyOp(leaState, { type: 'list.archive', listId: f.ids.maison, archived: true }, { user: { id: f.leaId } });
  assert.equal(leaState.lists.get(f.ids.maison).archivedAt, null);
});

test('écrans : menu (Archiver, Désarchiver), bandeau, Réglages › Archives, textes dans les deux langues', () => {
  const actions = code('public/js/screens/list-actions.js');
  assert.match(actions, /if \(isArchivedList\(list\)\) return archivedActions\(list, \{ duplicate, share, wishes, onDeleted \}\);/);
  assert.match(actions, /return \[copy, share, leave\]\.filter\(Boolean\);/);
  assert.match(actions, /copy,\s*share,\s*\{ icon: 'archive', label: t\('menu\.desarchiver'\)/);
  assert.match(actions, /danger: false,/, 'confirmation en bleu, pas en rouge');
  assert.match((code('public/js/screens/list.js') + code('public/js/screens/item-sheet.js')), /drawReadOnlyBanner\(list\);/);
  assert.match(code('public/js/screens/settings.js'), /row\(\{ iconName: 'archive', title: t\('reglages\.archives'\), onClick: \(\) => navigate\('archives'\) \}\) : null,\s*row\(\{ iconName: 'trash'/);
  const page = code('public/js/screens/archives.js');
  assert.doesNotMatch(page, /innerHTML|\.focus\(|\.style\b/);
  for (const file of ['public/index.html', 'design/icons-sprite.html', 'design/components.html']) assert.match(read(file), /<symbol id="i-archive"/, file);
  for (const key of ['menu.archiver', 'menu.archiver.question', 'menu.archiver.texte', 'menu.archiver.retrouver', 'menu.desarchiver', 'liste.archivee', 'liste.archivee.par', 'reglages.archives', 'archives.intro', 'archives.ligne.moi', 'archives.ligne.par', 'ops.listeArchivee']) {
    assert.ok(fr[key] && en[key], key);
  }
  assert.equal(fr['menu.archiver.question'], 'Archiver la liste « {name} » ?');
  assert.equal(fr['liste.archivee'], 'Archivée · lecture seule');
  assert.match(read('public/sw.js'), /'\/js\/screens\/archives\.js',/);
  assert.equal(read('design/listo.css').match(/\/\* 16\.80[\s\S]*?(?=\/\* -{5,})/)[0], read('public/css/listo.css').match(/\/\* 16\.80[\s\S]*?(?=\n\/\* |$)/)[0].trimEnd() + '\n');
});
