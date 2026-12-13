// Le guide de Listo : UNE seule documentation, numérotée, affichée par la page
// « Aide » de l'application (screens/help.js) et recopiée dans le dépôt sous
// la forme de docs/guide.md, docs/guide.en.md et site/ par le script
// scripts/guide.js (à relancer à la main après chaque changement : node
// scripts/guide.js ; un test échoue si une copie n'est pas à jour). Tout le
// texte d'aide en français est ici et dans public/js/help-fr/ (un fichier
// par chapitre), et seulement là (l'anglais : voir « Langues » plus bas).
// Une évolution qui change un droit, un libellé ou un écran met ces
// fichiers à jour (et l'anglais), puis relance le script.
//
// Organisation :
// - GUIDE : les chapitres, dans l'ordre (un fichier chacun dans
//   public/js/help-fr/). Chaque chapitre a un identifiant
//   (id, sert d'ancre : ne jamais le changer), un titre, des blocs
//   facultatifs (avant ses sections) et des sections. server: true ajoute
//   sous le titre la mention « Pour la personne qui gère le serveur ».
// - Les numéros (1, 1.1…) ne sont JAMAIS écrits à la main : outline() les
//   calcule à partir de l'ordre, pour l'application comme pour docs/guide.md.
// - Un bloc est :
//   - un texte (paragraphe) ;
//   - { ul: [textes] } (liste à puces) ou { ol: [textes] } (étapes numérotées) ;
//   - { code: 'texte' } (commande à copier, telle quelle) ;
//   - { table: { head: [titres], rows: [[cellules]] } } ;
//   - { note: 'texte' } (encadré d'avertissement) ;
//   - { sub: 'titre' } (petit intertitre, sans numéro) ;
//   - { who: true } (le tableau « Qui peut quoi », PERMISSIONS ci-dessous).
// - Dans un texte (parseInline) : `commande` (code), [[id]] (renvoi vers une
//   section : remplacé par son numéro et son titre), [texte](https://…)
//   (lien vers un autre site).
//
// Conventions d'écriture :
// - français simple, vouvoiement, phrases courtes ;
// - « … » : UNIQUEMENT pour un libellé qui existe tel quel à l'écran (le test
//   test/help-labels.test.js le vérifie) ; “ … ” pour un exemple (phrase à
//   dire à Claude, nom inventé, texte d'un autre logiciel) ;
// - aucun secret, aucun code de démarrage, aucune adresse réelle : seulement
//   des exemples inventés (listo.exemple.fr, 192.168.1.20…).
//
// Langues : ce fichier est le guide en français (la référence ; un fichier
// par chapitre dans public/js/help-fr/, rassemblés ici). Le guide en
// anglais est dans public/js/help-content-en.js (chapitres traduits dans
// public/js/help-en/, mêmes identifiants et même structure). helpFor(langue)
// donne celui d'une langue ; l'écran « Aide » prend celui de la langue de la
// personne, docs/guide.md et site/fr/ le français, docs/guide.en.md et
// site/ l'anglais. Une évolution du guide se fait dans les deux langues.
//
// Ce module ne touche pas à l'écran : il est testé automatiquement
// (test/help.test.js, test/help-en.test.js, test/help-labels.test.js,
// test/guide.test.js).

import { matches, isSearching } from './search.js';
import presentation from './help-fr/presentation.js';
import possibilites from './help-fr/possibilites.js';
import installation from './help-fr/installation.js';
import comptes from './help-fr/comptes.js';
import quotidien from './help-fr/quotidien.js';
import notifications from './help-fr/notifications.js';
import projets from './help-fr/projets.js';
import roles from './help-fr/roles.js';
import claude from './help-fr/claude.js';
import faq from './help-fr/faq.js';

// --- Tableau « Qui peut quoi » ---

// Colonnes : les rôles sur une liste (l'Admin : sur les listes des autres)
export const ROLES = [
  { key: 'owner', label: 'Propriétaire' },
  { key: 'contributor', label: 'Contributeur' },
  { key: 'reader', label: 'Lecture seule' },
  { key: 'visitor', label: 'Visiteur' },
  { key: 'admin', label: 'Admin' },
];

// Lignes : une action, et les rôles qui peuvent la faire
export const PERMISSIONS = [
  { action: 'Voir la liste et ses articles', roles: ['owner', 'contributor', 'reader', 'visitor'] },
  { action: 'Cocher, ajouter, modifier ou supprimer des articles, ajouter une photo', roles: ['owner', 'contributor'] },
  { action: 'Créer un magasin ou un rayon manquant', roles: ['owner', 'contributor', 'admin'] },
  { action: 'Dupliquer la liste', roles: ['owner', 'contributor'] },
  { action: 'Réserver un souhait ou participer à un cadeau (liste d\'envies), sauf la personne à qui la liste est destinée', roles: ['owner', 'contributor', 'reader', 'visitor'] },
  { action: 'Modifier la liste (titre, type, magasin, icône, options)', roles: ['owner'] },
  { action: 'Partager la liste et choisir le droit de chaque personne', roles: ['owner'] },
  { action: 'Créer un lien public', roles: ['owner'] },
  { action: 'Archiver la liste ou la désarchiver (lecture seule pour tous)', roles: ['owner'] },
  { action: 'Supprimer la liste, la restaurer ou l\'effacer pour de bon depuis la corbeille (30 jours)', roles: ['owner'] },
  { action: 'Quitter la liste', roles: ['contributor', 'reader'] },
  { action: 'Gérer les comptes, les magasins, les rayons et les articles', roles: ['admin'] },
];

