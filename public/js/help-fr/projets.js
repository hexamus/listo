// Guide de Listo en français : chapitre « Projets » (voir public/js/help-content.js).
export default {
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
};
