// Pièces jointes d'une carte de projet : photos et liens réunis dans une
// seule section (maquette B du 9 décembre 2026, « carte plus compacte » ;
// kit 16.71 et 16.72). Photos : 8 décembre 2026, migration 60.
//
// Section « Pièces jointes · 5 » de la carte ouverte (téléphone et partie
// gauche de la fenêtre de l'ordinateur), juste après la description :
// - un seul bouton « + Ajouter » à côté du titre, pour qui peut modifier la
//   carte : un menu « Photo » (le choix d'image partagé, photo.js) et
//   « Lien », chacun tant que sa limite n'est pas atteinte (10 photos,
//   20 liens) ;
// - les vignettes des photos, carrées, à la suite ; un appui ouvre la photo
//   en plein écran (openGallery, ui.js) : « Photo 2 sur 3 », qui l'a
//   ajoutée et quand, menu ⋮ (« Enregistrer sur l'appareil », « Retirer la
//   photo » pour qui peut modifier la carte), glisser de côté ou flèches ;
// - les liens en pastilles (.kchip) : le titre (ou l'adresse courte) ouvre
//   le lien dans un nouvel onglet ; ⋮ : « Modifier le lien », « Copier
//   l'adresse », « Retirer ».
//
// Une photo est réduite sur le téléphone (photo.js : 1 280 pixels, JPEG,
// métadonnées retirées par le dessin), puis gardée dans la file d'attente :
// sans réseau, elle s'affiche tout de suite avec « En attente » et part au
// retour du réseau (project-actions.js). Le serveur la contrôle encore.
//
// Rien n'est montré à quelqu'un qui ne peut pas modifier la carte et qui
// n'a ni photo ni lien à voir : la section disparaît.

import { h, icon, iconButton, asMenuButton, replace } from '../dom.js';
import { t } from '../i18n.js';
import { app } from '../app.js';
import { openGallery, confirmDialog, openMenu } from '../ui.js';
import { errorMessage } from '../api.js';
import { relativeTime } from '../format.js';
import { shrinkPhoto, PhotoError, createImagePicker } from '../photo.js';
import { PHOTOS_PER_CARD_MAX, LINKS_PER_CARD_MAX, cleanLinkUrl } from '../projects.js';
import { myCardRights } from '../project-store.js';
import * as projectActions from '../project-actions.js';

