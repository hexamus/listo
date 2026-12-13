// Page « Exporter mes données » (Mon compte › Mes données,
// #/reglages/compte/export ; maquettes design/export/, décisions du
// propriétaire des 11 et 13 décembre 2026).
//
// Ce que contiendra le fichier (nombres lus sur le serveur, GET
// /api/me/export), le choix « Avec les photos », puis « Exporter » :
// 1. la feuille « Confirmez que c'est vous » (mot de passe, et code si la
//    double authentification est activée) ; pour une session ouverte avec
//    le fournisseur d'identité, départ vers lui (/oidc/connexion?export),
//    retour sur cette page (?authelia=confirme), puis « Exporter » ;
// 2. un ticket à usage unique (POST /api/me/export/ticket) ;
// 3. un formulaire caché envoyé au serveur : le navigateur télécharge le
//    fichier lui-même (le téléphone n'en garde aucune copie en mémoire).
// La page ne peut pas savoir quand le téléchargement se termine : elle
// dit qu'il est lancé, avec l'avertissement (fichier non protégé).
// Une erreur du téléchargement revient ici (?erreur=expire ou echec).
// Hors ligne : indisponible.

import { h, icon, field, passwordInput, errorNote, replace } from '../dom.js';
import { get, post, errorMessage } from '../api.js';
import { replaceAddress, goParent } from '../router.js';
import { openSheet, onPc } from '../ui.js';
import { providerName } from '../app.js';
import { t, getLocale, intlTag } from '../i18n.js';
import { topbar, row } from './settings.js';

const PHOTOS_KEY = 'listo-export-photos'; // choix gardé pendant le passage chez le fournisseur
const BUSY_MS = 3000; // « Préparation du fichier… », puis « Téléchargement lancé »

// Mémoire de l'onglet (peut manquer : navigation privée)
const session = {
  get(key) {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      if (value === null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, value);
    } catch {
      // sans mémoire : le choix des photos revient à « non »
    }
  },
};

// Taille lisible : « 850 Ko », « 12,4 Mo »
export function sizeText(bytes, locale = getLocale()) {
  const number = (value, digits) => new Intl.NumberFormat(intlTag(locale), { maximumFractionDigits: digits }).format(value);
  if (bytes < 1024 * 1024) return t('export.taille.ko', { size: number(Math.max(1, Math.round(bytes / 1024)), 0) });
  return t('export.taille.mo', { size: number(bytes / (1024 * 1024), 1) });
}

// Lignes « Dans le fichier » : seulement les fonctions utilisées
export function contentRows(summary) {
  const rows = [];
  if (summary.features.lists) {
    const lists = t('export.contenu.listes', { count: summary.lists });
    rows.push({ iconName: 'tasks', title: t('export.contenu.listes.titre'), sub: summary.archived ? t('export.contenu.listes.archives', { count: summary.archived, lists }) : lists });
  }
  if (summary.features.notes) rows.push({ iconName: 'note', title: t('export.contenu.notes.titre'), sub: t('export.contenu.notes', { count: summary.notes }) });
  if (summary.features.projects) {
    rows.push({ iconName: 'kanban', title: t('export.contenu.projets.titre'), sub: t('export.contenu.projets', { count: summary.projects, cards: t('export.contenu.cartes', { count: summary.cards }) }) });
  }
  if (summary.features.agenda) rows.push({ iconName: 'calendar', title: t('export.contenu.agenda.titre'), sub: t('export.contenu.agenda', { count: summary.appointments }) });
  return rows;
}

// Sous-titre de « Avec les photos »
export function photosText(summary) {
  const size = sizeText(summary.photoBytes);
  if (summary.itemPhotos && summary.cardPhotos) return t('export.photos.tout', { count: summary.photos, size });
  if (summary.cardPhotos) return t('export.photos.cartes', { count: summary.photos, size });
  return t('export.photos.articles', { count: summary.photos, size });
}

export function renderExport() {
  const container = h('div', { class: 'screen export' },
    topbar(t('export.titre'), goParent),
    h('div', { class: 'body' }, h('p', { class: 'muted' }, t('export.chargement'))));
  load(container);
  return container;
}

