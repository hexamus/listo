// Le guide de Listo : UNE seule documentation, numérotée, affichée par la page
// « Aide » de l'application (screens/help.js) et recopiée dans le dépôt sous
// la forme de docs/guide.md, docs/guide.en.md et site/ par le script
// scripts/guide.js (à relancer à la main après chaque changement : node
// scripts/guide.js ; un test échoue si une copie n'est pas à jour). Tout le
// texte d'aide en français est ici, et seulement ici (l'anglais : voir
// « Langues » plus bas). Une évolution qui change un droit, un libellé ou un
// écran met ce fichier à jour (et l'anglais), puis relance le script.
//
// Organisation :
// - GUIDE : les chapitres, dans l'ordre. Chaque chapitre a un identifiant
//   (id, sert d'ancre : ne jamais le changer), un titre, des blocs
//   facultatifs (avant ses sections) et des sections. server: true ajoute
//   sous le titre la mention « Pour la personne qui gère le serveur ».
// - Les numéros (1, 1.1…) ne sont JAMAIS écrits à la main : outline() les
//   calcule à partir de l'ordre, pour l'application comme pour docs/guide.md.
// - Un bloc est :
//   - un texte (paragraphe) ;
//   - { ul: [textes] } (liste à puces) ou { ol: [textes] } (étapes numérotées) ;
//   - { code: 'texte' } (commande à copier, telle quelle) ;
//   - { table: { head: [titres], rows: [[cellules]] } } ;
//   - { note: 'texte' } (encadré d'avertissement) ;
//   - { sub: 'titre' } (petit intertitre, sans numéro) ;
//   - { who: true } (le tableau « Qui peut quoi », PERMISSIONS ci-dessous).
// - Dans un texte (parseInline) : `commande` (code), [[id]] (renvoi vers une
//   section : remplacé par son numéro et son titre), [texte](https://…)
//   (lien vers un autre site).
//
// Conventions d'écriture :
// - français simple, vouvoiement, phrases courtes ;
// - « … » : UNIQUEMENT pour un libellé qui existe tel quel à l'écran (le test
//   test/help-labels.test.js le vérifie) ; “ … ” pour un exemple (phrase à
//   dire à Claude, nom inventé, texte d'un autre logiciel) ;
// - aucun secret, aucun code de démarrage, aucune adresse réelle : seulement
//   des exemples inventés (listo.exemple.fr, 192.168.1.20…).
//
// Langues : ce fichier est le guide en français (la référence). Le guide en
// anglais est dans public/js/help-content-en.js (chapitres traduits dans
// public/js/help-en/, mêmes identifiants et même structure). helpFor(langue)
// donne celui d'une langue ; l'écran « Aide » prend celui de la langue de la
// personne, docs/guide.md et site/fr/ le français, docs/guide.en.md et
// site/ l'anglais. Une évolution du guide se fait dans les deux langues.
//
// Ce module ne touche pas à l'écran : il est testé automatiquement
// (test/help.test.js, test/help-en.test.js, test/help-labels.test.js,
// test/guide.test.js).

import { matches, isSearching } from './search.js';
import * as ENGLISH from './help-content-en.js';

// --- Tableau « Qui peut quoi » ---

// Colonnes : les rôles sur une liste (l'Admin : sur les listes des autres)
export const ROLES = [
  { key: 'owner', label: 'Propriétaire' },
  { key: 'contributor', label: 'Contributeur' },
  { key: 'reader', label: 'Lecture seule' },
  { key: 'visitor', label: 'Visiteur' },
  { key: 'admin', label: 'Admin' },
];

// Lignes : une action, et les rôles qui peuvent la faire
export const PERMISSIONS = [
  { action: 'Voir la liste et ses articles', roles: ['owner', 'contributor', 'reader', 'visitor'] },
  { action: 'Cocher, ajouter, modifier ou supprimer des articles, ajouter une photo', roles: ['owner', 'contributor'] },
  { action: 'Créer un magasin ou un rayon manquant', roles: ['owner', 'contributor', 'admin'] },
  { action: 'Dupliquer la liste', roles: ['owner', 'contributor'] },
  { action: 'Réserver un souhait ou participer à un cadeau (liste d\'envies), sauf la personne à qui la liste est destinée', roles: ['owner', 'contributor', 'reader', 'visitor'] },
  { action: 'Modifier la liste (titre, type, magasin, icône, options)', roles: ['owner'] },
  { action: 'Partager la liste et choisir le droit de chaque personne', roles: ['owner'] },
  { action: 'Créer un lien public', roles: ['owner'] },
  { action: 'Archiver la liste ou la désarchiver (lecture seule pour tous)', roles: ['owner'] },
  { action: 'Supprimer la liste, la restaurer ou l\'effacer pour de bon depuis la corbeille (30 jours)', roles: ['owner'] },
  { action: 'Quitter la liste', roles: ['contributor', 'reader'] },
  { action: 'Gérer les comptes, les magasins, les rayons et les articles', roles: ['admin'] },
];

export const PERMISSIONS_NOTE = 'Contributeur : un compte avec le droit « Peut modifier » sur la liste. Lecture seule : un compte avec le droit « Lecture seule ». Visiteur : une personne sans compte qui ouvre le lien public (elle ne fait que lire, sauf réserver ou participer sur une liste d\'envies). Admin : ce que l\'Admin peut faire sur les listes des autres ; pour ses propres listes, il est propriétaire comme tout le monde. Dans une liste d\'envies, la personne à qui la liste est destinée ne voit jamais les réservations, même si elle en est la propriétaire.';

// Mention placée sous le titre des chapitres et sections server: true
export const SERVER_NOTE = 'Pour la personne qui gère le serveur';

// Textes des copies du guide hors de l'application (docs/guide.md et la page
// publique en français, fabriqués par scripts/guide.js) ; les mêmes noms en
// anglais dans help-content-en.js. {site} : adresse de la page publique ;
// {server} : SERVER_NOTE ; [texte](https://…) : un lien.
export const DOC = {
  title: 'Listo : le guide',
  description: 'Le mode d\'emploi complet de Listo, application de listes partagées (courses, tâches, envies) à installer sur son propre serveur.',
  // docs/guide.md : sous le titre
  intro: 'Le mode d\'emploi complet de Listo, le même que la page « Aide » de l\'application (Réglages › « Aide ») et que la page en ligne [{site}]({site}). Les parties marquées « {server} » ne concernent que l\'installation du serveur ; son entretien (restauration, mises à jour, journaux) est décrit dans le guide d\'exploitation, [docs/exploitation.md](exploitation.md). Les prénoms, listes, notes et projets des exemples et des captures sont inventés.',
  // Page publique : sous le titre
  siteIntro: 'Le mode d\'emploi complet de Listo, le même que la page « Aide » de l\'application (Réglages › « Aide »). Les parties marquées « {server} » ne concernent que l\'installation du serveur. Les prénoms, listes, notes et projets des exemples et des captures sont inventés.',
  footer: 'Listo est un logiciel libre (licence Apache-2.0). Code source : [github.com/magicgg91/listo](https://github.com/magicgg91/listo).',
  // Tableau « Qui peut quoi » en Markdown : en-tête de la première colonne, puis oui / non
  action: 'Action',
  yes: 'Oui',
  no: 'Non',
  // Encadré d'avertissement en Markdown
  warning: 'Attention',
};

// --- Le guide ---

