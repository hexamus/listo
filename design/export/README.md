# Listo : exporter mes données (maquettes)

Maquettes du 13 décembre 2026 pour la carte « Exporter mes données » (projet « Dév Listo »), d'après les décisions du propriétaire du 11 décembre 2026. **Les prénoms, les nombres et les listes sont des exemples.** Elles sont faites sur les vrais écrans de l'application (instance jetable), transformés dans la page : l'export n'existe pas encore.

| Fichier | Rôle |
|---|---|
| `planche-telephone-clair.png`, `planche-telephone-sombre.png` | Les maquettes A à H côte à côte, un titre au-dessus de chacune |
| `planche-ordinateur-clair.png`, `planche-ordinateur-sombre.png` | I et J, ordinateur 1 440 × 900 |
| `captures/` | Chaque écran seul, téléphone 390 × 844 points à 2x, ordinateur à 1x, clair et sombre |

## Décisions reprises (11 décembre 2026)

- Contenu : tout ce que je vois (listes, notes, projets, rendez-vous), y compris ce qu'on partage avec moi.
- Un fichier .zip avec une version lisible (un fichier par liste, note et projet) et une version complète (JSON) pour une autre application ou un futur import.
- Photos des articles et des cartes au choix, à chaque export (« Avec les photos »).
- Mot de passe et code (ou confirmation chez le fournisseur SSO) avant le téléchargement.
- Export seulement ; l'import a sa propre carte.

## Écrans

- **A** : Mon compte, nouvelle section « Mes données » après « Assistants IA », ligne « Exporter mes données ».
- **B** : la page « Exporter mes données » (`#/reglages/compte/export`, flèche vers Mon compte) : ce qui sera dans le fichier, avec les nombres ; ce qui n'y sera pas ; « Avec les photos » (désactivé au départ, nombre et taille) ; bouton « Exporter ».
- **C** : la feuille « Confirmez que c'est vous » (celle de l'Administration, textes adaptés) : mot de passe, et code si la double authentification est activée.
- **D** : préparation du fichier (bouton occupé).
- **E** : fichier téléchargé : nom, taille, et l'avertissement « il contient toutes vos données et n'est pas protégé par un mot de passe ».
- **F** : compte qui se connecte par SSO : confirmation chez le fournisseur, retour sur cette page.
- **G** : hors ligne : indisponible, bouton grisé.
- **H** : un invité « projets seulement » : seulement ce qu'il utilise (mêmes contrôles que la synchronisation).
- **I**, **J** : ordinateur : Mon compte (section dans la colonne de gauche) et la page sur deux colonnes.

Nouvelle icône proposée pour le sprite : `i-download` (flèche vers un trait, même trait que les autres).

## Contenu du fichier (proposition)

Nom : `listo-export-AAAA-MM-JJ.zip`, textes dans la langue du compte.

```
listo-export-2026-12-13.zip
├── LISEZMOI.txt              ce que contient le fichier, date, version de Listo
├── listes/
│   ├── Courses de la semaine.md
│   └── Maison.md
├── notes/
│   └── Recette crêpes.md
├── projets/
│   └── Rénovation.md         colonnes, cartes, détails, commentaires
├── agenda.md                 les rendez-vous, du plus proche au plus lointain
├── photos/                   seulement « Avec les photos »
│   ├── listes/Courses de la semaine/Café en grains.jpg
│   └── projets/Rénovation/Peinture/1.jpg
└── listo.json                la version complète
```

Exemple de liste lisible :

```
# Maison
Tâches · partagée avec Léa (Peut modifier)

- [ ] Arroser les plantes · tous les 3 jours · prochaine fois lundi 23 novembre
- [x] Changer l'ampoule du couloir
- [ ] Dentiste · jeudi 26 novembre à 14:30 · Léa
```

## Règles proposées (à confirmer)

- Archives comprises, corbeille non.
- Listes d'envies : aucune réservation, participation ni marque « Acheté », pour personne (le test « identique avec ou sans réservation » couvre aussi l'export).
- Les autres personnes seulement par leur prénom, jamais leur identifiant de connexion ni un numéro de compte.
- Commentaires des cartes compris, historique non.
- Fonctions désactivées ou non autorisées : rien de ces fonctions (`listsRefusal`, `featuresFor`, `agendaRefusal`).
- L'Admin n'exporte que ce qu'il voit lui-même : la copie de tout le serveur reste la sauvegarde.
- Journal de sécurité : `data_exported` (avec ou sans photos), sans contenu.
- Pas d'outil pour les assistants IA ; jamais par le lien public.
- Fichier .zip écrit par Listo lui-même avec la compression déjà dans Node (aucune nouvelle dépendance), construit au fil de l'eau (pas de fichier temporaire sur le serveur).