// Adresse courte d'un lien : sans « https:// » ni « / » final
export const shortUrl = (url) => url.replace(/^https?:\/\//i, '').replace(/\/$/, '');

// getFound() : { card, project } à jour, ou null (carte disparue)
// links : gestes des liens, fournis par project-card.js (feuille d'un lien,
// copie de l'adresse, retrait) : add(cardId), edit(cardId, link),
// copy(url), remove(cardId, linkId)
export function cardAttachmentsPart({ getFound, links: linkActions }) {
  let busy = false;
  let gallery = null;
  const grid = h('div', { class: 'kphotos' });
  const chips = h('div', { class: 'kchips' });
  const status = h('p', { class: 'field__hint', role: 'status', hidden: true });
  const error = h('p', { class: 'field__error', role: 'alert', hidden: true });
  const full = h('p', { class: 'kphotos__full', hidden: true });
  const count = h('span', { class: 'kcount', hidden: true });
  const picker = createImagePicker((file) => sendPhoto(file), { title: t('projets.photo.choisir') });
  const addLabel = t('projets.piecesJointes.ajouter.label');
  const add = h('button', { class: 'kadd', type: 'button', 'aria-label': addLabel, 'aria-haspopup': 'menu', 'aria-expanded': 'false', onClick: () => openAddMenu() },
    icon('plus'), t('projets.piecesJointes.ajouter'));
  const el = h('section', { class: 'kc__block kc__attach', 'aria-label': t('projets.piecesJointes') },
    h('div', { class: 'kc__sectionbar' }, h('h2', { class: 'kc__section' }, t('projets.piecesJointes'), count), add),
    grid, chips, full, status, error, picker.input);

  const canEdit = (found) => Boolean(found) && myCardRights(app.data, found.card, app.user).edit;
  const photosOf = (found) => found?.card.photos ?? [];
  const linksOf = (found) => found?.card.links ?? [];

  // Ce que « + Ajouter » propose : une photo, un lien (selon les limites)
  function addChoices(found) {
    if (!canEdit(found) || busy) return [];
    const choices = [];
    // Photo : le composant partagé (photo.js) ; sur Android, il propose
    // lui-même de prendre une photo ou d'en choisir une
    if (photosOf(found).length < PHOTOS_PER_CARD_MAX) {
      choices.push({ icon: 'camera', label: t('projets.piecesJointes.photo'), onSelect: () => picker.open() });
    }
    if (linksOf(found).length < LINKS_PER_CARD_MAX) {
      choices.push({ icon: 'link', label: t('projets.piecesJointes.lien'), onSelect: () => linkActions.add(found.card.id) });
    }
    return choices;
  }

  function openAddMenu() {
    const choices = addChoices(getFound());
    if (choices.length) openMenu(choices, { label: addLabel, anchor: add });
  }

  // Une pastille par lien : le titre ouvre le lien, ⋮ ses actions
  function linkChip(found, link, can) {
    const url = cleanLinkUrl(link.url); // revérifiée avant d'en faire un lien
    const shown = link.title || shortUrl(link.url);
    const menuLabel = t('projets.lien.actions', { name: shown });
    const menu = iconButton('more', menuLabel, () => openMenu([
      can ? { icon: 'pencil', label: t('projets.lien.modifier'), onSelect: () => linkActions.edit(found.card.id, link) } : null,
      { icon: 'copy', label: t('projets.lien.copier'), onSelect: () => linkActions.copy(link.url) },
      can ? { icon: 'trash', label: t('projets.lien.retirer'), danger: true, separated: true, onSelect: () => linkActions.remove(found.card.id, link.id) } : null,
    ].filter(Boolean), { label: menuLabel, anchor: menu }), 'kchip__more');
    asMenuButton(menu);
    const text = h('span', { class: 'kchip__text' }, shown);
    return h('span', { class: 'kchip' },
      url
        ? h('a', { class: 'kchip__link', href: url, target: '_blank', rel: 'noopener noreferrer', title: shortUrl(link.url) }, icon('link'), text)
        : h('span', { class: 'kchip__link' }, icon('link'), text),
      menu);
  }

  function draw() {
    const found = getFound();
    const photos = photosOf(found);
    const links = linksOf(found);
    const can = canEdit(found);
    el.hidden = !found || (!photos.length && !links.length && !can);
    const total = photos.length + links.length;
    count.textContent = String(total);
    count.hidden = !total;
    add.hidden = !addChoices(found).length;
    add.disabled = busy;
    const tiles = photos.map((photo, index) => {
      const waiting = Boolean(photo.localSeq);
      return h('button', {
        class: `kphoto${waiting ? ' is-waiting' : ''}`,
        type: 'button',
        'aria-label': waiting ? t('projets.photo.ouvrir.attente', { n: index + 1 }) : t('projets.photo.ouvrir', { n: index + 1 }),
        onClick: () => openViewer(index),
      },
      h('img', { class: 'photo', src: projectActions.cardPhotoSrc(found.card.id, photo), alt: '', loading: 'lazy' }),
      waiting ? h('span', { class: 'kphoto__wait', 'aria-hidden': 'true' }, icon('cloud-off'), t('projets.photo.enAttente')) : null);
    });
    replace(grid, tiles);
    grid.hidden = !tiles.length;
    replace(chips, found ? links.map((link) => linkChip(found, link, can)) : null);
    chips.hidden = !links.length;
    full.textContent = t('projets.photo.limite', { max: PHOTOS_PER_CARD_MAX });
    full.hidden = !can || photos.length < PHOTOS_PER_CARD_MAX;
    status.textContent = busy ? t('projets.photo.preparation') : '';
    status.hidden = !busy;
    gallery?.redraw();
  }

  // Photo prise, choisie ou collée : réduite ici, puis mise en file
  // d'attente. Renvoie l'identifiant de la photo ajoutée, ou null (erreur
  // écrite sous les pièces jointes).
  async function sendPhoto(file) {
    const found = getFound();
    if (!canEdit(found) || busy) return null;
    error.hidden = true;
    busy = true;
    draw();
    let photoId = null;
    try {
      const jpeg = await shrinkPhoto(file);
      const now = getFound();
      if (!canEdit(now) || photosOf(now).length >= PHOTOS_PER_CARD_MAX) throw new PhotoError(t('ops.photosCarteLimite', { max: PHOTOS_PER_CARD_MAX }));
      photoId = await projectActions.addCardPhoto(now.card.id, jpeg);
    } catch (err) {
      error.textContent = err instanceof PhotoError ? err.message : errorMessage(err);
      error.hidden = false;
    }
    busy = false;
    draw();
    return photoId;
  }

  // --- Plein écran ---
  function openViewer(index) {
    const cardId = getFound()?.card.id;
    if (!cardId) return;
    const described = () => {
      const found = getFound();
      if (!found || found.card.id !== cardId) return [];
      return photosOf(found).map((photo) => ({
        id: photo.id,
        photo,
        src: projectActions.cardPhotoSrc(cardId, photo),
        alt: t('projets.photo.alt', { title: found.card.title }),
        caption: captionOf(photo),
      }));
    };
    gallery = openGallery({
      photos: described,
      index,
      menuFor: (shown) => {
        const found = getFound();
        return [
          { icon: 'arrow-down', label: t('projets.photo.enregistrer'), onSelect: () => saveToDevice(shown.src) },
          canEdit(found) ? { icon: 'trash', label: t('projets.photo.retirer'), danger: true, separated: true, onSelect: () => removePhoto(cardId, shown.id) } : null,
        ].filter(Boolean);
      },
      onClose: () => { gallery = null; },
    });
  }

  async function removePhoto(cardId, photoId) {
    const ok = await confirmDialog({ title: t('projets.photo.retirer.question'), text: t('projets.photo.retirer.texte'), confirmLabel: t('projets.photo.retirer.ok') });
    if (!ok) return;
    try {
      await projectActions.removeCardPhoto(cardId, photoId);
    } catch (err) {
      error.textContent = errorMessage(err);
      error.hidden = false;
    }
    draw();
  }

  draw();
  // addPhoto : une image collée dans la carte ouverte (ordinateur)
  return { el, draw, addPhoto: (file) => sendPhoto(file) };
}

// « Ajoutée par Léa · il y a 5 min » ; une photo pas encore envoyée : « En
// attente d'envoi »
function captionOf(photo) {
  if (photo.localSeq) return t('projets.photo.legende.attente');
  const when = photo.at ? relativeTime(photo.at) : '';
  if (photo.byName) return t('projets.photo.legende', { name: photo.byName, when });
  return t('projets.photo.legende.anonyme', { when });
}

// « Enregistrer sur l'appareil » : un lien de téléchargement de la même
// adresse (même site), ouvert dans l'appui
function saveToDevice(src) {
  const link = h('a', { href: src, download: t('projets.photo.nomFichier'), hidden: true });
  document.body.append(link);
  link.click();
  link.remove();
}
