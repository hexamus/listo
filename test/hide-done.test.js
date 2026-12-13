// « Masquer les terminés » (listes de tâches) et note d'un élément sur deux
// lignes (décisions du propriétaire du 8 décembre 2026, maquettes validées).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withoutDone, progressOf } from '../public/js/subtasks.js';
import { hidesDone } from '../public/js/list-types.js';
import { loadHideDone, saveHideDone, pruneListMemory, HIDE_DONE_PREFIX } from '../public/js/store.js';
import fr from '../public/js/i18n/fr.js';
import en from '../public/js/i18n/en.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const code = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

// Petit stockage en mémoire (comme localStorage)
function memoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

const item = (id, checked = false) => ({ id, name: id, checked });

test('withoutDone : ni zone « Terminés », ni sous-tâches cochées ; nombres calculés sur la vue entière, inchangés', () => {
  const view = {
    list: { type: 'tasks' },
    groups: [{ key: 'a', items: [item('reseau'), item('vps')] }, { key: 'b', items: [item('vide', true)] }],
    done: [item('dockge', true)],
    subtasks: new Map([
      ['reseau', [item('r1', true), item('r2'), item('r3', true)]],
      ['vps', [item('v1', true)]],
      ['dockge', [item('d1', true)]],
    ]),
  };
  const before = JSON.stringify([...view.subtasks]);
  const shown = withoutDone(view);
  assert.deepEqual(shown.done, []);
  assert.deepEqual(shown.groups.map((g) => g.items.map((i) => i.id)), [['reseau', 'vps']], 'groupe vidé retiré');
  assert.deepEqual([...shown.subtasks], [['reseau', [item('r2')]]], 'seulement les sous-tâches à faire');
  assert.equal(shown.list, view.list, 'le reste de la vue est gardé');
  // La vue d'origine n'est pas touchée : « 2/3 » reste juste
  assert.equal(JSON.stringify([...view.subtasks]), before);
  assert.deepEqual(progressOf(view.subtasks.get('reseau')), { done: 2, total: 3 });
});

test('« Masquer les terminés » : listes de tâches seulement (décision du propriétaire)', () => {
  assert.equal(hidesDone({ type: 'tasks' }), true);
  assert.equal(hidesDone({ type: 'shopping' }), false);
  assert.equal(hidesDone({ type: 'wishes' }), false);
});

test('choix gardé sur l\'appareil, pour chaque liste ; affichés au départ ; oublié avec la liste', () => {
  const storage = memoryStorage();
  const get = () => storage;
  assert.equal(loadHideDone('l1', get), false, 'affichés au départ');
  saveHideDone('l1', true, get);
  assert.equal(loadHideDone('l1', get), true);
  assert.equal(loadHideDone('l2', get), false, 'propre à chaque liste');
  assert.equal(storage.getItem(`${HIDE_DONE_PREFIX}l1`), '1');
  saveHideDone('l1', false, get);
  assert.equal(storage.getItem(`${HIDE_DONE_PREFIX}l1`), null, 'affichés : rien de gardé');
  saveHideDone('l1', true, get);
  pruneListMemory(['l2'], get);
  assert.equal(loadHideDone('l1', get), false, 'liste disparue : oublié');
  // Stockage indisponible : affichés, sans erreur
  const broken = () => { throw new Error('indisponible'); };
  assert.equal(loadHideDone('l1', broken), false);
  assert.doesNotThrow(() => saveHideDone('l1', true, broken));
});

test('écran : entrée du menu ⋮ pour une liste de tâches, bandeau, vue sans les terminés', () => {
  const list = (code('public/js/screens/list.js') + code('public/js/screens/item-sheet.js'));
  assert.match(list, /hidesDone\(view\.list\) \? \{\s*icon: hideDone \? 'eye' : 'eye-off',\s*label: t\(hideDone \? 'liste\.termines\.afficher' : 'liste\.termines\.masquer'\)/);
  assert.match(list, /const hiding = hideDone && hidesDone\(list\);/);
  assert.match(list, /const base = hiding \? withoutDone\(view\) : view;/);
  // Bandeau sous la ligne « À jour » (téléphone) et dans la colonne (ordinateur)
  assert.match(list, /statusbar,\s*doneBanner,\s*search\.bar,/);
  assert.match(list, /readOnlyBanner,\s*doneBanner,\s*wishNote,/);
  for (const key of ['liste.termines.masquer', 'liste.termines.afficher', 'liste.termines.bandeau', 'liste.termines.bandeau.afficher', 'liste.termines.tousFaits.titre', 'liste.termines.tousFaits.texte']) {
    assert.ok(fr[key] && en[key], key);
  }
});

test('note d\'un élément : deux lignes au plus dans la liste seulement (la fiche et la page publique la montrent entière)', () => {
  assert.match((code('public/js/screens/list.js') + code('public/js/screens/item-sheet.js')), /h\('span', \{ class: 'item__note item__note--clamp' \}, item\.note\)/);
  assert.doesNotMatch(code('public/js/public.js'), /item__note--clamp/);
  for (const file of ['public/css/listo.css', 'design/listo.css']) {
    const css = code(file);
    assert.match(css, /\.item__note--clamp \{[^}]*-webkit-line-clamp: 2;[^}]*overflow: hidden;/, file);
    assert.match(css, /\.done-banner\[hidden\] \{ display: none; \}/, file);
  }
});
