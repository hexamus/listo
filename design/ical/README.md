# Listo : agenda au format iCal (maquettes)

Maquettes du 13 décembre 2026 pour la carte « Agenda au format iCal (depuis Listo, connecté) » (projet « Dév Listo »), d'après les décisions du propriétaire du 11 décembre 2026. **Les rendez-vous et les prénoms sont des exemples.** Elles sont faites sur les vrais écrans de l'application (instance jetable), transformés dans la page : la fonction n'existe pas encore.

| Fichier | Rôle |
|---|---|
| `planche-telephone-clair.png`, `planche-telephone-sombre.png` | Les maquettes A à F, un titre au-dessus de chacune |
| `planche-ordinateur-clair.png`, `planche-ordinateur-sombre.png` | G et H, ordinateur 1 440 × 900 |
| `captures/` | Chaque écran seul, téléphone 390 × 844 points à 2x, ordinateur à 1x, clair et sombre |

## Décisions reprises (11 décembre 2026)

- Pas de lien d'abonnement : une fonction dans Listo, visible seulement une fois connecté, qui produit un fichier `.ics`.
- Deux boutons : « Ajouter à mon calendrier » sur un rendez-vous, et « Exporter l'agenda » (tous les rendez-vous à venir).
- Rendez-vous seulement (pas les tâches ni les cartes datées).
- Les rappels de Listo deviennent des alarmes du calendrier (risque de doublon accepté, expliqué à l'écran et dans l'aide).
- Import d'un fichier `.ics` : carte à part.

## Écrans

- **A** : la fiche d'un rendez-vous : bouton « Ajouter à mon calendrier » sous les détails, pour tout le monde (propriétaire, « Peut modifier », « Lecture seule »), avec une phrase : « Avec ses rappels. Une copie : un changement fait ensuite dans Listo n'y arrivera pas. » Pas de confirmation : le fichier se télécharge aussitôt.
- **B** : un rendez-vous qui se répète : toute la série (règle de répétition, fois supprimées ou changées).
- **C** : l'Agenda (vue « Liste ») : ligne « Exporter l'agenda » tout en bas, sous les rendez-vous et les tâches (la barre du haut du téléphone est déjà pleine).
- **D** : la feuille « Exporter l'agenda » : le nombre de rendez-vous à venir, ce que deviennent les rappels, la copie figée et le risque de double rappel, bouton « Télécharger le fichier ».
- **E** : variante de C : la même ligne dans Mon compte › Mes données, sous « Exporter mes données ».
- **F** : hors ligne : bouton grisé (le fichier est fait par le serveur, à partir de ce que vous voyez).
- **G**, **H** : ordinateur : bouton « Exporter l'agenda » à droite de « Liste | Calendrier » et « Toutes | Les miennes » ; la fiche dans sa fenêtre.

## Fonctionnement proposé

- Le fichier est fait par le serveur, à partir des seuls rendez-vous que la personne voit (mêmes contrôles que l'Agenda : `agendaRefusal`, `appointmentAccess`), avec le même générateur que l'export (`appointmentsIcs`, `server/export.js`), complété des alarmes.
- Le téléphone ouvre l'adresse du fichier ; le navigateur propose de l'ajouter au calendrier (iPhone) ou de l'ouvrir avec l'application d'agenda (Android). À vérifier sur un vrai iPhone et un vrai Android, depuis l'application installée.
- Champs : titre, date, heures ou « Toute la journée », lieu, note, répétition et exceptions ; jamais les personnes du partage ni rien de propre à une autre personne (sourdines).
- Identifiant stable par rendez-vous : un deuxième import remplace l'ancien quand le calendrier le permet, sinon il le double.
- « À venir » : les rendez-vous qui ont encore une fois à venir (une série entière, même commencée avant).
- Agenda non utilisé : ni bouton ni ligne, et le serveur refuse.
