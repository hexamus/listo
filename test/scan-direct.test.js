// Scan du code-barres en direct (14 décembre 2026, maquettes
// design/scan-direct/, décisions du propriétaire : feuille comme Popote,
// champ « Code-barres » toujours visible, même viseur pour la fiche d'un
// article, webcam sur l'ordinateur, pas de phrase « première fois »).
// Points sensibles vérifiés ici :
// - la caméra n'est ouverte que par le viseur, après un appui, et rendue
//   dès que le code est lu, que le viseur s'arrête ou que l'application
//   passe en arrière-plan (aussi quand la réponse du téléphone arrive après) ;
// - les images ne quittent jamais le navigateur (aucun envoi dans ces fichiers) ;
// - caméra refusée, absente, occupée ou indisponible : la raison est donnée,
//   pour proposer la photo ou le code tapé.
// Le rendu réel (caméra, autorisation, vitesse) se vérifie sur un vrai
// iPhone et un vrai Android.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAMERA_CONSTRAINTS, canUseCamera, cameraProblem, stopStream } from '../public/js/camera.js';
import { frameCrop, FRAME_MAX_WIDTH } from '../public/js/barcode.js';
import fr from '../public/js/i18n/fr.js';
import en from '../public/js/i18n/en.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const code = (file) => read(file).split('\n').map((line) => line.replace(/\/\/.*$/, '')).join('\n');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('caméra : arrière de préférence, jamais le micro', () => {
  assert.equal(CAMERA_CONSTRAINTS.audio, false);
  assert.deepEqual(CAMERA_CONSTRAINTS.video.facingMode, { ideal: 'environment' });
  assert.ok(Object.isFrozen(CAMERA_CONSTRAINTS));
});

test('caméra : utilisable seulement sur une adresse sûre, avec un navigateur qui sait l\'ouvrir', () => {
  const nav = { mediaDevices: { getUserMedia: () => {} } };
  assert.equal(canUseCamera(nav, true), true);
  assert.equal(canUseCamera(nav, false), false, 'adresse non sûre (http)');
  assert.equal(canUseCamera({}, true), false, 'navigateur ancien');
  assert.equal(canUseCamera(undefined, true), false);
});

test('caméra impossible : raison donnée pour le message', () => {
  const cases = {
    NotAllowedError: 'refused', SecurityError: 'refused', PermissionDeniedError: 'refused',
    NotFoundError: 'none', OverconstrainedError: 'none', DevicesNotFoundError: 'none',
    NotReadableError: 'busy', TrackStartError: 'busy', AbortError: 'busy',
    TypeError: 'unavailable', Bizarre: 'unavailable',
  };
  for (const [name, reason] of Object.entries(cases)) assert.equal(cameraProblem({ name }), reason, name);
  assert.equal(cameraProblem(null), 'unavailable');
  assert.equal(cameraProblem(undefined), 'unavailable');
});

test('caméra rendue : chaque piste arrêtée ; sans flux, rien', () => {
  const stopped = [];
  stopStream({ getTracks: () => [{ stop: () => stopped.push(1) }, { stop: () => stopped.push(2) }] });
  assert.deepEqual(stopped, [1, 2]);
  assert.doesNotThrow(() => stopStream(null));
  assert.doesNotThrow(() => stopStream({}));
});

test('partie lue de chaque image : le centre, 960 pixels de large au plus, jamais agrandie', () => {
  const big = frameCrop(1920, 1080);
  assert.equal(big.sw, 1728);
  assert.equal(big.sh, 648);
  assert.equal(big.sx, 96);
  assert.equal(big.sy, 216);
  assert.equal(big.dw, FRAME_MAX_WIDTH);
  assert.equal(big.dh, Math.round(648 * (960 / 1728)));
  const small = frameCrop(640, 480);
  assert.equal(small.dw, small.sw, 'petite image : pas agrandie');
  assert.equal(small.dh, small.sh);
  // Toujours dans l'image
  for (const [w, h] of [[1280, 720], [720, 1280], [1, 1], [3, 2]]) {
    const a = frameCrop(w, h);
    assert.ok(a.sx >= 0 && a.sy >= 0 && a.sx + a.sw <= w && a.sy + a.sh <= h, `${w}×${h}`);
    assert.ok(a.dw >= 1 && a.dh >= 1);
  }
});