async function load(container) {
  // Retour du fournisseur d'identité ou d'un téléchargement refusé :
  // message lu une fois, puis l'adresse redevient celle de la page
  const query = new URLSearchParams(String(location.hash).split('?')[1] ?? '');
  const back = { provider: query.get('authelia'), error: query.get('erreur') };
  if (back.provider || back.error) replaceAddress('exportData');
  if (!navigator.onLine) return replace(container, topbar(t('export.titre'), goParent), offlineBody());
  try {
    const summary = await get('/api/me/export');
    return replace(container, topbar(t('export.titre'), goParent), pageBody(summary, back));
  } catch (err) {
    return replace(container, topbar(t('export.titre'), goParent),
      h('div', { class: 'body' }, h('div', { class: 'note note--danger', role: 'alert' }, icon('alert'), h('p', {}, err.status ? errorMessage(err) : t('export.erreurChargement')))));
  }
}

// Hors ligne : rien à lire, bouton grisé
function offlineBody() {
  const body = h('div', { class: 'body' },
    h('p', { class: 'page-intro' }, t('export.intro')),
    h('div', { class: 'export__action' },
      h('div', { class: 'note', role: 'status' }, icon('cloud-off', 'icon--sm'), h('p', {}, t('export.horsLigne'))),
      h('button', { class: 'btn btn--primary btn--block', type: 'button', disabled: true }, icon('download', 'icon--sm'), t('export.bouton'))));
  // De retour en ligne : la page se recharge d'elle-même
  window.addEventListener('online', () => {
    const screen = body.closest('.screen');
    if (screen?.isConnected) load(screen);
  }, { once: true });
  return body;
}

function pageBody(summary, back) {
  const provider = summary.provider ?? providerName();
  let photos = summary.photos > 0 && (back.provider ? session.get(PHOTOS_KEY) === '1' : false);
  let providerConfirmed = !!summary.providerConfirmed;
  session.set(PHOTOS_KEY, null);

  // « Dans le fichier »
  const inside = [
    h('h2', { class: 'section-title' }, t('export.contenu.titre')),
    h('div', { class: 'group' }, contentRows(summary).map((r) => row(r))),
    h('div', { class: 'group-after' }, h('p', { class: 'muted' }, t('export.absent'))),
  ];

  // « Photos » (seulement s'il y en a)
  let photosBlock = null;
  if (summary.photos > 0) {
    const titleId = 'export-photos-title';
    const subId = 'export-photos-sub';
    const toggle = h('button', { class: 'switch', type: 'button', role: 'switch', 'aria-checked': String(photos), 'aria-labelledby': titleId, 'aria-describedby': subId });
    toggle.addEventListener('click', () => {
      photos = !photos;
      toggle.setAttribute('aria-checked', String(photos));
    });
    photosBlock = [
      h('h2', { class: 'section-title' }, t('export.photos.section')),
      h('div', { class: 'group list-options' },
        h('div', { class: 'toggle-row' },
          h('div', { class: 'grow' }, h('span', { class: 'row__title', id: titleId }, t('export.photos.titre')), h('span', { class: 'row__sub', id: subId }, photosText(summary))),
          toggle)),
    ];
  }

  // Bouton et messages
  const action = h('div', { class: 'export__action' });
  const notice = errorNote();
  const confirmHint = () => {
    if (summary.confirmWith === 'provider') return t('export.confirmerAvant.fournisseur', { provider });
    return summary.twoFactor ? t('export.confirmerAvant.code') : t('export.confirmerAvant.motDePasse');
  };
  const paintIdle = ({ again = false, done = null } = {}) => {
    const button = h('button', { class: again ? 'btn btn--secondary btn--block' : 'btn btn--primary btn--block', type: 'button', onClick: start },
      icon('download', 'icon--sm'), t(again ? 'export.bouton.encore' : 'export.bouton'));
    replace(action,
      done ? h('div', { class: 'note', role: 'status' }, icon('check', 'icon--sm'), h('p', {}, t('export.termine', { name: done }))) : null,
      notice.note,
      button,
      again ? null : h('p', { class: 'muted export__hint' }, providerConfirmed ? t('export.fournisseur.confirme') : confirmHint()));
  };
  const paintBusy = () => replace(action,
    h('button', { class: 'btn btn--primary btn--block', type: 'button', disabled: true, 'aria-busy': 'true' }, icon('sync', 'icon--sm'), t('export.preparation')),
    h('p', { class: 'muted export__hint', role: 'status' }, t('export.preparation.detail')));

  // Téléchargement : formulaire caché, envoyé au serveur (le ticket ne
  // passe jamais dans une adresse)
  const download = (ticket, fileName) => {
    paintBusy();
    const form = h('form', { method: 'post', action: '/api/me/export/download', hidden: true },
      h('input', { type: 'hidden', name: 'ticket', value: ticket }));
    document.body.append(form);
    form.submit();
    form.remove();
    setTimeout(() => paintIdle({ again: true, done: fileName }), BUSY_MS);
  };

  // « Exporter »
  async function start() {
    notice.show('');
    if (!navigator.onLine) return notice.show(t('export.horsLigne'));
    if (summary.confirmWith === 'provider') {
      if (!providerConfirmed) return askProvider(provider, photos);
      paintBusy();
      try {
        const { ticket, fileName } = await post('/api/me/export/ticket', { photos });
        providerConfirmed = false; // à usage unique
        return download(ticket, fileName);
      } catch (err) {
        providerConfirmed = false;
        paintIdle();
        return notice.show(errorMessage(err));
      }
    }
    const result = await askPassword(summary, photos);
    if (result) download(result.ticket, result.fileName);
    return undefined;
  }

  paintIdle();
  if (back.provider === 'confirme' && !providerConfirmed) notice.show(t('export.fournisseur.nonConfirme'));
  if (back.provider === 'non-confirme') notice.show(t('export.fournisseur.nonConfirme'));
  if (back.error === 'expire') notice.show(t('export.ticket.expire'));
  if (back.error === 'echec') notice.show(t('export.echec'));

  const intro = h('p', { class: 'page-intro' }, t('export.intro'));
  // Ordinateur : deux colonnes (le contenu à gauche ; photos et bouton à
  // droite), comme Mon compte
  const content = onPc()
    ? [intro, h('div', { class: 'account__cols' }, h('div', { class: 'account__col' }, inside), h('div', { class: 'account__col' }, photosBlock, action))]
    : [intro, inside, photosBlock, action];
  return h('div', { class: 'body' }, content);
}

