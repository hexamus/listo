// Viseur du scan (14 décembre 2026, maquettes design/scan-direct/, kit
// 16.83) : l'image de la caméra en direct, un cadre où viser, « Visez le
// code-barres » ; le code est lu tout seul (aucun bouton à toucher), le
// cadre passe au vert avec « Code lu », puis la caméra est rendue.
// Utilisé par la feuille « Scanner un produit » (screens/scan.js) et par le
// champ « Code-barres » de la fiche d'un article (screens/item-sheet.js).
//
// createViewfinder({ onCode, onProblem }) renvoie { element, start, stop } :
// - element : le viseur, à placer dans la feuille ;
// - start() : ouvre la caméra (le navigateur demande l'autorisation la
//   première fois) et commence la lecture ; à appeler seulement après un
//   appui de la personne ;
// - stop() : rend la caméra et arrête la lecture (sans effet si déjà fait) ;
// - onCode(code) : code lu (normalisé, 8 ou 13 chiffres), caméra déjà rendue ;
// - onProblem(raison) : caméra impossible à ouvrir ('refused', 'none',
//   'busy', 'unavailable', voir camera.js) ou lecteur indisponible
//   ('reader') ; la caméra est déjà rendue.
//
// Application en arrière-plan : la caméra est rendue, puis rouverte au
// retour si le viseur est toujours affiché.

import { h, icon } from '../dom.js';
import { t } from '../i18n.js';
import { readFrame, forgetFrames, ReaderUnavailable } from '../barcode.js';
import { CAMERA_CONSTRAINTS, FRAME_INTERVAL_MS, FOUND_DELAY_MS, canUseCamera, cameraProblem, stopStream } from '../camera.js';

export function createViewfinder({ onCode, onProblem }) {
  // playsinline : sur l'iPhone, la vidéo reste dans la page (jamais en
  // plein écran) ; muted : jamais de son (il n'y a pas de micro, de toute façon)
  const video = h('video', { class: 'scanview__video', playsinline: true, muted: true, autoplay: true, 'aria-hidden': 'true' });
  video.muted = true;
  const hint = h('p', { class: 'scanview__hint', role: 'status' }, t('scan.viseur.ouverture'));
  const found = h('p', { class: 'scanview__ok', role: 'status', hidden: true }, icon('check', 'icon--sm'), t('scan.viseur.lu'));
  const element = h('div', { class: 'scanview' },
    video, h('div', { class: 'scanview__frame', 'aria-hidden': 'true' }), hint, found);

  let stream = null;
  let wanted = false; // viseur affiché et en service (sinon : rien ne tourne)
  let turn = 0;       // numéro de l'ouverture en cours : une réponse en retard est ignorée
  let timer = null;

  // Rend la caméra et arrête la lecture, sans toucher à « wanted »
  function release() {
    turn += 1;
    clearTimeout(timer);
    timer = null;
    stopStream(stream);
    stream = null;
    video.srcObject = null;
    forgetFrames();
  }

  async function open() {
    const mine = ++turn;
    element.classList.remove('scanview--ok');
    found.hidden = true;
    hint.hidden = false;
    hint.textContent = t('scan.viseur.ouverture');
    if (!canUseCamera()) {
      fail('unavailable');
      return;
    }
    let opened;
    try {
      opened = await navigator.mediaDevices.getUserMedia(CAMERA_CONSTRAINTS);
    } catch (err) {
      if (mine === turn) fail(cameraProblem(err));
      return;
    }
    // Viseur fermé (ou rouvert) pendant la demande : caméra rendue aussitôt
    if (mine !== turn || !wanted) {
      stopStream(opened);
      return;
    }
    stream = opened;
    video.srcObject = opened;
    try {
      await video.play();
    } catch {
      // lecture déjà lancée par autoplay, ou refusée : la boucle attend l'image
    }
    if (mine !== turn) return;
    hint.textContent = t('scan.viseur.visez');
    read(mine, 0);
  }

  // Lit une image, puis la suivante, jusqu'à un code
  async function read(mine, count) {
    if (mine !== turn) return;
    if (video.readyState >= 2 && video.videoWidth) {
      let code;
      try {
        code = await readFrame(video, { harder: count % 3 === 2 });
      } catch (err) {
        if (mine === turn) fail(err instanceof ReaderUnavailable ? 'reader' : 'unavailable');
        return;
      }
      if (mine !== turn) return;
      if (code) {
        done(code);
        return;
      }
    }
    timer = setTimeout(() => read(mine, count + 1), FRAME_INTERVAL_MS);
  }

  // Code lu : image figée, cadre vert, « Code lu », puis la suite
  function done(code) {
    video.pause();
    element.classList.add('scanview--ok');
    hint.hidden = true;
    found.hidden = false;
    const mine = turn;
    timer = setTimeout(() => {
      if (mine !== turn) return;
      stop();
      onCode(code);
    }, FOUND_DELAY_MS);
  }

  function fail(reason) {
    stop();
    onProblem(reason);
  }

  // Arrière-plan : caméra rendue ; retour : rouverte si toujours voulue
  function onVisibility() {
    if (!wanted) return;
    if (document.hidden) {
      // Code déjà lu : la suite arrive, seule la caméra est rendue
      if (element.classList.contains('scanview--ok')) {
        stopStream(stream);
        stream = null;
      } else {
        release();
      }
    } else if (!stream && !element.classList.contains('scanview--ok')) open();
  }

  function start() {
    if (wanted) return;
    wanted = true;
    document.addEventListener('visibilitychange', onVisibility);
    open();
  }

  function stop() {
    wanted = false;
    document.removeEventListener('visibilitychange', onVisibility);
    release();
  }

  return { element, start, stop };
}
