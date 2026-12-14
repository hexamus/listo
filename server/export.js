// « Exporter mes données » (Mon compte › Mes données ; décisions du
// propriétaire des 11 et 13 décembre 2026).
//
// Le contenu vient de la synchronisation complète du compte
// (ctx.lists.changesSince(user, null)) : elle applique déjà toutes les
// règles d'accès (membres, annuaire propre à chaque compte, fonctions
// autorisées, invités, listes d'envies). On n'y ajoute rien ; on en retire :
// - ce qui est dans la corbeille (deletedAt) ;
// - les réservations et « À offrir » (jamais exportés, même les miens) ;
// - les nouveautés, le « Quoi de neuf », la mémoire des articles, la page
//   Notifications ;
// - les fonctions que la personne n'utilise pas (désactivées ou non
//   autorisées : notes, projets, Agenda, listes) ;
// - tout numéro de compte et tout identifiant de connexion : les autres
//   personnes n'apparaissent que par leur prénom.
// Les listes archivées sont comprises.
//
// Le fichier .zip contient : un fichier Markdown par liste, note et projet,
// l'Agenda (agenda.md et agenda.ics), les photos au choix, listo.json (la
// version complète) et un LISEZMOI.txt. Les textes sont dans la langue du
// compte.

import fs from 'node:fs';
import { createZipWriter } from './zip.js';
import { translate, formatDate, formatTime, formatList, formatMoney } from '../public/js/i18n.js';
import { repeatSentence, appointmentRepeatText } from '../public/js/repeat.js';
import { remindersSummary, reminderOffset, withoutTimeRules } from '../public/js/reminders.js';
import { lastDate, occurrenceCount, stepOf, plusDays } from '../public/js/appointments.js';

export const EXPORT_FORMAT = 'listo-export';
export const EXPORT_VERSION = 1;

// --- Noms de fichiers ---

// Nom de fichier sans danger sur Windows, macOS et Linux : ni « / \ : * ? "
// < > | », ni caractère de contrôle, ni point au début, ni point ou espace
// à la fin, ni nom réservé de Windows ; 80 caractères au plus.
export function safeName(text, fallback) {
  let name = String(text ?? '')
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f/\\:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+/, '')
    .replace(/[.\s]+$/, '');
  name = [...name].slice(0, 80).join('').trim();
  if (!name) name = fallback;
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name)) name = `_${name}`;
  return name;
}

// Noms uniques dans un dossier (« Courses », « Courses (2) »…), sans tenir
// compte des majuscules (Windows et macOS ne les distinguent pas)
function namer() {
  const used = new Set();
  return (dir, base, ext) => {
    for (let n = 1; ; n++) {
      const name = `${dir}/${n === 1 ? base : `${base} (${n})`}${ext}`;
      const key = name.toLowerCase();
      if (!used.has(key)) {
        used.add(key);
        return name;
      }
    }
  };
}

// --- Petits outils de mise en forme ---

// Noms des textes écrits en entier (jamais calculés : test/i18n-textes.test.js)
const TYPE_KEYS = { shopping: 'export.type.shopping', tasks: 'export.type.tasks', wishes: 'export.type.wishes' };
const PERSON_KEYS = {
  modification: 'export.md.personne.modification',
  lecture: 'export.md.personne.lecture',
  editor: 'export.md.personne.editor',
  contributor: 'export.md.personne.contributor',
  reader: 'export.md.personne.reader',
};
const PRIORITY_KEYS = { high: 'export.md.priorite.high', low: 'export.md.priorite.low' };
const CARD_PRIORITY_KEYS = { high: 'export.md.carte.priorite.high', low: 'export.md.carte.priorite.low' };

