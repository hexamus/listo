// Service worker de Listo : l'application s'ouvre même sans réseau.
//
// Ce qu'il fait :
// 1. Fichiers de l'application (page, styles, scripts, icônes) :
//    - version installée (BUILD connu, voir plus bas) : « copie gardée
//      d'abord ». Ils ont tous été copiés à l'installation, pour cette
//      version précise : Listo démarre sans attendre le réseau, même quand
//      il est faible (en magasin). Avant, chaque fichier attendait la
//      réponse du serveur (jusqu'à 3 secondes), et les scripts se chargent
//      les uns après les autres : le démarrage pouvait prendre plusieurs
//      secondes. Une nouvelle version arrive par un nouveau sw.js (copie
//      neuve), puis js/freshness.js recharge la page au bon moment ;
//    - développement (BUILD inconnu) : « réseau d'abord », pour voir tout de
//      suite chaque fichier modifié ; sans réseau, ou si le réseau met plus
//      de 3 secondes à répondre, la copie gardée.
//    Les autres pages (autorisation de Claude…) passent toujours par le
//    serveur d'abord.
// 2. Photos des articles déjà vues (GET /api/items/<id>/photo?v=…) et des
//    cartes (GET /api/cards/<carte>/photos/<photo>) : gardées
//    dans un cache à part, 150 photos au plus (les plus anciennes partent
//    d'abord), vidé à la déconnexion par l'application.
// 3. Photos prises hors ligne, pas encore envoyées (/photo-locale/…) : lues
//    dans la file d'attente du téléphone (IndexedDB). L'adresse reste celle
//    de Listo : la Content-Security-Policy n'a pas besoin d'être assouplie.
// 4. Lecteur de codes-barres du mode scan (/vendor/zxing-wasm-…/, environ
//    1 Mo) : jamais copié à l'installation ; téléchargé au premier scan, puis
//    gardé dans un cache à part (« copie gardée d'abord » : son adresse
//    contient sa version, son contenu ne change jamais). Ce cache survit aux
//    mises à jour de Listo : le lecteur n'est pas retéléchargé à chaque
//    version, seulement quand sa propre version change. Ensuite, le scan
//    marche hors ligne.
//
// 5. Notifications push (LISTO_PUSH=on) : affiche chaque message reçu
//    (jamais de message « silencieux » : Safari retirerait l'autorisation),
//    puis, quand on touche la notification, ouvre Listo sur le bon écran.
//    Le message suit le format « Declarative Web Push » (W3C) :
//    { web_push: 8030, notification: { title, body, navigate, tag, lang } }.
//    Un iPhone ou un Mac récent (Safari 18.4 et après) l'affiche lui-même,
//    sans passer par ici ; les autres navigateurs passent par ici.
//
// Ce qu'il ne fait JAMAIS : garder les réponses de l'API (/api/…, sauf les
// photos ci-dessus), le flux temps réel (/api/events), ni le lien public
// (page /p/…, données et photos /api/public/…, script js/public.js). Ces
// requêtes passent directement vers le serveur.
//
// Nouvelle version de Listo : le serveur écrit dans BUILD (ci-dessous)
// l'identifiant opaque de la version installée en servant ce fichier (voir
// server/app.js). Il change à chaque mise à jour du serveur : le navigateur
// voit un nouveau sw.js, l'installe, copie les nouveaux fichiers dans un cache
// neuf, et l'ancienne copie est effacée à l'activation. Jamais de mélange
// d'anciens et de nouveaux fichiers. Augmenter aussi de 1 le numéro au début de
// VERSION quand un fichier de l'application ou leur liste change.

const BUILD = null; // remplacé par le serveur (null : développement)
const VERSION = `v269-${BUILD ?? 'dev'}`;
const APP_CACHE = `listo-app-${VERSION}`;
const PHOTO_CACHE = 'listo-photos';
// Lecteur de codes-barres : le nom du cache suit le dossier de sa version
const VENDOR_PREFIX = '/vendor/zxing-wasm-3.1.4/';
const VENDOR_CACHE = 'listo-vendor-zxing-wasm-3.1.4';
const PHOTO_LIMIT = 150;
const NETWORK_TIMEOUT_MS = 3000;