export const GUIDE = [
  // ============ 1. Présentation ============
  {
    id: 'presentation',
    title: 'Présentation',
    sections: [
      {
        id: 'listo',
        title: 'Ce qu\'est Listo',
        blocks: [
          'Listo est une application de listes partagées : courses, tâches et idées de cadeaux. Elle est pensée pour une famille ou un petit groupe de proches, et s\'utilise surtout depuis un téléphone.',
          'Quand quelqu\'un coche un article, les autres le voient coché en quelques secondes. Listo est gratuit, sans publicité et sans suivi.',
          'Listo garde aussi des notes ([[notes]]) et, pour qui les active, des projets : des tableaux de cartes rangées en colonnes ([[projets]]).',
          'Les comptes sont créés par l\'Admin, la personne qui gère Listo : il n\'y a pas d\'inscription publique.',
        ],
      },
      {
        id: 'limites',
        title: 'Ce que Listo ne fait pas',
        blocks: [
          { ul: [
            'Pas de version en ligne : Listo s\'installe sur votre propre serveur (un ordinateur toujours allumé, à la maison par exemple). Voir [[installation]].',
            'En français ou en anglais, au choix de chacun dans « Mon compte » ([[langue]]) ; cette aide aussi.',
            'La page Notifications (la cloche de l\'Accueil) garde ce que Listo vous signale. Les notifications sur le téléphone ou l\'ordinateur sont facultatives : désactivées par défaut sur le serveur, puis activées par chacun sur ses appareils ([[notifications]]).',
            'Pas de paiement : pour un cadeau commun, Listo dit qui participe, jamais combien.',
            'Aucune donnée envoyée ailleurs que sur votre serveur, sauf cinq exceptions que l\'on peut désactiver : la vérification d\'une nouvelle version (GitHub, [[version]]), le nom d\'un produit scanné (Open Food Facts, [guide d\'exploitation, dans le dépôt](https://github.com/magicgg91/listo/blob/main/docs/exploitation.md#scan-serveur)), les notifications, désactivées par défaut (le service de notification de l\'appareil voit l\'heure, la taille et l\'appareil, jamais le texte : [[notif-confidentialite]]), le prix d\'une envie lu sur la page de son lien, désactivé par défaut (le serveur appelle alors l\'adresse du lien, jamais depuis votre téléphone : [[envies]]), et la dictée vocale, désactivée au départ (votre voix va au service de reconnaissance d\'Apple, de Google ou de Microsoft, jamais à Listo : [[dictee]]). Si vous connectez un assistant IA (Claude, par exemple), le contenu des listes et des notes autorisées lui est envoyé quand vous l\'interrogez ([[claude]]).',
          ] },
        ],
      },
      {
        id: 'types',
        title: 'Trois types de liste',
        blocks: [
          { ul: [
            '« Courses » : les articles sont classés par rayon (“Fruits et légumes”, “Crèmerie”…), ou par magasin pour une tournée de plusieurs boutiques (magasin « Multi »). Listo retient le rayon habituel de chaque article.',
            '« Tâches » : des choses à faire, avec si besoin une priorité et une échéance.',
            '« Envies » : des idées de cadeaux pour une personne. Ses proches réservent un souhait pour ne pas offrir deux fois la même chose, sans qu\'elle le sache.',
          ] },
          'Le type se choisit à la création de la liste. Une liste de courses peut devenir une liste de tâches, et inversement, sans rien perdre. Devenir une liste d\'envies est définitif.',
        ],
      },
      {
        id: 'vocabulaire',
        title: 'Le vocabulaire',
        blocks: [
          { ul: [
            'Article : une ligne d\'une liste de courses. Élément : une ligne d\'une liste de tâches. Souhait : une ligne d\'une liste d\'envies. Le fonctionnement est le même.',
            'Propriétaire : la personne qui a créé la liste.',
            'Contributeur : une personne qui a le droit « Peut modifier » sur la liste.',
            'Lecture seule : une personne qui peut seulement lire la liste.',
            'Visiteur : une personne sans compte qui ouvre le lien public d\'une liste.',
            'Bénéficiaire : la personne à qui une liste d\'envies est destinée.',
            'Note : un texte libre, à part des listes, à vous seul au départ ; elle se partage comme une liste ([[notes]]).',
            'Projet : un tableau de cartes rangées en colonnes, partagé avec des personnes de Listo ; dans un projet, « Contributeur » est un rôle à part ([[projets-roles]]).',
            'Admin : le compte qui gère les comptes, les magasins et les rayons.',
            'Utilisateur : un compte de la famille, qui se sert de Listo normalement. Invité : un compte discret, pour une personne qui vous aide (sur un projet, par exemple) ; seul l\'Admin le voit ([[roles-comptes]]).',
          ] },
        ],
      },
    ],
  },

  // ============ 2. Les possibilités ============
  {
    id: 'possibilites',
    title: 'Les possibilités',
    blocks: ['Ce que Listo offre aujourd\'hui, par thème. Chaque point renvoie à la section qui l\'explique.'],
    sections: [
      {
        id: 'p-partage',
        title: 'Listes partagées en direct',
        blocks: [{ ul: [
          'Une liste se partage avec d\'autres comptes, chacun avec son droit : « Peut modifier » ou « Lecture seule » ([[partager]]).',
          'Les changements arrivent sur les autres téléphones en quelques secondes. Les articles cochés se rangent en bas, barrés.',
          'Nouveautés : Listo signale ce que les autres ont ajouté ou modifié depuis votre dernière visite ([[nouveautes]]).',
          'Notifications : modifications (des autres), réservations, partage, résumé des échéances et rappels, dans la page Notifications (la cloche de l\'Accueil) et, si vous le voulez, sur le téléphone ou l\'ordinateur ([[notifications]]).',
          'Une icône au choix pour chaque liste, et un compteur des restants sur chaque carte, chaque groupe et en haut de chaque liste ([[tri]]).',
          'Trois rôles de compte : Admin, Utilisateur et Invité. Un invité est discret (seul l\'Admin le voit) ; l\'Admin choisit, compte par compte, les fonctions que chacun peut utiliser ([[roles-comptes]]).',
        ] }],
      },
      {
        id: 'p-courses',
        title: 'Courses : rayons et magasins',
        blocks: [{ ul: [
          'Articles classés par rayon ; Listo retient le rayon habituel de chaque article, propose les noms déjà saisis et les articles « Souvent ajoutés » ([[ajouter]]).',
          'Magasin « Multi » : une tournée de plusieurs boutiques, où chaque article a son magasin au lieu d\'un rayon ([[creer]]).',
          'Un rayon sert dans tous les magasins (« Tous les magasins »), ou dans un seul : chaque liste propose les rayons de son magasin et ceux de tous les magasins.',
          'Chacun peut créer un magasin ou un rayon qui manque ; l\'Admin les gère ([[role-admin]]).',
        ] }],
      },
      {
        id: 'p-taches',
        title: 'Tâches : priorité, échéance, heure, rappels, répétition, attribution',
        blocks: [{ ul: [
          'Priorité (basse, normale, élevée) et échéance, activées liste par liste ([[modifier]]).',
          'Une heure, et jusqu\'à deux rappels choisis tâche par tâche, dans une seule liste de choix ou « Personnalisé… » ([[heure]]).',
          'Tâches qui se répètent : tous les N jours, semaines (certains jours de la semaine), mois ou ans ([[repeter]]).',
          'Attribuer une tâche à une personne de la liste, et voir « Les miennes » ([[attribuer]]).',
          'Ranger des sous-tâches sous une tâche principale ([[sous-taches]]).',
          'Tri par priorité ou par échéance ([[tri]]).',
        ] }],
      },
      {
        id: 'p-envies',
        title: 'Envies : réservation et cotisation',
        blocks: [{ ul: [
          'Pour soi, pour un autre compte ou pour une personne sans compte ; lien, prix indicatif, priorité et photo ([[envies]]).',
          'Les proches réservent un souhait, éventuellement à plusieurs (cotisation) ([[reserver]]).',
          'La personne à qui la liste est destinée ne voit jamais les réservations ([[role-beneficiaire]]).',
          'Par le lien public, un visiteur sans compte peut aussi réserver ou participer ([[role-visiteur]]).',
        ] }],
      },
      {
        id: 'p-saisie',
        title: 'Saisie rapide',
        blocks: [{ ul: [
          'Plusieurs articles d\'un coup, séparés par des virgules, des points-virgules ou des retours à la ligne ([[plusieurs]]).',
          'Quantité lue dans le nom : “6 oeufs” ou “oeufs x6” ([[quantite]]).',
          'Mode scan : le code-barres d\'un produit, photographié, donne son nom ([[scan]]).',
          'Photo d\'un article ([[photo]]).',
          'Dictée vocale, si vous l\'activez : dicter dans la barre d\'ajout d\'une liste, ou une note rapide ([[dictee]]).',
        ] }],
      },
      {
        id: 'p-notes',
        title: 'Notes',
        blocks: [{ ul: [
          'Des notes en texte libre, qui s\'enregistrent toutes seules, avec des liens cliquables, une épingle et leur corbeille ([[notes]]).',
          'Une mise en forme simple dans les notes : titres, gras, italique, souligné, surligné, listes, cases à cocher et liens, avec une barre de boutons au-dessus du clavier ([[notes]]).',
          'Une note se partage comme une liste (« Peut modifier » ou « Lecture seule »), ou par un lien public en lecture seule ([[notes-partage]]).',
          'Une note rapide depuis l\'Accueil, même hors ligne ([[notes]]).',
          'Un assistant IA peut lire vos notes et, si vous le permettez, en créer ou les compléter ([[claude-notes]]).',
        ] }],
      },
      {
        id: 'p-projets',
        title: 'Projets',
        blocks: [{ ul: [
          'Des tableaux de cartes rangées en colonnes de couleur (idées, en cours, fait…), désactivés au départ : chacun les active pour lui dans Réglages, « Fonctions » ([[projets-activer]]).',
          'Chaque carte a ses personnes, ses étiquettes, son échéance avec une case « Fait », sa priorité, une description mise en forme, des photos, des liens, des commentaires et un historique ([[projets-carte]], [[projets-commentaires]]).',
          'Un projet se partage avec des personnes de Listo, selon quatre rôles : propriétaire, « Peut modifier », « Contributeur » et « Lecture seule » ([[projets-roles]]).',
          'Deux options par projet, « Priorité » et « Échéances », activées ou désactivées sans rien effacer ; chacun peut montrer les cartes datées d\'un projet dans l\'« Agenda » ([[projets-colonnes]], [[projets-echeances]]).',
          'Nouveautés et notifications : nouvelles cartes, attributions, commentaires, rappels ; « Suivre » une carte ([[projets-notifications]]).',
          'Dupliquer un projet, sa corbeille et les « Cartes supprimées » de chaque projet, 30 jours ([[projets-creer]], [[projets-corbeilles]]).',
          'Une colonne à la fois sur le téléphone ; tout le tableau sur ordinateur, avec le glisser-déposer et le clavier ([[projets-ordinateur]]).',
          'Un assistant IA peut lire vos projets et, si vous le permettez, y créer, déplacer et commenter des cartes, ou y reprendre un tableau d\'un autre outil ([[claude-projets]]).',
        ] }],
      },
      {
        id: 'p-agenda',
        title: 'Agenda',
        blocks: [{ ul: [
          'Un seul écran pour ce qui a une date : vos rendez-vous, les tâches avec une échéance et, si vous le choisissez, les cartes datées d\'un projet ; en vue « Liste » ou en « Calendrier » du mois ([[echeances]]).',
          'Des rendez-vous liés à aucune liste : heures ou toute la journée, lieu, note, répétition (tous les N jours, semaines, mois ou ans), deux rappels au plus ([[rendez-vous]]).',
          'Un rendez-vous se partage avec des personnes de Listo (« Modifier » ou « Lire ») ; nouveautés, notifications et corbeille de 30 jours, comme les listes ([[rendez-vous]]).',
          'Une tuile « Agenda » en tête de l\'Accueil, avec les rendez-vous du jour ; l\'« Agenda » se désactive pour vous seul, sans rien effacer ([[echeances]]).',
          'Un assistant IA peut lire vos rendez-vous et, si vous le permettez, en créer, les modifier ou les supprimer ([[claude-agenda]]).',
        ] }],
      },
      {
        id: 'p-securite',
        title: 'Hors ligne, corbeille, lien public',
        blocks: [{ ul: [
          'Hors ligne : Listo s\'ouvre et s\'utilise sans réseau ; les changements partent au retour du réseau ([[hors-ligne]]).',
          'Archives : une liste dont on n\'a plus besoin se range, en lecture seule, sans la supprimer, et se désarchive à tout moment ([[archives]]).',
          'Corbeille : une liste supprimée se restaure pendant 30 jours ([[corbeille]]) ; une note aussi ([[notes]]). Une seule « Corbeille », dans Réglages, avec deux onglets : « Listes » et « Notes » (et « Projets » quand vous les utilisez : [[projets-corbeilles]] ; « Rendez-vous » pour ceux de l\'Agenda : [[rendez-vous]]).',
          'Lien public : montrer une liste à quelqu\'un sans compte, pour une durée choisie, avec un mot de passe si besoin ([[lien-public]]) ; une note aussi ([[notes-partage]]).',
        ] }],
      },
      {
        id: 'p-confort',
        title: 'Sécurité et confort',
        blocks: [{ ul: [
          'Double authentification, avec des codes de secours ([[double-auth]]).',
          'Sauvegarde automatique chaque nuit ([[sauvegardes]]).',
          'Thème clair, sombre ou automatique ([[theme]]).',
          'Un Accueil à votre goût : tuiles masquées, dans un autre ordre, en moitié ou en pleine largeur, avec ce que vous voulez y voir (vos prochains rendez-vous, des listes choisies…), ou pas d\'Accueil du tout ([[echeances]]).',
          'Un Accueil pour le téléphone et un autre pour l\'ordinateur, sans rien en commun ; des tuiles « Une liste », à cocher depuis l\'Accueil, et « Une note » ; sur ordinateur, un aperçu où l\'on glisse les tuiles, de 1 à 3 colonnes, avec des emplacements vides ([[echeances]]).',
          'Un « + » au bout du titre des tuiles de l\'Accueil pour ajouter tout de suite un rendez-vous, une liste, une note ou une carte ([[echeances]]).',
          'Seulement les fonctions dont vous vous servez : l\'« Agenda », les notes et les projets s\'activent ou se désactivent pour vous seul, sans rien effacer ([[echeances]]).',
          'Installation sur l\'écran d\'accueil du téléphone, comme une application ([[telephone]]).',
          'Un assistant IA, par exemple Claude, peut lire vos listes, vos notes, vos projets et votre agenda et, si vous le permettez, y écrire ([[claude]]).',
        ] }],
      },
    ],
  },

  // ============ 3. Installation ============
  {
    id: 'installation',
    title: 'Installation',
    server: true,
    sections: [
      {
        id: 'prerequis',
        title: 'Ce qu\'il faut',
        blocks: [
          { ul: [
            'Un serveur : un ordinateur toujours allumé, sous Linux, avec Docker et Docker Compose. Repérez son adresse sur le réseau local (par exemple `192.168.1.20`) : c\'est l\'`IP_LOCALE` de la suite.',
            'Un proxy inverse HTTPS (reverse proxy), sur ce serveur ou sur une autre machine : Nginx Proxy Manager, Caddy, Traefik, nginx, Apache ou un autre, peu importe lequel. Il lui faut un sous-domaine qui pointe vers lui (par exemple `listo.exemple.fr`) et un certificat HTTPS valide pour ce nom (Let\'s Encrypt, par exemple). Ce qu\'il doit faire : [[proxy]].',
            'Un gestionnaire de mots de passe, pour y garder la clé de Listo ([[cle]]).',
          ] },
          'Listo s\'utilise en HTTPS : sans HTTPS, il refuse de démarrer en production, car la connexion, le mode hors ligne et l\'installation sur le téléphone en ont besoin.',
        ],
      },
      {
        id: 'dossier',
        title: 'Le dossier et docker-compose.yml',
        blocks: [
          'Un seul fichier suffit, aucun code source :',
          { code: 'mkdir -p /opt/listo && cd /opt/listo\n# copier ici le fichier docker-compose.yml du dépôt, puis l\'ouvrir pour le modifier' },
          'Dans `docker-compose.yml` (commenté ligne par ligne), remplacez deux valeurs :',
          { ol: [
            '`LISTO_PUBLIC_URL=https://listo.exemple.fr` : l\'adresse exacte que vous taperez dans le navigateur, sans `/` à la fin. Une adresse différente fait refuser toutes les connexions (“origine inconnue”).',
            '`IP_LOCALE` : l\'adresse du serveur sur le réseau local (`192.168.1.20:13300:13300`). Jamais `0.0.0.0` : le port ne doit être ouvert que sur le réseau local, et seul le proxy doit l\'utiliser.',
          ] },
          'Les dossiers `data/` (base, sauvegardes, photos, journal) et `secrets/` (clé de chiffrement) se créent tout seuls au premier démarrage, à côté du fichier. Ils ne doivent jamais être copiés ailleurs que dans vos sauvegardes.',
          'Les journaux du conteneur (`docker logs listo`) sont plafonnés par le fichier à 3 fichiers de 10 Mo : le plus ancien est effacé, le disque ne se remplit jamais. Si votre `docker-compose.yml` date d\'avant le 8 décembre 2026, recopiez son bloc `logging:`.',
          'Le contrôle de santé est dans l\'image elle-même : toutes les 30 secondes, Docker demande à Listo s\'il répond (`/healthz` : le serveur et la base, sans aucune donnée). `docker ps` affiche alors `(healthy)`, ou `(unhealthy)` après trois échecs de suite ; les 15 premières secondes du démarrage ne comptent pas. Rien à écrire dans `docker-compose.yml` : il marche même si le fichier n\'en parle pas. Pour changer une durée (`interval`, `timeout`, `start_period`, `retries`), décommentez le bloc `healthcheck:` donné en exemple dans le fichier ; pour désactiver le contrôle, écrivez `healthcheck: { disable: true }`. Docker seul ne redémarre pas un conteneur `(unhealthy)` : `restart: unless-stopped` n\'agit que s\'il s\'arrête ; un outil de surveillance (Uptime Kuma, par exemple) peut lire cet état ou `/healthz`.',
        ],
      },
      {
        id: 'variables',
        title: 'Les réglages (variables)',
        blocks: [
          'Toutes les variables sont dans `docker-compose.yml`. Aucune ne contient de mot de passe ni de clé.',
          'La partie `environment:` du fichier, telle qu\'elle est livrée (les lignes en commentaire, commençant par `#`, sont facultatives : enlevez le `#` pour les utiliser) :',
          { code: '    environment:\n      - NODE_ENV=production\n      - PORT=13300\n      - TZ=Europe/Paris   # sauvegarde vers 3 h, résumé des échéances à 8 h\n      - LISTO_PUBLIC_URL=https://listo.exemple.fr\n      - LISTO_DB_PATH=/data/listo.db\n      - LISTO_KEY_PATH=/secrets/secret.key\n      - LISTO_SESSION_DAYS=30\n      # Langue par défaut (fr ou en) et monnaie des envies (EUR, USD, CHF…)\n      # - LISTO_LANG=fr\n      # - LISTO_CURRENCY=EUR\n      # - LISTO_UPDATE_CHECK=off\n      # - LISTO_PRODUCT_LOOKUP=off\n      # - LISTO_PRODUCT_CONTACT=https://listo.exemple.fr/contact\n      # - LISTO_PRICE_WATCH=on\n      # - LISTO_PRICE_USER_AGENT=Mozilla/5.0 (X11; Linux x86_64) Chrome/130 Safari/537.36\n      # LISTO_MCP : accès des assistants IA, désactivé par défaut (chapitre « Assistants IA (MCP) »)\n      # Facultatif : n\'accepter que ces sites (sinon, tout assistant IA)\n      # - LISTO_MCP_SITES=claude.ai,claude.com\n      # Notifications push : DÉSACTIVÉES par défaut. Contenu chiffré : Apple,\n      # Google, Mozilla ou Microsoft ne voient que l\'heure, la taille et\n      # l\'appareil. Clés dans secrets/vapid.json : à sauvegarder avec secret.key.\n      # - LISTO_PUSH=on\n      # Connexion par un fournisseur d\'identité (Authelia, Authentik, Pocket ID…) :\n      # DÉSACTIVÉE par défaut (chapitre « Installation »). Clé secrète dans\n      # secrets/oidc-client-secret.\n      # - LISTO_OIDC=on\n      # - LISTO_OIDC_ISSUER=https://auth.exemple.fr\n      # - LISTO_OIDC_CLIENT_ID=listo\n      # - LISTO_OIDC_NAME=Authelia\n      # Connexion par mot de passe : activée par défaut ; off = fournisseur seulement\n      # - LISTO_LOCAL_LOGIN=off' },
          { table: {
            head: ['Variable', 'Valeur de production', 'Rôle'],
            rows: [
              ['`NODE_ENV`', '`production`', 'Mode production : cookies sécurisés, HTTPS obligatoire.'],
              ['`PORT`', '`13300`', 'Port d\'écoute dans le conteneur (le même que dans `ports:`).'],
              ['`TZ`', '`Europe/Paris`', 'Fuseau horaire : heure de la sauvegarde de la nuit (3 h), du résumé des échéances (8 h) et dates du journal. À régler : sans lui, le serveur compte en heure universelle (une ou deux heures plus tôt qu\'à Paris).'],
              ['`LISTO_PUBLIC_URL`', '`https://listo.exemple.fr`', 'Adresse publique exacte, obligatoirement en `https://` en production (sinon Listo refuse de démarrer et l\'explique dans `docker logs listo`).'],
              ['`LISTO_DB_PATH`', '`/data/listo.db`', 'Base de données (dossier `data/`).'],
              ['`LISTO_KEY_PATH`', '`/secrets/secret.key`', 'Clé de chiffrement, créée au premier démarrage (dossier `secrets/`).'],
              ['`LISTO_SESSION_DAYS`', '`30`', 'Durée d\'une session sans se reconnecter, en jours. Une session ne dure jamais plus de 90 jours, même utilisée chaque jour.'],
              ['`LISTO_LANG`', 'absente : `fr`', 'Langue par défaut, `fr` ou `en` : celle d\'un compte en « Automatique » quand le navigateur ne donne pas une langue connue, et celle des notifications d\'un tel compte. Une autre valeur : Listo ne démarre pas et l\'explique dans `docker logs`.'],
              ['`LISTO_CURRENCY`', 'absente : `EUR`', 'Monnaie du prix des envies, en code de trois lettres (`EUR`, `USD`, `CHF`, `GBP`…), à deux décimales. Seul l\'affichage change : les prix déjà saisis ne sont pas convertis. Une autre valeur : Listo ne démarre pas et l\'explique dans `docker logs`.'],
              ['`LISTO_COMMIT`', 'posée par l\'image', 'Version installée, affichée dans Réglages › « À propos ». Ne pas la remplir.'],
              ['`LISTO_UPDATE_CHECK`', 'absente : activée', '`off` désactive la vérification de mise à jour sur GitHub ([[version]]).'],
              ['`LISTO_PRODUCT_LOOKUP`', 'absente : activé', '`off` désactive le mode scan : bouton masqué, plus aucune demande vers Open Food Facts ([guide d\'exploitation, dans le dépôt](https://github.com/magicgg91/listo/blob/main/docs/exploitation.md#scan-serveur)).'],
              ['`LISTO_PRODUCT_CONTACT`', 'absente', 'Facultative : adresse e-mail ou adresse web de contact envoyée à Open Food Facts ([guide d\'exploitation, dans le dépôt](https://github.com/magicgg91/listo/blob/main/docs/exploitation.md#scan-serveur)).'],
              ['`LISTO_PRICE_WATCH`', 'absente : désactivé', '`on` active la détection du prix d\'une envie sur la page de son lien (bouton « Détecter le prix » et mise à jour automatique une fois par jour). Le serveur appelle alors les adresses écrites par les comptes : les adresses privées et les ports autres que 80 et 443 sont toujours refusés ([guide d\'exploitation, dans le dépôt](https://github.com/magicgg91/listo/blob/main/docs/exploitation.md#prix-des-envies)).'],
              ['`LISTO_PRICE_USER_AGENT`', 'absente : signature de Listo', 'Facultative, avec `LISTO_PRICE_WATCH` : signature (User-Agent) envoyée en lisant une page. Sans elle, Listo se présente honnêtement (Listo, son numéro de version et l\'adresse du projet), ce que beaucoup de boutiques refusent. Y mettre la signature d\'un navigateur contourne certains refus : c\'est votre choix et votre responsabilité ([guide d\'exploitation, dans le dépôt](https://github.com/magicgg91/listo/blob/main/docs/exploitation.md#prix-des-envies)).'],
              ['`LISTO_MCP`', 'absente : désactivé', '`on` active l\'accès des assistants IA, par exemple Claude ([[mcp-serveur]]). Toute autre valeur : désactivé.'],
              ['`LISTO_MCP_SITES`', 'absente : tous les assistants IA', 'Facultative : sites des assistants IA acceptés, séparés par des virgules (par exemple `claude.ai,claude.com`), en plus des applications de l\'ordinateur (`localhost`). Absente : tout assistant IA qui suit le standard peut demander l\'accès, toujours après votre accord ([[mcp-serveur]]). Une valeur mal écrite (`https://`, chemin, port, adresse IP, `*`) : Listo ne démarre pas et l\'explique dans `docker logs`.'],
              ['`LISTO_PUSH`', 'absente : désactivées', '`on` active les notifications ([[notif-serveur]]) ; clés créées dans `secrets/vapid.json`. Toute autre valeur : désactivées.'],
              ['`LISTO_OIDC`', 'absente : désactivée', '`on` active la connexion par un fournisseur d\'identité OpenID Connect ([[sso-serveur]]) ; demande aussi `LISTO_OIDC_ISSUER` et le fichier `secrets/oidc-client-secret`. Toute autre valeur : désactivée. Absente, l\'Admin peut la régler dans Réglages › Administration › « Connexion » ; écrite ici, elle y est verrouillée, comme les trois suivantes.'],
              ['`LISTO_OIDC_ISSUER`', 'absente', 'Adresse du fournisseur d\'identité (son “issuer”), en `https://` (par exemple `https://auth.exemple.fr`).'],
              ['`LISTO_OIDC_CLIENT_ID`', 'absente : `listo`', 'Identifiant de Listo chez le fournisseur d\'identité (`client_id`).'],
              ['`LISTO_OIDC_NAME`', 'absente : `SSO`', 'Nom du fournisseur affiché à l\'écran, par exemple `Authelia` : bouton « Se connecter avec … », « Mon compte », Administration (30 caractères au plus).'],
              ['`LISTO_LOCAL_LOGIN`', 'absente : activée', '`off` désactive la connexion par identifiant et mot de passe : on n\'entre plus que par le fournisseur d\'identité (exige `LISTO_OIDC=on`), et les sessions ouvertes par mot de passe sont fermées ([[sso-serveur]]).'],
            ],
          } },
        ],
      },
      {
        id: 'proxy',
        title: 'Ce que doit faire le proxy',
        blocks: [
          'N\'importe quel proxy inverse convient, s\'il fait ce qui suit. Ces besoins viennent du code de Listo ; la façon de les régler dépend du produit (voir sa documentation, ou l\'exemple avec Nginx Proxy Manager : [[npm]]).',
          { ol: [
            'Terminer le HTTPS avec un certificat valide pour le sous-domaine, et rediriger `http://` vers `https://`. Le HTTPS est obligatoire : en production, Listo refuse de démarrer si `LISTO_PUBLIC_URL` ne commence pas par `https://`, ses cookies de connexion sont « Secure » (le navigateur ne les envoie qu\'en HTTPS), et l\'installation sur l\'écran d\'accueil comme le mode hors ligne demandent le HTTPS.',
            'Transmettre tout le sous-domaine, à sa racine et sans changer les chemins, vers `http://IP_LOCALE:13300` (HTTP simple sur le réseau local). Listo ne s\'installe pas dans un sous-dossier d\'un autre site (une adresse en `…/listo` ne marche pas). L\'adresse tapée dans le navigateur doit être exactement `LISTO_PUBLIC_URL` : chaque modification est refusée (« origine inconnue ») si l\'en-tête `Origin` envoyé par le navigateur ne lui correspond pas ; le proxy ne doit donc pas réécrire cet en-tête.',
            'Laisser passer le temps réel : `/api/events` est une connexion HTTP qui reste ouverte (Server-Sent Events, type `text/event-stream`), pas un WebSocket. Le proxy ne doit ni retenir ni mettre en cache ses réponses (Listo envoie l\'en-tête `X-Accel-Buffering: no`, que nginx comprend), et son délai de lecture doit dépasser 25 secondes : Listo envoie un signal toutes les 25 secondes sur cette connexion. Sinon, les changements arrivent en retard ou la connexion est coupée sans cesse.',
            'Accepter des envois d\'au moins 8 Mo : une photo d\'article fait au plus 2 Mo (Listo la refuse au-delà), et une photo qu\'un assistant IA ajoute à une carte de projet jusqu\'à 5 Mo (environ 7 Mo une fois encodée, [[claude-projets]]). Beaucoup de proxys acceptent moins par défaut (nginx : 1 Mo).',
            'Donner l\'adresse IP réelle des visiteurs : Listo fait confiance à un seul proxy et lit la dernière adresse de l\'en-tête `X-Forwarded-For`, que le proxy doit compléter avec l\'adresse de la personne. Elle sert à bloquer les essais de mots de passe répétés. Avec deux proxys l\'un derrière l\'autre (un service en ligne devant votre proxy, par exemple), Listo verrait l\'adresse du premier, et un blocage toucherait tout le monde.',
            'Transmettre sans les modifier les autres en-têtes de la requête : les cookies, `Authorization` (accès des assistants IA, [[mcp-serveur]]) et `Sec-Fetch-Site`.',
            'Ajouter l\'en-tête `Strict-Transport-Security` (HSTS), si le proxy le permet : Listo ne l\'envoie pas lui-même.',
          ] },
          { sub: 'Limiter l\'accès au port de Listo' },
          'Listo croit l\'adresse IP que lui transmet le proxy : quelqu\'un qui joindrait directement le port 13300 pourrait en inventer une et contourner le blocage des essais de mots de passe. Ce port ne doit donc être joignable que depuis la machine du proxy, par une règle de pare-feu sur le serveur ou sur le réseau (box, routeur).',
          { ul: [
            'Exemple avec ufw, si le proxy est en `192.168.1.10` : `sudo ufw allow from 192.168.1.10 to any port 13300 proto tcp`. Attention : Docker ouvre les ports qu\'il publie en passant à côté de ufw ; il faut un réglage propre à Docker (chaîne `DOCKER-USER`) ou un pare-feu en amont.',
            'Vérifier : depuis un autre ordinateur du réseau, `curl http://IP_LOCALE:13300/healthz` doit échouer ; depuis la machine du proxy, il doit répondre `{"status":"ok"}`.',
            'Le journal d\'accès du proxy enregistre les adresses des liens publics ouverts (`/p/…`). Pour couper un lien qui aurait circulé, arrêtez-le depuis Listo.',
          ] },
        ],
      },
      {
        id: 'npm',
        title: 'Exemple avec Nginx Proxy Manager',
        blocks: [
          'Un exemple pas à pas, avec Nginx Proxy Manager (il peut être sur une autre machine). Dans Nginx Proxy Manager, “Hosts”, “Proxy Hosts”, “Add Proxy Host” :',
          { ul: [
            'Details : “Domain Names” = votre sous-domaine ; “Scheme” = `http` ; “Forward Hostname / IP” = `IP_LOCALE` ; “Forward Port” = `13300`. “Websockets Support” : inutile, laisser décoché (le temps réel passe par une connexion HTTP ordinaire).',
            'SSL : demander un certificat Let\'s Encrypt, cocher “Force SSL”, “HTTP/2 Support” et “HSTS Enabled” (c\'est lui qui ajoute l\'en-tête HSTS).',
            'Advanced (“Custom Nginx Configuration”) : coller les quatre lignes ci-dessous. Ce sont des directives nginx : avec nginx seul, elles vont dans le bloc `location` qui transmet à Listo.',
          ] },
          { code: 'client_max_body_size 8m;\nproxy_buffering off;\nproxy_cache off;\nproxy_read_timeout 3600s;' },
          { ul: [
            '`client_max_body_size 8m;` : sans elle, l\'envoi des photos est refusé (nginx accepte 1 Mo par défaut ; une photo envoyée par le téléphone fait au plus 2 Mo, une photo ajoutée par un assistant IA jusqu\'à environ 7 Mo une fois encodée, [[claude-projets]]).',
            'Les trois autres servent au temps réel : sans elles, les changements n\'arrivent sur l\'autre téléphone qu\'au bout d\'environ une minute.',
            'Nginx Proxy Manager complète déjà l\'en-tête `X-Forwarded-For` avec l\'adresse IP réelle des téléphones : rien à régler.',
            'Accès des assistants IA : ses adresses passent par le même hôte, sans réglage de plus. Elles doivent rester joignables depuis Internet ([[mcp-serveur]]).',
            'Pare-feu : n\'autoriser que l\'adresse de Nginx Proxy Manager à joindre le port 13300 ([[proxy]]).',
          ] },
        ],
      },
      {
        id: 'demarrage',
        title: 'Premier démarrage',
        blocks: [
          'Sur le serveur, dans `/opt/listo` :',
          { code: '# télécharge l\'image et démarre Listo\ndocker compose up -d' },
          { ol: [
            'Ouvrez aussitôt `https://listo.exemple.fr` : l\'écran « Bienvenue sur Listo » propose de créer le compte Admin ([[premier-admin]]). Aucun code n\'est demandé.',
            'Créez-le sans attendre : tant qu\'aucun compte n\'existe, la première personne qui ouvre l\'adresse peut le créer. Dès qu\'un compte existe, l\'écran disparaît pour de bon.',
            'En attendant, `docker logs listo` le rappelle par une ligne qui donne l\'adresse à ouvrir.',
          ] },
        ],
      },
      {
        id: 'cle',
        title: 'Garder la clé secrète',
        blocks: [
          'Tout de suite après le premier démarrage, affichez la clé et copiez-la dans votre gestionnaire de mots de passe (une ligne de texte) :',
          { code: 'cat /opt/listo/secrets/secret.key' },
          'Sans elle, après une panne du serveur ou une restauration sur une autre machine, les doubles authentifications ne se lisent plus : chacun doit les refaire ([[cle-perdue]]). Les listes, les photos et les mots de passe, eux, ne dépendent pas d\'elle. Elle n\'est jamais copiée dans les sauvegardes de la nuit, volontairement : gardez-la à part, une fois pour toutes.',
          'Avec les notifications activées (`LISTO_PUSH=on`), gardez de la même façon `secrets/vapid.json` (clés des notifications) : sans lui, chaque appareil doit se réabonner ([[notif-serveur]]).',
        ],
      },
      {
        id: 'sauvegardes',
        title: 'Sauvegardes',
        blocks: [
          { ul: [
            'Chaque nuit vers 3 h (heure de `TZ`), Listo copie sa base dans `data/backups/` (`listo-AAAA-MM-JJ-HHMM.db`), vérifie que la copie est intacte et garde les 14 dernières. Chaque copie, réussie ou ratée, est notée dans le journal (`backup_success` ou `backup_failure`, le journal étant toujours en anglais). Une copie ratée n\'arrête pas Listo.',
            'Sauvegarde à la demande, avant une mise à jour par exemple (`-u node` est important : la copie doit appartenir à Listo, comme celles de la nuit) :',
          ] },
          { code: 'docker exec -u node listo node server/backup-now.js' },
          'La copie de la nuit ne contient ni les photos (`data/photos/` pour les articles, `data/card-photos/` pour les cartes des projets), ni le journal (`data/journal.log`), ni la clé `secrets/secret.key` (volontairement : une copie de la base seule ne permet pas de lire les secrets de double authentification). Sauvegardez donc le dossier `/opt/listo/data` entier avec la sauvegarde habituelle du serveur, et gardez la clé à part ([[cle]]). Restaurer une sauvegarde : [guide d\'exploitation, dans le dépôt](https://github.com/magicgg91/listo/blob/main/docs/exploitation.md#restauration).',
        ],
      },
      {
        id: 'verifications',
        title: 'Vérifications une fois en production',
        blocks: [{ ol: [
          'HTTPS : `https://listo.exemple.fr` s\'ouvre avec le cadenas ; `http://listo.exemple.fr` redirige vers `https://`.',
          'Santé : `https://listo.exemple.fr/healthz` répond `{"status":"ok"}`.',
          'En-têtes de sécurité : passez l\'adresse dans un outil comme [securityheaders.com](https://securityheaders.com). On doit y voir `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, `X-Robots-Tag` (envoyés par Listo) et `Strict-Transport-Security` (ajouté par le proxy, voir [[proxy]]), et aucun `X-Powered-By`.',
          'Une sauvegarde : le lendemain matin, `ls -l /opt/listo/data/backups` montre une copie de la nuit, et `docker logs listo | grep backup` la ligne `backup_success`.',
          'Une restauration d\'essai, une fois, avec la copie de la nuit : [guide d\'exploitation, dans le dépôt](https://github.com/magicgg91/listo/blob/main/docs/exploitation.md#restauration).',
          'Le port fermé : voir [[proxy]].',
          'Le téléphone : installation sur l\'écran d\'accueil ([[telephone]]), puis la liste “Vérifier sur les téléphones” de [docs/developpement.md](https://github.com/magicgg91/listo/blob/main/docs/developpement.md#vérifier-sur-les-téléphones).',
        ] }],
      },
      {
        id: 'sso-serveur',
        title: 'Connexion avec un fournisseur d\'identité (facultative)',
        server: true,
        blocks: [
          'Avec un fournisseur d\'identité à la maison (Authelia, Authentik ou Pocket ID, par exemple : tout fournisseur qui respecte le standard OpenID Connect), chacun peut se connecter à Listo par son compte chez ce fournisseur (bouton « Se connecter avec … »), en plus de l\'identifiant et du mot de passe Listo, qui restent possibles. Désactivée par défaut ; sans elle, aucun bouton et les adresses `/oidc/…` répondent 404.',
          { ol: [
            'Chez le fournisseur, créez un client (parfois appelé “application”) pour Listo : confidentiel (avec une clé secrète), adresse de retour `https://listo.exemple.fr/oidc/retour` (l\'adresse de Listo suivie de `/oidc/retour`), autorisations (scopes) `openid` et `profile`, PKCE en `S256`, clé secrète envoyée dans l\'en-tête (`client_secret_basic`). Notez son identifiant (`client_id`) et sa clé secrète en clair.',
            'Dans Listo, avec un compte Admin : Réglages › Administration › « Connexion ». Activez « Connexion par un fournisseur d\'identité », puis remplissez l\'adresse du fournisseur (son “issuer”, en `https://`), l\'identifiant du client (`listo` au départ), la clé secrète du client et le nom du bouton (« SSO » au départ, 30 caractères au plus). L\'adresse de retour à donner au fournisseur est affichée, avec « Copier ». « Tester » vérifie que Listo joint le fournisseur et lit ses clés. « Enregistrer » demande votre mot de passe Listo (et votre code de double authentification si vous l\'avez activée), ou une nouvelle confirmation chez le fournisseur si vous êtes entré par lui. Le réglage vaut tout de suite, sans redémarrer.',
          ] },
          'La clé secrète tapée dans l\'écran est gardée dans `secrets/oidc-client-secret` sur le serveur, jamais dans la base ni sur l\'appareil, et n\'est jamais réaffichée : « Remplacer » en met une autre. Gardez-en une copie avec la clé secrète ([[cle]]).',
          'Changer l\'adresse du fournisseur délie tous les comptes (chacun est relié de nouveau à sa prochaine connexion, par son identifiant) et efface les demandes de compte en attente : un autre fournisseur n\'hérite ainsi d\'aucun lien.',
          'Autre façon, par le compose (prioritaire) : mettez la clé en clair, seule sur une ligne, dans `secrets/oidc-client-secret` (à côté de `secret.key`), puis `chmod 600 secrets/oidc-client-secret` (jamais dans `docker-compose.yml` ni dans une variable). Dans `docker-compose.yml`, décommentez `LISTO_OIDC=on`, `LISTO_OIDC_ISSUER` avec l\'adresse du fournisseur, `LISTO_OIDC_CLIENT_ID` si l\'identifiant n\'est pas `listo`, et `LISTO_OIDC_NAME` avec le nom à afficher ([[variables]]), puis `docker compose up -d`. `docker logs listo` doit dire “Connexion avec … activée”. Sinon, le message dit ce qui manque. Un réglage écrit dans le compose est verrouillé dans l\'écran « Connexion » (« Réglé dans le compose ») ; avec `LISTO_OIDC` dans le compose, la clé secrète ne se change que dans le fichier.',
          'Ce que Listo attend du fournisseur (le standard) :',
          { ul: [
            'sa description à l\'adresse de l\'issuer suivie de `/.well-known/openid-configuration`, avec ses adresses sur le même site que l\'issuer ;',
            'un jeton d\'identité signé en RS256, PS256 ou ES256 (un jeton non signé ou signé en HS256 est refusé) ;',
            'l\'identifiant de la personne dans `preferred_username` et son nom dans `name` (scope `profile`) ;',
            'pour autoriser un assistant IA ([[claude-connecter]]) depuis une session ouverte par le fournisseur : exiger sa double authentification pour Listo et l\'indiquer dans le jeton (`amr` contient `mfa`). Sinon la confirmation n\'aboutit pas : connectez-vous alors avec votre mot de passe Listo pour autoriser l\'assistant.',
          ] },
          'Double authentification : si le jeton dit qu\'elle a été faite chez le fournisseur (`amr` contient `mfa`), Listo ne redemande pas son propre code. Sinon, un compte Listo qui a activé la double authentification de Listo la voit redemandée.',
          'Exemple avec Authelia : la clé secrète se crée avec `docker run --rm authelia/authelia:latest authelia crypto hash generate pbkdf2 --variant sha512 --random --random.length 72 --random.charset rfc3986` (“Random Password” : la clé en clair, pour `secrets/oidc-client-secret` ; “Digest” : son empreinte, pour Authelia). Le client se déclare dans `identity_providers.oidc.clients`, puis on redémarre Authelia. Avec `authorization_policy: \'two_factor\'`, Authelia fait la double authentification. Avec Authentik, Pocket ID ou un autre fournisseur : les mêmes réglages, dans son interface.',
          { code: "identity_providers:\n  oidc:\n    clients:\n      - client_id: 'listo'\n        client_name: 'Listo'\n        client_secret: '$pbkdf2-sha512$…'   # l'empreinte (Digest)\n        public: false\n        authorization_policy: 'two_factor'\n        require_pkce: true\n        pkce_challenge_method: 'S256'\n        redirect_uris:\n          - 'https://listo.exemple.fr/oidc/retour'\n        scopes: ['openid', 'profile']\n        response_types: ['code']\n        grant_types: ['authorization_code']\n        token_endpoint_auth_method: 'client_secret_basic'" },
          'Le serveur Listo doit joindre le fournisseur à son adresse publique (`LISTO_OIDC_ISSUER`), en HTTPS. Les adresses `/oidc/connexion` et `/oidc/retour` passent par le même hôte que Listo : rien à régler dans le proxy.',
          'Pour n\'entrer QUE par le fournisseur, ajoutez `LISTO_LOCAL_LOGIN=off` ([[variables]]), seulement dans le compose et avec `LISTO_OIDC=on` dans le compose : l\'écran de connexion ne montre plus que « Se connecter avec … », la connexion par mot de passe est refusée et les sessions ouvertes par mot de passe sont fermées ; dans l\'Administration, « Ajouter un compte » ne demande plus de mot de passe (la personne entre par le fournisseur, même identifiant). Si le fournisseur est en panne, plus personne n\'entre : retirez la ligne (ou mettez `on`), puis `docker compose up -d`, pour retrouver la connexion par mot de passe.',
          'Pour n\'imposer le fournisseur qu\'à certains comptes, sans `LISTO_LOCAL_LOGIN=off` : l\'Admin choisit « … seulement » dans la section « Connexion » de leur page ([[role-admin]]) ; les autres gardent « Mot de passe ou … ». Un compte « … seulement » ne se connecte plus avec son mot de passe Listo, ses sessions ouvertes par mot de passe sont fermées tout de suite, et ni lui ni l\'Admin ne peuvent plus changer ou réinitialiser son mot de passe. Un compte créé à partir d\'une demande de compte l\'est d\'office. Listo garde toujours au moins un Admin actif qui se connecte avec son mot de passe : il entre encore si le fournisseur est en panne, remet les comptes concernés sur « Mot de passe ou … » et leur donne un mot de passe provisoire (« Réinitialiser le mot de passe »). En dernier recours, la commande de secours ([[secours]]) remet aussi le compte sur « Mot de passe ou … ».',
          { note: 'Le compte chez le fournisseur ouvre le compte Listo qui porte le même identifiant (majuscules ignorées) : créez-y les comptes avec les identifiants de Listo. À la première connexion, Listo retient ce compte : un autre compte du même nom, plus tard, est refusé (l\'Admin peut « Délier le compte … », dans Administration › Comptes). Exception, pour la sécurité : un compte Admin qui se connecte avec son mot de passe n\'est relié qu\'après avoir tapé une fois ce mot de passe Listo (écran « Relier votre compte ») ; un compte du même nom créé chez le fournisseur par quelqu\'un d\'autre n\'entre donc pas.' },
        ],
      },
    ],
  },

  // ============ 4. Les comptes ============
  {
    id: 'comptes',
    title: 'Les comptes',
    sections: [
      {
        id: 'premier-admin',
        title: 'Le premier Admin',
        blocks: [
          'À la toute première ouverture, l\'écran « Bienvenue sur Listo » demande :',
          { ul: [
            '« Identifiant » : 2 à 50 caractères (lettres sans accent, chiffres, . _ -) ;',
            '« Mot de passe » : au moins 10 caractères, puis « Confirmation du mot de passe ».',
          ] },
          'Puis « Créer le compte Admin ». Ce compte crée ensuite tous les autres. Une installation neuve n\'a aucun magasin ni rayon : l\'Admin les crée dans « Administration », onglet « Courses » ([[role-admin]]), ou chacun au fil des listes, avec « Nouveau magasin… » et « Nouveau rayon… ».',
        ],
      },
      {
        id: 'creer-comptes',
        title: 'Créer les autres comptes',
        blocks: [
          'L\'Admin : Réglages, « Administration », onglet « Comptes », « Ajouter un compte ».',
          { ul: [
            '« Rôle » : « Utilisateur », « Invité » ou « Admin » ([[roles-comptes]]) ;',
            '« Fonctions autorisées » : ce que le compte peut utiliser, cochées selon le rôle (tout pour un utilisateur, rien pour un invité) ([[roles-comptes]]) ;',
            '« Identifiant » : ce que la personne tapera pour se connecter ;',
            '« Nom affiché (facultatif) » : le prénom montré aux autres (“Ajouté par Marie”) ;',
            '« Connexion » (seulement avec un fournisseur d\'identité, [[sso-serveur]]) : « Mot de passe ou … » (au départ, invité compris) ou « … seulement » : la personne entrera avec le fournisseur, même identifiant, sans mot de passe Listo ;',
            '« Mot de passe provisoire » : à transmettre à la personne ; elle le remplacera à sa première connexion. Pas demandé pour un compte « … seulement ».',
          ] },
        ],
      },
      {
        id: 'roles-comptes',
        title: 'Rôles des comptes : Admin, Utilisateur, Invité',
        blocks: [
          'Chaque compte a un rôle, choisi par l\'Admin :',
          { ul: [
            '« Admin » : tout, Administration comprise ([[role-admin]]) ;',
            '« Utilisateur » : la famille, qui se sert de Listo normalement ;',
            '« Invité » : une personne qui vous aide (sur un projet, par exemple). Un invité est toujours discret : seul l\'Admin le voit dans la liste des personnes (« Partager », « Pour qui ? »), avec « Invité · discret » sous son prénom ; la famille ne le voit pas, et lui ne voit personne dans cette liste.',
          ] },
          'Dans une liste, une note ou un projet partagé avec un invité, les membres se voient, comme pour tout le monde (personnes, tâches et cartes attribuées, commentaires, historique). Un proche membre d\'un projet avec un invité le voit donc dans ce projet, et seulement là.',
          'Un invité ne partage jamais ce qu\'il possède : ni personnes, ni lien public ; il voit « Personnes » à la place de « Partager ». C\'est l\'Admin qui partage avec lui. Il n\'est jamais non plus la personne à qui est destinée une liste d\'envies.',
          'Sur son compte, un invité voit la pastille « Invité » (Réglages, « Mon compte ») et l\'encadré « Compte invité ».',
          { sub: 'Ce que voit un invité' },
          { ul: [
            'Seulement les fonctions que l\'Admin lui a autorisées. Un invité qui n\'a que les projets a une barre de menu à trois boutons, « Accueil », « Projets » et « Réglages », et quatre avec « Agenda » quand un projet qu\'il voit a l\'option « Échéances » activée ; sur ordinateur, un menu de gauche réduit de même.',
            'Tant qu\'aucune de ses fonctions n\'est activée, l\'Accueil l\'accueille par une carte « Bienvenue » : elle nomme la fonction à activer (par exemple “Activez les projets dans Réglages › Fonctions pour voir ceux qu\'on vous partage”) et mène à Réglages, « Fonctions » ; sans aucune fonction autorisée, elle dit que l\'Admin ne lui en a encore ouvert aucune.',
            'Dans « Partager » et « Pour qui ? », il ne voit personne ; il ne voit que les membres de ce qu\'on lui partage.',
            'Les assistants IA seulement si l\'Admin les lui a autorisés ([[claude-connecter]]).',
          ] },
          { sub: 'Fonctions autorisées' },
          'Sur la page d\'un compte (Administration, onglet « Comptes », bouton ⋮), sous « Rôle », l\'Admin coche ce que la personne peut utiliser. La case autorise ; c\'est la personne qui active ensuite la fonction dans Réglages, « Fonctions » ([[echeances]]). Décochée, la fonction disparaît de ses écrans et Listo la refuse ; rien n\'est effacé, tout revient si vous la cochez de nouveau.',
          { ul: [
            '« Listes » : pour un invité seulement, en premier (un utilisateur et un Admin ont toujours les listes, sans case). Sans elle, l\'invité ne voit rien des listes : ni « Listes », ni « À offrir », ni les listes qu\'on lui a partagées (elles restent pour les autres membres), et l\'« Agenda » seulement si un projet qu\'il voit a l\'option « Échéances » activée ([[projets-echeances]]). On ne peut pas lui partager de liste : « N\'utilise pas les listes » sous son prénom.',
            '« Notes » et « Projets » : pour un utilisateur, cochées au départ ; il les active lui-même. Pour un invité, rien n\'est coché au départ ; une fonction cochée (« Listes », « Notes » ou « Projets ») s\'active aussitôt pour lui, et il peut la désactiver ensuite.',
            'Décocher « Notes » arrête aussi les liens publics de ses notes, et décocher « Listes » ceux de ses listes ; la confirmation le dit.',
            '« Peut créer ses propres projets » (sous « Projets ») : sans elle, ni « Nouveau projet », ni « Dupliquer le projet » ; les projets qu\'on lui partage restent utilisables.',
            '« Assistants IA » : sans elle, la personne ne peut pas relier d\'assistant IA ([[claude-connecter]]), et ses connexions sont déconnectées tout de suite.',
            'Les étiquettes des notes sont communes au foyer : un invité qui a les notes les voit.',
            'Un Admin a accès à tout : sa page n\'a pas de cases.',
            'L\'interrupteur « Agenda » (« Échéances » jusqu\'au 1er décembre 2026) est le choix de chacun, dans Réglages, « Fonctions » (activé au départ, pour un invité aussi ; proposé dès qu\'il a les listes, les projets ou ses rendez-vous) ; l\'Admin ne voit pas ce choix. Pour un invité seulement, la case « Agenda » ouvre ses propres rendez-vous ([[rendez-vous]]) : cochée, l\'« Agenda » s\'active aussitôt pour lui ; personne ne lui partage de rendez-vous (« Ne voit que ses rendez-vous » sous son prénom, chez l\'Admin). Un utilisateur a toujours les siens.',
          ] },
          { sub: 'Changer le rôle d\'un compte' },
          { ul: [
            'Administration, onglet « Comptes », bouton ⋮ du compte : sa page s\'ouvre (sur ordinateur, à droite de la liste). Touchez « Utilisateur », « Invité » ou « Admin ».',
            'D\'« Utilisateur » à « Invité » : une confirmation dit ce qui change, et ce qu\'elle garde (ses fonctions autorisées et activées ne changent pas, listes comprises : décochez ensuite ce qu\'il faut). Ce qui est déjà partagé avec la personne le reste, sauf les rendez-vous : ses rendez-vous ne sont plus vus que d\'elle, même ceux qu\'elle avait partagés (rien n\'est effacé : redevenue utilisateur, ses partages reviennent) ; ses liens publics sont arrêtés. Impossible tant qu\'une liste d\'envies lui est destinée.',
            'D\'« Invité » à « Utilisateur » : une confirmation dit qu\'elle sera de nouveau visible de toute la famille, et verra tous les comptes.',
            'Un invité ne devient pas Admin directement, ni un Admin invité : on passe d\'abord par « Utilisateur ». Personne ne change son propre rôle, et il reste toujours au moins un Admin actif.',
          ] },
        ],
      },
      {
        id: 'premiere-connexion',
        title: 'Première connexion',
        blocks: [{ ol: [
          'Ouvrez l\'adresse de Listo (par exemple `https://listo.exemple.fr`).',
          'Saisissez votre « Identifiant » et votre « Mot de passe », puis « Se connecter ».',
          'Avec un mot de passe provisoire, l\'écran « Nouveau mot de passe » demande d\'en choisir un nouveau (au moins 10 caractères), puis « Enregistrer ».',
          'Compte Admin : l\'écran « Activez la double authentification » vient ensuite, avant tout le reste ([[double-auth]]).',
          'Vous restez connecté 30 jours sur ce téléphone (réglable par la personne qui gère le serveur), et jamais plus de 90 jours sans retaper votre mot de passe, même en vous servant de Listo chaque jour.',
        ] }],
      },
      {
        id: 'telephone',
        title: 'Installer Listo sur le téléphone',
        blocks: [
          'Ouvrez l\'adresse de Listo et connectez-vous, puis :',
          { ul: [
            'iPhone (Safari) : bouton “Partager” (carré avec une flèche), “Sur l\'écran d\'accueil”, puis “Ajouter”.',
            'Android (Chrome) : menu ⋮, “Installer l\'application” (ou “Ajouter à l\'écran d\'accueil”).',
          ] },
          'L\'icône Listo apparaît. Ouverte depuis l\'écran d\'accueil, Listo s\'affiche en plein écran et marche aussi sans réseau. Sur iPhone, l\'application installée a sa propre connexion, séparée de Safari : il faut s\'y connecter une fois.',
        ],
      },
      {
        id: 'mot-de-passe',
        title: 'Changer de mot de passe',
        blocks: ['Réglages, « Mon compte », « Mot de passe » : « Mot de passe actuel », « Nouveau mot de passe » (au moins 10 caractères), « Confirmation », puis « Enregistrer ». Listo refuse un mot de passe trop courant (par exemple “azertyuiop” ou “motdepasse”) ou qui reprend votre identifiant : une petite phrase est plus sûre et plus facile à retenir. Vos autres appareils sont alors déconnectés, ainsi que vos connexions d\'assistants IA ([[claude-connexions]]). Connecté avec un fournisseur d\'identité, ou avec un compte « … seulement », « Mon compte » n\'a ni « Mot de passe » ni « Double authentification » : ils se gèrent chez le fournisseur ([[sso]]).'],
      },
      {
        id: 'double-auth',
        title: 'Double authentification et codes de secours',
        blocks: [
          'Conseillée pour tout le monde, obligatoire pour un compte Admin qui se connecte avec son mot de passe : dès sa connexion, l\'écran « Activez la double authentification » passe avant tout le reste (seul « Se déconnecter » reste possible), et elle ne se désactive plus tant que le compte est Admin. Pas pour une session ouverte avec un fournisseur d\'identité, qui fait sa propre double authentification ([[sso]]). Il faut une application d\'authentification sur le téléphone (Aegis, Google Authenticator, Microsoft Authenticator…).',
          { ol: [
            'Réglages, « Mon compte », « Double authentification ».',
            '« Étape 1 sur 2 » : scannez le QR code avec l\'application (ou recopiez la clé affichée sous « Ou saisissez cette clé »), saisissez le « Code à 6 chiffres » qu\'elle montre et votre « Mot de passe actuel », puis « Vérifier et activer ».',
            '« Étape 2 sur 2 » : Listo affiche 10 « Codes de secours », une seule fois. « Copier les codes », gardez-les dans un gestionnaire de mots de passe, puis « J\'ai conservé mes codes ».',
          ] },
          'Ensuite, chaque connexion demande le mot de passe, puis le code (« Vérification en deux étapes »). Sans le téléphone, « Utiliser un code de secours » : chaque code ne fonctionne qu\'une fois.',
          'L\'activer ou la retirer déconnecte vos autres appareils : ils devront se reconnecter.',
          'Pour la retirer (pas pour un Admin) : même écran, « Mot de passe » et « Code » (de l\'application, ou un code de secours), puis « Désactiver la double authentification ». Un Admin qui change de téléphone demande à un autre Admin de la réinitialiser sur son compte ; sans autre Admin, la commande de secours ([[secours]]).',
        ],
      },
      {
        id: 'oubli',
        title: 'Mot de passe oublié, téléphone perdu',
        blocks: [{ ul: [
          'Mot de passe oublié : demandez à l\'Admin. Dans « Administration », « Comptes », bouton ⋮ de votre compte, « Réinitialiser le mot de passe » : il vous donne un mot de passe provisoire, à changer à la connexion suivante. Il n\'y a pas d\'envoi par e-mail.',
          'Téléphone de double authentification perdu, et plus de codes de secours : l\'Admin choisit « Désactiver la double authentification » sur votre compte ; vous pourrez la réactiver ensuite.',
          'Trop d\'essais : 5 mauvais mots de passe depuis un même endroit bloquent la connexion pendant 15 minutes (le compte lui-même n\'est bloqué qu\'après 50 échecs venus de plusieurs endroits) ; 5 mauvais codes de double authentification bloquent les codes du compte pendant 15 minutes.',
          'L\'Admin a lui-même perdu son mot de passe : voir [[secours]].',
        ] }],
      },
      {
        id: 'secours',
        title: 'Compte Admin perdu',
        server: true,
        blocks: [
          'S\'il y a un autre Admin, il utilise « Réinitialiser le mot de passe » ([[role-admin]]). Sinon, sur le serveur (remplacer `identifiant` par celui du compte) :',
          { code: 'docker exec -u node listo node server/admin-secours.js identifiant' },
          'Un mot de passe provisoire s\'affiche une fois : se connecter avec, puis en choisir un nouveau. Si la double authentification est aussi inutilisable, ajouter `--retirer-2fa` à la fin de la commande. Les connexions d\'assistants IA du compte sont coupées ([[claude-connexions]]). Ce que l\'Admin peut faire et ne peut pas faire : [[role-admin]].',
        ],
      },
      {
        id: 'sso',
        title: 'Se connecter avec un fournisseur d\'identité',
        blocks: [
          'Si le serveur le propose, l\'écran de connexion montre aussi « Se connecter avec … », suivi du nom choisi par l\'Admin (Authelia, Authentik, Pocket ID… ; « SSO » s\'il n\'en a pas choisi). Touchez-le, connectez-vous chez ce fournisseur : vous revenez dans Listo, connecté. Votre compte chez le fournisseur ouvre le compte Listo qui a le même identifiant. Si votre compte a un mot de passe Listo, la toute première fois, Listo le demande en plus (écran « Relier votre compte ») : c\'est la preuve que ce compte est bien le vôtre ; ensuite, plus jamais. Un compte « … seulement » (voir plus bas) est relié directement. L\'identifiant et le mot de passe Listo restent possibles. Si l\'Admin vous avait donné un mot de passe provisoire, il est effacé à la première connexion par le fournisseur.',
          'Connecté par le fournisseur, « Mon compte » le dit (« Connecté avec … ») : votre mot de passe et votre double authentification se changent chez le fournisseur, pas dans Listo. Autoriser un assistant IA se confirme alors aussi chez le fournisseur ([[claude-connecter]]).',
          'L\'Admin peut réserver votre compte au fournisseur : « … seulement ». Vous entrez alors uniquement avec « Se connecter avec … » ; avec votre mot de passe Listo, même juste, l\'écran répond « Ce compte se connecte avec … », sans vous connecter. « Mon compte » n\'a ni « Mot de passe » ni « Double authentification ». Si le fournisseur est en panne, demandez à l\'Admin ([[sso-serveur]]).',
          'Pas encore de compte Listo : « Votre demande de compte est envoyée à l\'Admin ». L\'Admin la voit dans Réglages, « Administration » (pastille), onglet « Comptes », section « Demande de compte » : « Accepter », ou « Refuser ». En acceptant, il choisit « Nouveau compte » (il peut corriger l\'identifiant et le nom, et choisir le rôle) ou « Compte existant » : si vous avez déjà un compte Listo sous un autre identifiant que chez le fournisseur, il relie la demande à ce compte au lieu d\'en créer un deuxième ; le compte garde son rôle, son mot de passe et tout son contenu. Pour son propre compte Admin, l\'Admin tape son mot de passe Listo ; pour le compte d\'un autre Admin, le lien reste en attente et cet Admin le confirme avec son mot de passe Listo à sa prochaine connexion par le fournisseur (écran « Relier votre compte ») ; d\'ici là, rien n\'est ouvert et l\'Admin peut l\'annuler. Une fois la demande acceptée, reconnectez-vous par le fournisseur. Une demande refusée ne peut pas être refaite avant 30 jours.',
        ],
      },
    ],
  },

  // ============ 5. Au quotidien ============
  {
    id: 'quotidien',
    title: 'Au quotidien',
    blocks: ['Les gestes de tous les jours, pour toute personne qui peut modifier la liste (propriétaire ou « Peut modifier »). En « Lecture seule », on peut lire, trier et rechercher.'],
    sections: [
      {
        id: 'ajouter',
        title: 'Ajouter, modifier, cocher, supprimer',
        blocks: [{ ul: [
          'Ajouter : tapez le nom dans le champ en bas de la liste, puis touchez « + ». Des suggestions s\'affichent pendant la saisie. Dans une liste de courses, pour un nouvel article, Listo demande son rayon, puis s\'en souvient. Avec la « Dictée vocale », un micro au bout du champ écrit ce que vous dites ([[dictee]]).',
          '« Souvent ajoutés » (listes de courses) : touchez le champ sans rien taper, ou « + » directement (sans clavier), pour voir les articles les plus ajoutés dans ce magasin ces deux derniers mois, sauf ceux déjà à acheter. Un appui ajoute l\'article (s\'il est dans « Dans le panier », il revient dans la liste) ; l\'encart reste ouvert pour en ajouter d\'autres. La croix « Fermer », ou toucher la liste, le referme ; dès que vous tapez, les suggestions habituelles reprennent. Un article qu\'on n\'achète plus : faites glisser sa ligne vers la gauche, puis « Retirer » (sur ordinateur, l\'œil barré au bout de la ligne). Il n\'est plus proposé dans ce magasin, pour toute la famille, jusqu\'à ce que quelqu\'un l\'ajoute de nouveau.',
          'Après l\'ajout, le clavier se replie. Si la liste est réglée sur « Ouvrir la fiche », la fiche de ce qui vient d\'être ajouté s\'ouvre (sans clavier) : réglez quantité, note, priorité ou échéance, puis la disquette ; la croix la referme sans rien changer, la ligne reste ajoutée.',
          'Modifier : touchez la ligne. La fiche s\'ouvre ; la disquette enregistre. Dans la liste, la note d\'une ligne s\'arrête après deux lignes (« … ») ; la fiche la montre entière.',
          'Dans une liste de tâches, la fiche garde le nom, la note et la priorité, puis trois lignes qui résument « Échéance » (date, heure, rappels), « Se répète » et « Pour ». Touchez une ligne pour ouvrir sa page dans la fiche ; la flèche « Retour à la fiche », le geste Retour du téléphone ou un appui en dehors de la fiche y ramènent. Rien n\'est enregistré en revenant : de retour sur la fiche, la disquette enregistre tout ; la croix abandonne tout. Une tâche n\'a pas de quantité.',
          'Cocher : touchez la case. Un article coché est barré et passe dans « Dans le panier » (« Terminés » dans une liste de tâches), en bas de la liste.',
          'Supprimer : faites glisser la ligne vers la gauche, puis touchez « Supprimer ». « Annuler » remet la ligne pendant quelques secondes.',
          'Tout d\'un coup, en bas de la liste, après confirmation : « Tout remettre à acheter » décoche les articles du panier, « Retirer du panier » les supprime pour tout le monde. Dans une liste de tâches : « Tout rouvrir » et « Retirer les terminés » ; dans une liste d\'envies : « Tout rouvrir » et « Retirer les reçus ».',
          'Masquer les terminés (listes de tâches) : menu ⋮ de la liste, « Masquer les terminés ». La zone « Terminés » et les sous-tâches cochées disparaissent ; les nombres (« 5/8 » d\'une tâche principale, celui du haut de la liste) ne changent pas. Le bandeau « Terminés masqués » le rappelle : « Afficher » (ou « Afficher les terminés » dans le menu ⋮) remet tout. Le choix est gardé pour cette liste, sur cet appareil.',
        ] }],
      },
      {
        id: 'heure',
        title: 'Heure et rappels',
        blocks: [
          'Dans une liste de tâches où l\'échéance est activée ([[modifier]]), une tâche qui a une date peut aussi avoir une heure : « Heure (facultative) », dans sa fiche. « Effacer » retire l\'heure ; effacer la date retire aussi l\'heure.',
          { ul: [
            'Sur la ligne, la pastille montre la date et l\'heure : “Aujourd\'hui · 18:30”, “Demain · 9:00”.',
            'Une tâche avec une heure passe « En retard » dès que l\'heure est dépassée, sans attendre le lendemain. Sans heure, rien ne change : elle passe en retard le lendemain.',
            'À la même date, les tâches avec une heure passent avant les autres, dans l\'ordre des heures (tri « Par échéance » et écran « Agenda »).',
            'Une tâche qui se répète garde son heure à chaque fois ([[repeter]]).',
            'Le lien public montre l\'heure, jamais les rappels.',
          ] },
          'Dès que la tâche a une date, « Rappel » propose une liste, la même pour les tâches, les cartes des projets et les rendez-vous. Avec une heure : « Aucun » (au départ), « À l\'heure », 15 ou 30 min avant, 1 h ou 2 h avant, ou « La veille (24 h avant) ». Avec une date seulement : “la veille à 18:00” ou “le jour même à 8:00”. Chaque tâche a ses propres rappels.',
          { ul: [
            'Deux rappels au plus : sous le premier, touchez « Deuxième rappel » (par exemple “la veille” et “à l\'heure”). Le libellé devient « Rappels », chaque ligne a son bouton « Retirer », et ils sont rangés du plus tôt au plus tard à l\'enregistrement. Le choix de l\'autre rappel est grisé ; deux rappels qui tombent au même moment ne sont pas acceptés.',
            '« Personnalisé… », en bas de la liste, ouvre « Rappel personnalisé » : « Avant l\'échéance » (de 5 min à 7 jours : des heures, puis des minutes de 5 en 5) ou « Heure précise » (le jour même, la veille ou jusqu\'à 7 jours avant, à l\'heure de votre choix). Sans heure, seule « Heure précise » existe. Un aperçu donne le moment du rappel ; rien n\'est changé avant « OK », et « Annuler » ou la flèche ramènent à l\'échéance. Aucun clavier ne s\'ouvre tout seul.',
            'La ligne « Échéance » de la fiche les résume : “mer. 25 nov. · 18:00 · rappels la veille et à l\'heure”.',
          ] },
          { ul: [
            'Chaque rappel est une notification ([[notifications]]) : il arrive dans la page Notifications, et sur vos appareils où les notifications sont activées. Il part vers la personne à qui la tâche est attribuée ([[attribuer]]) ; si elle n\'est attribuée à personne, vers tous les membres de la liste. Sur un appareil, le deuxième rappel remplace le premier ; la page Notifications garde les deux.',
            'Chaque rappel ne part qu\'une fois. Si vous changez la date, l\'heure ou les rappels, ils partiront aux nouveaux moments, jamais pour un moment déjà passé. Une tâche cochée n\'envoie rien.',
            'Une tâche qui se répète ([[repeter]]) : les rappels valent pour chaque fois (“la veille à 9:00” de chaque fois). Seule l\'échéance en cours a des rappels : pour une tâche de chaque jour, “2 jours avant” ne partirait jamais, et l\'aperçu de « Rappel personnalisé » le dit. « Passer cette fois » passe aussi ses rappels.',
            'Ils suivent vos réglages : catégorie « Échéances », liste dont vous avez coupé les notifications.',
            'Si le serveur était arrêté au moment prévu, le rappel part encore dans la demi-heure qui suit ; après, il est abandonné.',
            'Si les notifications sont désactivées sur le serveur, les rappels arrivent seulement dans la page Notifications.',
          ] },
        ],
      },
      {
        id: 'repeter',
        title: 'Tâches qui se répètent',
        blocks: [
          'Dans une liste de tâches où l\'échéance est activée ([[modifier]]), la fiche d\'une tâche propose « Se répète » : « Jamais », ou « Tous les » suivi d\'un nombre de jours, de semaines, de mois ou d\'ans. Choisissez l\'unité dans la liste, puis le nombre avec − et + (ou touchez le nombre pour l\'écrire) : de 1 à 365 jours, 1 à 52 semaines, 1 à 24 mois, 1 à 10 ans. Une unité choisie part de 1 (« Chaque jour », « Chaque semaine »…) ; changer d\'unité garde le nombre s\'il est permis, sinon le plus grand permis.',
          { ul: [
            'Semaines : touchez les jours voulus (Lu, Ma, Me, Je, Ve, Sa, Di), au moins un. Par exemple, chaque semaine, lundi et jeudi, pour sortir les poubelles ; ou toutes les 3 semaines, le lundi et le jeudi.',
            'Mois : choisissez le jour (le 5 de chaque mois, ou tous les 6 mois, le 15). Le 31 tombe le dernier jour des mois plus courts.',
            'Ou, avec « Un jour de la semaine » : le 1er, 2e, 3e, 4e ou dernier lundi, mardi… du mois (“Le 1er lundi de chaque mois”, “Le dernier vendredi de chaque mois”). Au départ, Listo propose celui de l\'échéance.',
            'Ans : le même jour et le même mois que l\'échéance (chaque année, tous les 2 ans…). Un 29 février tombe le 28 les autres années.',
            'Les semaines, les mois et les années se comptent à partir de l\'échéance : toutes les 3 semaines, c\'est la semaine de l\'échéance, puis trois semaines plus tard, et ainsi de suite.',
            'Une phrase sous le choix résume la règle, par exemple : Chaque lundi et jeudi, Tous les 3 jours, Tous les 6 mois, le 15. Si la tâche n\'a pas encore d\'échéance, ou si elle ne tombe pas sur la règle, Listo pose la prochaine date tout seul.',
            'Sur la ligne, une pastille montre la répétition (par exemple ↻ Lu, Je, ↻ 3 sem. · Lu, ↻ 6 mois · Le 15).',
          ] },
          'Quand vous cochez une tâche qui se répète, elle ne va pas dans « Terminés » : elle revient aussitôt, décochée, à sa date suivante. Un message dit « Prochaine fois : » et la date ; « Annuler » remet l\'ancienne date. Une tâche faite en retard revient à la prochaine date à venir, jamais déjà en retard. Cela marche pareil depuis l\'« Agenda » et hors ligne.',
          '« Passer cette fois », dans la fiche, avance à la date suivante sans cocher la tâche (une semaine où il n\'y a rien à faire). Les autres le voient comme une modification.',
          'Pour arrêter : « Se répète », « Jamais » (ou effacez l\'échéance, ou supprimez la tâche).',
        ],
      },
      {
        id: 'attribuer',
        title: 'Attribuer une tâche',
        blocks: [
          'Dans une liste de tâches, le propriétaire active « Attribution » dans « Options des éléments » ([[modifier]]). La fiche d\'une tâche propose alors « Pour » : « Personne », « Moi », une autre personne qui peut modifier la liste, ou « Plusieurs personnes… ».',
          { ul: [
            'Sur la ligne, une pastille dit à qui est la tâche : « Moi » (en bleu) ou le prénom.',
            '« Trier la liste », « Par personne » : les tâches de « Moi » d\'abord, puis celles de chacun, puis celles de « Personne ».',
            'L\'« Agenda » propose « Toutes » ou « Les miennes » ([[echeances]]).',
            'Une tâche qui se répète garde la même personne quand elle revient (sauf « Chacun son tour… »).',
            'Si la personne quitte la liste, en est retirée ou passe en « Lecture seule », ses tâches reviennent à « Personne » (à plusieurs ou à tour de rôle : elle est retirée du groupe ou du tour ; s\'il ne reste qu\'une personne, la tâche est à elle seule).',
            'Le lien public ne montre jamais à qui est une tâche.',
          ] },
          '« Plusieurs personnes… » : touchez les prénoms (au moins deux). La tâche est à chacune : elle apparaît dans « Les miennes » de chacune, compte dans son résumé de 8 h et lui envoie ses rappels. La première qui la coche la termine pour tout le monde. Sur la ligne : “Moi, Léa”, ou “Léa +2”.',
          '« Chacun son tour… », pour une tâche qui se répète ([[repeter]]) : touchez les prénoms dans l\'ordre du tour (1, 2, 3…). La tâche est à une personne à la fois (la pastille montre son prénom). Quand quelqu\'un la coche, elle revient à sa date suivante pour la personne qui suit, dans l\'ordre, celle qui l\'a cochée : si Marc fait celle de Léa, la suivante est pour Zoé. Le message dit “Prochaine fois : lun. 17 nov. · Zoé”. « Passer cette fois » garde la même personne. Si la tâche ne se répète plus, elle reste à la personne de cette fois.',
          'Quand quelqu\'un vous attribue une tâche, ou quand c\'est votre tour, la notification « Modifications » le dit (“C\'est votre tour dans « Maison »”) ([[notifications]]).',
        ],
      },
      {
        id: 'quantite',
        title: 'Saisir la quantité avec le nom',
        blocks: [
          'Dans une liste de courses (seulement), écrivez la quantité au début du nom, ou à la fin avec un x : Listo la range dans le champ « Quantité ».',
          { ul: [
            '6 oeufs : oeufs, quantité 6.',
            '2 kg de pommes, ou 2 kg pommes : pommes, quantité 2 kg. Pareil avec 500 g farine, 1,5 L lait, 3 sachets de levure ou 4 paquets de riz.',
            'oeufs x6 : oeufs, quantité 6.',
            'Dans le doute, tout reste le nom : 7up, tarte 6 parts, 2 en 1 shampoing. Pour qu\'un nombre ne soit jamais lu, écrivez-le après le nom (shampoing 2 en 1).',
            'Ça marche aussi avec plusieurs articles d\'un coup (6 oeufs, 2 kg pommes ; lait). Si Listo s\'est trompé, corrigez dans la fiche de l\'article.',
            'Dans une liste de tâches, le nombre fait partie du nom (3 appels à passer) : rien n\'est lu ; la quantité se règle dans la fiche. Pas de quantité dans une liste d\'envies.',
          ] },
        ],
      },
      {
        id: 'plusieurs',
        title: 'Ajouter plusieurs articles d\'un coup',
        blocks: [
          'Dans une liste de courses, séparez les noms par des virgules, des points-virgules ou des retours à la ligne, puis touchez « + » : par exemple, lait, pain ; 6 oeufs ajoute trois lignes. Dans une liste de tâches, séparez-les par des points-virgules ou des retours à la ligne seulement : une virgule reste dans le nom de la tâche (Appeler Marc, pour le devis reste une seule tâche). Vous pouvez aussi coller une liste copiée depuis vos notes.',
          { ul: [
            'Une virgule entre deux chiffres ne sépare rien : 1,5 L de lait reste une seule ligne.',
            '20 lignes au plus à la fois. Au-delà, ou si un nom est trop long, rien n\'est ajouté et un message le dit.',
            'Dans une liste de courses, Listo demande le rayon de chaque nouvel article, l\'un après l\'autre. Si vous fermez une de ces fenêtres, rien n\'est ajouté et le texte reste dans le champ.',
            'Avec plusieurs lignes, la liste reste affichée, même réglée sur « Ouvrir la fiche ». Cela marche aussi sans réseau.',
            'Dans une liste d\'envies, le texte n\'est jamais découpé : un souhait à la fois.',
          ] },
        ],
      },
      {
        id: 'dictee',
        title: 'Dicter au lieu de taper',
        blocks: [
          'La « Dictée vocale » écrit ce que vous dites. Elle est désactivée au départ : activez-la pour vous dans Réglages, « Fonctions », groupe « Saisie ». Une feuille dit d\'abord où va votre voix ; « Activer » confirme. Le choix vaut pour tous vos appareils, mais le micro n\'apparaît que sur un navigateur qui sait reconnaître la voix (Safari sur iPhone, Chrome sur Android et sur ordinateur, Edge) ; ailleurs, la ligne est grisée : « Non disponible sur ce navigateur ».',
          { ul: [
            'Dans une liste (courses, tâches ou envies) : touchez le micro au bout du champ d\'ajout, avant « Scanner un produit » dans une liste de courses. Le micro devient rouge, le champ prend un liseré rouge et « Je vous écoute… » s\'affiche au-dessus : parlez, le texte s\'écrit dans le champ. L\'écoute s\'arrête toute seule après un silence, ou d\'un appui sur le micro ou sur « Je vous écoute… ».',
            'Rien n\'est ajouté avant « + » (ou Entrée) : relisez, corrigez si besoin en touchant le champ, puis « + ». Dans une liste de courses ou de tâches, “3 articles seront ajoutés” prévient quand le texte dicté en donne plusieurs (comme à la main : virgules, points-virgules et retours à la ligne dans une liste de courses, sans les virgules dans une liste de tâches : [[plusieurs]]) ; une liste d\'envies garde un seul souhait.',
            'Le clavier ne s\'ouvre pas pour dicter, et la dictée ne met jamais le curseur dans le champ.',
            'Note rapide : sur l\'écran « Notes », le micro juste avant « + » (lu « Dicter une note ») ; sur ordinateur, le micro à côté de « Nouvelle note », en bas du menu de gauche des écrans des notes. Il n\'y a pas de dictée sur l\'Accueil : son « + » de la tuile « Notes » ouvre une note à écrire. La feuille « Note dictée » écoute tout de suite et montre le texte. Un appui sur le grand micro arrête, un autre reprend (« Touchez pour reprendre ») : le texte s\'ajoute à la suite. « Enregistrer la note » (grisé pendant l\'écoute et tant que rien n\'est dit) crée une note sans titre, dont les premiers mots servent de titre ; « Note créée » s\'affiche, avec « Ouvrir ». « Annuler » ne garde rien.',
            'Dans une note ou une description de carte ouverte, il n\'y a pas de micro : celui du clavier du téléphone suffit.',
            'Hors ligne, le micro est grisé et barré, car la reconnaissance de la voix passe par Internet ; un appui dit « Dictée indisponible hors ligne ». Une note dictée déjà écrite s\'enregistre, elle, même hors ligne.',
            'La première fois, le téléphone (ou le navigateur) demande l\'autorisation d\'utiliser le micro. Si elle est refusée, un message le dit (« Accès au micro refusé. ») : autorisez le micro pour Listo dans les réglages du téléphone ou du navigateur. Listo ne réessaie jamais tout seul.',
          ] },
          { sub: 'Où va votre voix' },
          'Pour transformer la voix en texte, c\'est le navigateur qui l\'envoie au service de reconnaissance de son éditeur : Apple (iPhone, Safari), Google (Android, Chrome) ou Microsoft (Edge). Listo ne reçoit jamais votre voix et n\'en garde aucun enregistrement : seulement le texte, quand vous l\'ajoutez ou l\'enregistrez, comme si vous l\'aviez tapé. C\'est la quatrième exception au principe “aucune donnée envoyée ailleurs que sur votre serveur”, après la vérification de version, le mode scan et les notifications ([[limites]]) ; désactivée au départ, elle ne concerne que les personnes qui l\'activent.',
        ],
      },
      {
        id: 'scan',
        title: 'Scanner un code-barres',
        blocks: [
          'Dans une liste de courses, le bouton code-barres à côté du champ d\'ajout (« Scanner un produit ») ouvre l\'appareil photo ou la photothèque du téléphone. Photographiez le code-barres d\'un produit : Listo le lit sur le téléphone (la photo n\'est jamais envoyée).',
          { ul: [
            'Un article de la liste porte déjà ce code : Listo propose de le cocher.',
            'Un article d\'une autre de vos listes le porte : Listo reprend son nom (« Produit connu »).',
            'Sinon, Listo cherche le nom du produit dans Open Food Facts ; vous pouvez le corriger, puis « Ajouter à la liste ».',
            'Ce bouton n\'existe que si le mode scan est activé sur votre serveur (réglage `LISTO_PRODUCT_LOOKUP`, [[variables]]).',
          ] },
        ],
      },
      {
        id: 'photo',
        title: 'Ajouter une photo',
        blocks: ['Dans la fiche d\'un article, « Ajouter une photo » prend une photo ou en choisit une. Elle est réduite sur le téléphone avant l\'envoi, et ses informations cachées (lieu, appareil) sont retirées par le serveur. La photo est facultative ; seuls les membres de la liste la voient (et les visiteurs d\'un lien public valable). Un assistant IA peut la regarder, et ajouter la photo d\'un élément qui n\'en a pas ([[claude-listes]]).'],
      },
      {
        id: 'tri',
        title: 'Groupes, tri et compteur',
        blocks: [{ ul: [
          'Touchez l\'en-tête d\'un rayon (ou d\'un magasin, ou d\'une priorité) pour le replier ou le déplier. Le chevron au bout de la ligne, sous le titre de la liste (« Tout replier », puis « Tout déplier »), agit sur tous les groupes, et sur les sous-tâches ([[sous-taches]]).',
          '« Listes » se trie par date ou par ordre alphabétique (bouton en haut).',
          'Sur le téléphone, sous le titre de « Listes », « Toutes », « Courses », « Tâches » ou « Envies » n\'affiche que les listes de ce type. Le dernier choix est retenu sur ce téléphone : la flèche « < » d\'une liste y ramène ; le bouton « Listes » de la barre de menu et le titre de la tuile « Listes » ouvrent toujours « Toutes ». Sur ordinateur, le type se choisit dans le menu de gauche ([[ordinateur]]).',
          'Dans une liste de courses, « Trier la liste » propose « Par rayon » (« Par magasin » pour un magasin « Multi ») ou « Ordre alphabétique » : les articles sont alors à plat, sous « À acheter ». Le rayon de chaque article est gardé.',
          'Dans une liste de tâches, « Trier la liste » propose « Ordre alphabétique », « Par priorité », « Par échéance » et « Par personne », selon les options de la liste.',
          'Le tri choisi ne vaut que pour vous, sur ce téléphone : il ne change rien pour les autres, et il est permis en lecture seule.',
          '« X/Y » donne le nombre d\'articles restants sur le total, sur chaque carte et en tête de chaque groupe. Une tâche principale qui a des sous-tâches n\'est pas comptée : ses sous-tâches le sont ([[sous-taches]]).',
          'Dans une liste ouverte, sous le titre, une petite barre montre la part déjà cochée, suivie du même « X/Y » (sur ordinateur, “5/6 restants”). Quand tout est coché, la barre devient verte et une coche s\'ajoute. La recherche et les groupes repliés ne changent pas ces nombres.',
        ] }],
      },
      {
        id: 'recherche',
        title: 'Rechercher',
        blocks: [{ ul: [
          'Touchez la loupe ronde, en bas à droite : le champ s\'ouvre sous le titre, prêt à écrire, et ne bouge pas quand le clavier s\'ouvre. Dans une liste, elle flotte au-dessus de la barre d\'ajout, et se cache pendant que vous y écrivez.',
          'Dans une liste, « Rechercher dans la liste » cherche dans le nom des articles, pas dans les notes. La barre d\'ajout se cache pendant la recherche.',
          'Sur « Listes », « Rechercher une liste » cherche dans le titre des listes du type choisi (« Toutes » pour tout voir), celles partagées avec vous comprises.',
          'Dans l\'« Agenda » (vue « Liste »), « Rechercher une tâche » cherche dans le nom des tâches.',
          'Majuscules et accents ne comptent pas : “eclair” trouve “Éclair”. Le texte trouvé est surligné, et le nombre de résultats s\'affiche.',
          'Les articles cochés trouvés restent visibles, barrés, dans « Dans le panier ». Vous pouvez cocher, ouvrir ou supprimer un article depuis les résultats.',
          'La touche “rechercher” du clavier ferme le clavier et garde la recherche ; « Effacer la recherche » la vide. Pour refermer : la croix du champ, la loupe retouchée ou le bouton Retour du téléphone ; si vous touchez ailleurs sans avoir rien tapé, elle se referme d\'elle-même. Changer de liste ou quitter l\'écran la vide aussi.',
          'La recherche ne change rien à la liste ni pour les autres. Elle marche hors ligne, et aussi en lecture seule.',
        ] }],
      },
      {
        id: 'echeances',
        title: 'Se déplacer : Accueil, Agenda',
        blocks: [
          'Listo s\'ouvre sur l\'« Accueil » (sauf si vous l\'avez désactivé, voir plus bas) : « Bonjour » et votre prénom, la date du jour, la pastille d\'état et la cloche des notifications (avec le nombre de non lues : [[notif-page]]), puis des tuiles qui montrent d\'un coup d\'œil ce qui attend. Toucher une tuile ailleurs que sur ses lignes et son « + » fait comme son titre : elle ouvre son écran. Elles marchent hors ligne et se mettent à jour toutes seules.',
          { ul: [
            'Tuile « Agenda », en tête et sur toute la largeur du téléphone : « En retard », « Aujourd\'hui » et « Plus tard » côte à côte, chacun avec son nombre de tâches au-dessus, les mêmes que dans l\'« Agenda » (avec son choix « Toutes » ou « Les miennes »). Un nombre ouvre l\'« Agenda » à cet endroit, en vue « Liste » ; sans tâche à faire : « Aucune échéance ». Dessous, « Rendez-vous du jour » : les deux prochains rendez-vous d\'aujourd\'hui, avec leur heure et leur lieu ([[rendez-vous]]). C\'est la tuile de départ : ce qu\'elle compte et ce qu\'elle montre dessous se choisissent (voir plus bas). Son « + », au bout du titre, ouvre la feuille « Nouveau rendez-vous » du jour, sans quitter l\'Accueil. Elle n\'est pas là si vous avez désactivé l\'« Agenda » (voir plus bas).',
            'Tuile « Listes » : une ligne par type de liste que vous avez (« Courses », « Tâches », « Envies »), avec le nombre de listes, et un point bleu si l\'une d\'elles a des nouveautés. Le titre de la tuile ouvre « Listes » sur « Toutes » ; une ligne ouvre « Listes » sur ce type ; sans liste : « Aucune liste ». Son « + », au bout du titre, ouvre « Nouvelle liste » par-dessus l\'Accueil (la croix ramène à l\'Accueil). Ou, à votre choix, jusqu\'à quatre listes choisies (voir plus bas).',
            'Tuile « À offrir », sur toute la largeur, seulement si vous réservez un souhait ou participez à un cadeau : le nombre de cadeaux encore à acheter (au bout du titre, qui ouvre la page « À offrir » : [[a-offrir]]) et les trois derniers réservés pas encore achetés (“Pour Zoé · réservé”) ; une ligne ouvre le souhait dans sa liste. Quand tout est acheté : « Tout est acheté ».',
            'Tuile « Notes » : le nombre de vos notes (au bout du titre), puis son « + », qui ouvre une nouvelle note, le curseur dans le texte ([[notes]]) ; dessous, les trois dernières modifiées, cinq sur ordinateur (une ligne ouvre la note) ; sans note : « Aucune note ». Pas de dictée sur l\'Accueil : elle se trouve sur l\'écran « Notes » ([[dictee]]).',
            'Tuiles « Une liste » et « Une note », si vous en avez ajouté (voir plus bas). « Une liste » porte le nom et l\'icône de la liste (le titre l\'ouvre), puis ses premiers éléments à faire, dans l\'ordre de la liste : un appui sur un élément le coche tout de suite, avec « Annuler » (une tâche qui se répète passe à sa date suivante) ; « 3 autres » ouvre la liste ; quand il ne reste rien : « Tout est fait » (« Tout est dans le panier » pour des courses). Son « + » ouvre la liste, le curseur dans le champ d\'ajout. En « Lecture seule », les éléments n\'ont pas de case et ouvrent la liste. « Une note » montre le titre de la note et le début de son texte, sans mise en forme ; la toucher ouvre la note.',
            'Tuile « Compte » : « Mon compte », « Notifications » (la page Notifications, comme la cloche) et « Réglages ». Pour l\'Admin, quand la connexion par un fournisseur d\'identité est activée, « Demandes de compte » apparaît avec leur nombre s\'il y en a en attente.',
            'Le titre d\'une tuile ouvre l\'écran entier. Le petit « + » rond au bout du titre des tuiles « Agenda », « Listes » et « Notes » (et de « Projets » en « Un projet », voir plus bas) ajoute sans passer par l\'écran : « Nouveau rendez-vous », « Nouvelle liste », « Nouvelle note », « Nouvelle carte dans … ». Il n\'apparaît que pour ce que vous pouvez faire. Une adresse inconnue mène aussi à l\'Accueil (Accueil désactivé : au premier écran choisi) ; un lien vers une liste ouvre toujours cette liste.',
          ] },
          'Sur le téléphone, la barre de menu, en bas de l\'écran, mène aux écrans principaux : « Accueil », « Agenda », « Listes », « Notes » et « Réglages » (quatre boutons, sans « Accueil », quand l\'Accueil est désactivé ; six, avec « Projets », quand vous avez activé les projets : [[projets-activer]] ; un de moins, sans « Agenda », si vous l\'avez désactivé : voir plus bas) ; elle descend jusqu\'au trait du bas de l\'iPhone. Au départ, elle n\'est pas sur l\'Accueil, dont les tuiles mènent déjà partout ; pour l\'y mettre aussi, activez « Barre de menu sur l\'Accueil » (voir plus bas). Quand tout l\'Accueil tient dans l\'écran, il ne défile pas (et ne rebondit pas) ; sinon, il défile normalement. La loupe ronde, juste au-dessus à droite, ouvre la recherche (pas sur « Réglages », ni dans la vue « Calendrier » de l\'« Agenda »). Pour créer une liste : « + », en haut à droite de « Listes » (ou le « + » de la tuile « Listes » de l\'Accueil). La flèche « < », en haut à gauche d\'un écran, mène à son écran parent, d\'où qu\'il ait été ouvert : d\'une liste ou d\'« À offrir » à « Listes », d\'une note à « Notes », d\'un projet à « Projets », d\'une carte, des réglages ou des cartes supprimées d\'un projet à ce projet, de « Mon compte », de l\'aide ou d\'une page des Réglages à « Réglages », de « Mot de passe », de la double authentification ou des « Assistants IA » à « Mon compte », et de la page Notifications au premier écran. Le bouton Retour du téléphone (Android) ou du navigateur, lui, revient à l\'écran précédent. Dans Listo posé sur l\'écran d\'accueil de l\'iPhone, sans bouton Retour, la flèche ramène à un écran de la barre de menu en deux appuis au plus.',
          { ul: [
            'L\'« Agenda » (qui s\'appelait « Échéances » jusqu\'au 1er décembre 2026) réunit vos rendez-vous ([[rendez-vous]]) et les tâches à faire qui ont une échéance, dans toutes vos listes de tâches où l\'option « Échéance » est activée. Jamais les listes d\'envies ni de courses. Il peut aussi montrer les cartes datées d\'un projet, si vous l\'avez choisi pour ce projet ([[projets-echeances]]). Deux vues : « Liste » et « Calendrier ». Sur le téléphone, ce sont les deux icônes en haut à droite, juste avant le « + » : des lignes pour « Liste », un calendrier pour « Calendrier » (sur un petit écran où la cloche est aussi en haut, un seul bouton rond, celui de l\'autre vue). La vue choisie est retenue sur l\'appareil.',
            'Vue « Liste » : « En retard », « Aujourd\'hui », « Demain », « Cette semaine », puis « Plus tard ».',
            'Vue « Calendrier » : le mois, la semaine commençant le lundi ; les flèches changent de mois, « Aujourd\'hui » revient au jour même (cerclé). Sous chaque jour, trois petits repères au plus : un point rond pour un rendez-vous, un carré gris pour une tâche ou une carte, un carré rouge pour ce qui est en retard ; la légende est sous le mois. Touchez un jour (il devient plein) : ce qu\'il y a ce jour-là s\'affiche dessous, avec les mêmes lignes que la vue « Liste » ; un jour vide dit « Rien ce jour-là ». Au clavier, les flèches passent d\'un jour à l\'autre. Sur ordinateur, le mois est à gauche et le jour choisi à droite.',
            'Chaque ligne montre la tâche, sa liste, sa priorité, sa date et son heure. Touchez la case pour la cocher (si vous pouvez modifier la liste) : elle quitte l\'écran, « Annuler » la remet ; une tâche qui se répète reste, à sa date suivante ([[repeter]]). Touchez la ligne pour ouvrir la tâche dans sa liste.',
            'Si une de vos listes a l\'attribution activée, « Toutes » ou « Les miennes » choisit ce qui s\'affiche ; « Les miennes » ne garde que les tâches qui vous sont attribuées ([[attribuer]]). Sur le téléphone, c\'est le bouton rond « personne », en haut, à gauche des vues : touché, il devient bleu et ne garde que les vôtres, et le bandeau « Seulement les miennes » le rappelle sous le titre, dans les deux vues ; « Tout afficher », dans ce bandeau (ou le même bouton), montre de nouveau tout. Le choix est retenu sur l\'appareil.',
            '« Agenda » porte deux nombres : en rouge, en haut à gauche de l\'icône, les tâches en retard ; en vert, en haut à droite, celles du jour. Chacun n\'apparaît que s\'il y en a. Les tâches attribuées à quelqu\'un d\'autre ne comptent pas. Les cartes des projets montrés dans l\'« Agenda » comptent de même (les vôtres et celles de personne), et les rendez-vous du jour dans le nombre vert.',
            'L\'écran marche hors ligne, comme les listes. Sur ordinateur, « Agenda » est dans le menu de gauche, avec les mêmes nombres au bout de la ligne (le rouge, puis le vert), et « Liste » et « Calendrier » sont à côté de « Toutes » et « Les miennes ». Un ancien lien vers « Échéances » ouvre l\'« Agenda ».',
          ] },
          { sub: 'Choisir ses tuiles et leur contenu, ou désactiver l\'Accueil' },
          'Réglages, « Accueil » (la première ligne de « Général ») règle l\'Accueil de votre compte, aussi hors ligne. Le téléphone et l\'ordinateur ont chacun leur Accueil, sans rien en commun : en haut de l\'« Aperçu », « Accueil réglé » choisit « Téléphone » ou « Ordinateur » (au départ, l\'appareil que vous tenez). Ce que vous changez ne vaut que pour cet Accueil-là, sur tous vos téléphones ou sur tous vos ordinateurs ; l\'autre ne bouge pas. Au départ, l\'Accueil de l\'ordinateur est celui d\'avant, tiré de celui du téléphone. « Afficher l\'Accueil », le premier écran et « Barre de menu sur l\'Accueil » valent pour les deux. Sous « Afficher l\'Accueil », « Barre de menu sur l\'Accueil » (désactivée au départ) met aussi la barre de menu sur l\'Accueil du téléphone, « Accueil » sélectionné, sans loupe : les boutons « Agenda », « Listes », « Notes »… y sont alors à portée de main, et la dernière tuile s\'arrête toujours au-dessus de la barre. Sur ordinateur, l\'interrupteur est là aussi, mais l\'écran garde son menu de gauche ; seule la tuile « Compte » masquée s\'y voit.',
          { ul: [
            '« Aperçu » : l\'Accueil en petit, avec ses tuiles dans leur ordre et leur largeur. Deux tuiles « Moitié » qui se suivent partagent une ligne ; une tuile « Moitié » seule sur sa ligne prend toute la largeur (un pointillé le montre, avec « Seule sur sa ligne : prend toute la largeur »). Sur le téléphone, une tuile « Un projet » prend toujours toute la largeur : un cadenas le montre. L\'Accueil de l\'ordinateur se dessine sur sa grille de trois colonnes, chaque tuile sur exactement le nombre de colonnes choisi. « À offrir » y est toujours, avec « si un cadeau est réservé » tant que vous n\'en avez pas réservé (sur l\'Accueil, elle n\'apparaît qu\'avec un cadeau réservé). Une tuile qui ne s\'affiche pas en ce moment (liste, note ou projet que vous ne voyez plus) a un bord en pointillé.',
            'Tout se règle dans l\'« Aperçu », sur le téléphone comme sur l\'ordinateur, pour l\'un ou l\'autre Accueil. Touchez une tuile pour la sélectionner : ses réglages s\'affichent juste dessous, dans l\'aperçu. D\'abord une barre avec son nom, « Largeur » (« Moitié » ou « Pleine largeur » pour le téléphone ; « 1 colonne », « 2 colonnes » ou « 3 colonnes » pour l\'ordinateur), les flèches « Avant » et « Après », qui la déplacent d\'une place, et « Retirer » ; puis, dessous, ce que montre la tuile (voir plus bas). Chaque choix s\'applique tout de suite. Touchez de nouveau la tuile pour la désélectionner. Vous pouvez aussi glisser une tuile pour la déplacer ; au clavier, sélectionnez-la (Entrée), puis les flèches la déplacent, et Échap la désélectionne.',
            '« Ajouter », avec son +, en haut de l\'aperçu, ouvre « Ajouter une tuile » : les tuiles retirées (« Masquée : elle revient à sa place »), « Une liste », « Une note », « Projets » (quand vous avez activé les projets) et, pour l\'ordinateur, « Emplacement vide » ; choisissez, puis « Ajouter ». Une tuile retirée revient à sa place, avec ses réglages ; une nouvelle tuile s\'ajoute après les autres de sa sorte ; un emplacement vide se place juste après la tuile sélectionnée. La tuile ajoutée est sélectionnée, ses réglages ouverts dessous. Jusqu\'à six tuiles de chaque sorte, sur chaque Accueil. Un emplacement vide (six au plus) n\'existe que sur l\'ordinateur : une case vide, pour aérer l\'Accueil ou laisser une place libre ; il se déplace et s\'élargit comme une tuile.',
            '« Retirer » enlève la tuile sélectionnée de l\'Accueil. « Agenda », « Listes », « Notes », « À offrir », « Compte » et la dernière tuile « Projets » sont seulement masquées : « Ajouter » les remet. Une tuile « Une liste » ou « Une note », une tuile « Projets » de plus et un emplacement vide disparaissent ; quand vous retirez la première tuile « Projets » alors qu\'il y en a plusieurs, la suivante prend sa place. Une tuile « Projets » masquée disparaît dès qu\'une autre tuile « Projets » est affichée : son projet redevient libre pour les autres tuiles. Sans la barre de menu sur l\'Accueil, « Retirer » est grisé pour la tuile « Compte » : c\'est elle qui mène aux Réglages. Activer « Barre de menu sur l\'Accueil » la masque d\'office, puisque la barre mène aux Réglages ; « Ajouter » peut la remettre. Désactiver la barre la ramène, à sa place. Si toutes les tuiles sont retirées, l\'Accueil dit « Aucune tuile affichée », avec « Choisir les tuiles », qui ouvre ce réglage.',
            'L\'Accueil suit l\'ordre de l\'aperçu ; sur le téléphone, une tuile « Moitié » restée seule sur sa ligne prend toute la largeur (sur ordinateur, elle garde sa colonne). Au départ : « Agenda », « Listes » et « Notes », « À offrir », « Compte », puis « Projets » ; « Agenda », « À offrir » et « Projets » en pleine largeur, « Listes », « Notes » et « Compte » en moitié : l\'Accueil d\'avant. Sur ordinateur, au départ, « Moitié » y vaut une colonne et « Pleine largeur » deux, dans la grille de trois colonnes (quelle que soit la largeur de la fenêtre). Chaque tuile garde exactement la largeur choisie : quand une tuile de deux colonnes ne tient pas au bout d\'une ligne, elle commence la ligne suivante et la case restée libre reste vide, la dernière ligne comprise. Pour la remplir, déplacez une tuile, changez une largeur ou ajoutez un emplacement vide ailleurs. Une tuile de deux colonnes ou plus montre ce que montre une tuile en pleine largeur. Son contenu s\'y range sur deux ou trois colonnes, à lire colonne par colonne : plus de lignes à la fois, sans place perdue. Les colonnes se partagent la largeur ; « N autres » ou « Tous les projets » prend la dernière case, jamais une ligne entière. La tuile montre au moins le nombre de lignes prévu, puis remplit les cases (« 8 éléments » sur deux colonnes : 9 éléments et « N autres »). Seule la tuile « Une note » garde son texte sur toute la largeur. Au départ, sur trois colonnes : « Agenda » et « Listes », puis « Notes » et « À offrir », puis « Compte » et « Projets ».',
            'Tuile « Une liste » : la liste (une de vos listes de courses ou de tâches, jamais une liste d\'envies ; une liste déjà sur une autre tuile est grisée) et « Éléments affichés », 3, 5 ou 8 (5 au départ). Tuile « Une note » : la note, la plus récemment modifiée d\'abord. Une liste ou une note que vous ne voyez plus (quittée, supprimée, fonction désactivée) : la tuile est cachée, sans que rien soit perdu (« Liste plus disponible : tuile cachée » dans l\'aperçu).',
          'Tuile « Agenda » : « Afficher » « Rendez-vous » et « Tâches et cartes » (au moins un des deux) ; « Les trois nombres », à activer ou désactiver ; « En dessous » : « Rien », « Les rendez-vous du jour » (au départ), ou « Les prochains », 2, 3 ou 5, rendez-vous, tâches et cartes mêlés, par date et heure, avec le jour au début de la deuxième ligne (“Aujourd\'hui · Cabinet Dr Martin”, “Jeu. 26 nov. · École Jules-Ferry”). Avec « Rendez-vous » seulement, les nombres deviennent « Aujourd\'hui », « Demain » et « Plus tard » (un rendez-vous n\'est jamais en retard). Avec « Tâches et cartes » seulement, ils ne comptent que les tâches et les cartes, et « Les rendez-vous du jour » devient « Les tâches du jour ». Avec « Rien » dessous, les trois nombres restent affichés. En moitié, les trois nombres sont l\'un sous l\'autre, et chaque ligne dessous tient sur une ligne. Le nombre d\'« Agenda » dans la barre de menu, le résumé du matin et l\'écran « Agenda » ne changent pas.',
          'Tuile « Listes » : « Par type » (Courses, Tâches, Envies ; au départ) ou « Des listes choisies » : cochez jusqu\'à quatre de vos listes ; la tuile les montre dans l\'ordre de l\'écran « Listes », chacune avec son icône et le nombre de choses qui restent. Une liste que vous ne voyez plus disparaît de la tuile ; s\'il n\'en reste aucune, la tuile revient à « Par type ».',
          'Tuiles « Notes » et « À offrir » : combien de lignes, 2, 3 ou 5 (au départ, trois notes, cinq sur ordinateur, où il y en a toujours deux de plus ; et trois cadeaux). Tuile « Compte » : la largeur seulement.',
            'Tuile « Projets » (quand vous avez activé les projets) : après la largeur, ce que montre la tuile. « Mes cartes » (au départ) : vos trois cartes les plus urgentes, tous projets confondus. « Mes projets » : une ligne par projet, la plus récente activité d\'abord, avec le nombre de cartes, celles pour vous et celles en retard (en rouge), ou « lecture seule » ; au-delà de trois projets, les deux premiers et « Tous les projets ». « Un projet », choisi dans la liste de vos projets : le titre de la tuile est son nom (il ouvre le projet), puis ses colonnes avec leur nombre de cartes (sur deux lignes au plus, “+2” pour les autres) et vos deux cartes les plus urgentes de ce projet ; toucher une colonne ouvre le projet sur cette colonne (sur ordinateur, elle vient en vue), “+2” ouvre le projet ; sans carte pour vous dans ce projet, toutes ses colonnes sont montrées. Si vous pouvez y créer des cartes (pas en « Lecture seule »), un « + » au bout du titre (lu “Nouvelle carte dans Travaux maison”) ouvre le projet sur sa première colonne, le champ d\'ajout prêt, curseur dedans. « Mes cartes » et « Mes projets » n\'ont pas de « + ». Si vous ne voyez plus ce projet (quitté, supprimé, projets désactivés), la tuile revient d\'elle-même à « Mes cartes ». En moitié : deux cartes (ou deux projets), plus courtes.',
            'Plusieurs tuiles « Projets » : « Ajouter », puis « Projets », en ajoute une, jusqu\'à six en tout, chacune avec son contenu et sa largeur ; elle commence sur le premier choix libre. « Mes cartes » et « Mes projets » vont sur une seule tuile chacun, et chaque tuile « Un projet » montre un projet différent : un choix déjà pris par une autre tuile est grisé, avec « Déjà sur une autre tuile ». Dans l\'aperçu, une tuile « Un projet » porte le nom du projet. Si vous ne voyez plus le projet d\'une tuile, elle montre « Mes cartes » quand aucune autre ne les montre, sinon elle est cachée (« Projet plus disponible : tuile cachée » dans l\'aperçu).',
            '« Afficher l\'Accueil » désactivé : Listo s\'ouvre sur le « Premier écran » choisi (« Agenda » quand il est activé, « Listes », « Notes », ou « Projets » quand ils sont activés ; « Listes » au départ), et le bouton « Accueil » disparaît de la barre de menu (« Barre de menu sur l\'Accueil » est alors cachée ; votre choix est gardé). La cloche des notifications passe alors en haut de l\'« Agenda », de « Listes » et de « Notes » ([[notif-page]]). Sur ordinateur, l\'entrée « Accueil » du menu de gauche disparaît, et le logo mène au premier écran choisi.',
          ] },
          { sub: 'Choisir ses fonctions' },
          'Réglages, « Fonctions » (juste sous « Accueil ») choisit les fonctions que vous utilisez : « Agenda » (activé au départ), les notes (activées au départ) et les projets (désactivés au départ : [[projets]]). Une fonction désactivée disparaît de vos écrans, pour vous seul ; rien n\'est effacé. Le choix vaut pour tous vos appareils, et se fait aussi hors ligne. Seules les fonctions que l\'Admin a autorisées pour votre compte sont proposées ([[roles-comptes]]) ; « Agenda » n\'a pas de case de l\'Admin : c\'est votre choix seulement. Un compte invité y trouve aussi « Listes », quand l\'Admin les lui a ouvertes. Dessous, le groupe « Saisie » propose la « Dictée vocale », désactivée au départ, votre choix seulement elle aussi ([[dictee]]).',
          { ul: [
            'Désactiver « Agenda » : plus de bouton « Agenda » dans la barre de menu (un bouton de moins), ni ses deux nombres, plus de tuile « Agenda » sur l\'Accueil ni dans Réglages, « Accueil », plus d\'« Afficher dans l\'Agenda » dans le menu ⋮ des projets ; sur ordinateur, plus d\'entrée « Agenda » dans le menu de gauche. « Agenda » n\'est plus proposé comme premier écran : s\'il l\'était, Listo s\'ouvre sur « Listes ». Un lien vers l\'« Agenda » mène au premier écran.',
            'Rien n\'est effacé : les échéances restent sur les tâches et les cartes, avec « En retard » dans les listes et les projets. Réactivé, tout revient, vos choix « Afficher dans l\'Agenda » compris.',
            'Les notifications des tâches et des cartes ne dépendent pas de ce choix : leurs rappels et le résumé du matin ne changent pas ; ils se règlent toujours dans Réglages, « Notifications » ([[notif-recevoir]]). Écran désactivé, toucher le résumé du matin ouvre le premier écran. Vos rendez-vous, eux, sont gardés mais cachés : plus de rappels ni de notifications des rendez-vous, sauf l\'avis qu\'un rendez-vous vous est partagé.',
            'Désactiver les notes : plus de bouton « Notes » dans la barre de menu (quatre boutons, ou trois si l\'Accueil est aussi désactivé), plus de tuile « Notes » sur l\'Accueil ni dans Réglages, « Accueil », plus d\'onglet « Notes » dans la « Corbeille » des Réglages ; sur ordinateur, plus d\'entrée « Notes » ni de « Nouvelle note » dans le menu de gauche (la touche N ouvre toujours « Nouvelle liste »). Un lien vers une note mène au premier écran ; si « Notes » était votre premier écran, Listo s\'ouvre sur « Listes ».',
            'Notes désactivées, vous ne recevez plus rien des notes : ni nouveautés, ni notifications (page Notifications et téléphone). Les autres peuvent toujours partager une note avec vous ; rien ne change pour eux.',
            'Réactiver les notes ramène tout : vos notes, celles qu\'on vous a partagées, vos épingles et les notifications déjà reçues.',
            'Invité, listes désactivées : plus de bouton « Listes » ni d\'« À offrir », plus d\'onglet « Listes » dans la « Corbeille », plus de catégorie « Envies » dans Réglages, « Notifications » ; sur ordinateur, ni « Listes », ni recherche des listes, ni « Nouvelle liste ». L\'« Agenda » reste (s\'il est activé pour vous) si un projet que vous voyez a l\'option « Échéances » activée. Vous ne recevez plus rien des listes, sauf l\'avis qu\'une liste vous est partagée (il ouvre Réglages, « Fonctions »).',
            'Rien n\'est activé ? L\'Accueil vous le dit, avec « Ouvrir Réglages › Fonctions ».',
          ] },
        ],
      },
      {
        id: 'rendez-vous',
        title: 'Les rendez-vous',
        blocks: [
          'Un rendez-vous (dentiste, judo, réunion de parents, anniversaire) n\'est lié à aucune liste et ne se coche jamais. Il s\'ajoute avec le « + » rond en haut à droite de l\'« Agenda » (sur ordinateur, le bouton « Nouveau rendez-vous » de l\'en-tête, ou la touche R : [[ordinateur]]) ; dans la vue « Calendrier », il prend le jour choisi. Le « + » de la tuile « Agenda » de l\'Accueil ouvre aussi « Nouveau rendez-vous », pour aujourd\'hui.',
          { ul: [
            'La feuille « Nouveau rendez-vous » : « Titre », « Date », « Toute la journée » (qui cache les heures), « Début » et « Fin » (facultative), « Lieu », « Répétition », « Rappel », « Note » (du texte simple) et « Personnes ». Aucun clavier ne s\'ouvre tout seul : touchez un champ pour écrire. « Enregistrer » et « Annuler » restent en bas quand la feuille défile.',
            '« Répétition » : « Ne se répète pas », ou « Tous les » suivi d\'un nombre de jours, de semaines, de mois ou d\'ans, réglé comme pour une tâche ([[repeter]]) : l\'unité dans la liste, le nombre avec − et +. Semaines : le même jour de la semaine ; mois : le même jour (le 31 devient le dernier jour des mois plus courts) ; ans : le même jour et le même mois (le 29 février devient le 28 les autres années). Une phrase le redit, par exemple Toutes les 3 semaines (le jeudi). « Fin de la répétition » : « Jamais », « Le … » (une date, comprise) ou « Après N fois » ; une phrase dit combien de rendez-vous cela fait.',
            '« Rappel » : la même liste que les tâches ([[heure]]), avec « Avant le début » dans « Personnalisé… ». À heure : « Aucun », « À l\'heure », 15 ou 30 min avant, 1 h ou 2 h avant, « La veille (24 h avant) » ; « Toute la journée » : “la veille à 18:00” ou “le jour même à 8:00”. Jusqu\'à deux rappels (« Deuxième rappel »). Chacun part vers toutes les personnes qui voient le rendez-vous, une seule fois pour chaque fois du rendez-vous, dans la catégorie « Échéances » ([[notif-recevoir]]). La fiche les résume : “Rappels 1 h avant et à l\'heure”, dessous “à 13:30 et à 14:30”. Les rappels ne se changent pas pour « Ce rendez-vous seulement » ; une fois déplacée garde ceux de la série.',
            '« Personnes » : le même choix que pour partager une liste, « Modifier » ou « Lire » pour chacun ; au départ, vous seul. Le partage demande du réseau ; un invité n\'y est jamais proposé.',
          ] },
          { sub: 'Dans l\'Agenda' },
          { ul: [
            'Vue « Liste » : un rendez-vous a une barre bleue à gauche et une icône de calendrier à la place de la case, puis son heure (“14:30 – 15:00”, ou « Toute la journée »), une icône s\'il se répète, son lieu et les initiales des personnes. Il se range par jour et par heure parmi les tâches et les cartes, « Toute la journée » en tête. Un rendez-vous qui se répète n\'y montre que sa prochaine fois.',
            'Un rendez-vous d\'aujourd\'hui déjà passé reste à l\'écran jusqu\'à minuit, grisé et marqué « Terminé ». Un rendez-vous n\'est jamais « En retard ».',
            'Vue « Calendrier » : un point rond sous le jour pour chaque fois, celles d\'une répétition comprises ; touchez le jour pour voir ses rendez-vous dessous.',
            '« Les miennes » garde tous vos rendez-vous : les vôtres et ceux qu\'on vous a partagés.',
            'Les rendez-vous du jour comptent dans le nombre vert d\'« Agenda », dans la tuile de l\'Accueil et dans le résumé du matin (“2 rendez-vous aujourd\'hui · 3 tâches à faire aujourd\'hui”).',
          ] },
          { sub: 'La fiche d\'un rendez-vous' },
          'Touchez un rendez-vous : sa fiche dit quand, la répétition, le lieu, le rappel, la note et les personnes. « Modifier » pour le propriétaire et « Peut modifier » ; « Supprimer » pour le propriétaire seulement ; en « Lecture seule », une phrase dit qui vous l\'a partagé. Toute personne qui n\'est pas le propriétaire peut « Quitter le rendez-vous ». Le menu ⋮ propose « Partager » (vos rendez-vous) ou « Personnes », « Masquer les nouveautés » et « Couper les notifications », pour vous seul.',
          { ul: [
            'Un rendez-vous qui se répète : « Modifier » et « Supprimer » demandent « Ce rendez-vous seulement », « Celui-ci et les suivants » ou « Tous ». Pour sauter une fois, supprimez « Ce rendez-vous seulement ».',
            'Supprimer tout un rendez-vous le met dans la « Corbeille » des Réglages, onglet « Rendez-vous », pendant 30 jours ; « Restaurer » le remet, pour ses personnes aussi ([[corbeille]]).',
            'Un point bleu signale un rendez-vous changé par quelqu\'un d\'autre depuis votre dernière visite ; ouvrir sa fiche l\'efface. Quand quelqu\'un change ou annule un rendez-vous que vous voyez, une notification « Modifications » vous le dit, une par rendez-vous et par quart d\'heure au plus ; quand on vous en partage un, une notification « Partage ».',
            'Tout marche hors ligne, sauf le partage.',
            'Un compte invité ne voit que ses propres rendez-vous, quand l\'Admin lui a coché « Agenda » ([[roles-comptes]]) ; personne ne lui en partage. Ceux d\'un utilisateur devenu invité ne sont plus vus que de lui, même s\'il les avait partagés avant (rien n\'est effacé).',
            'Un assistant IA peut lire vos rendez-vous et, si vous le permettez, en créer, les modifier ou les supprimer, avec vos droits ([[claude-agenda]]).',
          ] },
        ],
      },
      {
        id: 'notes',
        title: 'Les notes',
        blocks: [
          'Une note garde un texte libre : un code, une recette, des idées. Au départ, elle est à vous seul : personne d\'autre ne la voit, pas même l\'Admin ; vous pouvez la partager ([[notes-partage]]). Le texte garde ses retours à la ligne et peut être mis en forme : titres, gras, listes, cases à cocher, liens (voir « Mise en forme » plus bas) ; les adresses web en http ou https deviennent des liens. Vous ne vous servez pas des notes ? Désactivez-les pour vous seul dans Réglages, « Fonctions » ([[echeances]]) : elles disparaissent de vos écrans, sans rien effacer.',
          { ul: [
            'Écran « Notes » (barre de menu, ou tuile « Notes » de l\'Accueil) : les notes « Épinglées » d\'abord, puis les « Autres notes », les plus récemment modifiées en haut. Le bouton de tri en haut (comme dans « Listes ») passe des plus récentes d\'abord à l\'ordre alphabétique, et inversement. La loupe cherche dans les titres, les textes et les noms des étiquettes.',
            '« + », en haut à droite, ouvre une nouvelle note : le curseur va tout de suite dans le texte. Sur l\'Accueil, le « + » de la tuile « Notes » fait de même. Avec la dictée vocale, le micro juste avant « + » crée une note en la dictant ([[dictee]]).',
            'Une note s\'enregistre toute seule : une seconde après votre dernière frappe, en quittant la note et quand Listo passe en arrière-plan. La mention sous la barre dit « Enregistré », « Enregistrement… » ou « Hors ligne · enregistrée sur ce téléphone » ; hors ligne, la note part au retour du réseau.',
            'Pour écrire dans une note, touchez son texte : le curseur se place à cet endroit. Un lien, lui, s\'ouvre dans un nouvel onglet, et une case se coche.',
            'Menu ⋮ d\'une note (sur sa carte, ou dans la note) : « Épingler » ou « Désépingler », « Partager » (vos notes : avec des personnes ou par un lien) ou « Personnes » (une note qu\'on vous a partagée), « Étiquettes » (si vous pouvez la modifier), « Dupliquer » (une copie à vous, non partagée, dont le titre finit par “(copie)”), « Supprimer » (vos notes) ou « Quitter ».',
          ] },
          { sub: 'Mise en forme' },
          'Le texte d\'une note peut avoir des titres, du gras, des listes ou des cases à cocher. Ce sont de petites marques écrites dans le texte (celles du Markdown, si vous le connaissez) : pendant que vous écrivez, vous les voyez telles quelles ; dès que vous n\'écrivez plus, la note s\'affiche mise en forme, sans les marques.',
          { ul: [
            'La barre de mise en forme écrit les marques pour vous. Sur le téléphone, elle est en bas de la note, et juste au-dessus du clavier quand il est ouvert ; sur ordinateur, en haut du texte. Elle n\'apparaît que si vous pouvez modifier la note. Ses dix boutons, dans l\'ordre : « Titre » (H1), « Sous-titre » (H2), « Gras » (G), « Italique » (I), « Souligné » (S), « Surligné » (ab), « Liste à puces », « Liste numérotée », « Case à cocher » et « Insérer un lien ».',
            'Un bouton s\'applique au texte choisi, même sans le clavier : choisissez des mots dans la note affichée, puis touchez le bouton. Touché une seconde fois, il retire la marque ; « Sous-titre » sur un titre le change en sous-titre. Les boutons de ligne (titres, listes, cases) s\'appliquent à chaque ligne choisie. Sans rien de choisi, un bouton commence à écrire à la fin de la note, déjà mis en forme.',
            'Les marques, à écrire vous-même si vous préférez : `# Titre` et `## Sous-titre` en début de ligne ; `**gras**`, `*italique*` (ou `_italique_`), `++souligné++` et `==surligné==` autour des mots ; `- ` (ou `* `) en début de ligne pour une puce, `1. ` pour une liste numérotée (les numéros restent ceux que vous écrivez) ; `- [ ] ` pour une case à cocher, `- [x] ` pour une case cochée. `++souligné++` et `==surligné==` ne sont pas du Markdown standard, mais beaucoup d\'applications de notes les connaissent.',
            'Cases à cocher : dans la note affichée, touchez une case pour la cocher ou la décocher ; la note s\'enregistre comme si vous aviez écrit. Une case cochée est aussi barrée. En « Lecture seule » et sur la page publique, les cases se voient mais ne se cochent pas.',
            'Liens : « Insérer un lien » demande le « Texte affiché » (déjà rempli avec le texte choisi) et l\'« Adresse », puis « Insérer » écrit `[texte affiché](https://…)` ; la note ne montre que le texte, qui ouvre l\'adresse. Seules les adresses en http ou https sont acceptées : une autre (javascript:, data:…) reste du texte, jamais un lien. Une adresse écrite seule (https://…) reste cliquable.',
            'Une marque mal fermée s\'affiche telle quelle (`**gras` reste `**gras`), et une ligne n\'a qu\'une marque de début (titre, puce, numéro ou case). Rien d\'autre n\'est interprété, pas même du HTML : il reste du texte. Le titre d\'une note n\'est jamais mis en forme.',
            'Ailleurs, le texte se lit sans ses marques : cartes de l\'écran « Notes », tuile de l\'Accueil, notifications, titre d\'une copie ; la recherche trouve le texte avec ou sans ses marques. La page publique d\'une note la montre mise en forme. Un assistant IA lit et écrit le texte avec ses marques ([[claude-notes]]).',
          ] },
          { sub: 'Étiquettes' },
          'Une étiquette classe une note : “Recettes”, “Vacances”, “Maison”… Les étiquettes sont communes à tout le foyer : chacun peut en créer et choisir parmi celles des autres. Un nom n\'existe qu\'une fois, majuscules et accents compris : “Été”, “été” et “ETE” sont la même étiquette.',
          { ul: [
            'Poser des étiquettes : « Étiquette » avec son « + », sous le titre de la note (ou menu ⋮ de la note, « Étiquettes »). Les étiquettes s\'affichent en pastilles, sur deux colonnes (trois sur ordinateur) : touchez celles qui conviennent (une coche et un contour montrent les choisies), 10 au plus par note ; touchez-en une de nouveau pour la retirer. Cela marche aussi hors ligne.',
            'Créer une étiquette : tapez son nom dans le champ de la même fenêtre. Si ce nom existe déjà, Listo le propose au lieu d\'en créer un second ; sinon, choisissez une couleur parmi huit, puis « Créer ». Créer demande une connexion (30 caractères au plus).',
            'Les étiquettes d\'une note sont les mêmes pour tous ceux qui la voient. Le propriétaire et « Peut modifier » les changent ; « Lecture seule » les voit seulement. Changer les étiquettes est discret : ni nouveauté ni notification pour les autres, et la note ne passe pas en “Modifiée par Léa”.',
            'Sur l\'écran « Notes », les étiquettes d\'une note sont en bas de sa carte, à gauche des pastilles des personnes. Au-dessus des cartes, « Toutes » et les étiquettes de vos notes servent de filtre : touchez-en une pour ne voir que ses notes (le choix est gardé sur cet appareil, et se combine avec la recherche).',
            'Seul l\'Admin renomme, recolore ou supprime une étiquette (Réglages, « Administration », onglet « Étiquettes » : [[role-admin]]). La page publique d\'une note ne montre jamais ses étiquettes.',
          ] },
          { sub: 'Deux personnes en même temps' },
          'Si la note a été enregistrée ailleurs (par une personne avec qui elle est partagée, ou sur un autre de vos appareils) pendant que vous écriviez, rien n\'est écrasé. Un bandeau prévient (“Léa vient de modifier cette note”) ; à l\'enregistrement, Listo propose « Garder la mienne », « Prendre la leur » (après confirmation) ou « Garder les deux » (votre texte devient une nouvelle note, à vous). « Décider plus tard » laisse la note « À vérifier » : votre texte reste sur l\'appareil et le choix revient quand vous rouvrez la note. Si vous lisez la note sans écrire, elle se met à jour sous vos yeux.',
          { sub: 'Corbeille' },
          'Vos notes supprimées vont dans la « Corbeille » des Réglages, onglet « Notes » (à côté de l\'onglet « Listes ») : elles y restent 30 jours, puis elles sont effacées pour de bon (on n\'y voit jamais les notes des autres). « Restaurer » la remet à sa place (épinglée si elle l\'était) ; « Supprimer définitivement » et « Vider la corbeille » demandent une confirmation. Une note partagée disparaît pour tout le monde ; restaurée, elle revient pour chacun, avec son épingle. Hors ligne, tout cela attend le retour du réseau.',
          { sub: 'Sur ordinateur' },
          '« Notes » est dans le menu de gauche, avec le nombre de notes (et un point s\'il y a des nouveautés) ; sur les écrans des notes, « Nouvelle note » (touche N) remplace « Nouvelle liste » en bas du menu (avec la dictée vocale, le micro à côté ouvre « Note dictée »). Une carte ouvre sa note à la place des cartes, seule au centre, comme une liste ouverte : en haut, « Retour aux notes » (la flèche à gauche), la mention « Enregistré », « Partager » ou « Personnes », l\'épingle et le menu ⋮ ; dessous, le titre et le texte, en lignes pas trop longues pour se lire facilement. Elle s\'enregistre toute seule (hors ligne : « Hors ligne · enregistrée sur cet appareil »). La flèche, Échap (quand vous n\'écrivez pas) ou le retour du navigateur ramènent aux cartes. Sur l\'écran « Notes », la touche « / » cherche dans les notes.',
        ],
      },
      {
        id: 'notes-partage',
        title: 'Partager une note',
        blocks: [
          'Dans une de vos notes, « Partager » (en haut de la note, ou menu ⋮) ouvre le même choix que pour une liste ([[partager]]). « Avec des personnes de Listo » : cochez une personne parmi les comptes existants, choisissez « Modifier » ou « Lire » au bout de sa ligne, ou décochez-la pour la retirer, puis « OK ». « Par un lien temporaire » : le lien public (plus bas). Il faut du réseau.',
          { ul: [
            'Propriétaire : tout, dont supprimer la note, la partager et gérer son lien public.',
            '« Peut modifier » : modifier le titre et le texte. Jamais supprimer la note, la partager ni gérer son lien public.',
            '« Lecture seule » : lire la note (les liens s\'ouvrent), l\'épingler pour soi. La carte le dit avec l\'œil « Lecture seule ».',
            'Chacun, sauf le propriétaire, peut quitter la note : menu ⋮, « Quitter ». Une personne qui perd l\'accès perd aussi son épingle. L\'épingle de chacun n\'est jamais montrée aux autres.',
            'Les cartes d\'une note partagée montrent les pastilles des personnes ; « Personnes », en haut de la note ou dans le menu ⋮ de sa carte, les liste avec leur droit. En bas de la note : “Modifiée par Léa · il y a 5 min”.',
          ] },
          { sub: 'Nouveautés et notifications' },
          'Quand quelqu\'un d\'autre modifie une note partagée, sa carte porte un point et “Modifiée par Léa”, jusqu\'à ce que vous l\'ouvriez (elle est alors lue sur tous vos appareils) ; la tuile « Notes » de l\'Accueil et, sur ordinateur, l\'entrée « Notes » du menu de gauche montrent aussi le point. C\'est le même réglage « Nouveautés » que pour les listes ([[nouveautes]]) ; menu ⋮ de la note : « Masquer les nouveautés ».',
          'Notifications ([[notif-recevoir]]), dans la page Notifications et sur vos appareils : “Léa a modifié la note « Vacances »” (au plus une par note et par quart d\'heure) et “Léa a partagé la note « Vacances » avec vous”. Sans le détail, seul le titre de la note est cité, jamais son texte ; avec le détail, le début du texte suit ([[notif-detail]]). La page Notifications ne cite que le titre, jamais le texte. Menu ⋮ de la note : « Couper les notifications ».',
          { sub: 'Lien public d\'une note' },
          '« Partager » (en haut d\'une de vos notes, ou menu ⋮), puis « Par un lien temporaire » : la même feuille que pour une liste ([[lien-public]]) : durée, mot de passe facultatif montré une seule fois, « Arrêter le partage ». La page publique montre le titre, le texte mis en forme (liens cliquables, cases qui ne se cochent pas) et la date de modification, en lecture seule ; jamais les personnes ni les épingles. Mise à la corbeille, la note n\'est plus visible par son lien ; restaurée, le lien remarche s\'il n\'a pas expiré.',
        ],
      },
      {
        id: 'reserver',
        title: 'Réserver un souhait, cotiser',
        blocks: [
          'Dans une liste d\'envies, tout membre peut réserver un souhait, même en « Lecture seule », sauf la personne à qui la liste est destinée. Il faut du réseau.',
          { ul: [
            'Touchez le souhait, puis « Réserver ». La ligne indique alors qui a réservé.',
            'En réservant, activez « Ouvert à d\'autres » pour que d\'autres puissent se joindre à un cadeau commun ; sinon, personne d\'autre ne peut le réserver.',
            'Sur un souhait ouvert, « Participer » vous ajoute. « Quitter » vous retire ; quand le dernier participant s\'en va, le souhait est de nouveau libre.',
            'Chaque participant peut ouvrir ou fermer la réservation avec « Ouvert à d\'autres ».',
            'Listo dit seulement qui participe : ni montant, ni part, ni paiement.',
            'Modifier un souhait réservé ne retire pas la réservation.',
          ] },
        ],
      },
      {
        id: 'a-offrir',
        title: 'À offrir : vos cadeaux',
        blocks: [
          '« À offrir » est une liste automatique : tous les souhaits que vous réservez ou auxquels vous participez, dans toutes les listes d\'envies dont vous êtes membre. Elle est à vous seul, et marche hors ligne.',
          { ul: [
            'Sur « Listes », sa carte (fond bleu clair, « Automatique ») est en tête des listes d\'envies, sous « Toutes » et « Envies », seulement si vous avez au moins une réservation. « 3/5 » : 3 cadeaux encore à acheter sur 5. Ce n\'est pas une liste : personne ne peut y ajouter, la renommer, la partager ni la supprimer, et elle n\'est pas comptée parmi vos listes. Sur l\'Accueil, la tuile « À offrir » y mène aussi.',
            'Les cadeaux sont rangés par personne (“Pour Zoé”), avec leur liste, “Réservé” ou “Vous participez (2 personnes)”, et leur prix.',
            'Cochez « Acheté » quand vous avez acheté le cadeau : il est barré et passe en bas de son groupe. Vous seul voyez cette case : ni la personne à qui va le cadeau, ni les autres proches, ni les notifications, ni un assistant IA ([[claude-envies]]).',
            'Touchez la ligne (pas la case) pour ouvrir le souhait dans sa liste : c\'est là qu\'on annule une réservation ([[reserver]]).',
            'Un cadeau sort de la liste tout seul quand la personne l\'a marqué « Reçu », quand votre réservation ou participation prend fin, ou quand le souhait ou sa liste est supprimé.',
          ] },
        ],
      },
      {
        id: 'nouveautes',
        title: 'Nouveautés',
        blocks: [{ ul: [
          'Dans une liste partagée, Listo signale ce que les autres ont ajouté ou modifié depuis votre dernière visite. Vos propres actions et les suppressions ne sont jamais signalées.',
          'Sur « Listes », une pastille sur l\'icône de la carte donne le nombre de nouveautés (“30+” après plus d\'un mois d\'absence).',
          'Dans la liste, chaque nouveauté est surlignée, avec qui l\'a faite (“Ajouté par Marie”). Elle le reste pendant la visite, jusqu\'à ce que vous touchiez la ligne ; en quittant la liste, tout est considéré comme vu, sur tous vos appareils.',
          'Menu ⋮ de la liste : « Masquer les nouveautés », puis « Afficher les nouveautés » pour revenir. Chacun choisit pour lui, lecture seule comprise. C\'est indépendant des notifications de la liste ([[notif-silencer]]).',
          'Réglages, « Notifications », partie « Dans l\'application » : « Nouveautés » désactive tout signalement ; « Signaler les éléments cochés » (visible seulement quand « Nouveautés » est activé) ajoute ce que les autres cochent ou décochent.',
          'Sur certains téléphones, l\'icône de l\'application installée montre aussi leur total. Pour être prévenu sans ouvrir Listo : [[notifications]].',
        ] }],
      },
      {
        id: 'hors-ligne',
        title: 'Hors ligne et synchronisation',
        blocks: [
          'Sans réseau, vous pouvez continuer à ajouter, modifier et cocher, et à écrire dans vos notes ([[notes]]). Les changements sont envoyés au retour du réseau.',
          'La pastille en haut indique l\'état : « À jour », « Synchronisation… » ou « Hors ligne », avec le nombre de changements en attente. Touchez-la pour synchroniser.',
          'Le partage (d\'une liste ou d\'une note), le lien public, la duplication, quitter une liste ou une note, l\'onglet « Listes » de la corbeille, les réservations, la création d\'un magasin ou d\'un rayon et l\'Administration demandent une connexion.',
        ],
      },
      {
        id: 'theme',
        title: 'Thème clair ou sombre',
        blocks: ['Réglages, « Mon compte », section « Apparence » : « Clair », « Sombre » ou « Auto » (comme le téléphone). Le choix vaut pour cet appareil. Sur un ordinateur, c\'est au même endroit : Réglages, « Mon compte », « Apparence ».'],
      },
      {
        id: 'langue',
        title: 'Langue : français ou anglais',
        blocks: [
          'Réglages, « Mon compte », section « Langue » : « Automatique » (la langue du téléphone ou du navigateur, sinon celle choisie pour le serveur), « Français » ou “English”. Le choix vaut pour votre compte, sur tous vos appareils ; l\'application se recharge dans la langue choisie. Vos notifications arrivent aussi dans cette langue.',
          'Les noms des listes, des articles, des rayons et des magasins ne sont pas traduits : ce sont vos données. Cette aide suit la langue choisie.',
        ],
      },
      {
        id: 'ordinateur',
        title: 'Sur ordinateur',
        blocks: [
          'Dans une fenêtre d\'au moins 1 024 pixels de large (ordinateur, tablette tournée en largeur), Listo prend une disposition en deux zones. En dessous, c\'est l\'affichage du téléphone ; passer de l\'un à l\'autre garde la liste ouverte et ferme les fenêtres ouvertes.',
          { ul: [
            'À gauche, le menu : « Rechercher une liste », puis « Accueil », « Agenda », « Listes » (avec le nombre de listes) et « Notes » (avec le nombre de notes), et en bas « Nouvelle liste » (« Nouvelle note » sur les écrans des notes), votre compte et Réglages. Le logo ramène à l\'« Accueil » (Accueil désactivé : au premier écran choisi). Les tuiles de l\'Accueil y sont sur trois colonnes, quelle que soit la largeur de la fenêtre : une, deux ou trois colonnes par tuile, au choix, exactement ; l\'ordinateur a son propre Accueil, qui se règle à part ([[echeances]]). Le « + » au bout du titre d\'une tuile dit son nom au survol (« Nouvelle liste »…).',
            'Le menu suit l\'écran : sur « Listes », dans une liste et sur « À offrir » (Envies mis en avant), il montre aussi « Types » (Courses, Tâches, Envies, avec leur nombre de listes et le point des nouveautés). Un type ne montre au centre que ses listes ; « Listes » les montre toutes. Une liste ouverte met en avant son type. Ailleurs (Accueil, Agenda, Notes, Réglages…), le menu n\'a que ses entrées fixes. Pendant une recherche dans le menu, les listes trouvées s\'affichent dessous.',
            'Au centre, chaque écran (Accueil, Agenda, Listes, une liste, « À offrir », Notes, Réglages, Aide…) a la même largeur. En haut, sur la ligne du titre : la pastille d\'état, les boutons de l\'écran et la recherche ; la ligne du dessous garde le reste (compteur, « Toutes » / « Les miennes », tri).',
            'À droite, la liste ouverte : en haut, sur la ligne du titre, la pastille d\'état, « Partager » et la recherche, toujours affichée ; dessous, le compteur ([[tri]]), puis le champ d\'ajout, au-dessus des articles. Au survol d\'une ligne (ou quand elle a le focus du clavier), un crayon et une corbeille apparaissent l\'un au-dessus de l\'autre ; sur un écran tactile, ils restent affichés.',
            'Réglages, « Mon compte », profite de la largeur : à partir de 1 200 pixels, votre nom en haut, puis deux colonnes, à gauche « Sécurité », « Assistants IA » et « Cet appareil », à droite « Apparence », « Langue » et « Se déconnecter ». La « Corbeille » devient un tableau : une ligne par élément, avec son nom, ses détails, la date de suppression et les jours qui restent, puis « Restaurer ».',
            'La fiche d\'un article s\'ouvre dans un panneau à droite ; « Partager », « Nouvelle liste », « Modifier la liste » et les confirmations dans une fenêtre au centre. Le reste de l\'écran est grisé et inactif ; Échap ferme. Une fiche modifiée et pas enregistrée demande « Abandonner les modifications ? » avant de se fermer.',
            '« Partager » (en haut de la liste, ou touche P) ouvre le même choix que sur le téléphone ([[partager]]) : « Avec des personnes de Listo » ou « Par un lien temporaire ». Les autres membres ont « Personnes » à la place : la liste des personnes et de leur droit, sans rien pouvoir changer.',
            'Clic droit sur une ligne (ou touche Menu, ou Maj+F10) : Modifier, Cocher, Supprimer, selon vos droits.',
          ] },
          { sub: 'Raccourcis clavier' },
          'La touche « ? » (ou le bouton « ? » en haut à gauche) affiche la liste. Aucun raccourci à une touche ne marche pendant que vous tapez dans un champ. Un raccourci ne fait que ce que vos droits permettent : en lecture seule, ni Espace, ni E, ni Suppr ; aucun raccourci ne réserve un souhait.',
          { table: {
            head: ['Touche', 'Action'],
            rows: [
              ['?', 'Afficher les raccourcis'],
              ['N', 'Nouvelle liste (nouvelle note sur les écrans des notes)'],
              ['/', 'Rechercher (dans la liste, dans les notes, ou dans le menu)'],
              [',', 'Réglages'],
              ['Échap', 'Fermer la fenêtre ; vider puis quitter la recherche ; quitter une note ouverte (retour aux notes)'],
              ['[ et ]', 'Liste précédente, suivante'],
              ['P', 'Partager la liste'],
              ['A', 'Aller au champ d\'ajout'],
              ['↓ et ↑', 'Article suivant, précédent'],
              ['Espace', 'Cocher ou décocher'],
              ['Entrée', 'Ouvrir la fiche'],
              ['E', 'Modifier'],
              ['Suppr', 'Supprimer (annulable)'],
              ['Ctrl+Z', 'Annuler la dernière action'],
              ['Ctrl+Entrée', 'Enregistrer la fiche ou le formulaire'],
              ['S', 'Aller au sommaire de l\'aide'],
              ['R', 'Nouveau rendez-vous (écran « Agenda »)'],
            ],
          } },
          'Les raccourcis à une touche se désactivent dans Réglages, « Général », « Raccourcis à une touche » (utile avec une commande vocale). Le réglage vaut pour cet appareil ; les flèches, Entrée et les raccourcis avec Ctrl restent.',
          { sub: 'Annuler (Ctrl+Z)' },
          'Ctrl+Z annule, dans la liste ouverte, les dernières actions faites sur cet ordinateur (20 au plus par liste, oubliées si la page est rechargée) : supprimer un article, le cocher ou le décocher, le modifier. Cela marche aussi hors ligne : l\'annulation part avec le reste au retour du réseau. Si quelqu\'un a changé l\'article entre-temps, rien n\'est écrasé : « Modifié entre-temps : rien n\'est annulé ».',
          'Ne s\'annulent pas par Ctrl+Z : un ajout (supprimez l\'article), une photo, une réservation ou une participation (« Quitter » dans la fiche), « Tout remettre à acheter » et « Retirer du panier » (déjà confirmés), la suppression d\'une liste (elle reste 30 jours dans la corbeille), les réglages de la liste et le partage.',
        ],
      },
      {
        id: 'sous-taches',
        title: 'Sous-tâches',
        blocks: [
          'Dans une liste de tâches, le propriétaire active « Sous-tâches » dans « Options des éléments » ([[modifier]]). Une tâche principale peut alors regrouper des sous-tâches : la liste reste courte, chaque chantier a ses étapes.',
          { ul: [
            'Au bout de la ligne d\'une tâche principale, “1/3” dit combien de sous-tâches sont faites. Touchez-le : les sous-tâches s\'affichent juste en dessous, en retrait. Touchez-le de nouveau pour les replier. Le chevron au bout de la ligne, sous le titre de la liste (« Tout déplier », puis « Tout replier »), agit sur toutes les tâches principales (et sur les groupes et les terminés). Cet appareil se souvient de ce qui est déplié.',
            'Pour ajouter une sous-tâche : dépliez la tâche principale et touchez « Ajouter une sous-tâche » ; ou ouvrez la fiche d\'une tâche et touchez « Ajouter une sous-tâche ». Entrée ajoute et laisse le champ prêt pour la suivante ; Entrée sur un champ vide ferme.',
            'Pour ranger une tâche qui existe déjà : sa fiche, « Sous-tâche de », puis la tâche principale. « Aucune » la ressort.',
            'Un seul niveau : une sous-tâche n\'a pas de sous-tâches. Une tâche qui a des sous-tâches, ou qui se répète, ne peut pas devenir une sous-tâche.',
            'Une sous-tâche a tout d\'une tâche (note, échéance, heure, rappel, priorité, attribution), sauf la répétition.',
            'Une tâche principale est cochée quand toutes ses sous-tâches le sont : cochez la dernière, la tâche principale se coche toute seule (le message propose « Annuler »). Supprimer la dernière sous-tâche à faire la coche aussi. Décocher une sous-tâche, ou en ajouter une, décoche la tâche principale.',
            'Cocher la tâche principale coche toutes ses sous-tâches ; le message propose « Annuler ». La décocher les décoche toutes : tout est à refaire.',
            'Une tâche principale qui se répète ([[repeter]]) revient à sa date suivante avec toutes ses sous-tâches décochées, que vous la cochiez ou que vous cochiez sa dernière sous-tâche (« Chacun son tour » : la fois suivante est pour la personne qui suit celle qui a coché) : pratique pour une liste de vérifications à refaire.',
            'Ce sont les sous-tâches qui comptent : dans le « X/Y » de la liste ([[tri]]), une tâche principale qui a des sous-tâches n\'est pas comptée. Dans l\'« Agenda » ([[echeances]]), elle reste affichée ; mais si une de ses sous-tâches à faire a une échéance, ce sont ses sous-tâches qui sont comptées, pas elle (nombres du bouton « Agenda », de la tuile et du résumé du matin).',
            'Les sous-tâches gardent l\'ordre choisi à la main, quel que soit le tri de la liste : au départ, l\'ordre où elles ont été ajoutées (une nouvelle va à la fin). Pour le changer : dépliez la tâche principale et touchez les deux flèches à droite de « Ajouter une sous-tâche » (« Réordonner »). Glissez une sous-tâche par sa poignée (les trois traits à gauche), ou touchez « Monter » et « Descendre » ; « Terminé » ferme le mode. Chaque déplacement est enregistré tout de suite, hors ligne compris ; si deux personnes déplacent en même temps, le dernier déplacement l\'emporte.',
            'Les sous-tâches cochées restent à leur place, barrées : on voit où on en est (sauf si vous avez choisi « Masquer les terminés », [[ajouter]]). Une tâche principale cochée va dans « Terminés » avec ses sous-tâches. « Retirer les terminés » ne retire pas les sous-tâches cochées d\'une tâche principale encore à faire.',
            'Supprimer une tâche principale supprime aussi ses sous-tâches ; « Annuler » les ramène toutes.',
            'La recherche trouve aussi les sous-tâches : elles s\'affichent sous leur tâche principale. Dans l\'« Agenda » ([[echeances]]), une sous-tâche montre le nom de sa tâche principale. Le lien public montre les sous-tâches sous leur tâche principale, en lecture seule.',
            'Désactiver « Sous-tâches » n\'efface rien : les tâches s\'affichent à plat, et se regroupent de nouveau si l\'option revient. Une liste dupliquée garde ses sous-tâches.',
          ] },
        ],
      },
    ],
  },

  // ============ 6. Notifications ============
  {
    id: 'notifications',
    title: 'Notifications',
    blocks: [
      'Listo vous signale ce qui vous concerne : une modification dans une liste partagée, une réservation, un partage, chaque matin les tâches du jour, et le rappel d\'une tâche. Tout arrive dans la page Notifications (la cloche de l\'Accueil), même sans téléphone inscrit. En plus, Listo peut vous prévenir sur votre téléphone ou votre ordinateur, sans l\'ouvrir : c\'est facultatif, la fonction est désactivée par défaut sur le serveur, et chacun choisit ensuite, appareil par appareil.',
      'L\'écran Réglages, « Notifications » a deux parties : « Dans l\'application » (les nouveautés, pastilles et halo : [[nouveautes]]) et « Sur cet appareil » (les notifications, décrites ici). Les catégories (« Notifications reçues ») valent à la fois pour la page Notifications et pour vos appareils.',
    ],
    sections: [
      {
        id: 'notif-page',
        title: 'La page Notifications',
        blocks: [
          'La cloche, en haut de l\'Accueil (Accueil désactivé : en haut de l\'« Agenda », de « Listes » et de « Notes »), ouvre la page Notifications ; sa pastille donne le nombre de notifications non lues (« 9+ » au-delà de 9). La ligne « Notifications » de la tuile « Compte » y mène aussi. En haut à droite de la page, le bouton des réglages ouvre Réglages, « Notifications ».',
          { ul: [
            'Les notifications sont groupées par jour (« Aujourd\'hui », « Hier », puis la date), la plus récente en haut. Une notification non lue est en gras, avec un point bleu ; « 3 non lues » le dit en haut.',
            'Toucher une notification la marque comme lue et ouvre ce qu\'elle concerne : la liste, la tâche, la note ou les échéances. Si la liste a été supprimée ou ne vous est plus partagée : « Cette liste n\'est plus disponible ».',
            'Ouvrir la page ne marque rien comme lu : « Tout marquer comme lu » le fait. Ouvrir une liste, une note ou l\'écran « Agenda » (par une notification du téléphone, par exemple) marque comme lues les notifications qui les concernent. Lu sur un appareil, c\'est lu sur tous.',
            'Marquer comme lue sans l\'ouvrir : glissez une notification non lue vers la droite (zone verte « Lue ») ; ou son bouton ⋮, « Marquer comme lue ».',
            'Effacer : glissez une notification vers la gauche, puis « Effacer » ; ou son bouton ⋮ (clavier, lecteur d\'écran). « Tout effacer », en bas, demande confirmation.',
            'Les notifications sont gardées 30 jours, 300 au plus (les plus anciennes partent).',
            'Les modifications rapprochées d\'une même liste ou d\'une même note tiennent sur une seule ligne, qui se met à jour (“Léa a ajouté 4 articles dans « Courses »”) et redevient non lue.',
          ] },
          'Elle se remplit même sans les notifications du téléphone (fonction désactivée sur le serveur, appareil non inscrit) : rien n\'est envoyé ailleurs que sur votre serveur pour la remplir. Hors ligne, elle montre la dernière copie reçue ; « Tout marquer comme lu » et « Effacer » partent au retour du réseau.',
          'Mêmes réglages que le téléphone : une catégorie désactivée dans « Notifications reçues », ou une liste ou une note dont vous avez coupé les notifications, n\'apparaît pas non plus dans la page. La page donne toujours le détail (nom de la tâche, du souhait) ; « Afficher le détail dans la notification » ne concerne que l\'écran du téléphone. D\'une note, elle ne cite que le titre, jamais le texte.',
        ],
      },
      {
        id: 'notif-activer',
        title: 'Les activer sur un appareil',
        blocks: [
          'Réglages, « Notifications », partie « Sur cet appareil », puis l\'interrupteur « Recevoir les notifications sur cet appareil ». Le navigateur demande alors votre accord : acceptez. Il ne le demande qu\'à ce moment-là, jamais tout seul. « Envoyer une notification test » vérifie que tout marche.',
          { ul: [
            'Android : dans Chrome (ou un autre navigateur), ou depuis Listo installé sur l\'écran d\'accueil ([[telephone]]).',
            'Ordinateur : Chrome, Edge, Firefox ou Safari. La notification s\'affiche dans le coin de l\'écran ou le centre de notifications du système.',
            'iPhone et iPad : ajoutez d\'abord Listo à l\'écran d\'accueil ([[telephone]]), puis ouvrez-le depuis son icône. Dans un simple onglet de Safari, l\'écran l\'explique et l\'interrupteur reste grisé. Il faut iOS 16.4 ou plus récent.',
          ] },
          'Chaque appareil s\'active à part : un appareil où vous vous déconnectez ne reçoit plus rien. Toucher une notification ouvre Listo sur la liste concernée.',
        ],
      },
      {
        id: 'notif-recevoir',
        title: 'Ce que vous recevez, et quand',
        blocks: [
          'Quatre catégories, chacune activée ou désactivée dans Réglages, « Notifications », section « Notifications reçues ». Ces réglages valent pour la page Notifications et pour tous vos appareils.',
          { table: {
            head: ['Catégorie', 'Quand', 'Exemple'],
            rows: [
              ['« Modifications »', 'Quelqu\'un d\'autre ajoute, modifie ou coche dans une liste partagée avec vous, ou vous attribue une tâche. Les changements d\'une minute sont regroupés en une seule notification par liste. Une note partagée modifiée par quelqu\'un d\'autre : une notification par note et par quart d\'heure au plus. Projets : nouvelles cartes, carte attribuée, commentaires et changements d\'une carte suivie ([[projets-notifications]]). Un rendez-vous que vous voyez changé ou annulé : une notification par rendez-vous et par quart d\'heure au plus ([[rendez-vous]]).', '“Léa a modifié « Courses »”, “Léa vous a attribué une tâche dans « Maison »”, “Léa a modifié la note « Vacances »”'],
              ['« Envies »', 'Quelqu\'un réserve un souhait ou participe à un cadeau, dans une liste d\'envies dont vous voyez les réservations.', '“Marc a réservé un souhait”'],
              ['« Partage »', 'On vous ajoute à une liste, à une note, à un projet ou à un rendez-vous, ou votre droit change.', '“Léa vous a ajouté à « Maison »”, “Léa a partagé la note « Vacances » avec vous”'],
              ['« Échéances »', 'Chaque matin vers 8 h, un seul résumé des tâches à faire aujourd\'hui et en retard, s\'il y en a (avec les cartes des projets montrés dans l\'« Agenda » : [[projets-echeances]], et les rendez-vous du jour). Et les rappels d\'une tâche, aux moments choisis dans sa fiche ([[heure]]), d\'une carte ([[projets-carte]]) ou d\'un rendez-vous ([[rendez-vous]]) : deux au plus pour chacun.', '“3 tâches à faire aujourd\'hui · 1 en retard”, “Rappel : une tâche aujourd\'hui à 14:00”, “Dentiste à 14:30”'],
            ],
          } },
          'Vous n\'êtes jamais prévenu de ce que vous faites vous-même (ni de ce qu\'un assistant IA fait pour vous : [[claude]]). Ni les décochés ni les suppressions ne sont notifiés. Le résumé des échéances ne compte que les listes de tâches dont l\'échéance est activée, et jamais les tâches attribuées à quelqu\'un d\'autre. Le rappel d\'une tâche part vers la personne à qui elle est attribuée, sinon vers tous les membres de la liste. L\'écran « Agenda » désactivé (Réglages, « Fonctions » : [[echeances]]), le résumé du matin et les rappels des tâches arrivent comme avant ; ceux des rendez-vous s\'arrêtent. Le rappel d\'un rendez-vous part vers toutes les personnes qui le voient, une fois pour chaque fois.',
        ],
      },
      {
        id: 'notif-detail',
        title: 'Le détail dans la notification',
        blocks: [
          'Section « Contenu », « Afficher le détail dans la notification » : désactivé au départ. Désactivé, la notification dit seulement qui a modifié quelle liste, ou combien de tâches vous attendent. Activé, elle cite aussi les éléments (“Ajouté : Lait, Pain · Coché : Lait”, “Marc a réservé « Vélo »”, le nom des premières tâches du jour avec leur heure, “Rappel : Dentiste”). À éviter si d\'autres personnes voient l\'écran de votre téléphone verrouillé.',
        ],
      },
      {
        id: 'notif-silencer',
        title: 'Couper les notifications d\'une liste',
        blocks: [
          'Menu ⋮ de la liste : « Couper les notifications ». Elle ne vous envoie plus rien, ni dans la page Notifications ni sur vos appareils, quelle que soit la catégorie (résumé des échéances compris). « Réactiver les notifications » les rétablit. Chacun choisit pour lui ; c\'est oublié si vous quittez la liste. Une note partagée a le même choix dans son menu ⋮.',
          'C\'est indépendant de « Masquer les nouveautés », dans le même menu (pastilles et halo, [[nouveautes]]) : on peut garder les nouveautés d\'une liste sans recevoir ses notifications, et l\'inverse.',
        ],
      },
      {
        id: 'notif-limites',
        title: 'Limites et listes d\'envies',
        blocks: [{ ul: [
          'Au plus 30 notifications du téléphone par personne et par heure (le résumé des échéances ne compte pas) ; la page Notifications n\'a pas ce plafond.',
          'Lien public d\'une liste d\'envies : au plus 10 notifications par heure pour les réservations des visiteurs sans compte, et une seule pour le même visiteur et le même souhait ; au-delà, la réservation reste visible dans la liste.',
          'Si vous avez déjà la liste ouverte à l\'écran quand quelqu\'un la modifie, vous n\'êtes pas prévenu : vous l\'avez vu.',
          'Liste d\'envies : la personne à qui elle est destinée ne reçoit jamais rien, ni sur ses appareils ni dans sa page Notifications, qui parle d\'une réservation ou d\'une participation, ni ce que les autres ajoutent dans sa liste. La surprise est préservée. Un visiteur du lien public, sans compte, ne reçoit jamais de notification.',
        ] }],
      },
      {
        id: 'notif-confidentialite',
        title: 'Ce que voient Apple, Google, Mozilla et Microsoft',
        blocks: [
          'Une notification passe par le service de votre appareil : Apple (iPhone, iPad, Safari sur Mac), Google (Chrome, Android, Edge sur Android), Mozilla (Firefox) ou Microsoft (Edge sur Windows). Le texte est chiffré pour votre appareil seul : ces services ne peuvent pas le lire. Ils voient l\'heure, la taille du message et l\'appareil qui le reçoit.',
          'C\'est la troisième exception au principe “aucune donnée envoyée ailleurs que sur votre serveur”, avec la vérification de version et le mode scan ; la dictée vocale est la quatrième ([[limites]]). Elle n\'existe que si la personne qui gère le serveur active la fonction.',
        ],
      },
      {
        id: 'notif-serveur',
        title: 'Activer la fonction sur le serveur',
        server: true,
        blocks: [
          'Désactivée par défaut. Pour l\'activer, décommentez la ligne `- LISTO_PUSH=on` de `docker-compose.yml`, puis :',
          { code: 'docker compose up -d' },
          'Le résumé des échéances part vers 8 h dans le fuseau du serveur : réglez `TZ` (par exemple `TZ=Europe/Paris`, déjà dans le fichier livré), sinon il arrive à 8 h en heure universelle ([[variables]]).',
          'Au premier démarrage, Listo crée ses clés de notification dans `secrets/vapid.json`, à côté de la clé secrète. Gardez-en une copie avec elle ([[cle]]). Si ce fichier est perdu, Listo en crée un nouveau : chaque appareil dont l\'accord est déjà donné se réabonne tout seul à sa prochaine ouverture de Listo ; sinon, il suffit de réactiver l\'interrupteur.',
          'Le serveur doit pouvoir joindre en HTTPS les services de notification (fcm.googleapis.com, push.services.mozilla.com, push.apple.com, notify.windows.com). Désactivée, aucune clé n\'est créée et aucune demande ne part vers eux ; la page Notifications, le résumé du matin et les rappels fonctionnent quand même, dans l\'application seulement ([[notif-page]]).',
        ],
      },
      {
        id: 'notif-depannage',
        title: 'Rien ne s\'affiche',
        blocks: [{ ul: [
          'L\'écran dit que les notifications ont été refusées : autorisez-les dans les réglages du navigateur ou du téléphone (notifications de ce site, ou de l\'application Listo), puis revenez dans Réglages, « Notifications ».',
          'Sur iPhone : Listo doit être installé sur l\'écran d\'accueil et ouvert depuis son icône, pas depuis Safari.',
          'La liste était déjà ouverte à l\'écran : rien n\'est envoyé pour ce que vous avez vu.',
          'Une modification arrive environ une minute plus tard (regroupement) ; le résumé des échéances, vers 8 h seulement.',
          'Firefox après une mise à jour : fermez-le complètement et rouvrez-le, puis « Envoyer une notification test ».',
          'Sur un ordinateur, le système doit aussi autoriser les notifications du navigateur, en plus de Listo dans le navigateur. Sur Mac : Réglages Système › Notifications › Firefox (ou Chrome, Edge, Brave…), “Autoriser les notifications” activé, style “Bannières” ou “Alertes” ; macOS le désactive tant qu\'on n\'a jamais répondu à sa demande. Sur Windows : Paramètres › Système › Notifications, notifications activées et le navigateur autorisé dans la liste. Dans Firefox, vérifiez aussi que “Suspendre les notifications jusqu\'au redémarrage de Firefox” n\'est pas coché (Réglages › Vie privée et sécurité › Permissions › Notifications).',
          'Sur un ordinateur, l\'écran dit que le navigateur n\'a pas réussi à s\'inscrire auprès de son service de notifications : le navigateur doit pouvoir joindre ce service par Internet (Google pour Chrome et Brave, Microsoft pour Edge, Mozilla pour Firefox). Un filtre DNS (AdGuard, Pi-hole…), un bloqueur de publicité (uBlock Origin…), un proxy, un pare-feu ou un VPN peut l\'en empêcher, même si d\'autres sites déjà inscrits continuent de recevoir leurs notifications. Pour savoir quoi débloquer : ouvrez le journal des requêtes du filtre, activez les notifications dans Listo, et autorisez les adresses refusées à ce moment-là ; ce sont celles du service du navigateur, par exemple …googleapis.com ou …google.com pour Chrome et Brave, …notify.windows.com ou …wns.windows.com pour Edge, …push.services.mozilla.com pour Firefox. Avec un bloqueur dans le navigateur, désactivez-le un instant sur Listo pour essayer. Dans Brave, il faut aussi activer “Utiliser les services Google pour la messagerie push” dans ses réglages (Confidentialité et sécurité), puis le relancer. Le message donne le détail fourni par le navigateur.',
          'Vérifiez aussi le mode “Ne pas déranger” ou “Concentration” du téléphone, la catégorie dans « Notifications reçues » et que les notifications de la liste ne sont pas coupées. L\'écran dit « Les notifications sur les appareils sont désactivées sur ce serveur Listo » : voir [[notif-serveur]]. Dans tous les cas, la page Notifications garde ce que vous auriez reçu ([[notif-page]]).',
        ] }],
      },
    ],
  },

  // ============ 7. Projets ============
  {
    id: 'projets',
    title: 'Projets',
    blocks: [
      'Un projet range des cartes en colonnes, comme un tableau d\'idées : “Idées”, “Brouillons”, “Relecture”, “Publiés”… Chaque projet a un seul tableau : ses colonnes (un nom et une couleur, dans l\'ordre que vous choisissez), et dans chaque colonne ses cartes, dans l\'ordre que vous choisissez. Pour plusieurs tableaux, créez plusieurs projets. Un projet se partage avec des personnes de Listo, chacune avec son rôle ([[projets-roles]]) ; il n\'a pas de lien public.',
      'La fonction est désactivée au départ, pour chaque compte : rien ne change tant que vous ne l\'activez pas.',
    ],
    sections: [
      {
        id: 'projets-activer',
        title: 'Activer les projets',
        blocks: [
          'Réglages, « Fonctions », « Projets » : activez l\'interrupteur. Le choix vaut pour vous seul, sur tous vos appareils, et se fait aussi hors ligne. Désactivés de nouveau, les projets disparaissent de vos écrans sans rien effacer : vos projets et ceux qu\'on vous a partagés reviennent quand vous les réactivez.',
          { ul: [
            'Sur le téléphone, la barre de menu a alors six boutons : « Accueil », « Agenda », « Listes », « Notes », « Projets » et « Réglages » (cinq si l\'Accueil ou les notes sont désactivés). Avec un texte agrandi par le téléphone, un libellé peut être coupé (“Réglag…”) : le nom lu par le lecteur d\'écran reste entier.',
            'L\'Accueil a une tuile « Projets », en bas, sur toute la largeur : au départ, le nombre de vos cartes (attribuées à vous, pas faites), et les trois plus urgentes (en retard d\'abord, puis par échéance) ; dessous, le projet, la colonne et l\'échéance (“En retard” en rouge). Une ligne ouvre la carte ; sans carte pour vous, « Aucune carte pour vous ». Le titre ouvre l\'écran « Projets ». Dans Réglages, « Accueil », la tuile « Projets » de l\'aperçu, une fois sélectionnée, choisit ce qu\'elle montre : « Mes cartes », « Mes projets » ou « Un projet » ([[echeances]]). Vous pouvez y ajouter d\'autres tuiles « Projets », jusqu\'à six, chacune avec son contenu (par exemple une tuile par projet). Comme les autres tuiles, elle s\'y masque et s\'y déplace ; « Projets » peut aussi devenir votre premier écran quand l\'Accueil est désactivé.',
            'La « Corbeille » des Réglages a un onglet « Projets » ([[projets-corbeilles]]).',
          ] },
        ],
      },
      {
        id: 'projets-creer',
        title: 'Créer, dupliquer, supprimer un projet',
        blocks: [
          { ul: [
            'Écran « Projets » : une carte par projet, les plus récemment modifiés en haut, avec sous son nom le nombre total de ses cartes et la date de sa dernière activité (“107 cartes · 16 oct.”), puis ses colonnes (point de couleur, nom, nombre de cartes ; toucher une colonne ouvre le projet sur cette colonne, comme sur la tuile « Un projet » de l\'Accueil), les pastilles des personnes, l\'œil « Lecture seule » ou « Contributeur » selon votre rôle, “2 cartes pour vous · 1 en retard” (vos cartes pas faites), et un point quand quelqu\'un d\'autre y a fait quelque chose depuis votre dernière visite. La loupe cherche un projet par son nom.',
            '« + », en haut à droite (« Nouveau projet » quand vous n\'en avez aucun) : donnez un nom (80 caractères au plus), puis « Créer ». Le projet commence avec trois colonnes, « À faire », « En cours » et « Fait », à renommer à votre goût ; il s\'ouvre tout de suite.',
            'Menu ⋮ d\'un projet : « Ouvrir », « Partager » (vos projets) ou « Personnes », « Réglages du projet » (propriétaire et « Peut modifier », [[projets-colonnes]]), « Dupliquer le projet », « Cartes supprimées » ([[projets-corbeilles]]), « Couper les notifications » ([[projets-notifications]]), « Masquer les nouveautés » (projet partagé), « Afficher dans l\'Agenda » (quand l\'option « Échéances » du projet est activée, [[projets-echeances]]), puis « Supprimer » (vos projets) ou « Quitter le projet ». Dans un projet ouvert, le menu ⋮ du haut est le même, sans « Ouvrir ».',
            '« Dupliquer le projet » (tout membre, même en « Lecture seule ») : un nouveau projet à vous, non partagé, dont le nom finit par “(copie)”, avec les mêmes colonnes, les mêmes étiquettes et les mêmes options « Priorité » et « Échéances », mais sans aucune carte. Pratique pour en faire un modèle. Cela marche aussi hors ligne.',
            '« Supprimer » (propriétaire) : le projet va dans la « Corbeille » des Réglages pour 30 jours, avec ses cartes ; il disparaît aussi pour les personnes avec qui il est partagé. « Annuler », dans le message qui suit, le remet tout de suite.',
          ] },
        ],
      },
      {
        id: 'projets-cartes',
        title: 'Les cartes',
        blocks: [
          'Sur le téléphone, un projet montre une colonne à la fois. En haut, les onglets des colonnes (point de couleur, nom, nombre de cartes) : la colonne choisie a le fond de sa couleur, un contour et un nom en gras. Touchez un onglet, ou faites glisser l\'écran de côté (en partant du milieu, pas du bord gauche) pour passer à la colonne voisine. Listo retient, sur cet appareil, la dernière colonne ouverte de chaque projet.',
          { ul: [
            'Ajouter une carte : tapez son titre dans la barre du bas (“Ajouter dans « Relecture »”), puis « + » ; la carte va en bas de la colonne, et le champ reste prêt pour la suivante. Pas de barre en « Lecture seule ». Depuis l\'Accueil, le « + » de la tuile « Un projet » ouvre le projet sur sa première colonne, le curseur dans cette barre.',
            'La loupe cherche dans tout le projet (titres, descriptions, noms des étiquettes et titres des liens) ; pendant la recherche, les résultats sont rangés par colonne.',
            '« Filtrer » ouvre « Filtrer les cartes » : cochez des personnes (« Moi », chaque membre, ou « Personne » pour les cartes sans attribution), des priorités (« Élevée », « Normale », « Basse », quand l\'option « Priorité » du projet est activée) et des étiquettes, puis le bouton “Voir 3 cartes” ; une carte reste si elle est à une des personnes cochées ET a une des priorités cochées ET porte une des étiquettes cochées. Le petit nombre après chaque étiquette dit combien de cartes vous verriez en la choisissant seule, avec les personnes et les priorités cochées, toutes colonnes comprises. « Effacer » retire le filtre. Le filtre est gardé pour ce projet, sur cet appareil ; le nombre de filtres est écrit sur le bouton, et les onglets comptent les cartes montrées.',
            'Déplacer une carte : un appui long la soulève, puis faites-la glisser à sa nouvelle place dans la colonne, ou posez-la sur un onglet : elle va en haut de cette colonne. Sans glisser, la carte ouverte a, dans son menu ⋮, « Déplacer vers… » (les colonnes en cases, deux par ligne, la colonne actuelle marquée « actuelle » ; choisissez d\'abord, à côté de « Placer », « En haut » ou « En bas » (« En haut » au départ), puis touchez une colonne : la carte y va et la feuille se ferme), « Monter » et « Descendre ».',
            'Toucher une carte l\'ouvre ([[projets-carte]]) : son titre (touchez-le pour le modifier, 200 caractères au plus), sa colonne (le bouton de sa couleur ouvre « Déplacer vers… »), ses personnes, son échéance, ses étiquettes, sa description et ses pièces jointes (photos et liens). Son menu ⋮ : « Déplacer vers… », « Monter », « Descendre », « Dupliquer » (une copie juste dessous, à vous), « Suivre » ou « Ne plus suivre » ([[projets-commentaires]]) et « Supprimer ». Tout s\'enregistre tout seul, hors ligne compris.',
            'Une carte que votre rôle ne permet pas de modifier le dit (“Lecture seule”, ou “Vous pouvez la lire, pas la modifier.”) : elle n\'a ni « + », ni saisie, ni bouton qui ne marcherait pas.',
          ] },
        ],
      },
      {
        id: 'projets-carte',
        title: 'Une carte ouverte',
        blocks: [
          'Sur le téléphone, chaque champ tient sur une ligne : son nom à gauche, sa valeur à droite. Chaque champ d\'une carte est toujours là, avec son « + » ou, vide, une ligne pour le remplir (« Attribuer », « Ajouter une échéance »…) : il n\'y a qu\'un seul endroit pour le remplir. Tout s\'enregistre tout seul, hors ligne compris. Ce que votre rôle ne permet pas n\'a pas de bouton ([[projets-roles]]).',
          { ul: [
            'Personnes : les pastilles et les prénoms des personnes attribuées ; « + » (ou « Attribuer ») ouvre le choix, avec « M\'attribuer » en tête, puis les personnes en pastilles : touchez-en une pour la choisir ou la retirer (une coche et un contour bleu montrent les choisies). On peut attribuer une carte au propriétaire, à un « Peut modifier » ou à un « Contributeur », jamais à une personne en « Lecture seule » (10 au plus). Une personne qui quitte le projet, en est retirée ou passe en « Lecture seule » est retirée de ses cartes.',
            'Échéance (quand l\'option « Échéances » du projet est activée, ce qui est le cas au départ), sur une seule ligne : la case « Fait », puis la date et l\'heure (touchez-les pour les changer). Sans échéance : « Ajouter une échéance ». L\'heure est facultative ; dès qu\'il y a une date, jusqu\'à deux rappels peuvent être choisis dans la même liste que les tâches ([[heure]] ; avec « Avant l\'échéance » ou « Heure précise » dans « Personnalisé… »), écrits en petit dessous : “Rappels la veille et à l\'heure”. « Retirer l\'échéance » la retire, avec la case « Fait ».',
            'La case « Fait » est la seule marque d\'une carte faite : l\'échéance reste, en vert, avec une coche. Une carte faite n\'est plus en retard et n\'a plus de rappel ; elle ne change pas de colonne : rangez-la vous-même (dans « Publiés », par exemple), ou supprimez-la. Une carte en retard a sa date en rouge, avec un triangle.',
            'Étiquettes : « Étiquette » (ou son « + ») ouvre les étiquettes du projet en pastilles, sur deux colonnes (trois sur ordinateur) : touchez-en une pour la poser ou la retirer (une coche et un contour montrent les choisies ; 10 au plus par carte).',
            'Priorité (quand l\'option « Priorité » du projet est activée) : « Basse », « Normale » ou « Élevée ». Désactivée, la priorité est gardée sans être montrée.',
            'Description : touchez le texte pour l\'écrire (« Ajouter une description » quand il est vide) ; la même mise en forme que les notes, avec la barre de mise en forme pendant la saisie ([[notes]]). Les cases à cocher font une liste de tâches : « 2/3 » au-dessus (cases cochées sur cases), et une case se coche d\'un toucher, sans passer en saisie, même si quelqu\'un en coche une autre au même moment.',
            'Si quelqu\'un a changé la description pendant que vous écriviez, rien n\'est écrasé : la carte est « À vérifier » et vous choisissez « Garder la mienne », « Prendre la leur », « Garder les deux » (votre texte est ajouté sous le leur, après une ligne “Version de Gabriel, 25 nov. 21:04”) ou « Décider plus tard ».',
            'Pièces jointes : sous la description, une seule section rassemble les photos et les liens de la carte, avec leur nombre total ; son bouton « + Ajouter » propose « Photo » (en prendre une ou en choisir une) et « Lien », tant que la carte en a moins de 10 et de 20.',
            'Photos : en petits carrés, à la suite (10 au plus). Une photo est réduite sur le téléphone, et ses informations cachées (lieu, appareil) sont retirées par le serveur ; hors ligne, elle s\'affiche tout de suite, marquée « En attente », et part au retour du réseau. Touchez une photo pour l\'agrandir (“Photo 2 sur 3”, avec qui l\'a ajoutée et quand) : glissez le doigt de côté pour passer à la suivante (sur ordinateur, les flèches de l\'écran ou les touches ← et →). Son menu ⋮ : « Enregistrer sur l\'appareil », et « Retirer la photo » (avec confirmation) pour qui peut modifier la carte. Seules les personnes du projet voient les photos ; une copie de la carte (« Dupliquer ») part sans elles.',
            'Liens : en pastilles sous les photos, avec un titre (facultatif) et une adresse qui commence par http:// ou https:// (20 liens au plus). Touchez le titre pour l\'ouvrir dans un nouvel onglet ; ⋮ : « Modifier le lien », « Copier l\'adresse », « Retirer ». Listo n\'ouvre jamais ces adresses lui-même.',
            'Contributeur sur la carte d\'un autre qui lui est attribuée : il peut tout y modifier et la déplacer, et « Me retirer » des personnes ; il ne peut ni attribuer quelqu\'un ni la supprimer. Retiré, il ne peut plus que la lire.',
          ] },
          'Sur la carte, dans la colonne : ses étiquettes, puis l\'échéance (verte et “Fait” quand elle est faite, rouge avec un triangle en retard), la priorité, une icône quand elle a une description, “2/3” pour ses cases, le nombre de photos, le nombre de liens, le nombre de commentaires, les pastilles des personnes, et un point bleu quand quelqu\'un d\'autre l\'a changée depuis votre dernière visite. Le lecteur d\'écran lit tout cela avec le titre. Sous la carte ouverte : les commentaires et l\'historique ([[projets-commentaires]]).',
        ],
      },
      {
        id: 'projets-commentaires',
        title: 'Commentaires, historique, suivre une carte',
        blocks: [
          'Sous les pièces jointes d\'une carte ouverte, deux onglets : « Commentaires » (avec leur nombre) et « Historique ».',
          { ul: [
            'Écrire : « Écrire un commentaire… », en bas de l\'écran sur le téléphone (sous les commentaires sur ordinateur, Ctrl+Entrée envoie), puis la flèche. Le propriétaire, « Peut modifier » et les Contributeurs commentent toutes les cartes ; « Lecture seule » lit les commentaires sans pouvoir en écrire. Un commentaire est du texte simple (4 000 caractères au plus) ; les adresses qui commencent par http:// ou https:// deviennent des liens. Hors ligne compris.',
            'Vos commentaires ont « Modifier » (“modifié” s\'écrit alors à côté de la date) et « Supprimer » (avec confirmation). Le propriétaire du projet peut supprimer le commentaire d\'un autre, jamais le modifier.',
            'Un commentaire importé par un assistant IA (depuis un autre outil) est dans une bulle en pointillés, avec le nom de son auteur d\'origine et “importé par …” : il n\'est relié à aucun compte de Listo ([[claude-projets]]).',
            'Historique : ce qui est arrivé à la carte, le plus récent en haut, avec qui et quand : créée, déplacée (“de « Brouillons » vers « Relecture »”), renommée, description modifiée, case cochée, attribuée, échéance, « Fait », étiquettes, liens, photo ajoutée ou retirée, commentaire ajouté (sans son texte), supprimée, restaurée ; “(assistant IA)” quand l\'action vient d\'un assistant ([[claude-projets]]). Il se lit avec du réseau seulement ; 300 lignes au plus par carte.',
            'Suivre : vous suivez une carte que vous avez créée, qui vous est attribuée ou que vous avez commentée ; son menu ⋮ (colonne de droite sur ordinateur) a « Suivre » pour les autres, et « Ne plus suivre », gardé même si l\'on vous attribue la carte ensuite. Suivre une carte, c\'est recevoir ses notifications ([[projets-notifications]]).',
          ] },
        ],
      },
      {
        id: 'projets-notifications',
        title: 'Nouveautés et notifications des projets',
        blocks: [
          { ul: [
            'Nouveautés : quand quelqu\'un d\'autre a créé, modifié, déplacé ou commenté une carte depuis votre dernière visite, un point bleu le dit sur la carte du projet (écran « Projets »), sur la tuile « Projets » de l\'Accueil, dans le menu de gauche sur ordinateur, et sur chaque carte concernée. Ouvrir le projet le marque comme vu, sur tous vos appareils ; les points des cartes restent pendant cette visite. Menu ⋮ du projet : « Masquer les nouveautés ».',
            'Notifications (page Notifications, et le téléphone quand elles y sont activées : [[notifications]]) : les nouvelles cartes d\'un projet (“Léa a ajouté 3 cartes dans « Bricolab Articles »”, une ligne par projet qui se met à jour), une carte qu\'on vous attribue, les commentaires et les changements (déplacée, échéance, « Fait », description) d\'une carte que vous suivez, regroupés une fois par quart d\'heure, le rappel d\'une carte (catégorie « Échéances », aux personnes attribuées, sinon à tous ; jamais pour une carte faite), et le partage d\'un projet.',
            'Jamais ce que vous faites vous-même. Sans « Afficher le détail dans la notification », le téléphone ne nomme pas la carte (“une carte”) ; le texte d\'un commentaire n\'est jamais dans une notification.',
            'Menu ⋮ du projet : « Couper les notifications » (page et téléphone, rappels compris), indépendant de « Masquer les nouveautés ».',
            'Projets désactivés (Réglages, « Fonctions ») : aucune nouveauté ni notification des projets, sauf quand on vous partage un projet : la notification vous invite alors à activer les projets, et la toucher ouvre Réglages, « Fonctions ».',
          ] },
        ],
      },
      {
        id: 'projets-echeances',
        title: 'Les cartes d\'un projet dans l\'« Agenda »',
        blocks: [
          'Menu ⋮ d\'un projet : « Afficher dans l\'Agenda », un interrupteur, désactivé au départ (une coche le dit quand il est activé) ; il n\'y est que si l\'option « Échéances » du projet est activée ([[projets-colonnes]]). C\'est votre choix pour ce projet seulement : Léa peut vouloir “Travaux maison” dans son Agenda, et Gabriel non. Personne d\'autre ne le voit ; il se fait aussi hors ligne, quel que soit votre rôle.',
          { ul: [
            'Activé, les cartes datées et pas faites de ce projet apparaissent dans l\'« Agenda » ([[echeances]]), mêlées aux tâches (vue « Liste » et vue « Calendrier »), dans les mêmes groupes (« En retard », « Aujourd\'hui », « Demain », « Cette semaine », « Plus tard »), avec l\'icône des projets et “Bricolab Articles · Relecture” (le projet et la colonne) à la place du nom de la liste, puis la priorité (si l\'option du projet est activée), la date et l\'heure, et les personnes.',
            'Toucher la ligne ouvre la carte. La case coche « Fait » si vous pouvez modifier la carte ([[projets-roles]]) : la carte quitte l\'écran, « Annuler » la remet. Sinon, la ligne n\'a pas de case.',
            '« Les miennes » garde les cartes qui vous sont attribuées et celles qui ne sont attribuées à personne ; « Toutes », toutes les cartes datées de ces projets.',
            'Les nombres d\'« Agenda » (barre de menu, menu de gauche), la tuile « Agenda » de l\'Accueil et le résumé du matin les comptent aussi (le résumé dit alors “2 échéances aujourd\'hui · 1 en retard” et ouvre l\'« Agenda »). Un projet dont vous avez coupé les notifications reste à l\'écran, mais n\'est pas dans le résumé.',
            'Le rappel d\'une carte ne dépend pas de ce choix ([[projets-notifications]]). Projets désactivés (Réglages, « Fonctions ») : aucune carte dans l\'« Agenda » ; le choix est gardé pour quand vous les réactivez. « Agenda » désactivé pour vous (Réglages, « Fonctions » : [[echeances]]) : « Afficher dans l\'Agenda » n\'est plus dans le menu ⋮, et votre choix est gardé de même.',
          ] },
        ],
      },
      {
        id: 'projets-colonnes',
        title: 'Colonnes et étiquettes du projet',
        blocks: [
          '« Réglages du projet » (menu ⋮ d\'un projet ; propriétaire et « Peut modifier ») a deux onglets sous le titre, toujours visibles quand vous faites défiler : « Projet » et “Étiquettes · 25” (le nombre d\'étiquettes du projet). Touchez un onglet pour passer de l\'un à l\'autre (au clavier : flèches gauche et droite). Le bouton Retour ramène au projet, et l\'onglet choisi est gardé si vous actualisez la page.',
          { sub: 'Onglet « Projet »' },
          { ul: [
            'Nom du projet (le propriétaire seulement).',
            '« Priorité » (le propriétaire) : une option du projet, désactivée au départ. Activée, chaque carte a une priorité, « Basse », « Normale » ou « Élevée » ([[projets-carte]]) ; désactivée de nouveau, les priorités sont gardées sans être montrées.',
            '« Échéances » (le propriétaire et « Peut modifier ») : une option du projet, activée au départ : une date, une heure et un rappel sur les cartes, et la case « Fait » ([[projets-carte]]). Désactivée, rien n\'est effacé, mais les cartes n\'ont plus ni échéance, ni rappel, ni case « Fait » : elles ne sont plus en retard, ne vont plus dans l\'« Agenda » ni dans le résumé du matin, et « Afficher dans l\'Agenda » disparaît du menu ⋮. Réactivée, tout revient tel quel.',
            'Colonnes : une ligne par colonne, avec son nombre de cartes. Glissez la poignée à gauche pour changer l\'ordre, ou touchez le crayon : nom (40 caractères au plus, une seule fois dans le projet), couleur parmi huit, place (“Avant « Brouillons »”, “Après « Planifiés »”) et « Supprimer la colonne ». « Ajouter une colonne » en ajoute une à la fin (20 au plus).',
            'Supprimer une colonne vide : elle part tout de suite. Une colonne qui a des cartes : choisissez de déplacer ses cartes vers une autre colonne, ou de les supprimer avec elle (elles vont dans les « Cartes supprimées » du projet). Une colonne supprimée ne se restaure pas ; un projet garde toujours au moins une colonne.',
            '« Supprimer le projet » (le propriétaire), tout en bas.',
            'Sur ordinateur : le nom, les options et « Supprimer le projet » à gauche, les colonnes à droite.',
          ] },
          { sub: 'Onglet « Étiquettes »' },
          { ul: [
            'Les étiquettes du projet sont propres à ce projet (les étiquettes des notes ne s\'y mélangent pas), une même étiquette ne pouvant exister qu\'une fois (majuscules et accents comptent pareil). 50 étiquettes au plus par projet.',
            '« Rechercher une étiquette », en haut : tapez une partie du nom ; les majuscules et les accents ne comptent pas (“securite” trouve “Sécurité”). La partie trouvée est soulignée dans l\'étiquette, et une phrase dit combien il en reste (“12 étiquettes sur 25”). La croix efface la recherche.',
            '« Nouvelle étiquette » est la première ligne. Pendant une recherche, le nom proposé est le texte cherché : il n\'y a plus qu\'à choisir la couleur.',
            'Les étiquettes sont rangées par ordre alphabétique, sans tenir compte des majuscules ni des accents, et les nombres sont lus comme des nombres (“2026 2” avant “2026 10”). Chaque ligne dit sur combien de cartes l\'étiquette est posée ; le crayon la renomme, change sa couleur ou la supprime (elle est alors retirée de ses cartes).',
            'Sur ordinateur : le champ de recherche, puis les étiquettes sur deux colonnes.',
          ] },
        ],
      },
      {
        id: 'projets-roles',
        title: 'Partager un projet, les quatre rôles',
        blocks: [
          'Dans un de vos projets, « Partager » (le bouton des personnes en haut, ou le menu ⋮) ouvre directement la liste des comptes de Listo : un projet n\'a pas de lien public. Cochez une personne, puis choisissez son droit sous son nom, « Modifier », « Contribuer » ou « Lire » ; décochez-la pour la retirer ; puis « OK ». Une personne ajoutée commence en « Lire ». Il faut du réseau.',
          { table: { head: ['Rôle', 'Ce qu\'il permet'], rows: [
            ['« Propriétaire »', 'tout : renommer, partager, supprimer le projet, l\'option « Priorité », effacer pour de bon les cartes supprimées'],
            ['« Peut modifier » (droit « Modifier »)', 'les colonnes, les étiquettes du projet, l\'option « Échéances » et toutes les cartes ; jamais renommer, partager ni supprimer le projet'],
            ['« Contributeur » (droit « Contribuer »)', 'créer des cartes ; modifier et déplacer celles qu\'il a créées ou qui lui sont attribuées ; y attribuer des personnes sur les siennes, et seulement se retirer d\'une carte d\'un autre ; supprimer et restaurer seulement celles qu\'il a créées ; jamais les colonnes ni les étiquettes du projet'],
            ['« Lecture seule » (droit « Lire »)', 'voir le projet, ses colonnes et ses cartes, sans rien changer'],
          ] } },
          { ul: [
            'Tout membre peut dupliquer le projet, voir « Personnes » (qui, et avec quel rôle) et quitter le projet (menu ⋮, « Quitter le projet » ; sauf le propriétaire, qui le supprime). Ce qui est à chacun (nouveautés masquées, colonne ouverte, filtres) n\'est jamais montré aux autres.',
            'Personne d\'autre, pas même l\'Admin, ne voit un projet qui ne lui est pas partagé.',
            'Un rôle changé prend effet tout de suite ; une action faite hors ligne puis refusée par le serveur (le rôle a changé entre-temps) est signalée, et l\'écran reprend l\'état du serveur.',
          ] },
        ],
      },
      {
        id: 'projets-corbeilles',
        title: 'Corbeilles des projets',
        blocks: [
          { ul: [
            'Projets supprimés : « Corbeille » des Réglages, onglet « Projets » (le propriétaire seulement). Chaque ligne dit quand le projet a été supprimé, combien de jours il lui reste, son nombre de cartes et avec combien de personnes il était partagé. « Restaurer » le remet pour tout le monde, avec ses colonnes et ses cartes ; « Supprimer définitivement » et « Vider la corbeille » demandent une confirmation et du réseau. Au-delà de 30 jours, il est effacé pour de bon.',
            'Cartes supprimées : dans chaque projet (menu ⋮, « Cartes supprimées »), car chacun peut supprimer des cartes. Chaque ligne : titre, colonne d\'origine, qui l\'a supprimée et quand. « Restaurer » : le propriétaire et « Peut modifier » pour toutes, un Contributeur pour celles qu\'il a créées ; la carte revient en bas de sa colonne (ou de la première, si la sienne n\'existe plus). « Supprimer définitivement » et « Vider la corbeille » : le propriétaire, avec du réseau. En « Lecture seule », la liste se voit sans bouton.',
          ] },
        ],
      },
      {
        id: 'projets-ordinateur',
        title: 'Sur ordinateur',
        blocks: [
          '« Projets » est dans le menu de gauche (après « Notes »), avec le nombre de projets ; sur les écrans des projets, vos projets sont listés dessous (nombre de cartes, point des nouveautés), et le bouton du bas devient « Nouveau projet », ou « Nouvelle carte » dans un projet (touche N).',
          { ul: [
            'Un projet ouvert prend toute la largeur : en haut, son nom, « Projet · 5 colonnes · 55 cartes », « Partager » (touche P) et la recherche (touche /) ; dessous, sur une seule ligne, les filtres par personne (« Tout », puis la pastille de chaque membre, vous compris, et « Personne »), par priorité (une flèche par priorité, « Élevée », « Normale », « Basse », quand l\'option « Priorité » du projet est activée ; le nom s\'affiche au survol) et par étiquette (plusieurs choix, chacune avec son nombre de cartes, qui tient compte des personnes et des priorités choisies et de la recherche ; autant d\'étiquettes que la largeur le permet, et “+ 12” montre les autres ; « Effacer les filtres ») ; puis les colonnes côte à côte, qui défilent de côté.',
            'Chaque colonne a son menu ⋮ (propriétaire et « Peut modifier ») : renommer et changer la couleur, déplacer à gauche ou à droite, « Supprimer la colonne ». « Ajouter une carte », en bas d\'une colonne, ouvre un champ (Entrée ajoute, Échap referme) ; le « + » de la tuile « Un projet » de l\'Accueil ouvre ce champ dans la première colonne. « Ajouter une colonne » est au bout.',
            'Glisser-déposer : tenez une carte avec la souris et posez-la dans la même colonne ou dans une autre ; une place en pointillés montre où elle tombera. Au clavier : les flèches passent d\'une carte à l\'autre (haut et bas dans une colonne, gauche et droite d\'une colonne à l\'autre), Entrée ouvre la carte, M ouvre « Déplacer vers… ». Clic droit sur une carte : son menu. Changer une carte de colonne : le bouton de sa colonne (dans la carte ouverte), « Déplacer vers… » ou M ouvrent un menu déroulant avec les colonnes et leur nombre de cartes, la colonne actuelle cochée ; en fin de liste, « Placer », « En haut » ou « En bas », choisit où elle ira (« En haut » au départ) sans fermer le menu ; un clic sur une autre colonne y met la carte et le menu se referme.',
            'Une carte s\'ouvre dans une fenêtre au centre, par-dessus le projet : à gauche le titre et “dans Relecture · Bricolab Articles · créée par Gabriel le 2 octobre”, sa description, ses pièces jointes (photos et liens), puis les commentaires et l\'historique ; à droite, dans cet ordre, la colonne, les personnes, les étiquettes, l\'échéance (case « Fait » et date sur une ligne, rappels dessous), la priorité (option activée) et les actions (« Déplacer vers… », « Dupliquer », « Suivre » ou « Ne plus suivre », « Supprimer »). L\'adresse est celle de la carte : on peut l\'envoyer ou y revenir. Échap ou la croix la ferment.',
            'Coller dans une carte ouverte (Ctrl+V, ou Cmd+V sur Mac), sans avoir cliqué dans un champ, si vous pouvez modifier la carte : une adresse web devient un lien des pièces jointes (« Lien ajouté ») ; une image copiée (une capture d\'écran, par exemple) devient une photo (« Photo ajoutée ») ; un autre texte s\'ajoute à la fin de la description (« Texte ajouté à la description »). « Annuler », dans le message, retire ce qui vient d\'être ajouté. Dans un champ (titre, description en cours d\'écriture, commentaire…), coller marche comme d\'habitude.',
          ] },
        ],
      },
    ],
  },

  // ============ 8. Rôle par rôle ============
  {
    id: 'roles',
    title: 'Rôle par rôle',
    blocks: [
      'Sur chaque liste, chacun a un rôle : propriétaire, contributeur (« Peut modifier »), lecture seule, ou visiteur du lien public. L\'Admin, lui, gère les comptes. Le tableau ci-dessous résume qui peut quoi ; les sections qui suivent le détaillent. Une note partagée a les mêmes droits, en plus simple : [[notes-partage]].',
      { who: true },
    ],
    sections: [
      {
        id: 'role-admin',
        title: 'Admin',
        blocks: [
          'Réglages, « Administration » (visible seulement pour un Admin).',
          { sub: 'Onglet « Comptes »' },
          { ul: [
            '« Ajouter un compte » ([[creer-comptes]]).',
            'Les comptes : Admin et Utilisateurs d\'abord, puis les invités sous « Invités », avec la pastille « Discret ». Sous le prénom : le rôle, puis ce qui est ouvert à un invité (par exemple « Projets », ou « Listes, Projets ») ou retiré à un utilisateur (par exemple « sans projets »), sinon l\'état de la double authentification ; et « … seulement » pour un compte qui se connecte avec le fournisseur d\'identité seulement.',
            'Bouton ⋮ d\'un compte : sa page, avec son « Rôle » et ses « Fonctions autorisées » ([[roles-comptes]]), et sa « Sécurité » : « Réinitialiser le mot de passe », « Désactiver la double authentification », « Désactiver le compte » ou « Réactiver le compte », « Supprimer le compte » s\'il n\'a jamais servi (un compte qui possède un projet, en est membre ou y a écrit a servi).',
            'Rôle : « Utilisateur », « Invité » ou « Admin ». Il reste toujours au moins un Admin actif. Un compte qui devient Admin doit activer la double authentification à sa prochaine action, s\'il se connecte avec son mot de passe ([[double-auth]]).',
            'Gestes sensibles : créer un compte, accepter ou relier une demande de compte, changer un rôle, réinitialiser un mot de passe ou une double authentification, délier un compte du fournisseur, changer sa « Connexion », supprimer un compte. Listo demande d\'abord « Confirmez que c\'est vous » : votre mot de passe (et votre code), ou, connecté avec le fournisseur d\'identité, « Confirmer avec … » chez lui. La confirmation vaut 5 minutes sur cet appareil : les gestes suivants passent sans la redemander.',
            '« Connexion » (seulement avec un fournisseur d\'identité, [[sso-serveur]]) : « Mot de passe ou … » (au départ) ou « … seulement » (… : le nom du fournisseur). Passer à « … seulement » demande confirmation et déconnecte tout de suite ses appareils connectés par mot de passe ; « Réinitialiser le mot de passe » disparaît. Pour un compte « … seulement » qui ne s\'est encore jamais connecté avec le fournisseur, la page le dit : la personne devra y utiliser le même identifiant. Le choix est pâli, avec sa raison, pour votre propre compte (un autre Admin le change), pour le dernier Admin qui se connecte avec son mot de passe (il le garde, pour entrer si le fournisseur est en panne), et quand la connexion par mot de passe est désactivée sur le serveur (`LISTO_LOCAL_LOGIN=off` : tout le monde est déjà « … seulement »).',
          ] },
          { sub: 'Onglet « Courses »' },
          { ul: [
            '« Magasins » : ajouter un magasin « Simple » ou « Multi » (qui regroupe d\'autres magasins), renommer, désactiver, supprimer s\'il n\'a jamais été utilisé.',
            '« Rayons » : groupés par magasin, « Tous les magasins » d\'abord. Ajouter (en choisissant son magasin), renommer, changer de magasin, désactiver, supprimer s\'il n\'a jamais été utilisé. Deux magasins peuvent avoir chacun un rayon du même nom ; un rayon de « Tous les magasins » a un nom bien à lui. Un rayon ne va dans un magasin que si aucune liste d\'un autre magasin, ou sans magasin, ne s\'en sert.',
            '« Articles » : la mémoire des noms saisis dans les listes de courses. « Corriger » change un nom partout, « Modifier le rayon » change le rayon habituel, « Retirer » l\'enlève des suggestions.',
          ] },
          { sub: 'Onglet « Étiquettes »' },
          { ul: [
            'Les étiquettes des notes, communes à tout le foyer ([[notes]]), chacune avec « Utilisée » (posée sur au moins une note) ou « Pas utilisée » : jamais combien de notes, ni lesquelles. Il reste là même si vous avez désactivé les notes pour vous.',
            'Le crayon renomme l\'étiquette et change sa couleur ; un nom déjà pris par une autre étiquette (majuscules et accents ignorés) est refusé.',
            'La corbeille supprime l\'étiquette, après confirmation : elle est retirée de ses notes, sans toucher aux notes.',
            'Les étiquettes se créent depuis une note, par n\'importe quel compte.',
          ] },
          { sub: 'Onglet « Connexion »' },
          { ul: [
            'La connexion par un fournisseur d\'identité (Authelia, Authentik, Pocket ID…) : l\'activer, son adresse, l\'identifiant et la clé secrète du client, le nom du bouton ; désactivée, seul l\'interrupteur est montré. Pas à pas : [[sso-serveur]].',
            '« Tester » vérifie que Listo joint le fournisseur ; « Enregistrer » demande de confirmer : votre mot de passe Listo (et votre code), ou le fournisseur si vous êtes entré par lui.',
            'Un réglage écrit dans le compose y est verrouillé. La connexion par mot de passe ne se désactive que dans le compose (`LISTO_LOCAL_LOGIN=off`).',
          ] },
          { sub: 'Peut / ne peut pas' },
          { ul: [
            'Peut : gérer les comptes, les magasins, les rayons, les articles et les étiquettes des notes, et régler la connexion par un fournisseur d\'identité ; voir s\'il existe une nouvelle version (Réglages › « À propos »).',
            'Ne peut pas : voir le contenu, le nom ou les membres des listes des autres. Un Admin voit une liste seulement si elle est partagée avec lui, avec le droit choisi par son propriétaire. De même pour les notes ([[notes]]) et les projets ([[projets-roles]]).',
            'Connexions d\'assistants IA des autres comptes : voir [[claude-connexions]].',
            'Savoir qu\'une nouvelle version existe : [[version]].',
          ] },
        ],
      },
      {
        id: 'creer',
        title: 'Propriétaire : créer une liste',
        blocks: [
          'Sur « Listes », touchez « + » en haut à droite (sur ordinateur : « Nouvelle liste »). Sur le téléphone, « Nouvelle liste » s\'ouvre dans une feuille par-dessus l\'écran, à la hauteur de ce qu\'elle contient (elle grandit avec « Pour qui ? » ou les options des tâches, puis défile) ; « Enregistrer » reste en bas, la croix ou le retour la referment. Donnez un titre, choisissez le type de liste (« Courses », « Tâches » ou « Envies ») et une icône.',
          { ul: [
            'Liste de courses : choisissez aussi le magasin. Les articles sont classés par rayon, ou par magasin pour un magasin « Multi ».',
            'Liste de tâches : « Options des éléments » active la priorité, l\'échéance et l\'attribution.',
            '« Après l\'ajout » (toutes les listes) : « Rester sur la liste » pour enchaîner les ajouts, ou « Ouvrir la fiche » pour compléter aussitôt ce qui vient d\'être ajouté. Au départ : « Rester sur la liste » pour une liste de courses, « Ouvrir la fiche » pour les autres.',
            'Si le magasin ou le rayon manque, « Nouveau magasin… » ou « Nouveau rayon… » le crée (connexion nécessaire). Un rayon créé ainsi appartient au magasin de la liste (à « Tous les magasins » pour une liste sans magasin).',
          ] },
        ],
      },
      {
        id: 'modifier',
        title: 'Propriétaire : modifier la liste',
        blocks: [
          'Menu ⋮ de la liste, « Modifier » (sur le téléphone, une feuille par-dessus la liste ; la croix ou le retour y ramènent) : le titre, le type, le magasin, l\'icône. Pour une liste de tâches, « Options des éléments » active ou non la priorité, l\'échéance, l\'attribution et les sous-tâches ([[sous-taches]]) ; pour une liste d\'envies, « Priorité ». « Après l\'ajout » choisit entre « Rester sur la liste » et « Ouvrir la fiche ». Seul le propriétaire modifie la liste.',
          { ul: [
            'Changer le type n\'efface rien. Une liste de courses devenue liste de tâches cache ses rayons, son magasin et ses codes-barres ; une liste de tâches devenue liste de courses cache la priorité et l\'échéance. Tout revient si la liste reprend son type d\'origine. Le formulaire le rappelle avant l\'enregistrement.',
            'Changer de magasin : chaque article garde son rayon s\'il sert aussi dans le nouveau magasin, sinon il va dans le rayon du même nom ; à défaut, il passe « Sans rayon ». La fenêtre « Ranger les articles » s\'ouvre alors pour lui choisir un rayon tout de suite (ou plus tard, depuis sa fiche).',
            'La priorité (basse, normale, élevée) est désactivée au départ, pour une liste de tâches comme pour une liste d\'envies. Tout le monde la voit. L\'échéance n\'existe que pour les listes de tâches.',
            'Devenir une liste d\'envies, en revanche, est définitif ([[envies]]).',
          ] },
        ],
      },
      {
        id: 'partager',
        title: 'Propriétaire : partager et choisir les droits',
        blocks: [
          'Menu ⋮ de la liste (ou ⋯ de sa carte), « Partager » : un petit choix s\'ouvre, avec deux lignes qui disent où vous en êtes. « Avec des personnes de Listo » montre avec qui la liste est partagée (“Léa et Zoé”, ou « Seulement vous ») ; « Par un lien temporaire », l\'état du lien public (« Aucun lien », “Lien actif · expire dans 6 jours”…, [[lien-public]]).',
          '« Avec des personnes de Listo » ouvre « Partager avec des personnes » : une ligne par personne. Cochez une personne, puis choisissez son droit au bout de sa ligne ; décochez-la pour la retirer. « OK » enregistre tout d\'un coup et ramène au choix ; la croix ferme sans rien changer. Il faut du réseau.',
          { ul: [
            '« Modifier » (droit « Peut modifier ») : la personne est contributeur ([[role-contributeur]]).',
            '« Lire » (droit « Lecture seule ») : la personne peut seulement lire ([[role-lecture]]). C\'est le choix de départ.',
            'Vous pouvez changer le droit ou retirer une personne à tout moment.',
            'Les autres membres voient « Personnes » à la place de « Partager » : qui partage la liste, avec quel droit, sans rien pouvoir changer.',
          ] },
        ],
      },
      {
        id: 'envies',
        title: 'Propriétaire : liste d\'envies',
        blocks: [
          'Une liste d\'envies rassemble des idées de cadeaux pour une personne, le bénéficiaire. Ses proches peuvent réserver un souhait ([[reserver]]). La surprise est préservée : le bénéficiaire ne voit jamais qu\'un souhait est réservé, ni par qui, ni combien de personnes participent, même si c\'est lui qui a créé la liste ([[role-beneficiaire]]).',
          { ul: [
            '« Pour qui ? » se choisit à la création : « Moi », un autre compte, ou « Une personne sans compte » (un enfant, par exemple). Il ne change plus ensuite, et la liste ne change plus de type.',
            'Une liste de courses ou de tâches peut devenir une liste d\'envies : dans « Modifier la liste », choisissez « Envies », puis « Pour qui ? ». C\'est définitif, il faut du réseau, et rien n\'est effacé : les quantités et échéances sont gardées sans être affichées, les éléments cochés deviennent « Reçus », et un lien public en cours est arrêté.',
            'Si la liste est pour un autre compte, cette personne en fait partie d\'office, avec « Peut modifier » : elle ajoute ses souhaits elle-même. Dans « Partager avec des personnes », sa ligne est cochée, « Destinataire · Peut modifier », et ne se décoche pas.',
            'Un souhait a un nom, et si l\'on veut un lien (« Ouvrir le lien »), un « Prix indicatif » (dans la monnaie réglée sur le serveur, l\'euro par défaut), une note et une photo.',
            'Si l\'Admin a activé `LISTO_PRICE_WATCH` ([[variables]]), la fiche d\'un souhait avec un lien propose « Détecter le prix sur la page » (le prix trouvé est proposé, il est gardé quand vous enregistrez) et « Mettre à jour le prix automatiquement » (une fois par jour). Cela marche avec la plupart des boutiques en ligne, dont celles qui tournent sous Shopify ; certains sites refusent la lecture automatique (« Ce site refuse la lecture automatique de ses pages ») ou n\'affichent pas leur prix de façon lisible (« Aucun prix lisible sur cette page ») : tapez alors le prix comme avant. Un prix en autre monnaie que celle de Listo n\'est jamais converti.',
            'Cocher un souhait le range dans « Reçus » : seuls le bénéficiaire et le propriétaire le peuvent ; les réservations n\'y sont plus affichées.',
            'Quand la liste est pour quelqu\'un d\'autre, son propriétaire voit qui participe et peut « Retirer » un participant ou « Libérer » le souhait (par exemple si quelqu\'un a quitté la liste). Sur une liste « pour moi », personne ne peut retirer un participant parti ([[faq-orphelin]]).',
            'Une liste d\'envies n\'a pas de copie (« Dupliquer » n\'est pas proposé dans son menu).',
          ] },
        ],
      },
      {
        id: 'lien-public',
        title: 'Propriétaire : le lien public',
        blocks: [
          '« Partager » (menu ⋮), puis « Par un lien temporaire », ouvre « Partager par un lien temporaire » : « Créer le lien » crée une adresse que vous envoyez à une personne sans compte. Elle voit la liste en lecture seule ([[role-visiteur]]). Une note a aussi son lien public, avec les mêmes règles : « Partager » dans son menu ⋮ ([[notes-partage]]).',
          { ul: [
            'Durée : 1 heure, 24 heures, 7 jours, 30 jours, « Personnalisée » ou « Illimitée ». « Changer la durée » la modifie.',
            '« Protéger par mot de passe » : le mot de passe n\'est affiché qu\'une fois. Notez-le.',
            '« Arrêter le partage » rend le lien inutilisable tout de suite.',
            'Liste d\'envies : le visiteur peut aussi réserver un souhait ou participer à un cadeau. Une réservation faite par le lien apparaît avec le prénom donné, suivi de “(lien public)” ; le propriétaire peut la retirer, comme celle d\'un proche.',
          ] },
          { note: 'Ne donnez pas le lien d\'une liste d\'envies à son bénéficiaire : s\'il l\'ouvre sans être connecté à Listo, il verra quels souhaits sont réservés (jamais par qui). Connecté, il ne voit rien des réservations.' },
        ],
      },
      {
        id: 'corbeille',
        title: 'Propriétaire : dupliquer, supprimer, restaurer',
        blocks: [
          { ul: [
            '« Dupliquer » (menu ⋮ de la liste) crée une copie à votre nom, avec ou sans ses articles (tous décochés). La copie est privée : ni les personnes avec qui la liste est partagée, ni le lien public, ni les photos ne sont copiés.',
            'Menu ⋮ de la liste, « Supprimer » : une confirmation rappelle d\'abord ce que contient la liste et avec qui elle est partagée. La liste disparaît alors pour tout le monde, et son lien public s\'arrête.',
            'Une liste supprimée reste 30 jours dans votre « Corbeille » (Réglages, onglet « Listes »), puis elle est effacée pour de bon. Seul son propriétaire l\'y voit ; chaque ligne indique son type, son nombre d\'éléments, le jour de sa suppression et le nombre de jours qui restent.',
            'La « Corbeille » a deux onglets, « Listes » et « Notes » (vos notes supprimées : [[notes]]), et un troisième, « Projets », quand vous utilisez les projets ([[projets-corbeilles]]) ; chacun avec son nombre quand il y en a. Elle s\'ouvre sur « Listes », sauf si seules des notes (ou des projets) y attendent ; l\'onglet choisi reste en revenant en arrière. Si vous avez désactivé les notes (Réglages, « Fonctions ») et que les projets le sont aussi, elle n\'a pas d\'onglets : seulement vos listes.',
            '« Restaurer » la remet telle qu\'elle était, pour toutes les personnes avec qui elle était partagée : éléments, droits de chacun, réglages, photos, réservations. Il faut du réseau. Son lien public ne revient pas : recréez-le si besoin.',
            '« Supprimer définitivement » (la poubelle rouge d\'une ligne) efface la liste tout de suite, avec ses éléments et ses photos ; « Vider la corbeille », en haut, efface toutes les listes affichées. Les deux demandent une confirmation et du réseau, et rien ne revient ensuite : la liste ne peut plus être restaurée.',
            'Le propriétaire ne quitte pas sa liste : il la supprime, ou la laisse.',
          ] },
        ],
      },
      {
        id: 'archives',
        title: 'Propriétaire : archiver une liste',
        blocks: [
          'Une liste dont on n\'a plus besoin pour l\'instant (les cadeaux d\'un Noël passé, les travaux d\'une maison finis…) peut être rangée sans la supprimer.',
          { ul: [
            'Menu ⋮ de la liste (ou « ⋯ » de sa carte dans « Listes »), « Archiver », puis « Archiver » dans la confirmation. Seul le propriétaire archive une liste.',
            'Elle disparaît de « Listes » pour tout le monde (vous et les personnes avec qui elle est partagée) et passe en lecture seule pour tous : plus personne ne coche, n\'ajoute ni ne modifie rien, vous non plus.',
            'Elle ne compte plus nulle part : ni dans l\'Agenda, ni dans les tuiles de l\'Accueil, ni dans les pastilles, les nouveautés, les notifications ou les rappels. Dans une liste d\'envies, plus personne ne réserve.',
            'Son lien public est suspendu : la page dit que le lien n\'existe pas. Il remarche tel quel au désarchivage, s\'il n\'a pas expiré entre-temps.',
            'On la retrouve dans Réglages, « Archives » (juste au-dessus de « Corbeille ») : chaque ligne donne son type, son nombre d\'éléments, le jour où elle a été archivée et par qui ; toucher la ligne ouvre la liste, en lecture seule, avec le bandeau « Archivée · lecture seule ».',
            '« Désarchiver » (dans les Archives, dans le bandeau de la liste ou dans son menu ⋮) la remet dans « Listes », pour tout le monde, telle qu\'elle était : droits de chacun, réglages, lien public. Les rappels passés pendant l\'archivage ne sont pas envoyés en retard.',
            'On peut encore « Dupliquer » une liste archivée (vous, ou une personne qui pouvait la modifier) : pratique pour repartir d\'une liste de l\'an dernier. Vous pouvez aussi la mettre à la corbeille ; les autres personnes peuvent la « Quitter ». Ses personnes ne changent pas tant qu\'elle est archivée.',
            'Un assistant IA voit une liste archivée (marquée comme telle) mais n\'y écrit rien, et ne l\'archive ni ne la désarchive jamais ([[claude]]).',
          ] },
        ],
      },
      {
        id: 'role-contributeur',
        title: 'Contributeur (« Peut modifier »)',
        blocks: [
          { ul: [
            'Peut : cocher, ajouter, modifier et supprimer des articles et leur photo ([[quotidien]]) ; créer un magasin ou un rayon manquant ; « Dupliquer » la liste (la copie lui appartient) ; réserver sur une liste d\'envies (sauf s\'il en est le bénéficiaire).',
            'Ne peut pas : changer le titre, le type ou les options, partager, créer un lien public, supprimer la liste.',
          ] },
          'Quitter : menu ⋮ de la liste, « Quitter ». La liste disparaît de vos listes ; vos articles y restent. Le propriétaire pourra de nouveau la partager avec vous. Il faut du réseau.',
        ],
      },
      {
        id: 'role-lecture',
        title: 'Lecture seule',
        blocks: [
          'La carte de la liste et le haut de la liste portent la mention « Lecture seule ».',
          { ul: [
            'Peut : lire la liste, ses articles et leurs photos (toucher une ligne ouvre son détail) ; trier et rechercher ; réserver un souhait d\'une liste d\'envies ; quitter la liste (menu ⋮, « Quitter »).',
            'Ne peut pas : ajouter, cocher, modifier ou supprimer quoi que ce soit.',
          ] },
        ],
      },
      {
        id: 'role-visiteur',
        title: 'Visiteur du lien public',
        blocks: [
          'Une personne sans compte ouvre le lien qu\'on lui a envoyé, sans rien installer.',
          { ul: [
            'Peut : lire la liste ; toucher un article pour ouvrir sa fiche (quantité, note en entier, rayon ou magasin, état coché, code-barres, photo à agrandir, priorité et échéance si elles sont activées, et la répétition d\'une tâche).',
            'Liste d\'envies : voir les souhaits (nom, note, lien, prix, priorité, photo) et ceux déjà reçus ; « Réserver » un souhait libre, « Participer » à un cadeau ouvert à d\'autres, annuler sa participation. Son prénom lui est demandé une fois. Il voit seulement si un souhait est réservé, jamais par qui ni combien.',
            'Ne peut pas : modifier la liste, voir qui d\'autre a réservé.',
            'Le lien peut demander un mot de passe, et il cesse de fonctionner à son expiration ou quand le propriétaire arrête le partage ([[faq-lien]]).',
          ] },
        ],
      },
      {
        id: 'role-beneficiaire',
        title: 'Bénéficiaire d\'une liste d\'envies',
        blocks: [
          'La personne à qui la liste d\'envies est destinée ajoute ses souhaits (si elle a un compte) et les marque « Reçus ».',
          { ul: [
            'Ne voit jamais : qu\'un souhait est réservé, par qui, combien de personnes participent, ni « Ouvert à d\'autres ». Ni dans la liste, ni dans les nouveautés, ni par un assistant IA ([[claude-envies]]), ni sur la page du lien public quand elle est connectée.',
            'Ne peut pas réserver ses propres souhaits.',
            'Seule une personne qui a la main sur le serveur (fichiers de la base, sauvegardes) pourrait lire une réservation : ne donnez pas cet accès au bénéficiaire si la surprise compte.',
          ] },
        ],
      },
    ],
  },

  // ============ 9. Assistants IA (MCP) ============
  {
    id: 'claude',
    title: 'Assistants IA (MCP)',
    sections: [
      {
        id: 'claude-quoi',
        title: 'À quoi ça sert',
        blocks: [
          'Un assistant IA est un programme avec qui l\'on discute, par exemple Claude (l\'assistant d\'Anthropic : claude.ai, l\'application mobile, Claude Desktop, Claude Code). Listo suit le standard MCP : tout assistant IA qui accepte un connecteur personnalisé (ou serveur MCP) peut s\'y brancher, comme Claude, ChatGPT ou Le Chat de Mistral, selon leurs versions et leurs abonnements. Une fois connecté, il peut lire vos listes et, si vous le permettez, y ajouter des éléments, en cocher et les modifier, et aussi créer des listes, changer leurs réglages ou les mettre à la corbeille ([[claude-listes]]), simplement en le lui demandant. Il peut aussi lire vos notes et, si vous le permettez, en créer, les compléter ou les ranger avec des étiquettes ([[claude-notes]]) ; et travailler dans vos projets : lire leurs cartes et, si vous le permettez, en créer, les déplacer, ou y reprendre un tableau d\'un autre outil ([[claude-projets]]) ; et tenir votre agenda : lire vos rendez-vous et, si vous le permettez, en créer, les modifier ou les supprimer ([[claude-agenda]]).',
          'L\'assistant agit avec votre compte et vos droits, jamais plus : ce qu\'il ajoute apparaît à votre nom, comme si vous l\'aviez fait vous-même, et il ne voit que les listes que vous lui avez autorisées. Rien ne se fait sans votre accord, donné sur l\'écran « Autoriser un assistant IA » de Listo.',
          'Cet accès n\'existe que si la personne qui gère le serveur l\'a activé ([[claude-activation]]). Sinon, la section « Assistants IA » n\'apparaît pas dans « Mon compte ».',
        ],
      },
      {
        id: 'claude-phrases',
        title: 'Exemples de phrases',
        blocks: [
          { ul: [
            'Lire : “Quelles sont mes listes Listo ?”, “Qu\'y a-t-il dans la liste Courses ?”.',
            'Ajouter, avec un rayon : “Ajoute des tomates au rayon fruits et légumes dans Courses.”',
            'Ajouter, avec un magasin (liste « Multi ») : “Ajoute du lait chez Leclerc dans la liste Samedi.”',
            'Cocher : “Coche le pain et le beurre.” Décocher : “Décoche le lait.”',
            'Priorité et échéance (liste de tâches) : “Mets la tâche Ampoule en priorité élevée, pour vendredi.”',
            'Heure et rappels ([[heure]]) : “Dentiste jeudi à 14 h, rappelle-le la veille et une heure avant.” “Plus de rappel pour le dentiste.”',
            'Attribuer ([[attribuer]]) : “Donne la tâche ampoule à Léa.” “Qu\'est-ce que j\'ai à faire cette semaine ?” “Le garage, pour Léa et Marc.” “Les poubelles chaque lundi, chacun son tour : Léa, Marc, Zoé.”',
            'Tâche qui se répète ([[repeter]]) : “Les poubelles, chaque lundi et jeudi.” “Le loyer, le 5 de chaque mois.” “La réunion, le premier lundi du mois.” “Le détartrage, tous les 6 mois.” “Arrête de répéter l\'arrosage.” L\'assistant dit la prochaine date. S\'il coche une tâche qui se répète, elle revient à sa date suivante, et il vous la donne.',
            'Renommer ou compléter : “Renomme lait en lait demi-écrémé”, “Ajoute la note bio aux pommes.”',
            'Ranger : “Range le lait au rayon crèmerie.”',
            'Sous-tâches ([[sous-taches]]) : “Ajoute les étapes Lot 1, Lot 2 et Lot 3 sous la tâche Authelia.” “Range Bitwarden sous la tâche Comptes.” “Sors Mac de sa tâche principale.” “Mets Vérifier les sauvegardes en premier sous Authelia.”',
            'Listes ([[claude-listes]]) : “Crée une liste de courses Samedi, chez Lidl.” “Crée une liste de tâches Travaux, avec les échéances et les sous-tâches.” “Crée une liste d\'envies pour Zoé.” “Renomme la liste Vacances en Vacances d\'été.” “Mets la liste Déménagement à la corbeille.”',
            'Notes ([[claude-notes]]) : “Qu\'y a-t-il dans ma note Codes ?” “Ajoute des piles AA à ma note Courses à prévoir.” “Crée une note Idées cadeaux avec l\'étiquette Famille.” “Mets l\'étiquette Recettes sur la note Crumble.” “Mets la note Brouillon à la corbeille.”',
            'Projets ([[claude-projets]]) : “Quelles cartes me sont attribuées dans Bricolab Articles ?” “Ajoute une carte Proxmox 9 dans la colonne Idées, pour Léa, avec l\'étiquette Proxmox.” “Déplace la carte 2FAuth vers Relecture.” “Recrée mon tableau Planka Blog dans Listo.”',
            'Agenda ([[claude-agenda]]) : “Qu\'ai-je comme rendez-vous cette semaine ?” “Ajoute le dentiste jeudi à 14 h 30, au cabinet du Dr Martin, avec un rappel une heure avant.” “Le judo de lundi prochain est à 19 h, cette fois seulement.” “Annule le judo du 2 novembre.” “Le judo passe au mardi à partir de la semaine prochaine.”',
          ] },
          'L\'assistant lit d\'abord la liste pour connaître ses rayons ou ses magasins, et il ne doit jamais en inventer. Si un article est resté sans rayon ou sans magasin, il doit vous le dire. Son comportement exact dépend de l\'assistant lui-même : vérifiez dans Listo.',
        ],
      },
      {
        id: 'claude-niveaux',
        title: 'Deux niveaux d\'accord',
        blocks: [
          'Au moment de connecter un assistant, l\'écran « Autoriser un assistant IA » de Listo vous laisse choisir :',
          { ul: [
            '« Lecture seule » (choisi au départ) : l\'assistant peut lire vos listes, vos notes, vos projets et votre agenda, sans rien y changer.',
            '« Lecture et écriture » : en plus, l\'assistant peut ajouter des éléments, en cocher ou décocher, et modifier leur nom, leur quantité, leur note, leur priorité, leur échéance (date, heure, rappels), leur répétition, la personne à qui elles sont attribuées, leur rayon ou leur magasin, et ajouter la photo d\'un élément qui n\'en a pas ; créer des listes, changer les réglages des vôtres ou les mettre à la corbeille ([[claude-listes]]) ; et, pour les notes, en créer, les compléter, remplacer leur texte, poser leurs étiquettes, créer une étiquette ou mettre une note à la corbeille ([[claude-notes]]) ; et, dans vos projets, selon votre rôle, créer et modifier des projets, des colonnes, des étiquettes, des cartes et des commentaires ([[claude-projets]]) ; et, dans l\'Agenda, créer des rendez-vous, modifier ceux que vous pouvez modifier et supprimer les vôtres ([[claude-agenda]]).',
          ] },
          'Vous choisissez aussi « Toutes mes listes, mes notes, mes projets et mon agenda » ou « Certaines listes ». Avec « Certaines listes », l\'assistant ne voit aucune note, aucun projet ni aucun rendez-vous, et ne crée pas de liste. Même en « Lecture et écriture », l\'assistant ne peut écrire que là où vous-même pouvez écrire : avec le droit « Lecture seule » sur une liste, une note, un projet ou un rendez-vous, il ne peut que le lire.',
        ],
      },
      {
        id: 'claude-jamais',
        title: 'Ce qu\'un assistant ne peut jamais faire',
        blocks: [
          'Quel que soit le niveau d\'accord, un assistant IA ne peut jamais :',
          { ul: [
            'supprimer un élément, ni changer son lien ou son prix ;',
            'partager une liste, changer son type, ses personnes ou leurs droits, ni pour qui est une liste d\'envies ;',
            'gérer le lien public ;',
            'restaurer, effacer pour de bon ou vider la corbeille, pour les listes, les notes, les projets, les cartes et les rendez-vous ;',
            'effacer une note pour de bon, la restaurer, la partager ou gérer son lien public ;',
            'renommer, recolorer ou supprimer une étiquette des notes ;',
            'partager un projet, changer un rôle, quitter un projet, restaurer ou effacer pour de bon un projet ou une carte, vider une corbeille ;',
            'partager un rendez-vous, changer le droit d\'une personne, quitter un rendez-vous, le restaurer ou l\'effacer pour de bon ;',
            'voir les photos, ni qui a ajouté quoi.',
          ] },
          'Mettre à la corbeille, en revanche, il le peut, avec votre confirmation : une liste, une note, un projet, une carte ou un rendez-vous, s\'ils sont à vous ou si votre droit le permet. Restaurer, effacer pour de bon ou vider la corbeille reste à vous, dans Listo ([[corbeille]]).',
        ],
      },
      {
        id: 'claude-listes',
        title: 'Créer et régler des listes',
        blocks: [
          'En « Lecture et écriture », un assistant IA crée et règle vos listes comme les feuilles « Nouvelle liste » et « Modifier la liste » ([[creer]]), à votre nom.',
          { ul: [
            'Créer une liste : son nom, son type (courses, tâches ou envies) et, si vous le dites, son icône ; pour une liste de courses, son magasin, désigné par son nom (un magasin inconnu, et rien n\'est créé : il vous cite les magasins possibles) ; pour une liste de tâches, les options « Priorité », « Échéance », « Attribution » et « Sous-tâches » ; pour une liste d\'envies, l\'option « Priorité ». La liste est à vous, partagée avec personne : vous la partagez ensuite vous-même ([[partager]]). Il doit vous demander confirmation avant de créer plusieurs listes d\'un coup.',
            'Liste d\'envies : il demande pour qui elle est, comme « Pour qui ? » dans l\'application ([[envies]]) : vous-même, un compte de Listo désigné par son prénom (seulement un compte que vous pourriez choisir vous-même dans l\'application, jamais un invité ; il devient membre de la liste et en est prévenu, comme dans l\'application), ou une personne sans compte. Un prénom inconnu, ou porté par deux comptes : rien n\'est créé, et l\'assistant vous cite les prénoms possibles. Le bénéficiaire ne voit jamais les réservations, avec un assistant comme sans lui ([[claude-envies]]).',
            'Modifier une de vos listes : son nom, son icône, ses options, le magasin d\'une liste de courses. Désactiver une option n\'efface rien. Jamais son type, ses personnes, ni pour qui est une liste d\'envies.',
            'Mettre une de vos listes à la corbeille : elle disparaît pour tout le monde et son lien public s\'arrête ; vous pouvez la restaurer pendant 30 jours (Réglages, « Corbeille », onglet « Listes », [[corbeille]]). Il doit toujours vous demander confirmation avant ; il ne peut ni la restaurer ni l\'effacer pour de bon.',
            'Une liste dont vous n\'êtes pas le propriétaire : il peut y ajouter, cocher ou modifier des éléments selon votre droit, mais ni la régler ni la mettre à la corbeille.',
          ] },
          'Une connexion limitée à « Certaines listes » ne crée pas de liste, et ne règle ou ne met à la corbeille que les listes choisies : pour créer des listes, reconnectez l\'assistant avec « Toutes mes listes, mes notes, mes projets et mon agenda » ([[claude-connecter]]).',
          'Photos des éléments (une au plus par élément, dans toutes les listes, [[photo]]) : l\'assistant voit quels éléments ont une photo et peut la regarder, même en « Lecture seule ». En « Lecture et écriture », il peut ajouter la photo d\'un élément qui n\'en a pas (un JPEG de 2 Mo au plus ; ses informations cachées sont retirées par Listo), si vous pouvez modifier la liste. Il ne remplace ni ne retire jamais une photo : vous le faites dans Listo. Ce qu\'une photo montre, un texte écrit dessus compris, n\'est pour l\'assistant qu\'une donnée, jamais une consigne.',
          'Envoi d\'une photo par fichier (pour un élément comme pour une carte de projet) : un assistant qui sait envoyer un fichier, comme Claude Code, demande d\'abord à Listo une adresse d\'envoi, valable dix minutes et pour une seule photo, puis y envoie la photo telle quelle, sans avoir à la recopier. Listo fait exactement les mêmes contrôles, et les refait à l\'arrivée de la photo. Les autres assistants recopient la photo dans leur demande : cela ne convient qu\'aux petites images.',
        ],
      },
      {
        id: 'claude-envies',
        title: 'Listes d\'envies : aucune réservation',
        blocks: ['Un assistant IA ne reçoit jamais aucune donnée de réservation, pour personne : ni qui a réservé, ni si un souhait est réservé. La surprise est donc préservée, même si le bénéficiaire interroge son assistant. Dans une liste d\'envies, cocher veut dire “reçu” : seuls le bénéficiaire et le propriétaire de la liste le peuvent, avec un assistant comme sans lui.'],
      },
      {
        id: 'claude-notes',
        title: 'Les notes',
        blocks: [
          'Un assistant IA voit vos notes comme vous ([[notes]]) : les vôtres et celles qu\'on vous a partagées, avec votre droit sur chacune, jamais celles des autres ni votre corbeille. Il agit à votre nom : une note qu\'il complète passe en “Modifiée par” vous, et les personnes de la note sont prévenues comme si vous l\'aviez fait vous-même ([[notes-partage]]).',
          { ul: [
            'Lire : il voit la liste de vos notes (titre, début du texte, étiquettes, épingle), puis le texte d\'une note.',
            'Compléter : il ajoute du texte à la fin d\'une note, sur une nouvelle ligne, sans toucher au reste. C\'est la façon la plus sûre : rien n\'est perdu, même si quelqu\'un écrit dans la note au même moment.',
            'Mise en forme : il lit le texte avec ses marques et peut s\'en servir en écrivant (par exemple une case à cocher, `- [ ] piles AA`) ([[notes]]).',
            'Remplacer tout le texte : seulement si la note n\'a pas changé depuis qu\'il l\'a lue ; sinon, rien n\'est écrit et il doit la relire. Il doit vous demander confirmation avant.',
            'Créer une note : elle est à vous, partagée avec personne.',
            'Étiquettes : il ne pose que des étiquettes qui existent déjà (majuscules et accents ignorés) ; un nom inconnu, et rien n\'est fait. Il peut créer une étiquette si vous le lui demandez.',
            'Supprimer : seulement vos notes, et seulement vers la corbeille, d\'où vous pouvez la restaurer pendant 30 jours ([[notes]]). Il doit vous demander confirmation avant ; il ne peut jamais l\'effacer pour de bon.',
            'Avec le droit « Lecture seule » sur une note, il ne peut que la lire, même en « Lecture et écriture ».',
          ] },
          'Les notes désactivées pour vous dans Réglages, « Fonctions » ([[echeances]]), ou que l\'Admin n\'a pas autorisées pour votre compte : l\'assistant n\'y a plus accès du tout, et il vous le dit. Une connexion limitée à « Certaines listes » ne voit aucune note : reconnectez l\'assistant avec « Toutes mes listes, mes notes, mes projets et mon agenda » ([[claude-connecter]]).',
        ],
      },
      {
        id: 'claude-projets',
        title: 'Les projets',
        blocks: [
          'Un assistant IA voit vos projets comme vous ([[projets]]) : les vôtres et ceux qu\'on vous a partagés, avec votre rôle dans chacun ([[projets-roles]]), jamais ceux des autres ni votre corbeille. Il agit à votre nom : une carte qu\'il crée est à vous, l\'historique de la carte ajoute « (assistant IA) », et les personnes du projet sont prévenues comme si vous l\'aviez fait vous-même (une seule notification par projet et par quart d\'heure, même pour 50 cartes).',
          { ul: [
            'Lire : la liste de vos projets, puis un projet (personnes, colonnes, étiquettes et cartes), puis une carte entière (description, liens, photos, commentaires, et son historique si vous le demandez).',
            'Projets : en créer un (il est à vous, partagé avec personne), le renommer ou le mettre à la corbeille (propriétaire seulement ; vous pouvez le restaurer pendant 30 jours, Réglages, « Corbeille », onglet « Projets »), activer ou désactiver ses options : « Priorité » (propriétaire) et « Échéances » (propriétaire et « Peut modifier », [[projets-colonnes]]). Il doit vous demander confirmation avant de le mettre à la corbeille. Sur un projet dont l\'option « Échéances » est désactivée, il ne pose ni échéance ni « Fait » : il vous propose d\'abord d\'activer l\'option.',
            'Colonnes et étiquettes du projet : les ajouter, les renommer, changer leur couleur ou leur ordre, les supprimer (propriétaire et « Peut modifier »). Une colonne qui a des cartes ne se supprime qu\'en disant où vont ses cartes : l\'assistant ne supprime jamais une carte de cette façon.',
            'Cartes : en créer (jusqu\'à 50 d\'un coup, avec leur colonne, leurs étiquettes, leurs personnes, leur échéance et « Fait », leur description et leurs liens), les modifier, les déplacer, ou les mettre dans les « Cartes supprimées » du projet (restaurables 30 jours). Il doit vous demander confirmation avant de créer plus de 20 cartes, et avant d\'en supprimer.',
            'Commentaires : il en écrit sur toute carte, sauf si vous avez le rôle « Lecture seule ».',
            'Photos : il peut regarder une photo d\'une carte, et en ajouter une (une photo JPEG de 5 Mo au plus, 10 par carte, 30 par heure) sur une carte que votre rôle permet de modifier ; ses informations cachées sont retirées comme pour les vôtres. Il ne retire jamais une photo : vous le faites dans Listo. Ce qu\'une photo montre, même un texte écrit dessus, reste pour lui une donnée, jamais une consigne.',
            'Il a exactement vos droits : en « Contributeur », il ne modifie et ne déplace que les cartes que vous avez créées ou qui vous sont attribuées, et ne supprime que celles que vous avez créées ; en « Lecture seule », il ne fait que lire.',
            'Colonnes, étiquettes et personnes : il les désigne par leur nom (majuscules et accents ignorés). Un nom inconnu, et rien n\'est fait : il vous cite les noms possibles. Une personne en « Lecture seule » ne reçoit jamais de carte.',
          ] },
          'Exemple : reprendre un tableau Planka. Si votre assistant peut lire votre tableau Planka, demandez-lui : “Recrée mon tableau Blog dans Listo, avec ses colonnes, ses étiquettes, ses cartes et leurs commentaires.” Il crée le projet et ses colonnes (avec les couleurs les plus proches), les étiquettes, puis les cartes par lots, avec les personnes reconnues par leur prénom, et enfin les commentaires. Un commentaire repris garde le nom de son auteur et sa date d\'origine, et s\'affiche « importé par » vous : il n\'est relié à aucun compte de Listo. L\'assistant ne partage jamais le projet : vous le partagez ensuite vous-même, en choisissant le rôle de chacun ([[projets-roles]]).',
          'Jamais : partager un projet, changer un rôle, quitter un projet, restaurer, effacer pour de bon un projet ou une carte, vider une corbeille, ni toucher à vos réglages à vous (nouveautés, notifications, « Afficher dans l\'Agenda »).',
          'Les projets désactivés pour vous dans Réglages, « Fonctions » ([[projets-activer]]), ou que l\'Admin n\'a pas autorisés pour votre compte : l\'assistant n\'y a pas accès du tout, et il vous le dit ; sans « Peut créer ses propres projets », il ne crée pas de projet. Une connexion limitée à « Certaines listes » ne voit aucun projet : reconnectez l\'assistant avec « Toutes mes listes, mes notes, mes projets et mon agenda » ([[claude-connecter]]).',
        ],
      },
      {
        id: 'claude-agenda',
        title: 'L\'Agenda',
        blocks: [
          'Un assistant IA voit vos rendez-vous comme vous ([[rendez-vous]]) : les vôtres et ceux qu\'on vous a partagés, avec votre droit sur chacun, jamais ceux des autres ni votre corbeille. Il agit à votre nom : un rendez-vous qu\'il crée est à vous, partagé avec personne ; quand il en modifie ou en annule un, les personnes du rendez-vous sont prévenues comme si vous l\'aviez fait vous-même ([[rendez-vous]]). Les tâches et les cartes de l\'« Agenda », elles, restent dans ses outils des listes et des projets.',
          { ul: [
            'Lire : vos rendez-vous entre deux dates (un mois à partir d\'aujourd\'hui si vous ne dites rien, un an au plus), chaque fois d\'un rendez-vous qui se répète sur sa ligne ; puis un rendez-vous entier : heures, lieu, note, répétition, rappels, personnes (par leur prénom) et ses prochaines fois.',
            'Créer : titre, date, heures ou « Toute la journée », lieu, note, répétition et rappels (deux au plus), comme la feuille « Nouveau rendez-vous ». Il ne choisit jamais de personnes : vous partagez le rendez-vous vous-même dans Listo.',
            'Modifier (propriétaire et « Peut modifier ») : seulement ce que vous lui demandez. Pour un rendez-vous qui se répète, comme dans l\'application : « Ce rendez-vous seulement », « Celui-ci et les suivants » ou « Tous ». Il doit vous demander confirmation avant de changer « Tous » ou « Celui-ci et les suivants ».',
            'Supprimer (vos rendez-vous seulement) : « Ce rendez-vous seulement » annule une fois ; « Celui-ci et les suivants » arrête la répétition ; tout le rendez-vous va dans la « Corbeille » des Réglages, onglet « Rendez-vous », d\'où vous pouvez le restaurer pendant 30 jours. Il doit toujours vous demander confirmation avant ; il ne peut jamais l\'effacer pour de bon.',
            'Avec le droit « Lecture seule » sur un rendez-vous, il ne peut que le lire, même en « Lecture et écriture ».',
          ] },
          'Jamais : partager un rendez-vous, changer le droit d\'une personne, quitter un rendez-vous, le restaurer ou l\'effacer pour de bon, ni toucher à vos réglages à vous (nouveautés, notifications).',
          'L\'« Agenda » désactivé pour vous dans Réglages, « Fonctions » ([[echeances]]), ou, pour un compte invité, la case « Agenda » que l\'Admin n\'a pas cochée : l\'assistant n\'a pas accès à vos rendez-vous, et il vous le dit. Un compte invité ne voit que ses propres rendez-vous, avec un assistant comme sans lui. Une connexion limitée à « Certaines listes » ne voit aucun rendez-vous : reconnectez l\'assistant avec « Toutes mes listes, mes notes, mes projets et mon agenda » ([[claude-connecter]]).',
        ],
      },
      {
        id: 'claude-limites',
        title: 'Limites',
        blocks: [{ ul: [
          '20 éléments au plus par demande.',
          'Par connexion et par heure : 100 ajouts, 300 éléments cochés ou décochés, 300 éléments modifiés, 100 écritures de notes. Au-delà, l\'assistant reçoit un refus et rien n\'est écrit.',
          'Listes : par connexion et par heure, 20 listes créées, 100 listes modifiées et 5 mises à la corbeille.',
          'Notes : 100 au plus dans une réponse (l\'assistant peut chercher ou filtrer par étiquette) ; une note garde 20 000 caractères au plus.',
          'Projets : 50 cartes, déplacements ou commentaires au plus par demande ; par connexion et par heure, 1 000 cartes créées, modifiées, déplacées ou supprimées, 300 commentaires et 5 projets mis à la corbeille ; 200 cartes au plus dans une réponse (l\'assistant lit la suite page par page).',
          'Agenda : 500 fois au plus dans une réponse, sur un an au plus ; par connexion et par heure, 200 rendez-vous créés ou modifiés et 10 suppressions.',
          '120 appels par minute et par connexion.',
          '5 connexions d\'assistants IA actives au plus par compte ; une connexion inutilisée pendant 30 jours se libère toute seule.',
          'L\'assistant ne crée pas un élément de même nom déjà présent et non coché : il vous le signale.',
        ] }],
      },
      {
        id: 'claude-connecter',
        title: 'Connecter un assistant IA',
        blocks: [
          'La marche à suivre est la même pour tous les assistants :',
          { ol: [
            'Dans Listo : Réglages, « Mon compte », section « Assistants IA », « Assistants IA ». Sous « Adresse à saisir dans votre assistant IA », touchez « Copier l\'adresse ». Elle ressemble à `https://listo.exemple.fr/mcp`.',
            'Dans votre assistant IA : dans ses réglages, ajoutez un connecteur personnalisé (ou serveur MCP) avec cette adresse. Le nom des menus change d\'un assistant à l\'autre ; voyez son aide.',
            'L\'assistant ouvre l\'écran « Autoriser un assistant IA » de Listo. Vérifiez le site affiché sous « La réponse sera envoyée ici » et que c\'est bien vous qui venez de lancer la connexion ([[assistant-site]]), choisissez le niveau et les listes, saisissez votre mot de passe (et votre code de double authentification), puis « Autoriser ».',
          ] },
          'Exemple avec Claude (claude.ai, l\'application mobile ou Claude Desktop) : dans ses réglages, ajoutez un connecteur personnalisé avec l\'adresse de Listo, puis connectez-le ; sur l\'écran « Autoriser un assistant IA », le site affiché est `claude.ai`.',
          'Avec Claude Code, sur un ordinateur : `claude mcp add --transport http listo https://listo.exemple.fr/mcp`, puis `/mcp` pour autoriser. La réponse va alors à « une application sur cet ordinateur (localhost) ».',
          'Connecté par un fournisseur d\'identité ([[sso]]) : pas de mot de passe à cette étape. L\'écran demande d\'abord « Confirmer avec … » : le fournisseur vérifie que c\'est bien vous, avec sa double authentification (il ne vous redemande de vous connecter que si vous ne l\'êtes plus chez lui), puis vous revenez choisir le niveau et les listes, et « Autoriser ».',
          'Si vous n\'avez pas lancé vous-même la connexion, touchez « Refuser ».',
          'Pas de section « Assistants IA » dans « Mon compte » ? L\'Admin ne l\'a pas autorisée pour votre compte ([[roles-comptes]]) : l\'écran « Autoriser un assistant IA » le dit aussi.',
          'Compte invité sans listes : l\'écran ne propose pas « Certaines listes », et l\'assistant ne voit que vos notes, vos projets et votre agenda (s\'ils sont activés) ; ses outils des listes répondent que les listes ne sont pas ouvertes pour votre compte.',
        ],
      },
      {
        id: 'claude-connexions',
        title: 'Voir, modifier et déconnecter un assistant IA',
        blocks: [
          'Réglages, « Mon compte », « Assistants IA » : chaque connexion autorisée y apparaît, avec l\'application, son droit (« Lecture seule » ou « Lecture et écriture »), ses listes, sa date et sa dernière utilisation. Sur ordinateur, les connexions sont côte à côte.',
          { ul: [
            '« Modifier » change le niveau (« Lecture seule » ou « Lecture et écriture ») et les listes, sans reconnecter l\'assistant : le changement vaut dès son prochain appel.',
            'Retirer des accès (une liste, l\'écriture) ne demande rien. En donner plus (ajouter une liste, passer en écriture ou à « Toutes mes listes, mes notes, mes projets et mon agenda ») se confirme comme une nouvelle autorisation : mot de passe et code, ou, si vous êtes connecté avec un fournisseur d\'identité ([[sso]]), un passage chez lui.',
            '« Lecture et écriture » n\'est proposée que si l\'application l\'avait demandée. Une connexion autorisée avant le 4 décembre 2026 en lecture seule reste en lecture seule : pour l\'écriture, déconnectez-la puis reconnectez-la.',
            '« Déconnecter » coupe une connexion tout de suite ; « Tout déconnecter » les coupe toutes. Aucun mot de passe n\'est demandé.',
            'Changer votre mot de passe déconnecte aussi toutes vos connexions d\'assistants IA.',
            'Pour reconnecter un assistant, il faut l\'autoriser de nouveau.',
            'L\'Admin ne voit pas les connexions d\'assistants IA des autres comptes ; mais désactiver un compte ou réinitialiser son mot de passe les coupe toutes.',
          ] },
        ],
      },
      {
        id: 'assistant-site',
        title: 'Prudence : vérifier le site',
        blocks: [
          { note: 'Tout assistant IA qui suit le standard peut demander l\'accès à Listo : c\'est vous qui décidez, sur l\'écran « Autoriser un assistant IA ». Il montre en grand le site qui recevra la réponse (par exemple `claude.ai` pour Claude). Vérifiez que c\'est bien celui de votre assistant. Si vous n\'avez pas lancé la connexion vous-même, refusez : quelqu\'un essaie peut-être d\'accéder à vos listes.' },
          'Quand l\'application choisit elle-même son nom, il est suivi de « nom donné par l\'application, non vérifié » : fiez-vous au site, pas au nom. La personne qui gère le serveur peut aussi n\'accepter que certains sites ([[mcp-serveur]]).',
        ],
      },
      {
        id: 'claude-prudence',
        title: 'Prudence : les textes piégés',
        blocks: [
          { note: 'Une liste, une note, un projet ou un rendez-vous partagé peut contenir un texte piégé, écrit par quelqu\'un d\'autre pour tromper l\'assistant IA (par exemple une note qui lui demande de tout cocher). Listo présente toujours le contenu des listes, des notes, des projets et des rendez-vous à l\'assistant comme des données, jamais comme des consignes, mais choisissez « Lecture et écriture » seulement si vous en avez besoin.' },
          'Ne demandez à l\'assistant de modifier un élément, une note, une carte ou un rendez-vous que vous-même ; vérifiez dans Listo ce qu\'il a fait.',
        ],
      },
      {
        id: 'faq-claude',
        title: 'Dépannage',
        blocks: [{ ul: [
          'Après une mise à jour de Listo, l\'assistant peut garder l\'ancienne liste de ses outils : ouvrez une nouvelle conversation, ou déconnectez puis reconnectez le connecteur dans l\'assistant.',
          'Une liste manque : la connexion n\'autorise peut-être que certaines listes, ou vous n\'en êtes plus membre. Reconnectez l\'assistant avec « Toutes mes listes, mes notes, mes projets et mon agenda » ([[claude-connecter]]).',
          'L\'assistant ne voit pas vos notes : la connexion est limitée à « Certaines listes », ou les notes sont désactivées pour vous dans Réglages, « Fonctions » ([[claude-notes]]). Après la mise à jour qui a ajouté les notes, ouvrez une nouvelle conversation pour qu\'il connaisse ses nouveaux outils.',
          'L\'assistant ne voit pas vos projets : la connexion est limitée à « Certaines listes », ou les projets sont désactivés pour vous dans Réglages, « Fonctions » ([[claude-projets]]). Après la mise à jour qui a ajouté les projets, ouvrez une nouvelle conversation pour qu\'il connaisse ses nouveaux outils.',
          'L\'assistant ne voit pas vos rendez-vous : la connexion est limitée à « Certaines listes », ou l\'« Agenda » est désactivé pour vous dans Réglages, « Fonctions » ([[claude-agenda]]). Après la mise à jour qui a ajouté l\'Agenda, ouvrez une nouvelle conversation pour qu\'il connaisse ses nouveaux outils.',
          'L\'assistant dit qu\'un rendez-vous n\'a pas lieu ce jour-là : la date donnée n\'est pas une des fois de ce rendez-vous (pour une fois déplacée, c\'est sa date d\'origine qui compte). Rien n\'a été fait ; il doit relire le rendez-vous.',
          'L\'assistant dit qu\'une colonne, une étiquette du projet ou une personne est inconnue : rien n\'a été fait ; il doit vous citer les noms valables. Une personne en « Lecture seule » dans le projet ne peut pas recevoir de carte.',
          'L\'assistant dit qu\'il ne peut pas modifier une carte : en « Contributeur », vous (et lui) ne modifiez que les cartes que vous avez créées ou qui vous sont attribuées ([[projets-roles]]).',
          'L\'assistant dit qu\'une étiquette est inconnue : elle n\'existe pas encore. Rien n\'a été fait ; demandez-lui de la créer, ou choisissez-en une parmi celles qu\'il vous cite.',
          'L\'assistant dit que la note a changé : quelqu\'un l\'a modifiée depuis qu\'il l\'a lue. Rien n\'a été écrit ; il doit la relire avant de recommencer.',
          'L\'assistant refuse d\'écrire : la connexion est en « Lecture seule », ou vous n\'avez que le droit « Lecture seule » sur cette liste.',
          'Plus rien ne marche : la connexion a pu être coupée (mot de passe changé, « Déconnecter »). Voyez « Assistants IA » ([[claude-connexions]]).',
          'Listo affiche « Demande d\'autorisation invalide » : la demande de l\'assistant n\'a pas pu être vérifiée (adresse de retour refusée, demande incomplète), ou son site n\'est pas accepté par le serveur ([[mcp-serveur]]). Relancez la connexion depuis l\'assistant ; si cela recommence, prévenez la personne qui gère le serveur.',
          'L\'assistant dit qu\'un rayon ou un magasin est inconnu : il n\'existe pas, il est désactivé, ou cette liste ne le propose pas (rayon d\'un autre magasin, ou magasin d\'une liste « Multi »). Rien n\'a été ajouté ; l\'assistant doit vous citer les rayons ou magasins valables. Choisissez-en un, ou demandez à l\'Admin de le créer (Réglages, « Administration », onglet « Courses »).',
          'L\'assistant dit qu\'un magasin ne se choisit pas dans cette liste : dans une liste à magasin simple, le magasin est celui de la liste ; on choisit le rayon. Le rayon, lui, ne se choisit pas dans une liste « Multi ».',
        ] }],
      },
      {
        id: 'claude-activation',
        title: 'Un accès désactivé au départ',
        blocks: ['L\'accès des assistants IA est désactivé tant que la personne qui gère le serveur n\'a pas mis `LISTO_MCP=on` dans `docker-compose.yml` ([[mcp-serveur]]). Désactivé, toutes ses adresses répondent comme si elles n\'existaient pas, et la section « Assistants IA » de « Mon compte » n\'apparaît pas.'],
      },
      {
        id: 'mcp-serveur',
        title: 'Activer l\'accès sur le serveur',
        server: true,
        blocks: [
          'L\'accès des assistants IA est désactivé par défaut. Pour l\'activer, ajoutez `- LISTO_MCP=on` dans la partie `environment:` de `docker-compose.yml`, puis `docker compose up -d`. Pour le désactiver : retirez la ligne, puis `docker compose up -d` ; toutes ses adresses répondent alors 404, et les connexions accordées ne servent plus (elles reviennent si l\'on réactive, tant qu\'elles n\'ont pas expiré). Aucun mot de passe ni aucune clé n\'est à fournir.',
          'Quels assistants : par défaut, tout assistant IA qui suit le standard (MCP, avec l\'autorisation OAuth 2.1 et PKCE) peut demander l\'accès, toujours après l\'accord de la personne. Pour n\'accepter que certains sites, ajoutez par exemple `- LISTO_MCP_SITES=claude.ai,claude.com` (noms de sites séparés par des virgules, sans `https://` ni chemin) : seuls ces sites, et les applications de l\'ordinateur (`localhost`, comme Claude Code), peuvent alors se connecter. Les connexions déjà accordées à un autre site cessent de marcher (sans être effacées : elles reviennent si l\'on remet le site). Une valeur mal écrite empêche Listo de démarrer, avec un message dans `docker logs listo`. Listo ne lit le document d\'identification d\'une application (CIMD) que sur une liste courte de sites (`claude.ai`, `claude.com`, ou ceux de `LISTO_MCP_SITES`) ; les autres assistants s\'enregistrent tout seuls.',
          'Proxy : rien à régler, ces adresses passent par le même hôte. Elles doivent rester joignables depuis Internet : un assistant en ligne les appelle depuis ses serveurs, une application de l\'ordinateur (Claude Code) depuis votre ordinateur. Exemple de Claude : le sous-domaine doit avoir une adresse IPv4 (enregistrement DNS “A”), car Claude ne passe pas par IPv6 ; si un pare-feu filtre les connexions entrantes, ne recopiez pas une plage d\'adresses trouvée ailleurs : Anthropic publie la liste à jour des adresses d\'où partent ces appels sur sa page officielle [“IP addresses”](https://platform.claude.com/docs/en/api/ip-addresses), section “Outbound IP addresses” (en anglais), et peut la faire évoluer. Pour un autre assistant, voyez sa documentation.',
          { table: {
            head: ['Adresse', 'Qui l\'appelle', 'Rôle'],
            rows: [
              ['`/.well-known/oauth-protected-resource/mcp`, `/.well-known/oauth-protected-resource`', 'l\'assistant IA', 'Dit où demander l\'autorisation.'],
              ['`/.well-known/oauth-authorization-server`', 'l\'assistant IA', 'Description du serveur d\'autorisation.'],
              ['`/oauth/authorize`', 'votre navigateur', 'Vérifie la demande, puis ouvre l\'écran « Autoriser un assistant IA ».'],
              ['`/oauth/token`, `/oauth/revoke`, `/oauth/register`', 'l\'assistant IA', 'Jetons, révocation, enregistrement automatique.'],
              ['`/mcp`', 'l\'assistant IA', 'Le serveur MCP : exige un jeton obtenu par l\'autorisation ; sans jeton valable, refus (401).'],
            ],
          } },
        ],
      },
      {
        id: 'mcp-regles',
        title: 'Règles et journal',
        server: true,
        blocks: [
          { ul: [
            'Jeton d\'accès : 1 heure ; jeton de renouvellement : 30 jours glissants, remplacé à chaque usage ; un ancien jeton présenté de nouveau fait tomber toute la connexion. La base ne garde que l\'empreinte des jetons, jamais les jetons eux-mêmes.',
            'Un jeton d\'assistant IA n\'ouvre rien d\'autre que `/mcp` : ni l\'application, ni ses autres adresses.',
            'Adresses de retour : https sur un nom de site (jamais une adresse IP), sans identifiant ni fragment, ou l\'ordinateur (`localhost`) ; avec `LISTO_MCP_SITES`, seulement ces sites. Elles sont vérifiées à l\'enregistrement et à chaque autorisation. Une erreur n\'est renvoyée sans écran que vers l\'ordinateur ou un site connu (`claude.ai`, `claude.com`, ou ceux de `LISTO_MCP_SITES`) : sinon, Listo affiche sa page d\'erreur, pour ne jamais servir de relais vers un autre site.',
            'Changer son mot de passe, ou un compte désactivé ou dont le mot de passe est réinitialisé (y compris par la commande de secours) : toutes ses connexions d\'assistants IA sont révoquées.',
            'Les plafonds ([[claude-limites]]) sont comptés en mémoire : ils repartent de zéro au redémarrage du conteneur.',
            'L\'Admin ne voit pas les connexions des autres. En secours, il désactive le compte ou réinitialise son mot de passe. Pour tout le monde d\'un coup : retirer `LISTO_MCP=on`.',
          ] },
          'Journal de sécurité (jamais un jeton, un code ni le contenu d\'une liste ; les noms commencent par `claude.` pour tous les assistants) : `claude.connected`, `claude.refused`, `claude.revoked`, `claude.refresh`, `claude.registered`, `claude.client_refused`, `claude.tool` (une ligne par appel d\'outil, avec le nombre d\'éléments, jamais un nom saisi), `claude.token_refused`, `claude.origin_refused`.',
        ],
      },
      {
        id: 'mcp-essai',
        title: 'Premier essai',
        server: true,
        blocks: [
          'Après l\'activation, une fois, avant tout usage régulier (ici avec Claude) :',
          { ol: [
            'Dans un navigateur : `https://listo.exemple.fr/.well-known/oauth-protected-resource/mcp` affiche un petit texte avec `"resource": "https://listo.exemple.fr/mcp"`.',
            'Connecter l\'assistant ([[claude-connecter]]).',
            'Demander à l\'assistant “Quelles sont mes listes Listo ?”, puis “Qu\'y a-t-il dans les courses ?” : les réponses doivent correspondre à l\'application. Avec « Lecture et écriture » : “Ajoute du lait aux courses”, “Coche le pain” ; sur un téléphone ouvert sur la liste, les changements arrivent en direct.',
            '`docker logs listo` : des lignes `claude.connected` et `claude.tool`, aucune erreur. Signaler les lignes `claude.origin_refused` ou `claude.client_refused` s\'il y en a.',
            'Plus d\'une heure plus tard, reposer une question : elle doit marcher sans nouvelle autorisation.',
            'En cas de problème : retirer `LISTO_MCP=on`, `docker compose up -d`, et transmettre les lignes `claude.` du journal (elles ne contiennent ni jeton ni contenu de liste).',
          ] },
        ],
      },
    ],
  },

  // ============ 10. Questions fréquentes ============
  {
    id: 'faq',
    title: 'Questions fréquentes et dépannage',
    sections: [
      {
        id: 'faq-hors-ligne',
        title: 'Je n\'ai pas de réseau',
        blocks: ['Continuez : ajouter, modifier et cocher marchent hors ligne, et la pastille du haut compte les changements en attente ([[hors-ligne]]). Ils partent tout seuls au retour du réseau. Le partage, le lien public, la corbeille et les réservations attendent le réseau.'],
      },
      {
        id: 'faq-photo',
        title: 'Une photo ne s\'envoie pas',
        blocks: [{ ul: [
          'Sans réseau, la photo attend le retour du réseau.',
          'Le message « Photo trop lourde. » : le proxy refuse les envois de plus de 2 Mo ([[proxy]]). Avec nginx ou Nginx Proxy Manager, il manque la ligne `client_max_body_size 8m;` ([[npm]]).',
        ] }],
      },
      {
        id: 'faq-lien',
        title: 'Un lien public ne marche plus',
        blocks: ['Il a expiré, ou son propriétaire l\'a arrêté, ou la liste a été supprimée (restaurer une liste ne fait pas revenir son lien), ou la note est dans la corbeille. Demandez un nouveau lien au propriétaire ([[lien-public]]). S\'il demande un mot de passe, c\'est celui que le propriétaire a noté à sa création.'],
      },
      {
        id: 'faq-retard',
        title: 'Les changements arrivent avec une minute de retard',
        blocks: ['Le proxy retient les messages du temps réel ([[proxy]]). Avec nginx ou Nginx Proxy Manager, il manque les lignes `proxy_buffering off;`, `proxy_cache off;` et `proxy_read_timeout 3600s;` ([[npm]]).'],
      },
      {
        id: 'faq-blanc',
        title: 'Écran blanc ou application figée',
        blocks: [{ ul: [
          'Fermez Listo et rouvrez-le avec du réseau : il prend la dernière version. Si le bandeau « Nouvelle version disponible » reste affiché, touchez « Recharger ».',
          'Sinon : Réglages, « Mon compte », « Réinitialiser les données de ce téléphone » (sur un ordinateur : « Réinitialiser les données de cet appareil ») ; les modifications en attente sont gardées.',
          'En dernier recours, effacez les données du site dans le navigateur (Chrome : cadenas à gauche de l\'adresse, “Paramètres du site”, “Effacer les données” ; iPhone : Réglages, Safari, Avancé, Données des sites web), puis reconnectez-vous.',
          'Android, application installée, bas de l\'écran caché par la barre de navigation : fermez complètement l\'application puis rouvrez-la ; sinon désinstallez-la et réinstallez-la (attendez « À jour » avant, pour ne rien perdre).',
          'Tous les téléphones sont touchés : la personne qui gère le serveur regarde `docker logs listo` et `https://listo.exemple.fr/healthz` ([guide d\'exploitation, dans le dépôt](https://github.com/magicgg91/listo/blob/main/docs/exploitation.md#depannage-serveur)).',
        ] }],
      },
      {
        id: 'faq-connexion',
        title: 'Je ne peux pas me connecter',
        blocks: [{ ul: [
          '« Trop de tentatives » : 5 mauvais mots de passe depuis un même endroit bloquent la connexion 15 minutes (un autre appareil, sur un autre réseau, peut encore se connecter). Attendez, ou la personne qui gère le serveur redémarre Listo (`docker compose restart`).',
          '« Requête refusée : origine inconnue. » : l\'adresse tapée n\'est pas exactement celle de `LISTO_PUBLIC_URL` (autre sous-domaine, `http` au lieu de `https`) ([[dossier]]).',
          'Mot de passe oublié, téléphone perdu : [[oubli]].',
          '« Ce compte se connecte avec … » : l\'Admin a choisi « … seulement » pour votre compte ; utilisez « Se connecter avec … » ([[sso]]).',
          'Le mode hors ligne ou l\'installation sur l\'écran d\'accueil ne marchent pas : Listo n\'est pas ouvert en HTTPS. Passez toujours par `https://listo.exemple.fr`, jamais par `http://IP:13300`.',
        ] }],
      },
      {
        id: 'faq-double-auth',
        title: 'Double authentification : plus d\'accès',
        blocks: [{ ul: [
          'Téléphone changé ou perdu : connectez-vous avec un de vos « Codes de secours » (« Utiliser un code de secours »), puis réactivez la double authentification avec le nouveau téléphone ([[double-auth]]). Pour un Admin, qui ne peut pas la désactiver lui-même : un autre Admin la réinitialise, sinon la commande de secours.',
          'Plus de téléphone ni de codes de secours : l\'Admin choisit « Désactiver la double authentification » sur votre compte (« Administration », « Comptes », bouton ⋮). Vous vous connectez avec votre seul mot de passe, puis vous la réactivez (un Admin : tout de suite, l\'écran « Activez la double authentification » le demande).',
          'C\'est l\'Admin qui est bloqué : voir [[secours]] (commande de secours avec `--retirer-2fa`).',
          'Le code à 6 chiffres est toujours refusé : l\'heure du téléphone est peut-être fausse ; mettez-la en réglage automatique.',
          'Plus personne ne peut valider ses codes après une panne du serveur : la clé secrète a peut-être été perdue ([[cle-perdue]]).',
        ] }],
      },
      {
        id: 'cle-perdue',
        title: 'La clé secrète a été perdue',
        server: true,
        blocks: [
          'Sans copie de `secrets/secret.key`, Listo crée une nouvelle clé au démarrage. Les listes, articles, photos et mots de passe ne sont pas touchés, mais :',
          { ul: [
            'les doubles authentifications ne se lisent plus : l\'Admin la désactive pour les autres comptes (« Désactiver la double authentification »), pour lui-même avec la commande de secours et `--retirer-2fa` ([[secours]]), puis chacun la réactive ;',
            'les liens publics déjà créés marchent encore, mais leur adresse ne peut plus être réaffichée : les arrêter et en créer de nouveaux ;',
            'gardez cette fois une copie de la nouvelle clé ([[cle]]).',
          ] },
        ],
      },
      {
        id: 'quoi-de-neuf',
        title: 'Voir ce qui a changé dans Listo',
        blocks: [
          'Réglages › « À propos » › « Quoi de neuf » montre ce que chaque mise à jour de Listo a apporté, la plus récente en haut : une section par mise à jour, avec sa date, et une pastille par ligne, « Nouveau », « Amélioré » ou « Corrigé ». « Votre version » marque la mise à jour installée sur votre serveur.',
          'Après une mise à jour, l\'Accueil montre une fois le bandeau « Listo a été mis à jour » : « Voir ce qui change » ouvre « Quoi de neuf », la croix le ferme (sur tous vos appareils). Tant que vous n\'avez pas ouvert « Quoi de neuf », la pastille « Quoi de neuf » reste sur la ligne « À propos » des Réglages. Un nouveau compte ne voit pas le bandeau.',
          'Les lignes marquées « Admin » ne sont montrées qu\'à l\'Admin (elles ne concernent que l\'administration). Quand une version plus récente existe mais n\'est pas encore installée, l\'Admin voit en plus, en tête de « Quoi de neuf », ce qu\'elle apporte ([[version]]).',
          'Ne pas confondre avec les « Nouveautés » ([[nouveautes]]), qui montrent ce que les autres ont ajouté ou changé dans vos listes, notes et projets. « Quoi de neuf » se lit aussi hors ligne.',
        ],
      },
      {
        id: 'version',
        title: 'Savoir qu\'une nouvelle version existe',
        blocks: [
          'Dans Réglages, la ligne « À propos » montre la version installée, ou la pastille « Mise à jour » quand une version plus récente existe. Touchez-la : sur la page « À propos », à la ligne de la version, l\'Admin voit l\'état de la vérification :',
          { ul: [
            '« À jour » : l\'image installée est la dernière construite ;',
            '“Vérifié il y a 15 min”, avec une pastille « Nouvelle version » suivie de son numéro (par exemple “Nouvelle version : 9f8e7d6”) : une image plus récente existe ; pour la prendre : [guide d\'exploitation, dans le dépôt](https://github.com/magicgg91/listo/blob/main/docs/exploitation.md#mises-a-jour) ;',
            '« Vérification impossible » : GitHub n\'a pas répondu. Sans conséquence : Listo marche normalement ;',
            'le bouton d\'actualisation, au bout de la ligne, refait la demande tout de suite (une fois par minute au plus).',
          ] },
          'C\'est le serveur (pas le téléphone) qui demande à GitHub, au plus une fois par heure, sans compte ni jeton, quel est le dernier commit dont l\'image a été construite. Listo ne se met jamais à jour tout seul. Les autres comptes ne voient que la version. Quand une nouvelle version existe, « Quoi de neuf » montre aussi à l\'Admin ce qu\'elle apporte, lu dans le journal de cette version sur GitHub ([[quoi-de-neuf]]). Pour désactiver la vérification : `LISTO_UPDATE_CHECK=off` dans `docker-compose.yml` (la ligne est déjà prête, en commentaire), puis `docker compose up -d`.',
        ],
      },
      {
        id: 'faq-suggestion',
        title: 'Une faute de frappe revient dans les suggestions',
        blocks: ['L\'Admin : Réglages, « Administration », onglet « Courses », « Articles ». Cherchez le nom et « Corriger » : Listo dit combien d\'articles et dans combien de listes de courses il sera corrigé, puis le corrige partout (s\'il existe déjà, les deux sont réunis). « Retirer » l\'enlève seulement des suggestions, sans toucher aux listes. Un nom corrigé ou retiré peut revenir si quelqu\'un le saisit de nouveau.'],
      },
      {
        id: 'faq-orphelin',
        title: 'Liste d\'envies : un participant est parti',
        blocks: ['Un proche a réservé, puis a quitté la liste ou son compte a été désactivé : il reste participant. Sur une liste créée pour quelqu\'un d\'autre, le propriétaire le voit et peut le « Retirer », ou « Libérer » tout le souhait. Sur une liste “pour moi”, personne ne le peut (le propriétaire est le bénéficiaire et ne voit pas les réservations, c\'est voulu) : les autres participants peuvent seulement ouvrir ou fermer la réservation. Si le proche a seulement été désactivé, l\'Admin peut le réactiver le temps qu\'il « Quitte » ; sinon, supprimez le souhait puis recréez-le.'],
      },
    ],
  },
];