// Lignes d'en-tête : une par paragraphe (sinon un lecteur Markdown les
// mettrait bout à bout)
const paragraphs = (lines) => lines.flatMap((line) => [line, '']);
const oneLine = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
const byPosition = (a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || String(a.createdAt).localeCompare(String(b.createdAt));

function makeFormatters(locale) {
  const say = (key, params) => translate(locale, key, params);
  // Date d'une échéance ou d'un rendez-vous (« 2026-12-14 », sans fuseau)
  const day = (key) => (key ? formatDate(`${key}T00:00:00Z`, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }, { locale }) : '');
  const longDay = (key) => (key ? formatDate(`${key}T00:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }, { locale }) : '');
  // Moment enregistré (création, modification), à l'heure du serveur
  const stamp = (iso) => (iso ? formatDate(iso, { day: 'numeric', month: 'long', year: 'numeric' }, { locale }) : '');
  const time = (value) => formatTime(value, { locale });
  const list = (words) => formatList(words, { locale });
  return { say, day, longDay, stamp, time, list };
}

// --- Les données ---

// Contenu exporté pour ce compte, tiré de la synchronisation complète
export function collectExport(ctx, user) {
  const sync = ctx.lists.changesSince(user, null);
  const used = sync.features ?? {};
  const alive = (row) => row && !row.deletedAt;
  const listIds = new Set(sync.listIds ?? []);
  const lists = used.lists === false ? [] : (sync.lists ?? []).filter((l) => alive(l) && listIds.has(l.id));
  const keptLists = new Set(lists.map((l) => l.id));
  const items = (sync.items ?? []).filter((i) => alive(i) && keptLists.has(i.listId));
  const noteIds = new Set(sync.noteIds ?? []);
  const notes = used.notes ? (sync.notes ?? []).filter((n) => alive(n) && noteIds.has(n.id)) : [];
  const projectIds = new Set(sync.projectIds ?? []);
  const projects = used.projects ? (sync.projects ?? []).filter((p) => alive(p) && projectIds.has(p.id)) : [];
  const keptProjects = new Set(projects.map((p) => p.id));
  const cards = (sync.cards ?? []).filter((c) => alive(c) && keptProjects.has(c.projectId));
  const keptCards = new Set(cards.map((c) => c.id));
  const comments = (sync.comments ?? []).filter((c) => alive(c) && keptCards.has(c.cardId));
  const appointmentIds = new Set(sync.appointmentIds ?? []);
  const appointments = (sync.appointments ?? []).filter((a) => alive(a) && appointmentIds.has(a.id));
  return {
    lists, items, notes, projects, cards, comments, appointments,
    stores: sync.stores ?? [],
    aisles: sync.aisles ?? [],
    labels: sync.labels ?? [],
    pinnedNotes: new Set(sync.pinnedNotes ?? []),
    directory: sync.users ?? [],
    home: sync.home ?? null,
    features: used,
    news: { enabled: sync.news?.enabled ?? null, checks: sync.news?.checks ?? null },
  };
}

// Photos présentes (fichiers qui existent vraiment), avec leur taille
function photoFiles(ctx, data) {
  const out = { items: new Map(), cards: new Map() };
  const sizeOf = (file) => {
    try {
      return fs.statSync(file).size;
    } catch {
      return null;
    }
  };
  if (ctx.photos) {
    for (const item of data.items) {
      if (!item.photoAt) continue;
      const file = ctx.photos.fileOf(item.id);
      const size = sizeOf(file);
      if (size !== null) out.items.set(item.id, { file, size });
    }
  }
  if (ctx.cardPhotos) {
    for (const card of data.cards) {
      for (const photo of card.photos ?? []) {
        const file = ctx.cardPhotos.fileOf(photo.id);
        const size = sizeOf(file);
        if (size !== null) out.cards.set(photo.id, { file, size });
      }
    }
  }
  return out;
}

// Résumé montré sur la page « Exporter mes données »
export function exportSummary(ctx, user) {
  const data = collectExport(ctx, user);
  const photos = photoFiles(ctx, data);
  let bytes = 0;
  for (const p of photos.items.values()) bytes += p.size;
  for (const p of photos.cards.values()) bytes += p.size;
  return {
    lists: data.lists.length,
    archived: data.lists.filter((l) => l.archivedAt).length,
    notes: data.notes.length,
    projects: data.projects.length,
    cards: data.cards.length,
    appointments: data.appointments.length,
    photos: photos.items.size + photos.cards.size,
    itemPhotos: photos.items.size,
    cardPhotos: photos.cards.size,
    photoBytes: bytes,
    // Fonctions utilisées : la page ne montre que celles-ci
    features: {
      lists: data.features.lists !== false,
      notes: !!data.features.notes,
      projects: !!data.features.projects,
      agenda: !!data.features.deadlines,
    },
  };
}

// --- Fabrication des fichiers ---

// Plan du fichier .zip : [{ name, text } | { name, file }]. Rien n'est lu
// sur le disque ici (les photos sont lues une à une à l'écriture).
export function planExport(ctx, user, { photos = false, locale = 'fr', now = new Date() } = {}) {
  const data = collectExport(ctx, user);
  const files = photoFiles(ctx, data);
  const f = makeFormatters(locale);
  const { say } = f;
  const pathOf = namer();
  const plan = [];
  const untitled = say('export.sansTitre');
  const dirs = {
    lists: say('export.dossier.listes'),
    notes: say('export.dossier.notes'),
    projects: say('export.dossier.projets'),
    photos: say('export.dossier.photos'),
  };
  const agendaName = say('export.fichier.agenda');

  // Prénoms : l'annuaire du compte, puis les membres de chaque chose
  // partagée (jamais un numéro de compte dans le fichier)
  const directoryNames = new Map(data.directory.map((u) => [u.id, u.displayName]));
  const nameIn = (members) => {
    const names = new Map(directoryNames);
    for (const m of members ?? []) if (m.displayName) names.set(m.id, m.displayName);
    return (id) => (id === null || id === undefined ? null : names.get(id) ?? null);
  };
  const ownerOf = (members) => (members ?? []).find((m) => m.isOwner || m.role === 'owner')?.displayName ?? null;
  const othersOf = (members) => (members ?? []).filter((m) => !(m.isOwner || m.role === 'owner'));
  const personLabel = (m) => say(PERSON_KEYS[m.access ?? m.role] ?? PERSON_KEYS.lecture, { name: m.displayName });
  const sharingLines = (members) => {
    const lines = [];
    const owner = ownerOf(members);
    if (owner) lines.push(say('export.md.proprietaire', { name: owner }));
    const others = othersOf(members);
    if (others.length) lines.push(say('export.md.partage', { people: f.list(others.map(personLabel)) }));
    return lines;
  };
  const peopleJson = (members) => othersOf(members).map((m) => ({ name: m.displayName, access: m.access ?? m.role }));

  // --- Listes ---
  const storeName = new Map(data.stores.map((s) => [s.id, s.name]));
  const aisleName = new Map(data.aisles.map((a) => [a.id, a.name]));
  const aisleOrder = new Map(data.aisles.map((a, index) => [a.id, index]));
  const listsJson = [];
  for (const list of [...data.lists].sort((a, b) => a.name.localeCompare(b.name, locale))) {
    const listBase = safeName(list.name, untitled);
    const mdPath = pathOf(dirs.lists, listBase, '.md');
    const photoDir = `${dirs.photos}/${dirs.lists}/${mdPath.slice(dirs.lists.length + 1, -3)}`;
    const name = nameIn(list.members);
    const listItems = data.items.filter((i) => i.listId === list.id);
    const photoPath = new Map();
    if (photos) {
      for (const item of listItems) {
        const file = files.items.get(item.id);
        if (!file) continue;
        const path = pathOf(photoDir, safeName(item.name, untitled), '.jpg');
        photoPath.set(item.id, path);
        plan.push({ name: path, file: file.file });
      }
    }
    const assigned = (item) => {
      if (!list.assignEnabled) return null;
      const people = (item.assignPeople?.length ? item.assignPeople : [item.assignedTo]).map(name).filter(Boolean);
      return people.length ? { mode: item.assignMode ?? 'one', people, current: name(item.assignedTo) } : null;
    };
    const itemJson = (item) => ({
      id: item.id,
      parentId: item.parentId ?? null,
      name: item.name,
      quantity: item.quantity || null,
      note: item.note || null,
      checked: !!item.checked,
      checkedAt: item.checkedAt ?? null,
      aisle: item.aisleId ? aisleName.get(item.aisleId) ?? null : null,
      store: item.storeId ? storeName.get(item.storeId) ?? null : null,
      priority: list.priorityEnabled ? item.priority ?? 'normal' : null,
      due: list.dueEnabled && item.dueDate ? { date: item.dueDate, time: item.dueTime ?? null, reminders: item.reminders ?? [] } : null,
      repeat: list.dueEnabled ? item.repeat ?? null : null,
      assigned: assigned(item),
      barcode: item.ean ?? null,
      link: item.link ?? null,
      price: Number.isInteger(item.priceCents) ? { cents: item.priceCents, currency: ctx.config.currency ?? 'EUR' } : null,
      photo: photoPath.get(item.id) ?? null,
      addedBy: name(item.createdBy),
      createdAt: item.createdAt ?? null,
      updatedAt: item.updatedAt ?? null,
    });

    // Ligne lisible d'un élément
    const itemLine = (item, indent = '') => {
      const parts = [oneLine(item.name)];
      if (item.quantity) parts.push(oneLine(item.quantity));
      if (item.note) parts.push(oneLine(item.note));
      if (list.dueEnabled && item.dueDate) {
        parts.push(item.dueTime
          ? say('export.md.echeance.heure', { date: f.day(item.dueDate), time: f.time(item.dueTime) })
          : say('export.md.echeance', { date: f.day(item.dueDate) }));
        const reminders = remindersSummary(item.reminders, { dayOnly: !item.dueTime, locale });
        if (reminders) parts.push(reminders);
      }
      if (list.dueEnabled && item.repeat) {
        const sentence = repeatSentence(item.repeat, { locale });
        if (sentence) parts.push(sentence);
      }
      if (list.priorityEnabled && (item.priority === 'high' || item.priority === 'low')) parts.push(say(PRIORITY_KEYS[item.priority]));
      const who = assigned(item);
      if (who) parts.push(who.mode === 'turn' ? say('export.md.tour', { people: f.list(who.people) }) : say('export.md.attribuee', { people: f.list(who.people) }));
      if (Number.isInteger(item.priceCents)) parts.push(formatMoney(item.priceCents, { locale, currency: ctx.config.currency ?? 'EUR' }));
      if (item.link) parts.push(item.link);
      if (photoPath.has(item.id)) parts.push(say('export.md.photo', { path: `../${photoPath.get(item.id)}` }));
      return `${indent}- [${item.checked ? 'x' : ' '}] ${parts.join(' · ')}`;
    };

    const head = [say(TYPE_KEYS[list.type] ?? TYPE_KEYS.tasks)];
    if (list.type === 'shopping' && list.store?.name) head.push(say('export.md.magasin', { name: list.store.name }));
    const meta = [head.join(' · ')];
    if (list.type === 'wishes') {
      const forName = list.forDisplayName ?? list.forName ?? (list.isBeneficiary ? ownerOf(list.members) : null);
      if (forName) meta.push(say('export.md.pourQui', { name: forName }));
    }
    meta.push(...sharingLines(list.members));
    if (list.archivedAt) meta.push(say('export.md.archivee', { date: f.stamp(list.archivedAt) }));
    const md = [`# ${oneLine(list.name)}`, '', ...paragraphs(meta)];
    const ordered = (rows) => [...rows].sort((a, b) => Number(!!a.checked) - Number(!!b.checked) || byPosition(a, b));
    if (!listItems.length) {
      md.push(say('export.md.vide'));
    } else if (list.type === 'shopping') {
      // Rangés par rayon (ou par magasin pour un magasin « multi »)
      const multi = !!list.store?.isMulti;
      const groups = new Map();
      for (const item of listItems) {
        const key = multi ? item.storeId ?? null : item.aisleId ?? null;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
      }
      const keys = [...groups.keys()].sort((a, b) => (a === null) - (b === null)
        || (multi ? String(storeName.get(a)).localeCompare(String(storeName.get(b)), locale) : (aisleOrder.get(a) ?? 0) - (aisleOrder.get(b) ?? 0)));
      for (const key of keys) {
        const title = key === null ? say(multi ? 'export.md.sansMagasin' : 'export.md.sansRayon') : (multi ? storeName.get(key) : aisleName.get(key)) ?? say(multi ? 'export.md.sansMagasin' : 'export.md.sansRayon');
        md.push(`## ${oneLine(title)}`, '');
        for (const item of ordered(groups.get(key))) md.push(itemLine(item));
        md.push('');
      }
    } else {
      const childrenOf = new Map();
      const tops = [];
      for (const item of listItems) {
        if (list.subtasksEnabled && item.parentId && listItems.some((p) => p.id === item.parentId)) {
          if (!childrenOf.has(item.parentId)) childrenOf.set(item.parentId, []);
          childrenOf.get(item.parentId).push(item);
        } else {
          tops.push(item);
        }
      }
      for (const item of ordered(tops)) {
        md.push(itemLine(item));
        for (const child of [...(childrenOf.get(item.id) ?? [])].sort(byPosition)) md.push(itemLine(child, '  '));
      }
    }
    plan.push({ name: mdPath, text: `${md.join('\n').trimEnd()}\n` });

    const me = (list.members ?? []).find((m) => m.id === user.id);
    listsJson.push({
      id: list.id,
      name: list.name,
      type: list.type,
      icon: list.icon ?? null,
      file: mdPath,
      owner: ownerOf(list.members),
      mine: !!list.isOwner,
      access: list.isOwner ? 'owner' : me?.access ?? null,
      sharedWith: peopleJson(list.members),
      store: list.type === 'shopping' ? list.store?.name ?? null : null,
      for: list.type === 'wishes' ? { name: list.forDisplayName ?? list.forName ?? null, me: !!list.isBeneficiary } : null,
      options: {
        priority: !!list.priorityEnabled,
        due: !!list.dueEnabled,
        assign: !!list.assignEnabled,
        subtasks: !!list.subtasksEnabled,
      },
      archivedAt: list.archivedAt ?? null,
      createdAt: list.createdAt ?? null,
      updatedAt: list.updatedAt ?? null,
      items: [...listItems].sort(byPosition).map(itemJson),
    });
  }

  // --- Notes ---
  const labelName = new Map(data.labels.map((l) => [l.id, l.name]));
  const notesJson = [];
  for (const note of [...data.notes].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))) {
    const title = note.title || [...oneLine(note.body)].slice(0, 40).join('') || untitled;
    const mdPath = pathOf(dirs.notes, safeName(title, untitled), '.md');
    const labels = (note.labelIds ?? []).map((id) => labelName.get(id)).filter(Boolean);
    const meta = [...sharingLines(note.members)];
    if (labels.length) meta.push(say('export.md.etiquettes', { labels: labels.join(', ') }));
    meta.push(note.updatedByName
      ? say('export.md.modifiee.par', { date: f.stamp(note.updatedAt), name: note.updatedByName })
      : say('export.md.modifiee', { date: f.stamp(note.updatedAt) }));
    const md = [`# ${oneLine(note.title) || untitled}`, '', ...paragraphs(meta), '---', '', String(note.body ?? '').trimEnd()];
    plan.push({ name: mdPath, text: `${md.join('\n').trimEnd()}\n` });
    const me = (note.members ?? []).find((m) => m.id === user.id);
    notesJson.push({
      id: note.id,
      title: note.title ?? '',
      text: note.body ?? '',
      file: mdPath,
      owner: ownerOf(note.members),
      access: note.access === 'owner' ? 'owner' : me?.access ?? note.access ?? null,
      sharedWith: peopleJson(note.members),
      labels,
      pinned: data.pinnedNotes.has(note.id),
      version: note.version ?? null,
      createdAt: note.createdAt ?? null,
      updatedAt: note.updatedAt ?? null,
      updatedBy: note.updatedByName ?? null,
    });
  }

  // --- Projets ---
  const projectsJson = [];
  for (const project of [...data.projects].sort((a, b) => a.name.localeCompare(b.name, locale))) {
    const mdPath = pathOf(dirs.projects, safeName(project.name, untitled), '.md');
    const photoDir = `${dirs.photos}/${dirs.projects}/${mdPath.slice(dirs.projects.length + 1, -3)}`;
    const name = nameIn(project.members);
    const projectLabels = new Map((project.labels ?? []).map((l) => [l.id, l]));
    const projectCards = data.cards.filter((c) => c.projectId === project.id);
    const deadlines = project.deadlinesEnabled !== false;
    const md = [`# ${oneLine(project.name)}`, '', ...paragraphs(sharingLines(project.members))];
    const columnsJson = [];
    for (const column of [...(project.columns ?? [])].sort(byPosition)) {
      md.push(`## ${oneLine(column.name)}`, '');
      const columnCards = projectCards.filter((c) => c.columnId === column.id).sort(byPosition);
      if (!columnCards.length) md.push(say('export.md.colonne.vide'), '');
      const cardsJson = [];
      for (const card of columnCards) {
        const photoPaths = [];
        if (photos) {
          (card.photos ?? []).forEach((photo, index) => {
            const file = files.cards.get(photo.id);
            if (!file) return;
            const path = pathOf(photoDir, `${safeName(card.title, untitled)} ${index + 1}`, '.jpg');
            photoPaths.push(path);
            plan.push({ name: path, file: file.file });
          });
        }
        const labels = (card.labelIds ?? []).map((id) => projectLabels.get(id)?.name).filter(Boolean);
        const people = (card.assigneeIds ?? []).map(name).filter(Boolean);
        const cardComments = data.comments.filter((c) => c.cardId === card.id).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
        md.push(`### ${oneLine(card.title) || untitled}`, '');
        const facts = [];
        if (deadlines && card.done) facts.push(say('export.md.carte.fait'));
        if (labels.length) facts.push(say('export.md.etiquettes', { labels: labels.join(', ') }));
        if (people.length) facts.push(say('export.md.carte.personnes', { people: f.list(people) }));
        if (deadlines && card.dueDate) {
          facts.push(card.dueTime
            ? say('export.md.carte.echeance.heure', { date: f.day(card.dueDate), time: f.time(card.dueTime) })
            : say('export.md.carte.echeance', { date: f.day(card.dueDate) }));
          const reminders = remindersSummary(card.reminders, { capital: true, dayOnly: !card.dueTime, locale });
          if (reminders) facts.push(reminders);
        }
        if (project.priorityEnabled && (card.priority === 'high' || card.priority === 'low')) facts.push(say(CARD_PRIORITY_KEYS[card.priority]));
        if (card.createdByName) facts.push(say('export.md.carte.creee', { date: f.stamp(card.createdAt), name: card.createdByName }));
        for (const fact of facts) md.push(`- ${fact}`);
        if (facts.length) md.push('');
        if (card.description) md.push(`#### ${say('export.md.carte.description')}`, '', String(card.description).trimEnd(), '');
        if (card.links?.length) {
          md.push(`#### ${say('export.md.carte.liens')}`, '');
          for (const link of card.links) md.push(link.title ? `- [${oneLine(link.title)}](${link.url})` : `- ${link.url}`);
          md.push('');
        }
        if (photoPaths.length) {
          md.push(`#### ${say('export.md.carte.photos')}`, '');
          for (const path of photoPaths) md.push(`- ../${path}`);
          md.push('');
        }
        if (cardComments.length) {
          md.push(`#### ${say('export.md.carte.commentaires')}`, '');
          for (const comment of cardComments) {
            md.push(`- ${say('export.md.commentaire', { name: comment.importedAuthor ?? comment.authorName ?? '?', date: f.stamp(comment.importedAt ?? comment.createdAt), text: oneLine(comment.text) })}`);
          }
          md.push('');
        }
        cardsJson.push({
          id: card.id,
          title: card.title,
          labels,
          people,
          description: card.description || null,
          priority: project.priorityEnabled ? card.priority ?? 'normal' : null,
          due: deadlines && card.dueDate ? { date: card.dueDate, time: card.dueTime ?? null, reminders: card.reminders ?? [] } : null,
          done: deadlines ? !!card.done : null,
          doneAt: deadlines ? card.doneAt ?? null : null,
          links: (card.links ?? []).map((l) => ({ title: l.title || null, url: l.url })),
          photos: photoPaths,
          comments: cardComments.map((c) => ({
            author: c.importedAuthor ?? c.authorName ?? null,
            mine: !!c.byMe && !c.importedAuthor,
            text: c.text,
            createdAt: c.importedAt ?? c.createdAt ?? null,
            edited: !!c.edited,
          })),
          createdBy: card.createdByName ?? null,
          createdAt: card.createdAt ?? null,
          updatedAt: card.updatedAt ?? null,
        });
      }
      columnsJson.push({ name: column.name, color: column.color ?? null, cards: cardsJson });
    }
    plan.push({ name: mdPath, text: `${md.join('\n').trimEnd()}\n` });
    projectsJson.push({
      id: project.id,
      name: project.name,
      file: mdPath,
      owner: ownerOf(project.members),
      role: project.role ?? null,
      sharedWith: peopleJson(project.members),
      options: { priority: !!project.priorityEnabled, deadlines },
      labels: (project.labels ?? []).map((l) => ({ name: l.name, color: l.color ?? null })),
      columns: columnsJson,
      createdAt: project.createdAt ?? null,
      updatedAt: project.updatedAt ?? null,
    });
  }

  // --- Agenda ---
  const agendaJson = [];
  const appointments = [...data.appointments].sort((a, b) => a.date.localeCompare(b.date) || String(a.start ?? '').localeCompare(String(b.start ?? '')));
  if (data.features.deadlines || appointments.length) {
    const md = [`# ${say('export.md.agenda.titre')}`, ''];
    if (!appointments.length) md.push(say('export.md.agenda.vide'));
    for (const a of appointments) {
      md.push(`## ${oneLine(a.title) || untitled}`, '');
      // Sur plusieurs jours (days, migration 67) : « Du … au … »
      const days = Number.isInteger(a.days) && a.days > 1 ? a.days : 1;
      const when = [];
      if (days > 1) {
        const range = { from: f.longDay(a.date), to: f.longDay(plusDays(a.date, days - 1)) };
        if (a.allDay || !a.start) when.push(say('export.md.agenda.plusieurs', range));
        else if (a.end) when.push(say('export.md.agenda.plusieursHeures', { ...range, start: f.time(a.start), end: f.time(a.end) }));
        else when.push(say('export.md.agenda.plusieursDebut', { ...range, start: f.time(a.start) }));
        if (a.allDay) when.push(say('export.md.agenda.journee'));
      } else {
        when.push(f.longDay(a.date));
        if (a.allDay) when.push(say('export.md.agenda.journee'));
        else if (a.start && a.end) when.push(say('export.md.agenda.heures', { start: f.time(a.start), end: f.time(a.end) }));
        else if (a.start) when.push(say('export.md.agenda.debut', { start: f.time(a.start) }));
      }
      md.push(`- ${when.join(', ')}`);
      if (a.place) md.push(`- ${say('export.md.agenda.lieu', { place: oneLine(a.place) })}`);
      if (a.repeat) {
        const text = appointmentRepeatText(a, { locale });
        const count = occurrenceCount(a);
        const until = a.repeatUntil ? lastDate(a) : null;
        md.push(`- ${Number.isInteger(a.repeatCount) && a.repeatCount > 0 && count
          ? say('export.md.agenda.nombre', { text, count })
          : until ? say('export.md.agenda.jusquau', { text, date: f.day(until) }) : say('export.md.agenda.repetition', { text })}`);
      }
      const reminders = remindersSummary(a.reminders, { capital: true, dayOnly: !!a.allDay, locale });
      if (reminders) md.push(`- ${reminders}`);
      for (const line of sharingLines(a.members)) md.push(`- ${line}`);
      md.push('');
      if (a.note) md.push(String(a.note).trimEnd(), '');
      const changes = [...(a.exceptions ?? [])].sort((x, y) => x.date.localeCompare(y.date));
      if (changes.length) {
        md.push(`### ${say('export.md.agenda.exceptions')}`, '');
        for (const e of changes) {
          const key = e.deleted ? 'export.md.agenda.supprimee' : e.newDate && e.newDate !== e.date ? 'export.md.agenda.deplacee' : 'export.md.agenda.modifiee';
          md.push(`- ${say(key, { date: f.day(e.date), newDate: f.day(e.newDate) })}`);
        }
        md.push('');
      }
      agendaJson.push({
        id: a.id,
        title: a.title,
        date: a.date,
        // Dernier jour d'un rendez-vous sur plusieurs jours (null : le même jour)
        endDate: days > 1 ? plusDays(a.date, days - 1) : null,
        allDay: !!a.allDay,
        start: a.allDay ? null : a.start ?? null,
        end: a.allDay ? null : a.end ?? null,
        place: a.place || null,
        note: a.note || null,
        repeat: a.repeat ? { ...unitOf(a), until: a.repeatUntil ?? null, count: a.repeatCount ?? null } : null,
        reminders: a.reminders ?? [],
        exceptions: (a.exceptions ?? []).map(cleanException),
        owner: ownerOf(a.members),
        access: a.access ?? null,
        sharedWith: peopleJson(a.members),
        createdAt: a.createdAt ?? null,
        updatedAt: a.updatedAt ?? null,
      });
    }
    plan.push({ name: `${agendaName}.md`, text: `${md.join('\n').trimEnd()}\n` });
    plan.push({ name: `${agendaName}.ics`, text: appointmentsIcs(appointments, now) });
  }

  // --- Version complète et LISEZMOI ---
  const json = {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    language: locale,
    account: {
      name: user.display_name,
      settings: {
        language: user.locale ?? null,
        home: data.home,
        features: data.features,
        news: data.news,
        notifications: notificationSettings(ctx, user),
      },
    },
    lists: listsJson,
    notes: notesJson,
    projects: projectsJson,
    agenda: agendaJson,
  };
  plan.push({ name: 'listo.json', text: `${JSON.stringify(json, null, 2)}\n` });
  plan.push({
    name: say('export.fichier.lisezmoi'),
    text: say('export.lisezmoi', {
      name: user.display_name,
      date: f.stamp(now.toISOString()),
      lists: `${dirs.lists}/`,
      notes: `${dirs.notes}/`,
      projects: `${dirs.projects}/`,
      agenda: agendaName,
      photos: `${dirs.photos}/`,
    }).replace(/\n/g, '\r\n'), // lisible aussi par le Bloc-notes de Windows
  });
  // LISEZMOI en tête, puis le reste dans l'ordre de fabrication
  plan.unshift(plan.pop());
  return plan;
}