// Fichiers de l'application (un test vérifie que la liste est complète)
const APP_FILES = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/css/listo.css',
  '/css/app.css',
  '/icons/icon.svg',
  '/icons/icon-maskable.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
  '/js/access.js',
  '/js/actions.js',
  '/js/api.js',
  '/js/boot.js',
  '/js/app-height.js',
  '/js/create-reference.js',
  '/js/theme-boot.js',
  '/js/announce.js',
  '/js/app.js',
  '/js/barcode-worker.js',
  '/js/barcode.js',
  '/js/camera.js',
  '/js/dom.js',
  '/js/format.js',
  '/js/freshness.js',
  '/js/help-content.js',
  '/js/help-fr/presentation.js',
  '/js/help-fr/possibilites.js',
  '/js/help-fr/installation.js',
  '/js/help-fr/comptes.js',
  '/js/help-fr/quotidien.js',
  '/js/help-fr/notifications.js',
  '/js/help-fr/projets.js',
  '/js/help-fr/roles.js',
  '/js/help-fr/claude.js',
  '/js/help-fr/faq.js',
  '/js/help-content-en.js',
  '/js/help-en/presentation.js',
  '/js/help-en/possibilites.js',
  '/js/help-en/installation.js',
  '/js/help-en/comptes.js',
  '/js/help-en/quotidien.js',
  '/js/help-en/notifications.js',
  '/js/help-en/projets.js',
  '/js/help-en/roles.js',
  '/js/help-en/claude.js',
  '/js/help-en/faq.js',
  '/js/help-en/tableau.js',
  '/js/history.js',
  '/js/list-icons.js',
  '/js/list-types.js',
  '/js/wishes.js',
  '/js/i18n.js',
  '/js/i18n/fr.js',
  '/js/i18n/en.js',
  '/js/i18n/fr/accueil.js',
  '/js/i18n/en/accueil.js',
  '/js/i18n/fr/agenda.js',
  '/js/i18n/en/agenda.js',
  '/js/i18n/fr/administration.js',
  '/js/i18n/en/administration.js',
  '/js/i18n/fr/compte.js',
  '/js/i18n/en/compte.js',
  '/js/i18n/fr/connexion.js',
  '/js/i18n/en/connexion.js',
  '/js/i18n/fr/notifications.js',
  '/js/i18n/en/notifications.js',
  '/js/i18n/fr/offrir.js',
  '/js/i18n/en/offrir.js',
  '/js/i18n/fr/reglages.js',
  '/js/i18n/en/reglages.js',
  '/js/i18n/fr/ajout.js',
  '/js/i18n/en/ajout.js',
  '/js/i18n/fr/annulation.js',
  '/js/i18n/en/annulation.js',
  '/js/i18n/fr/formulaire.js',
  '/js/i18n/en/formulaire.js',
  '/js/i18n/fr/icones.js',
  '/js/i18n/fr/inbox.js',
  '/js/i18n/en/icones.js',
  '/js/i18n/en/inbox.js',
  '/js/i18n/fr/liste.js',
  '/js/i18n/en/liste.js',
  '/js/i18n/fr/listes.js',
  '/js/i18n/en/listes.js',
  '/js/i18n/fr/menu.js',
  '/js/i18n/en/menu.js',
  '/js/i18n/fr/navigation.js',
  '/js/i18n/en/navigation.js',
  '/js/i18n/fr/notes.js',
  '/js/i18n/en/notes.js',
  '/js/i18n/fr/projets.js',
  '/js/i18n/en/projets.js',
  '/js/i18n/fr/raccourcis.js',
  '/js/i18n/en/raccourcis.js',
  '/js/i18n/fr/rappels.js',
  '/js/i18n/en/rappels.js',
  '/js/i18n/fr/reference.js',
  '/js/i18n/en/reference.js',
  '/js/i18n/fr/scan.js',
  '/js/i18n/en/scan.js',
  '/js/i18n/fr/aide.js',
  '/js/i18n/en/aide.js',
  '/js/i18n/fr/application.js',
  '/js/i18n/en/application.js',
  '/js/i18n/fr/claude.js',
  '/js/i18n/en/claude.js',
  '/js/i18n/fr/corbeille.js',
  '/js/i18n/en/corbeille.js',
  '/js/i18n/fr/donnees.js',
  '/js/i18n/en/donnees.js',
  '/js/i18n/fr/echeances.js',
  '/js/i18n/en/echeances.js',
  '/js/i18n/fr/format.js',
  '/js/i18n/en/format.js',
  '/js/i18n/fr/fenetres.js',
  '/js/i18n/en/fenetres.js',
  '/js/i18n/fr/mots.js',
  '/js/i18n/en/mots.js',
  '/js/i18n/fr/partage.js',
  '/js/i18n/en/partage.js',
  '/js/i18n/fr/photo.js',
  '/js/i18n/en/photo.js',
  '/js/i18n/fr/lienpublic.js',
  '/js/i18n/en/lienpublic.js',
  '/js/i18n/fr/push.js',
  '/js/i18n/en/push.js',
  '/js/i18n/fr/recherche.js',
  '/js/i18n/en/recherche.js',
  '/js/i18n/fr/reseau.js',
  '/js/i18n/en/reseau.js',
  '/js/i18n/fr/version.js',
  '/js/i18n/en/version.js',
  '/js/i18n/fr/demarrage.js',
  '/js/i18n/en/demarrage.js',
  '/js/i18n/fr/dictee.js',
  '/js/i18n/en/dictee.js',
  '/js/i18n/fr/export.js',
  '/js/i18n/en/export.js',
  '/js/i18n/fr/alertes.js',
  '/js/i18n/en/alertes.js',
  '/js/i18n/fr/archives.js',
  '/js/i18n/en/archives.js',
  '/js/i18n/fr/autorisation.js',
  '/js/i18n/en/autorisation.js',
  '/js/i18n/fr/comptes.js',
  '/js/i18n/en/comptes.js',
  '/js/i18n/fr/liens.js',
  '/js/i18n/en/liens.js',
  '/js/i18n/fr/ops.js',
  '/js/i18n/en/ops.js',
  '/js/i18n/fr/photos.js',
  '/js/i18n/en/photos.js',
  '/js/i18n/fr/references.js',
  '/js/i18n/en/references.js',
  '/js/i18n/fr/regles.js',
  '/js/i18n/en/regles.js',
  '/js/i18n/fr/repetition.js',
  '/js/i18n/en/repetition.js',
  '/js/live.js',
  '/js/localdb.js',
  '/js/photo.js',
  '/js/push.js',
  '/js/queue.js',
  '/js/router.js',
  '/js/parents.js',
  '/js/search.js',
  '/js/shortcuts.js',
  '/js/undo.js',
  '/js/bulk-add.js',
  '/js/quantity.js',
  '/js/search-row.js',
  '/js/gifts.js',
  '/js/home-tiles.js',
  '/js/changelog.js',
  '/changelog.json',
  '/js/agenda-tile.js',
  '/js/lists-tile.js',
  '/js/features.js',
  '/js/dictation.js',
  '/js/bell.js',
  '/js/scroll-lock.js',
  '/js/tabbar.js',
  '/js/repeat.js',
  '/js/subtasks.js',
  '/js/notes.js',
  '/js/projects.js',
  '/js/card-paste.js',
  '/js/project-store.js',
  '/js/project-actions.js',
  '/js/project-view.js',
  '/js/projects-tile.js',
  '/js/project-drag.js',
  '/js/screens/projects.js',
  '/js/screens/project.js',
  '/js/screens/project-card.js',
  '/js/screens/card-description.js',
  '/js/screens/card-activity.js',
  '/js/screens/card-photos.js',
  '/js/screens/project-settings.js',
  '/js/screens/project-trash.js',
  '/js/note-format.js',
  '/js/kind-tiles.js',
  '/js/tile-columns.js',
  '/js/labels.js',
  '/js/aisles.js',
  '/js/tidy-aisles.js',
  '/js/due-time.js',
  '/js/reminders.js',
  '/js/assign.js',
  '/js/deadlines.js',
  '/js/agenda-calendar.js',
  '/js/appointments.js',
  '/js/appointment-store.js',
  '/js/appointment-actions.js',
  '/js/sorting.js',
  '/js/store.js',
  '/js/swipe.js',
  '/js/tap.js',
  '/js/theme.js',
  '/js/trash-tabs.js',
  '/js/project-settings-tabs.js',
  '/js/sharing.js',
  '/js/trusted.js',
  '/js/ui.js',
  '/js/version.js',
  '/js/viewport.js',
  '/js/words.js',
  '/js/screens/account.js',
  '/js/screens/claude-connections.js',
  '/js/screens/claude-connection.js',
  '/js/screens/export.js',
  '/js/export-summary.js',
  '/js/clear-cache.js',
  '/js/calendar-file.js',
  '/js/screens/calendar-export.js',
  '/js/screens/calendar-import.js',
  '/js/screens/trash.js',
  '/js/screens/trash-parts.js',
  '/js/screens/trash-page.js',
  '/js/screens/viewfinder.js',
  '/js/screens/archives.js',
  '/js/screens/claude-consent.js',
  '/js/screens/admin.js',
  '/js/screens/admin-oidc.js',
  '/js/screens/admin-reconfirm.js',
  '/js/screens/help.js',
  '/js/screens/list-actions.js',
  '/js/screens/list-form.js',
  '/js/screens/list.js',
  '/js/screens/item-sheet.js',
  '/js/screens/lists.js',
  '/js/screens/home.js',
  '/js/screens/changelog.js',
  '/js/screens/notes.js',
  '/js/screens/note.js',
  '/js/screens/note-trash.js',
  '/js/screens/note-labels.js',
  '/js/screens/note-toolbar.js',
  '/js/screens/deadlines.js',
  '/js/screens/appointment.js',
  '/js/screens/repeat-every.js',
  '/js/screens/reminders-field.js',
  '/js/screens/appointment-trash.js',
  '/js/screens/gifts.js',
  '/js/screens/login.js',
  '/js/screens/notifications.js',
  '/js/screens/home-settings.js',
  '/js/screens/features.js',
  '/js/screens/dictation.js',
  '/js/screens/inbox.js',
  '/js/screens/pc-side.js',
  '/js/screens/scan.js',
  '/js/screens/settings.js',
  '/js/screens/share.js',
  '/js/screens/share-panel.js',
  '/js/screens/share-picker.js',
];

