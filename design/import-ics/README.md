# Listo : importer un fichier .ics dans l'Agenda (maquettes)

Maquettes du 14 décembre 2026 pour la carte « Importer un fichier .ics dans l'Agenda » (projet « Dév Listo »). **Les rendez-vous et les prénoms sont des exemples.** Elles sont faites sur les vrais écrans de l'application (instance jetable), transformés dans la page : la fonction n'existe pas encore.

| Fichier | Rôle |
|---|---|
| `planche-telephone-clair.png`, `planche-telephone-sombre.png` | Les maquettes A à F, un titre au-dessus de chacune |
| `planche-ordinateur-clair.png`, `planche-ordinateur-sombre.png` | G et H, ordinateur 1 440 × 900 |
| `captures/` | Chaque écran seul, téléphone 390 × 844 points à 2x, ordinateur à 1x, clair et sombre |

## Décisions reprises (14 décembre 2026)

- Import séparé de l'export (décision du 11 décembre 2026).
- Un rendez-vous déjà présent n'est pas recopié.
- Une répétition que Listo ne sait pas faire : un seul rendez-vous, avec un avertissement.

## Écrans

- **A** : l'Agenda (vue « Liste ») : ligne « Importer un fichier .ics » au-dessus d'« Exporter l'agenda », toujours là (même sans rendez-vous). Le sélecteur de fichiers du téléphone s'ouvre aussitôt.
- **B**, **C** : la feuille « Importer un calendrier », une fois le fichier lu par le serveur, sans rien écrire : combien seront ajoutés, combien sont déjà là, les rendez-vous passés (pas importés au départ, interrupteur pour les prendre aussi), ce qui sera adapté (répétition inconnue, plusieurs jours, rappels), un aperçu des quatre premiers, puis « Importer 12 rendez-vous ».
- **D** : fini : message « 12 rendez-vous importés » avec « Annuler » (les met à la corbeille).
- **E** : fichier illisible (pas un calendrier, vide, trop gros) : message et « Choisir un autre fichier ».
- **F** : hors ligne : ligne grisée, « Indisponible hors ligne ».
- **G**, **H** : ordinateur : bouton « Importer » à côté des choix de vue ; la feuille dans une fenêtre au centre.

## Fonctionnement proposé

- Le fichier est lu par le serveur (aucune dépendance), deux temps : lecture sans rien écrire (B), puis import (C). Fichier de 1 Mo au plus, 500 rendez-vous au plus, quelques imports par heure.
- Rendez-vous au compte de la personne, partagés avec personne, par les mêmes opérations que l'application (`applyOps`), avec les mêmes contrôles (`agendaRefusal`, plafond de 1 000 rendez-vous).
- Champs : titre, date, heures ou « Toute la journée », lieu, note, répétition (jour, semaine, mois, an, « tous les N », fin à une date ou après N fois), fois supprimées ; rappels du fichier repris quand ils correspondent à un choix de Listo.
- Heures converties dans le fuseau du téléphone.
- « Déjà dans votre agenda » : même titre, même date, même heure de début.
- Jamais les personnes invitées du fichier, ni aucune adresse appelée.
