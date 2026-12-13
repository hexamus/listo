// Guide de Listo en français : chapitre « Présentation » (voir public/js/help-content.js).
export default {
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
          'Aucune donnée envoyée ailleurs que sur votre serveur, sauf quatre exceptions que l\'on peut désactiver : la vérification d\'une nouvelle version (GitHub, [[version]]), le nom d\'un produit scanné (Open Food Facts, [guide d\'exploitation, dans le dépôt](https://github.com/magicgg91/listo/blob/main/docs/exploitation.md#scan-serveur)), les notifications, désactivées par défaut (le service de notification de l\'appareil voit l\'heure, la taille et l\'appareil, jamais le texte : [[notif-confidentialite]]), et la dictée vocale, désactivée au départ (votre voix va au service de reconnaissance d\'Apple, de Google ou de Microsoft, jamais à Listo : [[dictee]]). Si vous connectez un assistant IA (Claude, par exemple), le contenu des listes et des notes autorisées lui est envoyé quand vous l\'interrogez ([[claude]]).',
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
};