export const PERMISSIONS_NOTE = 'Contributeur : un compte avec le droit « Peut modifier » sur la liste. Lecture seule : un compte avec le droit « Lecture seule ». Visiteur : une personne sans compte qui ouvre le lien public (elle ne fait que lire, sauf réserver ou participer sur une liste d\'envies). Admin : ce que l\'Admin peut faire sur les listes des autres ; pour ses propres listes, il est propriétaire comme tout le monde. Dans une liste d\'envies, la personne à qui la liste est destinée ne voit jamais les réservations, même si elle en est la propriétaire.';

// Mention placée sous le titre des chapitres et sections server: true
export const SERVER_NOTE = 'Pour la personne qui gère le serveur';

// Textes des copies du guide hors de l'application (docs/guide.md et la page
// publique en français, fabriqués par scripts/guide.js) ; les mêmes noms en
// anglais dans help-content-en.js. {site} : adresse de la page publique ;
// {server} : SERVER_NOTE ; [texte](https://…) : un lien.
export const DOC = {
  title: 'Listo : le guide',
  description: 'Le mode d\'emploi complet de Listo, application de listes partagées (courses, tâches, envies) à installer sur son propre serveur.',
  // docs/guide.md : sous le titre
  intro: 'Le mode d\'emploi complet de Listo, le même que la page « Aide » de l\'application (Réglages › « Aide ») et que la page en ligne [{site}]({site}). Les parties marquées « {server} » ne concernent que l\'installation du serveur ; son entretien (restauration, mises à jour, journaux) est décrit dans le guide d\'exploitation, [docs/exploitation.md](exploitation.md). Les prénoms, listes, notes et projets des exemples et des captures sont inventés.',
  // Page publique : sous le titre
  siteIntro: 'Le mode d\'emploi complet de Listo, le même que la page « Aide » de l\'application (Réglages › « Aide »). Les parties marquées « {server} » ne concernent que l\'installation du serveur. Les prénoms, listes, notes et projets des exemples et des captures sont inventés.',
  footer: 'Listo est un logiciel libre (licence Apache-2.0). Code source : [github.com/magicgg91/listo](https://github.com/magicgg91/listo).',
  // Tableau « Qui peut quoi » en Markdown : en-tête de la première colonne, puis oui / non
  action: 'Action',
  yes: 'Oui',
  no: 'Non',
  // Encadré d'avertissement en Markdown
  warning: 'Attention',
};

// --- Le guide ---

// Les chapitres, dans l'ordre (un fichier par chapitre dans
// public/js/help-fr/, comme l'anglais dans public/js/help-en/ ; audit
// QUAL-03, 13 décembre 2026)
export const GUIDE = [presentation, possibilites, installation, comptes, quotidien, notifications, projets, roles, claude, faq];

// --- Le guide d'une langue ---

// Tout ce qu'il faut pour afficher le guide dans une langue : { GUIDE,
// ROLES, PERMISSIONS, PERMISSIONS_NOTE, SERVER_NOTE, DOC }. 'fr' ou 'en' ;
// toute autre langue : le français (la référence).
//
// L'anglais n'est chargé qu'à la demande (audit PERF-03, 13 décembre
// 2026) : dans le navigateur, l'écran « Aide » attend loadHelp(langue)
// avant de s'afficher, et une personne qui lit en français ne télécharge
// jamais le guide anglais. Sans navigateur (scripts/guide.js, tests), il
// est chargé tout de suite : helpFor('en') reste immédiat.
const HELP = {
  fr: { GUIDE, ROLES, PERMISSIONS, PERMISSIONS_NOTE, SERVER_NOTE, DOC },
};
export const HELP_LOCALES = ['fr', 'en'];
export const helpFor = (locale) => HELP[locale] ?? HELP.fr;

// Charge le guide d'une langue (une seule fois) ; le français est déjà là
export async function loadHelp(locale) {
  if (locale !== 'en' || HELP.en) return;
  const english = await import('./help-content-en.js');
  HELP.en = { GUIDE: english.GUIDE, ROLES: english.ROLES, PERMISSIONS: english.PERMISSIONS, PERMISSIONS_NOTE: english.PERMISSIONS_NOTE, SERVER_NOTE: english.SERVER_NOTE, DOC: english.DOC };
}
if (typeof window === 'undefined') await loadHelp('en');

// --- Numérotation et texte enrichi (partagés par l'écran et le script) ---
// guide : les chapitres d'une langue (helpFor(langue).GUIDE), le français
// si rien n'est donné. Un renvoi [[id]] prend toujours le numéro et le
// titre du guide de la même langue.

