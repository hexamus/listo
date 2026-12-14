// Textes de public/js/screens/scan.js, en anglais (traduction à l'étape 4).
// Mêmes noms que public/js/i18n/fr/scan.js.

export default {
  // Nom introuvable (jamais de détail technique)
  'scan.sansNom.inconnu': 'Open Food Facts doesn\'t know this product. You can type its name.',
  'scan.sansNom.indisponible': 'The product name couldn\'t be found right now. You can type it.',
  'scan.sansNom.horsLigne': 'Offline: the product name isn\'t available. You can type it.',

  // Bouton et feuille « Scanner un produit »
  'scan.titre': 'Scan a product',
  'scan.reessayer': 'Try again',
  'scan.annuler': 'Cancel',

  // Saisie du code à la main
  'scan.code.libelle': 'Barcode',
  'scan.code.aide': '8, 12 or 13 digits',
  'scan.code.rechercher': 'Look up this code',

  // Viseur (caméra en direct)
  'scan.viseur.ouverture': 'Opening the camera…',
  'scan.viseur.visez': 'Point at the barcode',
  'scan.viseur.lu': 'Code read',
  'scan.photo.lien': 'Use a photo instead',
  'scan.photo.bouton': 'Use a photo',

  // Caméra impossible à ouvrir
  'scan.camera.refusee': 'Listo can\'t use the camera. Allow it in your browser settings, or use a photo of the code.',
  'scan.camera.absente': 'No camera found on this device. Use a photo of the code, or type it.',
  'scan.camera.occupee': 'Another app is already using the camera. Close it, or use a photo of the code.',
  'scan.camera.indisponible': 'The camera can\'t open in this browser. Use a photo of the code, or type it.',

  // Lecture du code sur la photo
  'scan.lecture': 'Reading barcode…',
  'scan.lecture.illisible': 'This file isn\'t a readable image. Try again, or type the code.',
  'scan.lecture.indisponible': 'Barcode reading isn\'t available on this phone right now (the first scan needs a connection). You can type the code.',
  'scan.lecture.nonLu': 'Couldn\'t read the code. Try again closer, holding it flat, or type it in.',

  // Déjà dans la liste (scan pour cocher)
  'scan.liste.remettre': 'Put it back on the list',
  'scan.liste.remis': 'Back on the list: {name}',
  'scan.liste.cocher': 'Check (I got it)',
  'scan.liste.coche': 'Checked: {name}',
  'scan.ajouterQuandMeme': 'Add anyway',
  'scan.liste.dejaCoche': 'Already checked: {name}',
  'scan.liste.dejaPresent': 'Already on the list: {name}',

  // Recherche du nom
  'scan.recherche': 'Looking up the product…',
  'scan.taperNom': 'Type the name',

  // Fiche du produit
  'scan.fiche.champNom': 'Item',
  'scan.fiche.ajouter': 'Add to list',
  'scan.fiche.trouve': 'Product found. You can fix the name before adding it.',
  'scan.fiche.connu': 'Known product: {name}. You can fix the name before adding it.',
  'scan.fiche.note': 'Note',
  'scan.fiche.noteFacultative': 'Note (optional)',
  'scan.fiche.note.aide': 'optional: brand and size',
  'scan.fiche.source': 'Data: Open Food Facts',
  'scan.fiche.champNom.obligatoire': 'A name is required',
  'scan.fiche.ajoute': 'Added: {name}',
};
