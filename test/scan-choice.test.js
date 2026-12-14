// Photo et scan : UN seul bouton partout, le choix est celui du téléphone.
// Un champ fichier caché accept="image/*" SANS l'attribut capture : le
// téléphone propose lui-même l'appareil photo ou la photothèque. Un seul
// composant partagé (createImagePicker de photo.js) pour tous les points
// d'entrée. Exception (décision du 19 octobre 2026) : sur Android, ce même
// composant propose d'abord « Prendre une photo / Choisir dans la galerie »
// (voir test/android-picker.test.js) ; nulle part ailleurs. L'ouverture
// réelle du sélecteur se vérifie sur le téléphone.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isImageFile, readBarcode, ImageUnreadable } from '../public/js/barcode.js';
import fr from '../public/js/i18n/fr.js';

const ROOT = new URL('..', import.meta.url).pathname;
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

// Fichiers de l'interface (hors bibliothèque copiée dans public/vendor/)
function interfaceFiles() {
  const found = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (entry.name !== 'vendor') walk(rel); } else if (/\.(js|html)$/.test(entry.name)) found.push(rel);
    }
  };
  walk('public');
  walk('server/pages');
  return found;
}
// Code sans les commentaires de fin de ligne
const code = (file) => read(file).split('\n').map((line) => line.replace(/\/\/.*$/, '')).join('\n');

