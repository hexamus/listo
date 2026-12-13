// Guide de Listo en français : chapitre « Notifications » (voir public/js/help-content.js).
export default {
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
};
