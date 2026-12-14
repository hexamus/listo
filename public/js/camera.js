// Caméra du viseur de scan (14 décembre 2026, décision du propriétaire :
// lire le code-barres en direct, comme Popote & Cellier, au lieu d'ouvrir
// l'appareil photo du téléphone). Règles simples, sans écran, testées
// automatiquement ; l'écran est dans screens/viewfinder.js.
//
// Ce qui est sûr :
// - la caméra n'est demandée qu'après un appui sur « Scanner » (jamais au
//   chargement d'un écran), et le navigateur demande l'autorisation à la
//   personne ;
// - l'en-tête Permissions-Policy la permet à Listo seul (« camera=(self) »)
//   et l'interdit sur le lien public (server/app.js) ;
// - les images restent dans le navigateur : lues une à une par le lecteur
//   (barcode.js), jamais gardées ni envoyées ; seul le numéro du code part
//   vers Listo, comme avec une photo ;
// - la caméra est rendue dès que le code est lu, que la feuille se ferme ou
//   que l'application passe en arrière-plan.

// Caméra arrière de préférence (téléphone) ; n'importe laquelle sinon
// (ordinateur : la webcam). Image moyenne : assez de détail pour un code,
// sans charger le téléphone. Jamais le micro.
export const CAMERA_CONSTRAINTS = Object.freeze({
  audio: false,
  video: {
    facingMode: { ideal: 'environment' },
    width: { ideal: 1280 },
    height: { ideal: 720 },
  },
});

// Délai entre deux images lues (millisecondes) : la lecture d'une image
// prend elle-même quelques dizaines de millisecondes, dans le worker
export const FRAME_INTERVAL_MS = 120;
// Temps pendant lequel le cadre vert « Code lu » reste affiché
export const FOUND_DELAY_MS = 450;

// Le navigateur sait-il ouvrir la caméra dans la page ? (adresse sûre en
// https, navigateur récent). Sinon : photo ou code tapé.
export function canUseCamera(nav = globalThis.navigator, secure = globalThis.isSecureContext) {
  return Boolean(secure) && typeof nav?.mediaDevices?.getUserMedia === 'function';
}

// Raison d'un échec d'ouverture de la caméra, pour le message affiché :
// - 'refused' : la personne (ou un réglage) a refusé l'accès ;
// - 'none' : aucune caméra (ordinateur sans webcam) ;
// - 'busy' : caméra déjà prise par une autre application ;
// - 'unavailable' : tout le reste (navigateur ancien, erreur inconnue).
export function cameraProblem(error) {
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
    case 'PermissionDeniedError':
      return 'refused';
    case 'NotFoundError':
    case 'OverconstrainedError':
    case 'DevicesNotFoundError':
      return 'none';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'busy';
    default:
      return 'unavailable';
  }
}

// Rend la caméra (le voyant s'éteint) : chaque piste du flux est arrêtée
export function stopStream(stream) {
  for (const track of stream?.getTracks?.() ?? []) track.stop();
}
