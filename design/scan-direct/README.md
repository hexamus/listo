# Listo : scan du code-barres en direct (maquettes)

Maquettes du 14 décembre 2026 pour la carte « Scan du code-barres en direct (comme Popote) » (projet « Dév Listo »). Le propriétaire trouve le lecteur de Popote & Cellier, qui filme dans la page, plus pratique et un peu plus rapide que Listo, qui ouvre aujourd'hui l'appareil photo du téléphone : il veut aligner Listo, maquettes d'abord. Elles sont faites sur les vrais écrans de l'application (instance jetable), transformés dans la page : la fonction n'existe pas encore. **L'image de la caméra est fabriquée (une brique de lait avec un vrai code EAN-13 d'exemple).**

| Fichier | Rôle |
|---|---|
| `planche-telephone-clair.png`, `planche-telephone-sombre.png` | Les maquettes A à H, un titre au-dessus de chacune |
| `planche-ordinateur-clair.png`, `planche-ordinateur-sombre.png` | I et J, ordinateur 1 440 × 900 |
| `captures/` | Chaque écran seul, téléphone 390 × 844 points à 2x, ordinateur à 1x, clair et sombre |

## Écrans

- **A** : la liste de courses, inchangée : le bouton « Scanner » de la barre d'ajout.
- **B** : variante retenue au départ, comme Popote : une feuille « Scanner un produit » avec l'image de la caméra en direct, un cadre où viser et « Visez le code-barres ». Le code est lu tout seul, sans appuyer. Dessous : « Taper le code » et le lien « Prendre une photo à la place » (le fonctionnement d'aujourd'hui, gardé en secours).
- **C** : code lu : le cadre passe au vert avec « Code lu », la caméra s'arrête, puis la suite est celle d'aujourd'hui (article déjà dans la liste : le cocher ; sinon recherche du produit et fiche « Ajouter »).
- **D** : « Taper le code » touché : le champ « Code-barres » (8 ou 13 chiffres) et « Chercher ce code » apparaissent sous la caméra, qui continue de filmer. Pas de curseur automatique (règle du projet) : on touche le champ pour écrire.
- **E** : la première fois : « Ouverture de la caméra… » pendant que le navigateur demande l'autorisation, avec une phrase : les images restent sur le téléphone, seul le numéro du code est envoyé à Listo.
- **F** : caméra refusée (ou indisponible) : message court, « Prendre une photo » (bouton principal) et « Taper le code ».
- **G** : le champ « Code-barres » de la fiche d'un article ouvre le même viseur (titre « Scanner le code-barres »).
- **H** : variante plein écran, à comparer avec B : l'image de la caméra prend tout l'écran, boutons en bas.
- **I** : ordinateur avec une webcam : la même chose dans une fenêtre au centre.
- **J** : ordinateur sans caméra : « Choisir une photo » et « Taper le code ».

## Fonctionnement proposé

- La caméra arrière est ouverte dans la page (`getUserMedia`), seulement quand on touche « Scanner », et fermée dès que le code est lu, que la feuille se ferme ou que l'application passe en arrière-plan.
- Les images sont lues sur le téléphone, par le même lecteur qu'aujourd'hui (zxing-wasm, EAN-13, EAN-8, UPC-A), ou par le lecteur du navigateur quand il en a un. Aucune image n'est envoyée ni gardée : seul le numéro du code part vers Listo, comme aujourd'hui.
- En-tête `Permissions-Policy` : la caméra autorisée pour l'application seulement (`camera=(self)`), jamais sur le lien public. La phrase du cahier des charges « pas de flux vidéo, ni getUserMedia » est remplacée par la décision du propriétaire du 14 décembre 2026.
- Hors ligne : le scan fonctionne (lecture sur le téléphone) ; la recherche du produit reste celle d'aujourd'hui.
- Pas de lampe de poche pour l'instant (pas d'icône dans le kit, et tous les téléphones ne la proposent pas dans le navigateur).
- À vérifier sur un vrai iPhone et un vrai Android, depuis l'application installée : autorisation de la caméra, vitesse de lecture, caméra arrière choisie.

## Questions au propriétaire

1. Feuille comme Popote (B) ou plein écran (H) ?
2. « Taper le code » : bouton qui ouvre le champ (D), ou champ toujours visible sous la caméra comme dans Popote ?
3. Le champ « Code-barres » de la fiche d'un article prend-il le même viseur (G) ?
4. Ordinateur : viseur avec la webcam (I), ou garder seulement « Choisir une photo » et « Taper le code » (J) sur ordinateur ?
5. La phrase de la première fois (E) vous convient-elle, ou faut-il la retirer ?