// Plan numéroté du guide : une entrée par chapitre (niveau 1, « 3 ») et par
// section (niveau 2, « 3.2 »), dans l'ordre. Les numéros viennent seulement
// de l'ordre : déplacer une section renumérote tout, l'identifiant (ancre)
// ne change pas.
export function outline(guide = GUIDE) {
  const entries = [];
  guide.forEach((chapter, i) => {
    entries.push({ id: chapter.id, number: String(i + 1), title: chapter.title, level: 1, server: Boolean(chapter.server) });
    (chapter.sections ?? []).forEach((section, j) => {
      entries.push({ id: section.id, number: `${i + 1}.${j + 1}`, title: section.title, level: 2, chapter: chapter.id, server: Boolean(chapter.server || section.server) });
    });
  });
  return entries;
}

// Titre numéroté, le même partout (écran, sommaire, docs/guide.md) :
// chapitre « 8. Assistants IA (MCP) », section « 8.2 … » (numéros calculés)
export const numbered = (entry) => (entry.level === 1 ? `${entry.number}. ${entry.title}` : `${entry.number} ${entry.title}`);

// Numéro et titre d'une section, pour un renvoi [[id]] : « 3.8 Sauvegardes »
export function refLabel(id, guide = GUIDE) {
  const entry = outline(guide).find((e) => e.id === id);
  if (!entry) throw new Error(`Renvoi inconnu dans le guide : [[${id}]]`);
  return numbered(entry);
}

// Découpe un texte en morceaux : { text }, { code }, { ref } (identifiant
// d'une section) et { link, href } (adresse en https seulement). L'écran pose
// chaque morceau avec textContent ; le script en fait du Markdown.
export function parseInline(text) {
  const parts = [];
  const pattern = /`([^`]+)`|\[\[([a-z0-9-]+)\]\]|\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    if (match[1] !== undefined) parts.push({ code: match[1] });
    else if (match[2] !== undefined) parts.push({ ref: match[2] });
    else parts.push({ link: match[3], href: match[4] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

// Tous les textes d'un bloc (pour les vérifications automatiques)
export function blockTexts(block) {
  if (typeof block === 'string') return [block];
  if (block.ul) return block.ul;
  if (block.ol) return block.ol;
  if (block.note) return [block.note];
  if (block.sub) return [block.sub];
  if (block.table) return [...block.table.head, ...block.table.rows.flat()];
  return [];
}

// --- Recherche dans le guide ---

// Texte simple d'un texte enrichi (code, renvois et liens compris), pour
// chercher dedans ; guide : celui de la langue du texte (renvois)
export function plainText(text, guide = GUIDE) {
  return parseInline(text).map((part) => part.code ?? part.link ?? (part.ref !== undefined ? refLabel(part.ref, guide) : part.text)).join('');
}

// Tout le texte d'une suite de blocs (commandes et « Qui peut quoi » compris)
// help : le guide d'une langue (helpFor)
function blocksText(blocks, help) {
  return (blocks ?? []).flatMap((block) => {
    if (block.code !== undefined) return [block.code];
    if (block.who) return [...help.PERMISSIONS.map((p) => p.action), ...help.ROLES.map((r) => r.label), help.PERMISSIONS_NOTE];
    return blockTexts(block);
  }).map((text) => plainText(text, help.GUIDE)).join('\n');
}

// Recherche dans les titres et le texte (majuscules et accents ignorés, voir
// search.js). Renvoie null sans recherche ; sinon { chapters, count } :
// chapters, les chapitres à montrer, chacun { id, intro (ses blocs
// d'introduction contiennent le texte), sections (identifiants des sections
// à montrer : celles qui le contiennent, ou toutes si le titre du chapitre
// le contient) } ; count, le nombre de résultats (sections et
// introductions trouvées, ou le chapitre seul si seul son titre est trouvé).
// help : le guide d'une langue (helpFor(langue)), le français si rien n'est
// donné ; on cherche dans le guide de la langue affichée.
export function searchGuide(query, help = helpFor('fr')) {
  if (!isSearching(query)) return null;
  const guide = help.GUIDE;
  const entryOf = new Map(outline(guide).map((e) => [e.id, e]));
  const chapters = [];
  let count = 0;
  for (const chapter of guide) {
    const titleHit = matches(numbered(entryOf.get(chapter.id)), query);
    const intro = (chapter.blocks ?? []).length > 0 && matches(blocksText(chapter.blocks, help), query);
    const found = (chapter.sections ?? []).filter((section) => matches(`${numbered(entryOf.get(section.id))}\n${blocksText(section.blocks, help)}`, query)).map((section) => section.id);
    count += found.length + (intro ? 1 : 0) + (titleHit && !found.length && !intro ? 1 : 0);
    if (titleHit || intro || found.length) {
      chapters.push({ id: chapter.id, intro: intro || titleHit, sections: titleHit ? (chapter.sections ?? []).map((section) => section.id) : found });
    }
  }
  return { chapters, count };
}
