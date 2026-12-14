// Textes de public/js/screens/scan.js, en français.
// Chaque nom commence par « scan. ».

export default {
  // Nom introuvable (jamais de détail technique)
  'scan.sansNom.inconnu': 'Produit inconnu d\'Open Food Facts. Vous pouvez taper son nom.',
  'scan.sansNom.indisponible': 'Le nom du produit n\'a pas pu être trouvé pour le moment. Vous pouvez le taper.',
  'scan.sansNom.horsLigne': 'Hors ligne : le nom du produit est indisponible. Vous pouvez le taper.',

  // Bouton et feuille « Scanner un produit »
  'scan.titre': 'Scanner un produit',
  'scan.reessayer': 'Réessayer',
  'scan.annuler': 'Annuler',

  // Saisie du code à la main
  'scan.code.libelle': 'Code-barres',
  'scan.code.aide': '8, 12 ou 13 chiffres',
  'scan.code.rechercher': 'Chercher ce code',

  // Viseur (caméra en direct)
  'scan.viseur.ouverture': 'Ouverture de la caméra…',
  'scan.viseur.visez': 'Visez le code-barres',
  'scan.viseur.lu': 'Code lu',
  'scan.photo.lien': 'Utiliser une photo à la place',
  'scan.photo.bouton': 'Utiliser une photo',

  // Caméra impossible à ouvrir
  'scan.camera.refusee': 'Listo n\'a pas accès à la caméra. Autorisez-la dans les réglages du navigateur, ou utilisez une photo du code.',
  'scan.camera.absente': 'Aucune caméra trouvée sur cet appareil. Utilisez une photo du code, ou tapez-le.',
  'scan.camera.occupee': 'La caméra est déjà utilisée par une autre application. Fermez-la, ou utilisez une photo du code.',
  'scan.camera.indisponible': 'La caméra ne peut pas s\'ouvrir dans ce navigateur. Utilisez une photo du code, ou tapez-le.',

  // Lecture du code sur la photo
  'scan.lecture': 'Lecture du code-barres…',
  'scan.lecture.illisible': 'Ce fichier n\'est pas une image lisible. Réessayez, ou tapez le code.',
  'scan.lecture.indisponible': 'La lecture des codes-barres n\'est pas disponible pour le moment sur ce téléphone (au premier scan, il faut du réseau). Vous pouvez taper le code.',
  'scan.lecture.nonLu': 'Code non lu, réessayez plus près et bien à plat, ou tapez-le.',

  // Déjà dans la liste (scan pour cocher)
  'scan.liste.remettre': 'Le remettre dans la liste',
  'scan.liste.remis': 'Remis dans la liste : {name}',
  'scan.liste.cocher': 'Cocher (je l\'ai pris)',
  'scan.liste.coche': 'Coché : {name}',
  'scan.ajouterQuandMeme': 'Ajouter quand même',
  'scan.liste.dejaCoche': 'Déjà coché : {name}',
  'scan.liste.dejaPresent': 'Déjà dans la liste : {name}',

  // Recherche du nom
  'scan.recherche': 'Recherche du produit…',
  'scan.taperNom': 'Taper le nom',

  // Fiche du produit
  'scan.fiche.champNom': 'Article',
  'scan.fiche.ajouter': 'Ajouter à la liste',
  'scan.fiche.trouve': 'Produit trouvé. Vous pouvez corriger le nom avant de l\'ajouter.',
  'scan.fiche.connu': 'Produit connu : {name}. Vous pouvez corriger le nom avant de l\'ajouter.',
  'scan.fiche.note': 'Note',
  'scan.fiche.noteFacultative': 'Note (facultative)',
  'scan.fiche.note.aide': 'facultative : marque et format',
  'scan.fiche.source': 'Données : Open Food Facts',
  'scan.fiche.champNom.obligatoire': 'Le nom est obligatoire',
  'scan.fiche.ajoute': 'Ajouté : {name}',
};