// --- Le guide d'une langue ---

// Tout ce qu'il faut pour afficher le guide dans une langue : { GUIDE,
// ROLES, PERMISSIONS, PERMISSIONS_NOTE, SERVER_NOTE, DOC }. 'fr' ou 'en' ;
// toute autre langue : le français (la référence).
const HELP = {
  fr: { GUIDE, ROLES, PERMISSIONS, PERMISSIONS_NOTE, SERVER_NOTE, DOC },
  en: { GUIDE: ENGLISH.GUIDE, ROLES: ENGLISH.ROLES, PERMISSIONS: ENGLISH.PERMISSIONS, PERMISSIONS_NOTE: ENGLISH.PERMISSIONS_NOTE, SERVER_NOTE: ENGLISH.SERVER_NOTE, DOC: ENGLISH.DOC },
};
export const HELP_LOCALES = Object.keys(HELP);
export const helpFor = (locale) => HELP[locale] ?? HELP.fr;

// --- Numérotation et texte enrichi (partagés par l'écran et le script) ---
// guide : les chapitres d'une langue (helpFor(langue).GUIDE), le français
// si rien n'est donné. Un renvoi [[id]] prend toujours le numéro et le
// titre du guide de la même langue.

// Plan numéroté du guide : une entrée par chapitre (niveau 1, « 3 ») et par
// section (niveau 2, « 3.2 »), dans l'ordre. Les numéros viennent seulement
// de l'ordre : déplacer une section renumérote tout, l'identifiant (ancre)
// ne change pas.
export function outline(guide = GUIDE) {
  const entries = [];
  guide.forEach((chapter, i) => {
    entries.push({ id: chapter.id, number: String(i + 1), title: chapter.title, level: 1, server: Boolean(chapter.server) });
    (chapter.sections ?? []).forEach((section, j) => {
      entries.push({ id: section.id, number: `${i + 1}.${j + 1}`, title: section.title, level: 2, chapter: chapter.id, server: Boolean(chapter.server || section.server) });
    });
  });
  return entries;
}