// Installation : copie de tous les fichiers de l'application
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE);
    await cache.addAll(APP_FILES.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting(); // la nouvelle version prend la main sans attendre
  })());
});

// Activation : effacement des copies des versions précédentes
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('listo-app-') && name !== APP_CACHE) await caches.delete(name);
      // Ancienne version du lecteur de codes-barres : effacée
      if (name.startsWith('listo-vendor-') && name !== VENDOR_CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

// (photos des articles, et des cartes d'un projet : migration 60)
const PHOTO_PATH = /^\/api\/(items\/[0-9a-f-]{36}\/photo|cards\/[0-9a-f-]{36}\/photos\/[0-9a-f-]{36})$/;
const LOCAL_PHOTO_PATH = /^\/photo-locale\/(\d+)\/(\d+)$/;

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return; // modifications : toujours le serveur
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/api/')) {
    // Seule exception dans l'API : les photos déjà vues
    if (PHOTO_PATH.test(url.pathname)) event.respondWith(cachedPhoto(request));
    return; // tout le reste de l'API : jamais gardé
  }
  if (url.pathname.startsWith('/p/')) return; // lien public : jamais gardé
  if (url.pathname.startsWith('/oidc/')) return; // connexion avec le fournisseur d'identité : toujours le serveur

  const local = LOCAL_PHOTO_PATH.exec(url.pathname);
  if (local) {
    event.respondWith(localPhoto(local[1], Number(local[2])));
    return;
  }

  if (url.pathname.startsWith(VENDOR_PREFIX)) {
    event.respondWith(vendorFile(request));
    return;
  }

  if (request.mode === 'navigate') {
    const appPage = url.pathname === '/' || url.pathname === '/index.html';
    event.respondWith(appPage ? appFile(request, '/index.html') : networkFirst(request, '/index.html'));
    return;
  }
  if (APP_FILES.includes(url.pathname)) event.respondWith(appFile(request, url.pathname));
});