const unitOf = (a) => {
  const { unit, step } = stepOf(a.repeat, a.repeatInterval ?? 1);
  return { unit, interval: step };
};
const cleanException = (e) => ({
  date: e.date,
  deleted: !!e.deleted,
  ...(e.deleted ? {} : {
    newDate: e.newDate ?? null,
    // Nombre de jours de cette fois seule (null : celui du rendez-vous)
    days: e.days ?? null,
    title: e.title ?? null,
    allDay: e.allDay ?? null,
    start: e.start ?? null,
    end: e.end ?? null,
    place: e.place ?? null,
    note: e.note ?? null,
  }),
});

// Réglages des notifications du compte (catégories), ou null
function notificationSettings(ctx, user) {
  const row = ctx.db.prepare('SELECT changes, due, wishes, sharing, detail FROM push_settings WHERE user_id = ?').get(user.id);
  if (!row) return null;
  return { changes: !!row.changes, due: !!row.due, wishes: !!row.wishes, sharing: !!row.sharing, detail: !!row.detail };
}

// --- Agenda au format iCalendar (.ics) ---
// Heures « flottantes » (sans fuseau) : celles que la personne a tapées,
// lues à l'heure locale de l'agenda qui les importe.

// (tout retour à la ligne, \r seul compris, devient « \n » : jamais une
// nouvelle ligne du fichier ; les autres caractères de contrôle sont retirés)
// eslint-disable-next-line no-control-regex
const icsText = (text) => String(text ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n').replace(/[\u0000-\u001f\u007f]/g, '');
const icsDate = (key) => key.replace(/-/g, '');
const icsDateTime = (key, time) => `${icsDate(key)}T${time.replace(':', '')}00`;
const plusOneDay = (key) => new Date(Date.parse(`${key}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

// Pliage des lignes à 75 octets (règle du format), sans couper un caractère
function fold(line) {
  const out = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const bytes = Buffer.byteLength(char);
    if (size + bytes > (out.length ? 74 : 75)) {
      out.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += bytes;
  }
  out.push(current);
  return out.join('\r\n ');
}

// Début et fin d'un événement. days : nombre de jours (plusieurs jours :
// la fin est le lendemain du dernier jour pour « Toute la journée », l'heure
// de fin du dernier jour sinon, ou minuit après le dernier jour sans heure
// de fin)
function timing(lines, { date, days = 1, allDay, start, end }) {
  const n = Number.isInteger(days) && days > 1 ? days : 1;
  if (allDay || !start) {
    lines.push(`DTSTART;VALUE=DATE:${icsDate(date)}`, `DTEND;VALUE=DATE:${icsDate(n > 1 ? plusDays(date, n) : plusOneDay(date))}`);
  } else {
    lines.push(`DTSTART:${icsDateTime(date, start)}`);
    if (n > 1) lines.push(`DTEND:${end ? icsDateTime(plusDays(date, n - 1), end) : icsDateTime(plusDays(date, n), '00:00')}`);
    else if (end && end > start) lines.push(`DTEND:${icsDateTime(date, end)}`);
  }
}

function repeatRule(a) {
  const { unit, step } = stepOf(a.repeat, a.repeatInterval ?? 1);
  const freq = { day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }[unit];
  if (!freq) return null;
  const parts = [`FREQ=${freq}`, `INTERVAL=${step}`];
  const day = Number(a.date.slice(8, 10));
  // Le 29, 30 ou 31 : le dernier jour d'un mois plus court (comme Listo)
  if ((unit === 'month' || unit === 'year') && day > 28) {
    if (unit === 'year') parts.push(`BYMONTH=${Number(a.date.slice(5, 7))}`);
    parts.push(`BYMONTHDAY=${day},-1`, 'BYSETPOS=1');
  }
  if (Number.isInteger(a.repeatCount) && a.repeatCount > 0) parts.push(`COUNT=${a.repeatCount}`);
  else if (a.repeatUntil) parts.push(a.allDay || !a.start ? `UNTIL=${icsDate(a.repeatUntil)}` : `UNTIL=${icsDate(a.repeatUntil)}T235959`);
  return `RRULE:${parts.join(';')}`;
}

// Rappels de Listo -> alarmes de l'agenda du téléphone (VALARM), à tant
// de minutes du début de la fois (négatif : avant). Une fois « Toute la
// journée » commence à minuit : « la veille à 18:00 » = 6 heures avant.
// Les règles « avant l'heure » n'ont pas de sens sans heure : ignorées.
function alarms(lines, rules, fields) {
  const timed = !fields.allDay && !!fields.start;
  for (const rule of timed ? rules : withoutTimeRules(rules)) {
    const offset = reminderOffset(rule, timed ? fields.start : null);
    if (!Number.isInteger(offset)) continue;
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(fields.title)}`,
      `TRIGGER:${offset < 0 ? '-' : ''}PT${Math.abs(offset)}M`, 'END:VALARM');
  }
}