// Session ouverte avec le fournisseur d'identité : la confirmation se fait
// chez lui, puis retour sur cette page
function askProvider(provider, photos) {
  let sheet = null;
  sheet = openSheet({
    title: t('export.confirmer.titre'),
    sub: t('export.confirmer.sousFournisseur', { provider }),
    content: h('div', { class: 'form-body' },
      h('div', { class: 'dialog__actions' },
        h('button', { class: 'btn btn--secondary', type: 'button', onClick: () => sheet?.close() }, t('fenetres.annuler')),
        h('button', {
          class: 'btn btn--primary',
          type: 'button',
          onClick: () => {
            session.set(PHOTOS_KEY, photos ? '1' : '0');
            location.assign('/oidc/connexion?export');
          },
        }, t('export.confirmer.avecFournisseur', { provider })))),
    size: 'sm',
  });
}

// Mot de passe (et code) : la feuille demande le ticket elle-même, et
// montre ses erreurs (mot de passe faux, trop d'essais, 5 exports par heure)
function askPassword(summary, photos) {
  return new Promise((resolve) => {
    let result = null;
    let sheet = null;
    const password = passwordInput({ autocomplete: 'current-password' });
    const passwordField = field(t('administration.connexion.confirmer.motDePasse'), password.wrap);
    const code = summary.twoFactor
      ? h('input', { class: 'input input--mono', type: 'text', autocomplete: 'one-time-code', inputmode: 'numeric', autocapitalize: 'characters', spellcheck: 'false' })
      : null;
    const codeField = code ? field(t('administration.connexion.confirmer.code'), code, { hint: t('administration.connexion.confirmer.code.aide') }) : null;
    const sheetError = errorNote();
    const ok = h('button', { class: 'btn btn--primary', type: 'submit' }, t('export.confirmer.bouton'));
    const content = h('form', { class: 'form-body', novalidate: true },
      passwordField.field, codeField?.field ?? null, sheetError.note,
      h('div', { class: 'dialog__actions' },
        h('button', { class: 'btn btn--secondary', type: 'button', onClick: () => sheet?.close() }, t('fenetres.annuler')),
        ok));
    content.addEventListener('submit', async (event) => {
      event.preventDefault();
      sheetError.show('');
      if (!password.input.value) return passwordField.setError(t('administration.connexion.confirmer.motDePasse.manquant'));
      passwordField.setError(null);
      if (code && !code.value.trim()) return codeField.setError(t('administration.connexion.confirmer.code.manquant'));
      codeField?.setError(null);
      ok.disabled = true;
      try {
        result = await post('/api/me/export/ticket', { password: password.input.value, code: code ? code.value.trim() : undefined, photos });
        sheet?.close();
      } catch (err) {
        ok.disabled = false;
        sheetError.show(errorMessage(err), password.input, code);
      }
      return undefined;
    });
    sheet = openSheet({
      title: t('export.confirmer.titre'),
      sub: t('export.confirmer.sous'),
      content,
      onClose: () => resolve(result),
      size: 'sm',
    });
  });
}