// Titre numéroté, le même partout (écran, sommaire, docs/guide.md) :
// chapitre « 8. Assistants IA (MCP) », section « 8.2 … » (numéros calculés)
export const numbered = (entry) => (entry.level === 1 ? `${entry.number}. ${entry.title}` : `${entry.number} ${entry.title}`);

// Numéro et titre d'une section, pour un renvoi [[id]] : « 3.8 Sauvegardes »
export function refLabel(id, guide = GUIDE) {
  const entry = outline(guide).find((e) => e.id === id);
  if (!entry) throw new Error(`Renvoi inconnu dans le guide : [[${id}]]`);
  return numbered(entry);
}

// Découpe un texte en morceaux : { text }, { code }, { ref } (identifiant
// d'une section) et { link, href } (adresse en https seulement). L'écran pose
// chaque morceau avec textContent ; le script en fait du Markdown.
export function parseInline(text) {
  const parts = [];
  const pattern = /`([^`]+)`|\[\[([a-z0-9-]+)\]\]|\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    if (match[1] !== undefined) parts.push({ code: match[1] });
    else if (match[2] !== undefined) parts.push({ ref: match[2] });
    else parts.push({ link: match[3], href: match[4] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

// Tous les textes d'un bloc (pour les vérifications automatiques)
export function blockTexts(block) {
  if (typeof block === 'string') return [block];
  if (block.ul) return block.ul;
  if (block.ol) return block.ol;
  if (block.note) return [block.note];
  if (block.sub) return [block.sub];
  if (block.table) return [...block.table.head, ...block.table.rows.flat()];
  return [];
}

// --- Recherche dans le guide ---

// Texte simple d'un texte enrichi (code, renvois et liens compris), pour
// chercher dedans ; guide : celui de la langue du texte (renvois)
export function plainText(text, guide = GUIDE) {
  return parseInline(text).map((part) => part.code ?? part.link ?? (part.ref !== undefined ? refLabel(part.ref, guide) : part.text)).join('');
}

// Tout le texte d'une suite de blocs (commandes et « Qui peut quoi » compris)
// help : le guide d'une langue (helpFor)
function blocksText(blocks, help) {
  return (blocks ?? []).flatMap((block) => {
    if (block.code !== undefined) return [block.code];
    if (block.who) return [...help.PERMISSIONS.map((p) => p.action), ...help.ROLES.map((r) => r.label), help.PERMISSIONS_NOTE];
    return blockTexts(block);
  }).map((text) => plainText(text, help.GUIDE)).join('\n');
}

// Recherche dans les titres et le texte (majuscules et accents ignorés, voir
// search.js). Renvoie null sans recherche ; sinon { chapters, count } :
// chapters, les chapitres à montrer, chacun { id, intro (ses blocs
// d'introduction contiennent le texte), sections (identifiants des sections
// à montrer : celles qui le contiennent, ou toutes si le titre du chapitre
// le contient) } ; count, le nombre de résultats (sections et
// introductions trouvées, ou le chapitre seul si seul son titre est trouvé).
// help : le guide d'une langue (helpFor(langue)), le français si rien n'est
// donné ; on cherche dans le guide de la langue affichée.
export function searchGuide(query, help = helpFor('fr')) {
  if (!isSearching(query)) return null;
  const guide = help.GUIDE;
  const entryOf = new Map(outline(guide).map((e) => [e.id, e]));
  const chapters = [];
  let count = 0;
  for (const chapter of guide) {
    const titleHit = matches(numbered(entryOf.get(chapter.id)), query);
    const intro = (chapter.blocks ?? []).length > 0 && matches(blocksText(chapter.blocks, help), query);
    const found = (chapter.sections ?? []).filter((section) => matches(`${numbered(entryOf.get(section.id))}\n${blocksText(section.blocks, help)}`, query)).map((section) => section.id);
    count += found.length + (intro ? 1 : 0) + (titleHit && !found.length && !intro ? 1 : 0);
    if (titleHit || intro || found.length) {
      chapters.push({ id: chapter.id, intro: intro || titleHit, sections: titleHit ? (chapter.sections ?? []).map((section) => section.id) : found });
    }
  }
  return { chapters, count };
}