// --- Viseur, avec un faux navigateur : document, caméra, worker du lecteur ---
class FakeNode {
  constructor(tag) {
    this.tag = tag;
    this.attrs = {};
    this.children = [];
    this.listeners = {};
    const classes = new Set();
    this.classList = { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) };
    this._text = null;
  }
  setAttribute(name, value) { this.attrs[name] = value; }
  getAttribute(name) { return this.attrs[name] ?? null; }
  append(...nodes) { this.children.push(...nodes); }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  get textContent() { return this._text ?? this.children.map((c) => c.textContent ?? '').join(''); }
  set textContent(value) { this._text = value; this.children = []; }
}
class FakeVideo extends FakeNode {
  constructor() {
    super('video');
    this.readyState = 0;
    this.videoWidth = 0;
    this.videoHeight = 0;
    this.paused = true;
    this.srcObject = null;
  }
  async play() {
    this.paused = false;
    this.readyState = 4;
    this.videoWidth = 1280;
    this.videoHeight = 720;
  }
  pause() { this.paused = true; }
}

// Réponse du faux lecteur : le worker de barcode.js est gardé d'un test à
// l'autre (comme dans le navigateur), il lit donc toujours la réponse du test en cours
let currentCodes = () => [];
function fakeBrowser(t, { getUserMedia, codes = () => [] }) {
  currentCodes = codes;
  const docListeners = {};
  const streams = [];
  const calls = [];
  globalThis.Node = FakeNode;
  globalThis.document = {
    hidden: false,
    createElement: (tag) => {
      if (tag === 'video') return new FakeVideo();
      if (tag === 'canvas') {
        const canvas = new FakeNode('canvas');
        canvas.getContext = () => ({
          drawImage: () => {},
          getImageData: (x, y, w, h) => ({ width: w, height: h, data: { buffer: new ArrayBuffer(4) } }),
        });
        return canvas;
      }
      return new FakeNode(tag);
    },
    createElementNS: (ns, tag) => new FakeNode(tag),
    createTextNode: (text) => ({ textContent: text }),
    addEventListener: (type, fn) => { (docListeners[type] ??= new Set()).add(fn); },
    removeEventListener: (type, fn) => { docListeners[type]?.delete(fn); },
  };
  const makeStream = () => {
    const stream = { stopped: 0, getTracks: () => [{ stop: () => { stream.stopped += 1; } }] };
    streams.push(stream);
    return stream;
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { mediaDevices: getUserMedia === null ? undefined : { getUserMedia: (constraints) => { calls.push(constraints); return getUserMedia(makeStream); } } },
  });
  globalThis.isSecureContext = true;
  globalThis.trustedTypes = { createPolicy: () => ({ createScriptURL: (v) => v }) };
  globalThis.Worker = class {
    constructor() { this.listeners = {}; }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    postMessage(message) {
      const answer = message.type === 'prepare' ? { ready: true } : { codes: currentCodes(message) };
      setTimeout(() => this.listeners.message?.({ data: { id: message.id, ...answer } }), 1);
    }
    terminate() {}
  };
  t.after(() => {
    delete globalThis.Node;
    delete globalThis.document;
    delete globalThis.navigator;
    delete globalThis.isSecureContext;
    delete globalThis.trustedTypes;
    delete globalThis.Worker;
  });
  const visibility = (hidden) => {
    globalThis.document.hidden = hidden;
    for (const fn of docListeners.visibilitychange ?? []) fn();
  };
  return { streams, calls, visibility, listening: () => docListeners.visibilitychange?.size ?? 0 };
}

