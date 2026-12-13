// Guide de Listo en français : chapitre « Les comptes » (voir public/js/help-content.js).
export default {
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
};
