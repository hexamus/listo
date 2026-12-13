// Menus d'une liste : le menu « ⋯ » de chaque carte de « Mes listes » et le
// menu ⋮ de la liste ouverte proposent les MÊMES actions, dans le même ordre
// (list-actions.js) : « Modifier la liste », « Partager » (le choix des
// personnes ou du lien temporaire, depuis le 24 novembre 2026),
// « Supprimer la liste » (en dernier, séparée, en rouge). Chacune ouvre le
// même écran que l'autre menu ; seulement pour qui y a droit (le
// propriétaire), et le serveur refuse un invité. « Actualiser » a quitté le
// menu ⋮ : la pastille d'état fait la même chose. Le rendu est aussi vérifié
// dans Chromium (docs/developpement.md).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { startTestApp, setupAdmin, addUser, login } from './helpers.js';
import fr from '../public/js/i18n/fr.js';

const uuid = () => crypto.randomUUID();
const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('actions d\'une liste : Modifier, Dupliquer, Partager, Supprimer, dans cet ordre, pour le propriétaire', () => {
  const source = read('public/js/screens/list-actions.js');
  assert.match(source, /const duplicate = \{ icon: 'copy', label: t\('menu\.dupliquer'\), onSelect: \(\) => openDuplicateSheet\(list\) \};/);
  assert.match(source, /return \[\s*\{ icon: 'pencil', label: t\('menu\.modifier'\), onSelect: \(\) => navigate\('editList', \{ id: list\.id \}\) \},\s*\/\/[^\n]*\n\s*wishes \? null : duplicate,\s*share,\s*mute,\s*pushMute,\s*\{ icon: 'archive', label: t\('menu\.archiver'\), onSelect: async \(\) => \{\s*if \(await archiveListWithConfirm\(list\)\) onDeleted\?\.\(\);\s*\} \},\s*\{ icon: 'trash', label: t\('menu\.supprimer'\), danger: true, separated: true, onSelect: async \(\) => \{\s*if \(await deleteListWithConfirm\(list\)\) onDeleted\?\.\(\);/);
  assert.equal(fr['menu.dupliquer'], 'Dupliquer');
  assert.equal(fr['menu.modifier'], 'Modifier');
  assert.equal(fr['partage.menu.partager'], 'Partager');
  assert.equal(fr['menu.supprimer'], 'Supprimer');
  // « Partager » (propriétaire) ou « Personnes » (les autres) : le choix ou la vue des personnes
  assert.match(source, /const share = \{ \.\.\.shareEntry\(\{ owner: Boolean\(list\.isOwner\) && mayShareOwn\(app\.user\?\.role\) && !isArchivedList\(list\) \}\), onSelect: \(\) => openListShare\(list\.id\) \};/);
  // Les deux menus utilisent cette même fonction (mêmes écrans, même ordre)
  const lists = read('public/js/screens/lists.js');
  const list = (read('public/js/screens/list.js') + read('public/js/screens/item-sheet.js'));
  assert.match(lists, /const actions = listActions\(list\);/);
  // (dans la liste ouverte, « Masquer les terminés » d'une liste de tâches
  // vient en tête : un choix d'affichage, pas une action sur la liste)
  assert.match(list, /const menuActions = \(\) => \(view \? \[\s*hidesDone\(view\.list\) \? \{[\s\S]*?\} : null,\s*\.\.\.listActions\(view\.list, \{ onDeleted: \(\) => navigate\('lists', \{\}, \{ replace: true \}\) \}\),\s*\]\.filter\(Boolean\) : \[\]\);/);
  for (const [file, source] of [['lists.js', lists], ['list.js', list]]) {
    assert.doesNotMatch(source, /label: 'Modifier la liste'|label: 'Partager'|label: 'Supprimer la liste'|label: t\('menu\.(modifier|supprimer)'\)|shareEntry\(/, `${file} : pas de seconde liste d'actions`);
  }
});

test('menu ⋮ de la liste : plus d\'« Actualiser » ; la pastille d\'état relance la même synchronisation', () => {
  const list = (read('public/js/screens/list.js') + read('public/js/screens/item-sheet.js'));
  assert.doesNotMatch(list, /label: 'Actualiser'/);
  assert.match(list, /syncPill\(\(\) => refreshData\(\{ full: true \}\)\)/);
  // La pastille est un vrai bouton, toujours actif (en erreur, hors ligne, pendant une synchronisation)
  const ui = read('public/js/ui.js');
  assert.match(ui, /\? h\('button', \{ type: 'button', 'aria-live': 'polite', onClick: onRefresh \}\)/);
  assert.doesNotMatch(ui.slice(ui.indexOf('function paintPill'), ui.indexOf('function fitPill')), /disabled/);
  // Aucune action : pas de bouton de menu (carte comme liste)
  assert.match(list, /menuButton\.hidden = !menuActions\(\)\.length;/);
  assert.match(read('public/js/screens/lists.js'), /if \(!actions\.length\) return card;/);
});

test('carte : bouton « ⋯ » à côté du lien (jamais dedans), aria-label, aria-haspopup, aria-expanded, menu sous le bouton', () => {
  const lists = read('public/js/screens/lists.js');
  assert.match(lists, /return h\('div', \{ class: 'list-card-wrap' \}, card, menuButton\);/);
  assert.match(lists, /const menuButton = iconButton\('more', t\('listes\.carte\.actions', \{ name: list\.name \}\), \(\) => \{\s*menuButton\.setAttribute\('aria-expanded', 'true'\);\s*openMenu\(actions, \{ label: t\('listes\.carte\.actions', \{ name: list\.name \}\), anchor: menuButton, onClose: \(\) => menuButton\.setAttribute\('aria-expanded', 'false'\) \}\);/);
  assert.equal(fr['listes.carte.actions'], 'Actions de la liste {name}');
  assert.match(lists, /asMenuButton\(menuButton\);/);
  const ui = read('public/js/ui.js');
  assert.match(ui, /panel\.style\.top = `\$\{Math\.max\(8, Math\.min\(below, room\)\)\}px`;/);
  assert.match(ui, /item\.separated \? h\('div', \{ class: 'menu__sep', role: 'separator' \}\) : null/);
  assert.match(read('public/css/app.css'), /\.list-card__menu \{ position: absolute; top: 6px; right: 4px;/);
});

test('retour : « Modifier la liste » ouverte depuis l\'accueil revient à l\'accueil (retour arrière de l\'historique)', () => {
  const form = read('public/js/screens/list-form.js');
  assert.match(form, /iconButton\('close', t\('formulaire\.fermer'\), \(\) => goBack\(list \? 'list' : 'lists', list \? \{ id: list\.id \} : \{\}\)\)/);
  assert.equal(fr['formulaire.fermer'], 'Fermer sans enregistrer');
  assert.match(form, /\} else \{\s*goBack\('list', \{ id \}\);\s*\}/);
  assert.match(read('public/js/router.js'), /export function goBack\(fallback = 'lists', params = \{\}\) \{\s*if \(depth\(\) > 0\) history\.back\(\);/);
});

test('suppression : une seule logique et la même confirmation pour les trois chemins', () => {
  const source = read('public/js/screens/list-actions.js');
  assert.match(source, /title: t\('menu\.supprimer\.question', \{ name: list\.name \}\),/);
  assert.equal(fr['menu.supprimer.question'], 'Supprimer la liste « {name} » ?');
  // Texte précis et restauration possible (corbeille) ; focus sur « Annuler »
  assert.match(source, /text: deleteListText\(list, itemCount, sharedWith\),\s*confirmLabel: t\('menu\.supprimer\.confirmer'\),\s*focusCancel: true,/);
  assert.equal(fr['menu.supprimer.confirmer'], 'Supprimer');
  assert.doesNotMatch(source, /ne pourra pas être récupérée/);
  assert.match(source, /if \(!ok\) return false;\s*await actions\.deleteList\(list\.id\);/);
  assert.match(read('public/js/screens/list-form.js'), /if \(await deleteListWithConfirm\(list\)\) navigate\('lists', \{\}, \{ replace: true \}\);/);
  for (const file of ['public/js/screens/lists.js', 'public/js/screens/list.js', 'public/js/screens/item-sheet.js', 'public/js/screens/list-form.js']) {
    assert.doesNotMatch(read(file), /actions\.deleteList\(list\.id\)|Cette action est définitive/, `${file} : pas de seconde logique`);
  }
  assert.match(read('public/js/actions.js'), /export const deleteList = \(listId\) => perform\(\{ type: 'list\.delete', listId \}\);/);
  assert.doesNotMatch(source, /focus\(|innerHTML/);
  assert.match(read('public/sw.js'), /'\/js\/screens\/list-actions\.js',/);
});

test('serveur : un invité ne peut ni modifier, ni partager par lien, ni supprimer la liste d\'un autre', async (t) => {
  const app = await startTestApp(t);
  const owner = await setupAdmin(app);
  const leaId = await addUser(app.db, { username: 'lea', password: 'MotDePasse-lea' });
  const lea = app.client();
  await login(lea, 'lea', 'MotDePasse-lea');
  const listId = uuid();
  await owner.post('/api/ops', { ops: [{ id: uuid(), type: 'list.create', listId, name: 'Courses', listType: 'shopping' }] });
  await owner.request('PUT', `/api/lists/${listId}/members`, { userIds: [leaId] });
  assert.equal((await lea.get('/api/sync')).body.lists.find((l) => l.id === listId).isOwner, false, 'le téléphone de Léa ne lui propose aucune action');
  // « Modifier la liste »
  const rename = await lea.post('/api/ops', { ops: [{ id: uuid(), type: 'list.update', listId, name: 'Piratée' }] });
  assert.equal(rename.body.results[0].status, 403);
  assert.equal((await lea.request('PUT', `/api/lists/${listId}/members`, { userIds: [] })).status, 403);
  // « Partager par lien »
  assert.equal((await lea.request('PUT', `/api/lists/${listId}/share`, {})).status, 404);
  // « Supprimer la liste »
  const removed = await lea.post('/api/ops', { ops: [{ id: uuid(), type: 'list.delete', listId }] });
  assert.equal(removed.body.results[0].status, 403);
  const row = app.db.prepare('SELECT name, deleted_at FROM lists WHERE id = ?').get(listId);
  assert.deepEqual({ ...row }, { name: 'Courses', deleted_at: null });
  // Le propriétaire, lui, peut tout
  assert.equal((await owner.post('/api/ops', { ops: [{ id: uuid(), type: 'list.update', listId, name: 'Courses du samedi' }] })).body.results[0].status, 200);
  assert.equal((await owner.request('PUT', `/api/lists/${listId}/share`, {})).status, 201);
  assert.equal((await owner.post('/api/ops', { ops: [{ id: uuid(), type: 'list.delete', listId }] })).body.results[0].status, 200);
  assert.ok(!(await lea.get('/api/sync')).body.listIds.includes(listId));
});