test('viseur : code lu tout seul, caméra rendue, puis le code', async (t) => {
  let n = 0;
  const env = fakeBrowser(t, {
    getUserMedia: async (make) => make(),
    // Rien sur les deux premières images, puis le code (une sur trois : poussée)
    codes: (message) => {
      n += 1;
      if (n === 3) assert.equal(message.quick, false, 'troisième image : recherche poussée');
      else assert.equal(message.quick, true);
      return n >= 3 ? ['3017620422003'] : [];
    },
  });
  const { createViewfinder } = await import('../public/js/screens/viewfinder.js');
  const got = [];
  const problems = [];
  const vf = createViewfinder({ onCode: (c) => got.push(c), onProblem: (r) => problems.push(r) });
  assert.equal(env.calls.length, 0, 'rien avant start()');
  vf.start();
  vf.start(); // deux appuis : une seule caméra
  await wait(900);
  assert.equal(env.calls.length, 1);
  assert.deepEqual(env.calls[0], CAMERA_CONSTRAINTS);
  assert.deepEqual(got, ['3017620422003']);
  assert.deepEqual(problems, []);
  assert.equal(env.streams[0].stopped, 1, 'caméra rendue');
  assert.equal(env.listening(), 0, 'plus rien n\'écoute');
  assert.ok(vf.element.classList.contains('scanview--ok'), 'cadre vert');
});

test('viseur arrêté pendant la demande d\'autorisation : la caméra accordée ensuite est rendue aussitôt', async (t) => {
  let grant;
  const env = fakeBrowser(t, { getUserMedia: (make) => new Promise((resolve) => { grant = () => resolve(make()); }) });
  const { createViewfinder } = await import('../public/js/screens/viewfinder.js');
  const got = [];
  const vf = createViewfinder({ onCode: (c) => got.push(c), onProblem: () => assert.fail('aucun problème') });
  vf.start();
  vf.stop(); // feuille fermée avant la réponse
  grant();
  await wait(50);
  assert.equal(env.streams[0].stopped, 1);
  assert.deepEqual(got, []);
});

test('caméra refusée, absente, ou navigateur sans caméra : raison donnée, rien ne tourne', async (t) => {
  for (const [name, reason] of [['NotAllowedError', 'refused'], ['NotFoundError', 'none'], ['NotReadableError', 'busy']]) {
    const env = fakeBrowser(t, { getUserMedia: async () => { throw Object.assign(new Error('x'), { name }); } });
    const { createViewfinder } = await import('../public/js/screens/viewfinder.js');
    const problems = [];
    const vf = createViewfinder({ onCode: () => assert.fail(), onProblem: (r) => problems.push(r) });
    vf.start();
    await wait(20);
    assert.deepEqual(problems, [reason], name);
    assert.equal(env.listening(), 0);
  }
  const env = fakeBrowser(t, { getUserMedia: null });
  const { createViewfinder } = await import('../public/js/screens/viewfinder.js');
  const problems = [];
  createViewfinder({ onCode: () => assert.fail(), onProblem: (r) => problems.push(r) }).start();
  await wait(20);
  assert.deepEqual(problems, ['unavailable']);
  assert.equal(env.calls.length, 0);
});

test('application en arrière-plan : caméra rendue, puis rouverte au retour', async (t) => {
  const env = fakeBrowser(t, { getUserMedia: async (make) => make() });
  const { createViewfinder } = await import('../public/js/screens/viewfinder.js');
  const vf = createViewfinder({ onCode: () => assert.fail('aucun code'), onProblem: () => assert.fail('aucun problème') });
  vf.start();
  await wait(30);
  env.visibility(true);
  assert.equal(env.streams[0].stopped, 1, 'rendue en arrière-plan');
  env.visibility(false);
  await wait(30);
  assert.equal(env.calls.length, 2, 'rouverte au retour');
  vf.stop();
  assert.equal(env.streams[1].stopped, 1);
  env.visibility(true);
  env.visibility(false);
  await wait(30);
  assert.equal(env.calls.length, 2, 'viseur arrêté : jamais rouverte');
});

