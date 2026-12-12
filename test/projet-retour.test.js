// Projet sur le téléphone : au retour d'une carte, la colonne reprend là où
// on l'avait laissée (12 décembre 2026, signalé par le propriétaire : elle
// remontait tout en haut). Essayé dans un vrai navigateur (téléphone
// simulé) : 900 px avant d'ouvrir la carte, 900 px au retour (0 avant la
// correction). Ce test, par lecture de l'écran, garde la règle en place.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../public/js/screens/project.js', import.meta.url), 'utf8');
const phone = source.slice(source.indexOf('function renderPhone('), source.indexOf('// --- Ordinateur : toute la largeur'));

test('projet (téléphone) : le défilement de la colonne est gardé en quittant et rendu au retour', () => {
  assert.ok(phone.length > 1000, 'écran du téléphone trouvé');
  // En quittant : le projet, la colonne et le défilement
  assert.match(phone, /onLeave\(\(\) => \{\s*phoneScroll = \{ projectId, columnId, top: content\.scrollTop \};/);
  // Au retour : seulement dans le même projet, sur la même colonne, une fois
  assert.match(phone, /phoneScroll\?\.projectId === projectId/);
  assert.match(phone, /phoneScroll = null;/);
  assert.match(phone, /backTo\.columnId === columnId/);
  assert.match(phone, /content\.scrollTop = backTo\.top/);
  // Jamais pour le « + » ni la pastille d'une colonne de la tuile de l'Accueil
  assert.match(phone, /!addAsked && !columnAsked/);
  // Changer de colonne repart toujours du haut
  assert.match(phone, /draw\(\);\s*content\.scrollTop = 0;/);
});

test('projet (téléphone) : rien n\'est gardé sur l\'appareil ni envoyé au serveur', () => {
  const kept = phone.slice(phone.indexOf('phoneScroll = {'), phone.indexOf('return h(\'div\', { class: \'screen\' }'));
  assert.doesNotMatch(kept, /localStorage|sessionStorage|indexedDB|post\(|queue/);
});
