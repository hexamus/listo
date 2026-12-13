// « Vider le cache » (Réglages › À propos ; décision du propriétaire du
// 13 décembre 2026, reprise de Popote & Cellier) : bouton de secours quand
// l'application semble rester sur une ancienne version.
//
// Efface les caches de Listo (code de l'application, photos gardées pour le
// hors-ligne, lecteur de codes-barres : tout se retélécharge) et désinscrit
// le service worker, puis recharge la page : le navigateur reprend tout sur
// le serveur, et l'application réinscrit son service worker.
// Ne touche jamais à la copie locale (IndexedDB : listes, notes,
// modifications pas encore envoyées) ni aux réglages de l'appareil
// (localStorage). Les caches d'autres sites ou applications ne sont pas
// visibles d'ici, et seuls ceux dont le nom commence par « listo- » sont
// effacés.

export const CACHE_PREFIX = 'listo-';

// Dépendances données par l'appelant (le navigateur, ou un test)
export async function clearAppCache({ caches, serviceWorker, reload }) {
  let removed = 0;
  if (caches) {
    for (const name of await caches.keys()) {
      if (name.startsWith(CACHE_PREFIX) && await caches.delete(name)) removed += 1;
    }
  }
  const registrations = (await serviceWorker?.getRegistrations?.()) ?? [];
  for (const registration of registrations) await registration.unregister();
  reload();
  return { caches: removed, workers: registrations.length };
}
