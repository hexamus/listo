// Page « Exporter mes données » : textes calculés à partir du résumé lu
// sur le serveur (GET /api/me/export). Règles pures, sans page, testées
// par test/export-screen.test.js.

import { t, getLocale, intlTag } from './i18n.js';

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
