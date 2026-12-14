# Listo : rendez-vous sur plusieurs jours (maquettes)

Maquettes du 14 décembre 2026 pour la carte « Rendez-vous sur plusieurs jours » (projet « Dév Listo »), demandée par le propriétaire en cadrant l'import d'un fichier .ics (à construire avant l'import). **Les rendez-vous et les prénoms sont des exemples.** Elles sont faites sur les vrais écrans de l'application (instance jetable), transformés dans la page : la fonction n'existe pas encore.

| Fichier | Rôle |
|---|---|
| `planche-telephone-clair.png`, `planche-telephone-sombre.png` | Les maquettes A à I, un titre au-dessus de chacune |
| `planche-ordinateur-clair.png`, `planche-ordinateur-sombre.png` | J à L, ordinateur 1 440 × 900 |
| `captures/` | Chaque écran seul, téléphone 390 × 844 points à 2x, ordinateur à 1x, clair et sombre |

## Écrans

- **A** à **C** : le formulaire. Le champ « Date » devient deux champs côte à côte, « Du » et « Au (facultatif) » ; « Au » vaut « Même jour » au départ, donc un rendez-vous d'un jour se saisit comme avant (C). Dès que « Au » est un autre jour, une phrase dessous redit les dates en entier (et le nombre de jours en « Toute la journée »). Avec des heures, « Début » est l'heure du premier jour et « Fin » celle du dernier (B).
- **D**, **E** : la fiche : « Du samedi 19 décembre au dimanche 3 janvier » et « Toute la journée · 16 jours » ; avec des heures, « Du vendredi 18 décembre, 18:00 » et « au dimanche 20 décembre, 16:00 ».
- **F**, **G** : la vue « Liste » de l'Agenda : un rendez-vous commencé est rangé dans « Aujourd'hui » tant qu'il dure (« Jusqu'au mer. 25 nov. », « Jour 3 sur 5 ») ; un rendez-vous à venir est rangé à son premier jour, avec ses deux dates (« sam. 19 déc. → dim. 3 janv. »).
- **H** : la vue « Calendrier » : un repère de rendez-vous sur chaque jour couvert ; l'agenda du jour choisi le montre avec « Jour 3 sur 5 ».
- **I** : variante du formulaire : « Début » et « Fin », chacun avec sa date et son heure (comme les calendriers des téléphones).
- **J** à **L** : ordinateur, mêmes règles.

## Fonctionnement proposé

- Une date de fin facultative (`end_date`) ; sans elle, rien ne change pour les rendez-vous d'aujourd'hui.
- 366 jours au plus. Avec des heures, la fin doit être après le début.
- Répétition permise (par exemple chaque week-end) quand la durée est plus courte que l'écart entre deux fois.
- Rappels comptés depuis le début.
- Export .ics et .zip, assistants IA (outils de l'Agenda) : la date de fin en plus.
