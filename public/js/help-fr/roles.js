// Guide de Listo en français : chapitre « Rôle par rôle » (voir public/js/help-content.js).
export default {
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
};