// Fichier de l'application : copie gardée d'abord pour une version installée,
// réseau d'abord en développement (voir le point 1 en haut du fichier)
function appFile(request, key) {
  return BUILD ? cacheFirst(request, key) : networkFirst(request, key);
}

// Copie gardée d'abord ; sinon le réseau (et la copie est complétée)
async function cacheFirst(request, key) {
  const cache = await caches.open(APP_CACHE);
  const cached = await cache.match(key);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(key, response.clone());
  return response;
}

// Une réponse peut-elle être gardée sous cette clé ? Pour la page de
// l'application, seulement la vraie page (HTML de / ou /index.html, sans
// redirection) : sinon une autre adresse ouverte dans le navigateur
// (/healthz…) remplaçait la page de l'application sur l'appareil
// (relecture de sécurité du 8 décembre 2026)
function keepable(response, key) {
  if (key !== '/index.html') return true;
  const path = new URL(response.url).pathname;
  return !response.redirected && (path === '/' || path === '/index.html')
    && (response.headers.get('content-type') ?? '').startsWith('text/html');
}

// Réseau d'abord ; copie gardée si pas de réseau ou réseau trop lent
async function networkFirst(request, key) {
  const cache = await caches.open(APP_CACHE);
  const fromNetwork = fetch(request).then(async (response) => {
    if (response.ok && keepable(response, key)) await cache.put(key, response.clone());
    return response;
  });
  fromNetwork.catch(() => {}); // une panne réseau tardive n'est pas une erreur
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS, 'timeout'));
  try {
    const first = await Promise.race([fromNetwork, timeout]);
    if (first !== 'timeout') return first;
    return (await cache.match(key)) ?? (await fromNetwork);
  } catch {
    return (await cache.match(key)) ?? Response.error();
  }
}