test('attribut capture : seulement dans le composant partagé, pour le choix Android', () => {
  for (const file of interfaceFiles()) {
    const count = (code(file).match(/capture\s*[:=]/g) ?? []).length;
    assert.equal(count, file.endsWith('public/js/photo.js') ? 1 : 0, `${file} : attribut capture`);
  }
  const photo = read('public/js/photo.js');
  assert.match(photo, /if \(android\) \{\s*const camera = field\(\{ capture: 'environment' \}\);/);
});

test('plus de bouton « Appareil photo » ni « Galerie » ; le seul menu de choix est celui d\'Android, dans le composant partagé', () => {
  for (const file of interfaceFiles()) {
    const text = code(file);
    for (const gone of ["'Appareil photo'", "'Galerie'", 'Choisir une photo', 'openPhotoChoice', 'photoChoiceButtons', 'photoInputs']) {
      assert.ok(!text.includes(gone), `${file} : « ${gone} » doit avoir disparu`);
    }
    // Textes du choix : dans le composant partagé et son dictionnaire seulement
    if (!file.endsWith('public/js/photo.js') && !file.endsWith('public/js/i18n/fr/photo.js')) {
      assert.ok(!text.includes('Prendre une photo') && !text.includes('Choisir dans la galerie'), `${file} : choix réservé au composant partagé`);
    }
    if (!file.endsWith('public/js/photo.js')) {
      assert.ok(!text.includes("t('photo.prendre')") && !text.includes("t('photo.galerie')"), `${file} : choix réservé au composant partagé`);
    }
  }
});

test('un seul composant : champ caché accept="image/*" sans capture, ouvert dans l\'appui', () => {
  const photo = read('public/js/photo.js');
  assert.match(photo, /const input = h\('input', \{ class: 'visually-hidden', type: 'file', accept: 'image\/\*', tabindex: '-1', 'aria-hidden': 'true', \.\.\.attrs \}\);/);
  // Hors Android : le champ sans capture, ouvert directement dans l'appui
  assert.match(photo, /const gallery = field\(\);\s*let input = gallery;\s*let open = \(\) => gallery\.click\(\);/);
  assert.match(photo, /h\('button', \{ type: 'button', \.\.\.attrs, onClick: open \}/);
  // Seul ce composant crée un champ fichier d'image dans l'application (la
  // page publique n'en a pas) ; seule autre exception : le fichier .ics de
  // « Importer un fichier .ics » (14 décembre 2026), jamais une image
  for (const file of interfaceFiles()) {
    const count = (code(file).match(/type: 'file'/g) ?? []).length;
    const expected = file.endsWith('public/js/photo.js') || file.endsWith('public/js/screens/calendar-import.js') ? 1 : 0;
    assert.equal(count, expected, `${file} : champ fichier hors du composant partagé`);
  }
  assert.match(read('public/js/screens/calendar-import.js'), /h\('input', \{ class: 'visually-hidden', type: 'file', accept: '\.ics,text\/calendar', tabindex: '-1', 'aria-hidden': 'true' \}\)/);
});

test('tous les points d\'entrée utilisent le même composant', () => {
  const list = (read('public/js/screens/list.js') + read('public/js/screens/item-sheet.js'));
  const scan = read('public/js/screens/scan.js');
  // Feuille de l'article : photo (« Ajouter une photo » / « Changer la photo ») et code-barres
  assert.match(list, /const photoPicker = createImagePicker\(\(file\) => sendPhoto\(file\), \{ title: byKind\(kind, \{ shopping: t\('liste\.photo\.titre\.courses'\), tasks: t\('liste\.photo\.titre\.taches'\), wishes: t\('liste\.photo\.titre\.envies'\) \}\) \}\);/);
  assert.equal(fr['liste.photo.titre.courses'], 'Photo de l\'article');
  assert.match(list, /pick\('btn--secondary btn--block', t\('liste\.photo\.ajouter'\)\)/);
  assert.equal(fr['liste.photo.ajouter'], 'Ajouter une photo');
  assert.match(list, /pick\('btn--secondary btn--sm', t\('liste\.photo\.changer'\)\)/);
  assert.equal(fr['liste.photo.changer'], 'Changer la photo');
  // Code-barres de l'article : le viseur (caméra en direct), et en secours
  // le même sélecteur, par « Utiliser une photo » (14 décembre 2026)
  assert.match(list, /const eanPicker = createImagePicker\(\(file\) => \{\s*closeEanScan\(\);\s*readEan\(file\);\s*\}, \{ title: t\('liste\.fiche\.codeBarres\.scanner'\) \}\);/);
  assert.match(list, /const eanScan = h\('button', \{ class: 'btn btn--secondary btn--icon', type: 'button', 'aria-label': t\('liste\.fiche\.codeBarres\.scanner'\), onClick: openEanScan \}, icon\('barcode'\)\);/);
  assert.match(list, /const el = eanPicker\.button\(attrs, \.\.\.content\);/);
  assert.equal(fr['liste.fiche.codeBarres.scanner'], 'Scanner un code-barres');
  // Mode scan : « Scanner » ouvre le viseur ; en secours, « Utiliser une
  // photo » ouvre le même sélecteur (14 décembre 2026)
  assert.match(scan, /const picker = createImagePicker\(\(file\) => \{\s*session \?\?= openSession\(\);\s*session\.scan\(file\);/);
  assert.match(scan, /const button = h\('button', \{\s*class: 'btn btn--secondary btn--icon',\s*type: 'button',\s*'aria-label': t\('scan\.titre'\),/);
  assert.match(scan, /session \?\?= openSession\(\);\s*session\.live\(\);/);
  assert.equal(fr['scan.titre'], 'Scanner un produit');
  assert.match(scan, /const el = picker\.button\(attrs, \.\.\.content\);/);
  assert.equal(fr['scan.photo.lien'], 'Utiliser une photo à la place');
  assert.match(scan, /const retake = \(\) => btn\('btn--primary btn--block', \[icon\('barcode', 'icon--sm'\), t\('scan\.reessayer'\)\], \(\) => live\(\)\);/);
  assert.equal(fr['scan.reessayer'], 'Réessayer');
  // Les champs cachés sont dans la page (exigé par l'iPhone)
  assert.match(list, /photoArea, photoNote, photoPicker\.input\)/);
  assert.match(list, /eanStatus, eanTwin, eanPicker\.input\)/);
  assert.match(scan, /return \{ button, inputs: \[picker\.input\] \};/);
  assert.match(list, /h\('div', \{ class: pc \? 'pc-add' : 'addbar' \}, suggestBox, addForm, scanner\.inputs\)/);
});

test('fichier qui n\'est pas une image : refusé avant toute lecture', async () => {
  assert.equal(isImageFile({ type: 'image/jpeg' }), true);
  assert.equal(isImageFile({ type: 'image/heic' }), true);
  assert.equal(isImageFile({ type: 'image/png' }), true);
  assert.equal(isImageFile({ type: '' }), true, 'type inconnu : on essaie de le lire');
  assert.equal(isImageFile({ type: 'text/plain' }), false);
  assert.equal(isImageFile({ type: 'application/pdf' }), false);
  assert.equal(isImageFile(null), false);
  await assert.rejects(readBarcode({ type: 'text/plain' }), ImageUnreadable);
});