test('la caméra n\'est ouverte que par le viseur ; les images ne quittent jamais le navigateur', () => {
  const files = fs.readdirSync(path.join(ROOT, 'public/js'), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => `public/js/${f}`);
  for (const file of files) {
    const count = (code(file).match(/getUserMedia\(/g) ?? []).length;
    assert.equal(count, file === 'public/js/screens/viewfinder.js' ? 1 : 0, file);
  }
  for (const file of ['public/js/screens/viewfinder.js', 'public/js/camera.js', 'public/js/barcode.js', 'public/js/barcode-worker.js']) {
    assert.doesNotMatch(code(file), /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|toBlob|toDataURL|MediaRecorder|localStorage|indexedDB|post\(/, file);
  }
  // Jamais le micro, jamais d'enregistrement
  assert.doesNotMatch(code('public/js/camera.js'), /audio: true/);
});

test('feuille « Scanner un produit » : viseur, champ toujours visible, photo en secours, caméra rendue à chaque étape', () => {
  const scan = code('public/js/screens/scan.js');
  assert.match(scan, /show\(viewfinder\.element, codeForm\(\), photoLink\);/);
  // Le champ n'est jamais caché derrière un bouton (décision du 14 décembre 2026)
  const form = scan.slice(scan.indexOf('function codeForm()'), scan.indexOf('function live()'));
  assert.doesNotMatch(form, /hidden/);
  // Jamais de curseur mis tout seul
  assert.doesNotMatch(scan, /input\.focus\(|nameInput\.focus\(|autofocus/);
  // Chaque étape, et la fermeture, rendent la caméra
  assert.match(scan, /const show = \(\.\.\.children\) => \{\s*stopCamera\(\);/);
  assert.match(scan, /onClose: \(\) => \{\s*session = null;\s*current \+= 1;\s*stopCamera\(\);/);
  // La photo de secours rend d'abord la caméra
  assert.match(scan, /el\.addEventListener\('click', \(\) => stopCamera\(\)\);/);
  // Pas de phrase « première fois » (décision du 14 décembre 2026)
  for (const value of Object.values(fr)) if (typeof value === 'string') assert.doesNotMatch(value, /une seule fois\. Les images/);
  // Fiche d'un article : le même viseur, caméra rendue à la fermeture
  const sheet = code('public/js/screens/item-sheet.js');
  assert.match(sheet, /const viewfinder = createViewfinder\(\{/);
  assert.match(sheet, /onClose: \(\) => \{\s*stopCamera\(\);/);
});

test('textes du viseur en français et en anglais', () => {
  for (const key of ['scan.viseur.ouverture', 'scan.viseur.visez', 'scan.viseur.lu', 'scan.photo.lien', 'scan.photo.bouton',
    'scan.camera.refusee', 'scan.camera.absente', 'scan.camera.occupee', 'scan.camera.indisponible', 'scan.code.rechercher']) {
    assert.ok(fr[key], `fr ${key}`);
    assert.ok(en[key], `en ${key}`);
  }
  assert.equal(fr['scan.viseur.visez'], 'Visez le code-barres');
  assert.equal(fr['scan.viseur.lu'], 'Code lu');
  assert.equal(fr['scan.code.rechercher'], 'Chercher ce code');
});

test('en-tête : caméra permise à Listo seul dans l\'application, interdite sur le lien public', async () => {
  const { PERMISSIONS_POLICY, APP_PERMISSIONS_POLICY } = await import('../server/app.js');
  assert.match(APP_PERMISSIONS_POLICY, /(^|, )camera=\(self\)(,|$)/);
  assert.match(PERMISSIONS_POLICY, /(^|, )camera=\(\)(,|$)/);
});
