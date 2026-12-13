// Guide de Listo en français : chapitre « Questions fréquentes et dépannage » (voir public/js/help-content.js).
export default {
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
        'Listo se met à jour tout seul, même resté ouvert des jours, écran de connexion compris : il recharge la page dès qu\'aucun texte n\'est en cours de saisie. S\'il semble rester sur une ancienne version (par exemple « Quoi de neuf » ne montre pas la dernière mise à jour) : Réglages, « À propos », « Vider le cache ». Listo se recharge et reprend tous ses fichiers sur le serveur ; vos listes, vos notes et vos modifications pas encore envoyées sont gardées. Indisponible hors ligne.',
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
};
