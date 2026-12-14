// Guide de Listo en français : chapitre « Les possibilités » (voir public/js/help-content.js).
export default {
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
        'Mode scan : le code-barres d\'un produit, lu par la caméra, donne son nom ([[scan]]).',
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
};
