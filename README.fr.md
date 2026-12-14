Version anglaise : [README.md](README.md)

# Listo

**Listo est une application de listes partagées (courses, tâches, idées de cadeaux), pensée pour le téléphone, que l'on installe sur son propre serveur.** Gratuite, sans publicité, en français et en anglais, pour une famille ou un petit groupe de proches.

## L'essentiel

- **Listes partagées en direct** : courses (par rayon ou par magasin, scan du code-barres en direct avec la caméra), tâches (échéance, rappels, répétition, attribution) et envies (réservations que la personne gâtée ne voit jamais). Un article coché sur un téléphone l'est sur les autres en quelques secondes. Une liste dont on n'a plus besoin peut être archivée (en lecture seule, rangée à part) plutôt que supprimée.
- **Agenda** : vos rendez-vous (aussi sur plusieurs jours) et tout ce qui est daté, en liste ou en calendrier.
- **Notes** : des textes qui s'enregistrent tout seuls, avec une mise en forme simple et des étiquettes.
- **Projets** : des tableaux de cartes en colonnes, pour mener un chantier ou préparer une fête à plusieurs.
- **Accueil** : des tuiles qui montrent l'essentiel d'un coup d'œil, au choix de chacun, avec un Accueil pour le téléphone et un autre pour l'ordinateur ; une tuile peut montrer une liste (à cocher sans l'ouvrir) ou une note.
- **Partage** avec les personnes de Listo (« Peut modifier » ou « Lecture seule ») ou par un lien temporaire ; comptes Admin, Utilisateur et Invité.
- **Notifications** dans l'application et, si vous le voulez, sur le téléphone ou l'ordinateur.
- **Téléphone et ordinateur** : sur ordinateur, une mise en page à deux zones et des raccourcis clavier ; s'utilise aussi sans réseau, tout part au retour du réseau.
- **Assistants IA** (par exemple Claude) : ils lisent et, si vous le permettez, écrivent dans vos listes, notes, projets et agenda, et peuvent ajouter des photos (un assistant qui sait envoyer un fichier les envoie telles quelles).

Notes, Agenda, Projets et dictée vocale s'activent ou se désactivent pour soi dans Réglages › Fonctions. Chacun peut télécharger tout ce qu'il voit dans un fichier .zip (listes et notes lisibles, projets, agenda en .ics, photos au choix) : Mon compte › Exporter mes données. Les rendez-vous vont aussi dans le calendrier du téléphone : « Ajouter à mon calendrier », ou « Exporter l'agenda » en bas de l'Agenda ; et dans l'autre sens, « Importer un fichier .ics » fait entrer les rendez-vous d'un autre calendrier, sans doublons. Après chaque mise à jour, « Quoi de neuf » (Réglages › À propos) dit ce qu'elle a apporté. Tout le détail est dans **un seul guide**, le même dans l'application (Réglages › Aide), en ligne sur **<https://magicgg91.github.io/listo/fr/>** et dans le dépôt : [docs/guide.md](docs/guide.md).

## En images
| ![« Accueil » : bonjour et date, pastille d'état, cloche avec 4 non lues, tuiles « Agenda » (en retard, aujourd'hui, plus tard), « Listes » par type, « Notes » (dernières notes), « À offrir » (les cadeaux que j'ai réservés, un auquel je participe) et « Compte », un « + » pour créer à côté des titres](docs/images/accueil.png) | ![« Listes » : filtre des types, la carte automatique « À offrir » en tête (3 cadeaux sur 4 encore à acheter), puis les listes avec leur icône, le compteur des restants et les personnes, barre de menu à cinq boutons](docs/images/listes.png) | ![Liste de courses classée par rayon, avec quantités ; un article que Léa vient d'ajouter est mis en avant](docs/images/liste-courses.png) | ![Articles cochés, barrés, regroupés en bas dans « Dans le panier »](docs/images/liste-courses-cochee.png) | ![Mode scan : le produit trouvé à partir de son code-barres, avec sa marque et son format](docs/images/mode-scan.png) |
| :---: | :---: | :---: | :---: | :---: |
| Accueil | Listes | Courses par rayon | « Dans le panier » | Mode scan |
| ![Liste de tâches : priorité, échéance et heure, tâches en retard, une tâche qui se répète attribuée à « Moi », une tâche terminée](docs/images/liste-taches.png) | ![« Agenda », vue « Liste » : les tâches à faire de toutes les listes, en retard, aujourd'hui, demain, cette semaine](docs/images/echeances.png) | ![Liste d'envies vue par la personne qui offre : prix, priorité, réservations (une à moi, une partagée avec d'autres), cotisation ouverte à d'autres](docs/images/liste-envies.png) | ![Page « À offrir » : mes cadeaux rangés par personne (Léa, Mamie, Zoé), avec le prix et la liste ; celui déjà acheté est coché et barré](docs/images/a-offrir.png) | ![« Notes » : une note épinglée, puis les autres, avec les personnes qui les partagent et le point des nouveautés](docs/images/notes.png) |
| Tâches | « Agenda » | Envies, réservations | « À offrir » | Notes |
| ![Une note partagée par Léa, ouverte : « Enregistré » en haut, les personnes, texte avec un lien cliquable, « Modifiée par Léa · il y a 5 min »](docs/images/note-partagee.png) | ![Page « Notifications » : 4 non lues aujourd'hui (une note modifiée, des articles ajoutés, un rappel, le résumé du matin), puis hier](docs/images/notifications.png) | ![Page publique d'une liste, en lecture seule, ouverte sans compte](docs/images/page-publique.png) | ![Écran « Assistants IA » : adresse à saisir et connexion autorisée](docs/images/assistants-ia.png) | ![Écran Réglages : compte, Accueil, fonctions, notifications, corbeille, administration, aide](docs/images/reglages.png) |
| Note partagée | Notifications | Lien public | « Assistants IA » | Réglages |

*Instance de démonstration, compte en français. Les prénoms, listes, notes et projets sont inventés, ici comme dans l'aide, le guide et les maquettes.*

## Installation en trois commandes

Il faut un serveur Linux avec Docker, un nom de domaine, et un proxy inverse HTTPS, peu importe lequel (Nginx Proxy Manager, Caddy, Traefik, nginx, Apache…).

```sh
mkdir -p /opt/listo && cd /opt/listo     # puis y copier docker-compose.yml et le régler
docker compose up -d                     # télécharge et démarre Listo
# puis ouvrez aussitôt l'adresse de Listo et créez le compte Admin (sans code)
```

Le pas à pas complet (réglages, ce que doit faire le proxy avec un exemple pour Nginx Proxy Manager, clé secrète, vérifications) est dans le guide, [chapitre Installation](docs/guide.md#installation). Sauvegardes : [guide](docs/guide.md#sauvegardes) (gardez tout le dossier `secrets/` avec la base, et une copie hors de la machine). Restauration, mises à jour et dépannage du serveur : le guide d'exploitation, [docs/exploitation.md](docs/exploitation.md). Les journaux du conteneur sont plafonnés par `docker-compose.yml` à 3 fichiers de 10 Mo.

## Limites

**Aucune donnée envoyée ailleurs que sur votre serveur**, sauf quatre exceptions désactivables : la vérification d'une nouvelle version (GitHub), le nom d'un produit scanné (Open Food Facts), les **notifications push** (désactivées par défaut, `LISTO_PUSH=on`) et la **dictée vocale** (choisie par chacun ; la voix va au service de reconnaissance du navigateur). Un assistant IA que vous connectez (`LISTO_MCP=on`) reçoit ce que vous lui avez autorisé. Détail : [guide](docs/guide.md#limites). En français et en anglais, pas de paiement ; notifications sur iPhone et iPad : iOS 16.4 ou plus, Listo installé sur l'écran d'accueil ([chapitre Notifications](docs/guide.md#notifications)).

## Liens utiles

- [Le guide en ligne](https://magicgg91.github.io/listo/fr/), ou [docs/guide.md](docs/guide.md) dans le dépôt : pour tout le monde.
- [docs/cahier-des-charges.md](docs/cahier-des-charges.md) : fonctions, droits, modèle de données, sécurité, décisions ; [docs/developpement.md](docs/developpement.md) : organisation du code, tests, vérifications sur les téléphones ; [docs/mcp-cadrage.md](docs/mcp-cadrage.md) : la conception de l'accès des assistants IA (MCP) ; [design/README.md](design/README.md) : le kit de design.

## Sécurité

Double authentification (obligatoire pour les Admin), connexion possible par votre propre fournisseur d'identité (Authelia, Authentik, Pocket ID…), sauvegarde chaque nuit. Le port de Listo n'est publié que sur le réseau local ; seul le proxy HTTPS doit pouvoir le joindre. Mots de passe solidement hachés (les trop courants sont refusés), cookies protégés, sessions de 90 jours au plus, blocage après 5 essais, mot de passe redemandé avant les gestes sensibles de l'Admin, politique de sécurité du contenu stricte. Signaler une faille, en privé : [SECURITY.md](SECURITY.md).

## Licence et crédits

Licence **Apache-2.0**, © magicgg91 : [LICENSE](LICENSE). En cas de réutilisation, conserver [NOTICE](NOTICE) et la mention de l'auteur. Contribuer : [CONTRIBUTING.md](CONTRIBUTING.md). Lecteur de codes-barres : [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT et Apache-2.0). Liste des mots de passe trop courants : [SecLists](https://github.com/danielmiessler/SecLists) (MIT) et [Richelieu](https://github.com/tarraschk/richelieu) (CC BY 4.0). Noms des produits : [Open Food Facts](https://world.openfoodfacts.org) (ODbL). Développé avec l'aide de Claude (Anthropic).