// Lecteur de codes-barres : copie gardée, sinon réseau (et copie gardée si
// réussie). Clé : l'adresse sans paramètre.
async function vendorFile(request) {
  const cache = await caches.open(VENDOR_CACHE);
  const key = new URL(request.url).pathname;
  const cached = await cache.match(key);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.status === 200) await cache.put(key, response.clone());
  return response;
}

// Photo déjà vue : copie gardée, sinon réseau (et copie gardée si réussie)
async function cachedPhoto(request) {
  const cache = await caches.open(PHOTO_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.status === 200) {
    await cache.put(request, response.clone());
    const keys = await cache.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - PHOTO_LIMIT))) await cache.delete(old);
  }
  return response;
}

// Photo pas encore envoyée : lue dans la file d'attente du compte (IndexedDB)
async function localPhoto(userId, seq) {
  const notFound = () => new Response('', { status: 404 });
  try {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(`listo-u${userId}`);
      // Base absente : on ne la crée pas ici
      open.onupgradeneeded = () => open.transaction.abort();
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const entry = await new Promise((resolve, reject) => {
      const get = db.transaction('queue').objectStore('queue').get(seq);
      get.onsuccess = () => resolve(get.result);
      get.onerror = () => reject(get.error);
    });
    db.close();
    if (!entry?.blob) return notFound();
    return new Response(entry.blob, { headers: { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff' } });
  } catch {
    return notFound();
  }
}

// --- Notifications push ---

// Adresse à ouvrir : une adresse de Listo seulement (sinon l'accueil)
function listoUrl(value) {
  try {
    const url = new URL(value, self.location.origin);
    if (url.origin === self.location.origin) return url.href;
  } catch {
    // adresse illisible
  }
  return `${self.location.origin}/`;
}

// Message reçu : une notification est TOUJOURS affichée (texte par défaut si
// le message est illisible)
self.addEventListener('push', (event) => {
  let message;
  try {
    message = event.data?.json() ?? null;
  } catch {
    message = null;
  }
  const n = message?.web_push === 8030 && message.notification && typeof message.notification === 'object' ? message.notification : {};
  const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');
  const title = text(n.title, 120) || 'Listo';
  const options = {
    body: text(n.body, 500),
    lang: 'fr-FR',
    dir: 'ltr',
    icon: '/icons/icon-192.png',
    data: { url: listoUrl(n.navigate) },
  };
  const tag = text(n.tag, 64);
  if (tag) options.tag = tag;
  event.waitUntil(self.registration.showNotification(title, options));
});

// Notification touchée : Listo déjà ouvert passe au bon écran (sans
// recharger) et revient au premier plan ; sinon, Listo s'ouvre sur cet écran
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(listoUrl(event.notification.data?.url));
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (open) {
      open.postMessage({ type: 'listo-open', hash: url.hash || '#/listes' });
      await open.focus();
      return;
    }
    await self.clients.openWindow(url.href);
  })());
});