// Agenda au format .ics. Options : withAlarms (les rappels deviennent des
// alarmes : « Ajouter à mon calendrier » et « Exporter l'agenda ») ; sans,
// la copie de « Exporter mes données ».
export function appointmentsIcs(appointments, now = new Date(), { withAlarms = false } = {}) {
  const stamp = `${now.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Listo//Export//FR', 'CALSCALE:GREGORIAN'];
  for (const a of appointments) {
    const uid = `${a.id}@listo`;
    const event = (fields, extra) => {
      lines.push('BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${stamp}`);
      lines.push(...extra);
      timing(lines, fields);
      lines.push(`SUMMARY:${icsText(fields.title)}`);
      if (fields.place) lines.push(`LOCATION:${icsText(fields.place)}`);
      if (fields.note) lines.push(`DESCRIPTION:${icsText(fields.note)}`);
      // Rappels de la série, aussi pour une fois changée (comme Listo)
      if (withAlarms) alarms(lines, a.reminders ?? [], fields);
      lines.push('END:VEVENT');
    };
    const extra = [];
    const rule = a.repeat ? repeatRule(a) : null;
    if (rule) extra.push(rule);
    const exceptions = a.repeat ? (a.exceptions ?? []) : [];
    for (const e of exceptions.filter((x) => x.deleted)) {
      extra.push(a.allDay || !a.start ? `EXDATE;VALUE=DATE:${icsDate(e.date)}` : `EXDATE:${icsDateTime(e.date, a.start)}`);
    }
    event(a, extra);
    // Fois changées : un événement à part, rattaché à sa date d'origine
    for (const e of exceptions.filter((x) => !x.deleted)) {
      const pick = (field, value) => (e[field] !== undefined && e[field] !== null ? e[field] : value);
      const allDay = !!pick('allDay', a.allDay);
      const fields = {
        title: pick('title', a.title),
        date: pick('newDate', e.date),
        days: pick('days', a.days ?? 1),
        allDay,
        start: allDay ? null : pick('start', a.start),
        end: allDay ? null : pick('end', a.end),
        place: pick('place', a.place),
        note: pick('note', a.note),
      };
      const recurrence = a.allDay || !a.start ? `RECURRENCE-ID;VALUE=DATE:${icsDate(e.date)}` : `RECURRENCE-ID:${icsDateTime(e.date, a.start)}`;
      event(fields, [recurrence]);
    }
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

// --- Écriture du fichier .zip dans un flux (réponse HTTP) ---
export async function writeExport(ctx, user, out, { photos = false, locale = 'fr', now = new Date() } = {}) {
  const plan = planExport(ctx, user, { photos, locale, now });
  const zip = createZipWriter(out, { date: now });
  let photoCount = 0;
  for (const entry of plan) {
    if (entry.file) {
      let jpeg;
      try {
        jpeg = await fs.promises.readFile(entry.file);
      } catch {
        continue; // photo retirée entre-temps : simplement absente
      }
      await zip.add(entry.name, jpeg, { store: true });
      photoCount += 1;
    } else {
      await zip.add(entry.name, Buffer.from(entry.text, 'utf8'));
    }
  }
  await zip.finish();
  return { files: zip.count(), photos: photoCount };
}
