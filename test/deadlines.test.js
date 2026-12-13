// Refonte de la navigation du téléphone (décisions du 11 novembre 2026) :
// écran « Échéances », bandeau du bas, filtre des types retenu, loupe.
//
// Points sensibles vérifiés : jamais une liste d'envies ni de courses dans
// « Échéances » ; cocher seulement avec le droit de modifier, par la même
// opération que dans la liste (file d'attente hors ligne comprise) ; aucune
// donnée de réservation lue ; navigation du bandeau.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { emptyState, loadTypeFilter, saveTypeFilter, TYPE_FILTER_KEY } from '../public/js/store.js';
import { computeDeadlines, deadlineBadges, deadlinesLabel, badgeText, deadlineCounts, deadlineGroup, endOfWeek, listHasDeadlines, deadlineGroups } from '../public/js/deadlines.js';
import { matchRoute, pathFor } from '../public/js/router.js';
import fr from '../public/js/i18n/fr.js';
import { setLocale } from '../public/js/i18n.js';
import { agendaTileView } from '../public/js/agenda-tile.js';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
// Code sans les commentaires de fin de ligne
const code = (file) => read(file).split('\n').map((line) => line.replace(/\/\/.*$/, '')).join('\n');

// Mercredi 11 novembre 2026
const TODAY = '2026-11-11';

function state() {
  const s = emptyState();
  s.loaded = true;
  const lists = [
    { id: 'maison', name: 'Maison', type: 'tasks', dueEnabled: true, priorityEnabled: true, canEdit: true },
    { id: 'ecole', name: 'École', type: 'tasks', dueEnabled: true, priorityEnabled: false, canEdit: false, access: 'read' },
    { id: 'sans', name: 'Sans échéance', type: 'tasks', dueEnabled: false, priorityEnabled: true, canEdit: true },
    { id: 'courses', name: 'Courses', type: 'shopping', dueEnabled: true, canEdit: true },
    { id: 'envies', name: 'Envies de Léa', type: 'wishes', dueEnabled: true, priorityEnabled: true, canEdit: true },
  ];
  for (const list of lists) s.lists.set(list.id, list);
  const items = [
    ['a', 'maison', 'Payer la cantine', '2026-11-04', 'normal'],
    ['b', 'maison', 'Relever le compteur', '2026-11-06', 'normal'],
    ['c', 'maison', 'Appeler le plombier', TODAY, 'normal'],
    ['d', 'maison', 'Arroser', TODAY, 'high'],
    ['e', 'maison', "Changer l'ampoule", '2026-11-12', 'normal'],
    ['f', 'maison', 'Réserver le contrôle', '2026-11-14', 'high'],
    ['g', 'maison', 'Trier le garage', '2026-11-20', 'low'],
    ['h', 'maison', 'Déjà fait', '2026-11-01', 'normal', true],
    ['i', 'maison', 'Sans date', null, 'normal'],
    ['j', 'ecole', 'Signer le carnet', TODAY, 'high'],
    ['k', 'sans', 'Caché (option désactivée)', '2026-11-01', 'normal'],
    ['l', 'courses', 'Lait (date gardée, type courses)', '2026-11-01', 'normal'],
    ['m', 'envies', 'Vélo (date gardée, envies)', '2026-11-01', 'high'],
  ];
  for (const [id, listId, name, dueDate, priority, checked = false] of items) {
    s.items.set(id, { id, listId, name, dueDate, priority, checked });
  }
  return s;
}

const ids = (groups) => groups.map((g) => [g.key, g.entries.map((e) => e.item.id)]);

test('groupes : En retard, Aujourd\'hui, Demain, Cette semaine (jusqu\'au dimanche), Plus tard', () => {
  assert.deepEqual(deadlineGroups().map(([, title]) => title), ['En retard', "Aujourd'hui", 'Demain', 'Cette semaine', 'Plus tard']);
  assert.equal(endOfWeek(TODAY), '2026-11-15');
  assert.equal(endOfWeek('2026-11-15'), '2026-11-15', 'dimanche : la semaine finit aujourd\'hui');
  assert.equal(endOfWeek('2026-11-16'), '2026-11-22', 'lundi');
  assert.equal(deadlineGroup('2026-11-10', TODAY), 'late');
  assert.equal(deadlineGroup(TODAY, TODAY), 'today');
  assert.equal(deadlineGroup('2026-11-12', TODAY), 'tomorrow');
  assert.equal(deadlineGroup('2026-11-15', TODAY), 'week');
  assert.equal(deadlineGroup('2026-11-16', TODAY), 'later');
  // Samedi : demain (dimanche) est « Demain », plus rien dans « Cette semaine »
  assert.equal(deadlineGroup('2026-11-15', '2026-11-14'), 'tomorrow');
  assert.equal(deadlineGroup('2026-11-16', '2026-11-14'), 'later');
  // Changement d'année
  assert.equal(endOfWeek('2026-12-30'), '2027-01-03');
});

test('tâches retenues : listes de tâches avec « Échéance » activée, non cochées, avec une date ; triées', () => {
  const groups = computeDeadlines(state(), { today: TODAY });
  assert.deepEqual(ids(groups), [
    ['late', ['a', 'b']],
    // même jour : priorité élevée d'abord, puis l'ordre alphabétique
    ['today', ['d', 'c', 'j']],
    ['tomorrow', ['e']],
    ['week', ['f']],
    ['later', ['g']],
  ]);
  // La liste de chaque tâche est donnée (nom affiché sur la ligne)
  assert.equal(groups[0].entries[0].list.name, 'Maison');
  // Groupes vides retirés
  const s = state();
  for (const id of ['e']) s.items.delete(id);
  assert.deepEqual(computeDeadlines(s, { today: TODAY }).map((g) => g.key), ['late', 'today', 'week', 'later']);
});

test('JAMAIS une liste d\'envies ni de courses, même avec des dates gardées en base', () => {
  const s = state();
  const all = computeDeadlines(s, { today: TODAY }).flatMap((g) => g.entries);
  assert.equal(all.some((e) => ['courses', 'envies', 'sans'].includes(e.list.id)), false);
  assert.equal(listHasDeadlines(s.lists.get('envies')), false);
  assert.equal(listHasDeadlines(s.lists.get('courses')), false);
  assert.equal(listHasDeadlines(s.lists.get('sans')), false);
  assert.equal(listHasDeadlines(s.lists.get('maison')), true);
  assert.equal(listHasDeadlines(undefined), false);
  // Ni l'écran ni le calcul ne lisent les réservations
  for (const file of ['public/js/deadlines.js', 'public/js/screens/deadlines.js', 'public/js/tabbar.js']) {
    assert.doesNotMatch(read(file).replace(/\/\/.*$/gm, ''), /reserv/i, file);
  }
});

test('pastilles (24 novembre 2026) : rouge pour les tâches en retard, verte pour celles du jour', () => {
  const s = state();
  // a, b en retard ; c, d, j aujourd'hui (ensemble : comme le résumé de 8 h)
  assert.deepEqual(deadlineBadges(s, TODAY), { late: 2, today: 3 });
  s.items.get('a').checked = true;
  assert.deepEqual(deadlineBadges(s, TODAY), { late: 1, today: 3 }, 'une tâche cochée ne compte plus');
  assert.deepEqual(deadlineBadges(s, '2026-11-01'), { late: 0, today: 0 });
  assert.deepEqual(deadlineBadges(emptyState(), TODAY), { late: 0, today: 0 });
  // Une tâche du jour dont l'heure est passée est « En retard », comme sur
  // l'écran Échéances et la tuile de l'Accueil (mêmes groupes)
  s.items.get('c').dueTime = '09:15';
  assert.deepEqual(deadlineBadges(s, TODAY, null, '09:00'), { late: 1, today: 3 });
  assert.deepEqual(deadlineBadges(s, TODAY, null, '09:16'), { late: 2, today: 2 });
  const counts = deadlineCounts(s, { today: TODAY, now: '09:16' });
  assert.deepEqual([counts.late, counts.today], [2, 2], 'mêmes nombres que la tuile (personne n\'a d\'attribution ici)');
  // Seulement en retard ; seulement aujourd'hui ; rien
  const only = (keep) => {
    const t = state();
    for (const id of [...t.items.keys()]) if (!keep.includes(id)) t.items.delete(id);
    return deadlineBadges(t, TODAY);
  };
  assert.deepEqual(only(['a', 'b']), { late: 2, today: 0 });
  assert.deepEqual(only(['c']), { late: 0, today: 1 });
  assert.deepEqual(only(['e', 'g']), { late: 0, today: 0 }, 'demain et plus tard ne comptent pas');
  // « 99+ » au-delà de 99, pour chacune
  assert.equal(badgeText(1), '1');
  assert.equal(badgeText(99), '99');
  assert.equal(badgeText(100), '99+');
  const many = emptyState();
  many.lists.set('l', { id: 'l', type: 'tasks', dueEnabled: true });
  for (let i = 0; i < 120; i += 1) many.items.set(`x${i}`, { id: `x${i}`, listId: 'l', name: `T${i}`, dueDate: i < 100 ? '2026-11-01' : TODAY, checked: false });
  const big = deadlineBadges(many, TODAY);
  assert.deepEqual(big, { late: 100, today: 20 });
  assert.deepEqual([badgeText(big.late), badgeText(big.today)], ['99+', '20']);
});

test('sous-tâches (7 décembre 2026) : une principale dont une sous-tâche à faire a une échéance est montrée, mais pas comptée (pastilles, tuile)', () => {
  const s = state();
  s.lists.set('maison', { ...s.lists.get('maison'), subtasksEnabled: true });
  // « Arroser » (d, aujourd'hui) a deux sous-tâches : une datée aujourd'hui, une sans date
  s.items.set('d1', { id: 'd1', listId: 'maison', name: 'Rosiers', dueDate: TODAY, priority: 'normal', checked: false, parentId: 'd' });
  s.items.set('d2', { id: 'd2', listId: 'maison', name: 'Tomates', dueDate: null, priority: 'normal', checked: false, parentId: 'd' });
  const shown = computeDeadlines(s, { today: TODAY }).find((g) => g.key === 'today').entries.map((e) => e.item.id);
  assert.ok(shown.includes('d') && shown.includes('d1'), 'l\'Agenda montre la principale et sa sous-tâche datée');
  // c, d1, j comptent ; d non (sa sous-tâche datée est comptée à sa place)
  assert.deepEqual(deadlineBadges(s, TODAY), { late: 2, today: 3 });
  assert.equal(deadlineCounts(s, { today: TODAY, now: '09:00' }).today, 3);
  const tile = agendaTileView(s, null, { today: TODAY, now: '09:00', appointmentsUsed: false });
  assert.equal(tile.counts.find((row) => row.key === 'today').count, 3);
  // Sous-tâche datée cochée : la principale compte de nouveau (seule la sans date reste à faire)
  s.items.set('d1', { ...s.items.get('d1'), checked: true });
  assert.deepEqual(deadlineBadges(s, TODAY), { late: 2, today: 3 });
  assert.ok(computeDeadlines(s, { today: TODAY }).find((g) => g.key === 'today').entries.some((e) => e.item.id === 'd'));
  // Option « Sous-tâches » désactivée : tout à plat, chacune compte
  s.items.set('d1', { ...s.items.get('d1'), checked: false });
  s.lists.set('maison', { ...s.lists.get('maison'), subtasksEnabled: false });
  assert.deepEqual(deadlineBadges(s, TODAY), { late: 2, today: 4 });
});

test('pastilles : nom lu « Échéances, 2 en retard, 1 aujourd\'hui » (seulement les nombres non nuls), en français et en anglais', () => {
  // (« Échéances » s'appelle « Agenda » depuis le 1er décembre 2026)
  assert.equal(deadlinesLabel({ late: 2, today: 1 }), 'Agenda, 2 en retard, 1 aujourd\'hui');
  assert.equal(deadlinesLabel({ late: 1, today: 0 }), 'Agenda, 1 en retard');
  assert.equal(deadlinesLabel({ late: 0, today: 3 }), 'Agenda, 3 aujourd\'hui');
  assert.equal(deadlinesLabel({ late: 0, today: 0 }), 'Agenda');
  assert.equal(deadlinesLabel(), 'Agenda');
  assert.equal(deadlinesLabel({ late: 120, today: 0 }), 'Agenda, 120 en retard', 'le vrai nombre (pas « 99+ »)');
  setLocale('en');
  try {
    assert.equal(deadlinesLabel({ late: 2, today: 1 }), 'Agenda, 2 overdue, 1 today');
    assert.equal(deadlinesLabel({ late: 1, today: 0 }), 'Agenda, 1 overdue');
    assert.equal(deadlinesLabel({ late: 0, today: 1 }), 'Agenda, 1 today');
    assert.equal(deadlinesLabel({ late: 0, today: 0 }), 'Agenda');
  } finally {
    setLocale('fr');
  }
  assert.equal(fr['navigation.echeances.pastille'], undefined, 'l\'ancienne phrase « … en retard ou pour aujourd\'hui » a disparu');
});

test('pastilles : deux sur le bouton du téléphone (rouge à gauche, verte à droite), deux au bout de l\'entrée de l\'ordinateur ; cachées aux lecteurs d\'écran', () => {
  const tabbar = read('public/js/tabbar.js');
  assert.match(tabbar, /const lateBadge = h\('span', \{ class: 'tabbar__badge tabbar__badge--late', 'aria-hidden': 'true', hidden: true \}\);/);
  assert.match(tabbar, /const todayBadge = h\('span', \{ class: 'tabbar__badge tabbar__badge--today', 'aria-hidden': 'true', hidden: true \}\);/);
  assert.match(tabbar, /icon\(iconName\), name === 'deadlines' \? \[lateBadge, todayBadge\] : null\)/);
  assert.match(tabbar, /lateBadge\.hidden = counts\.late === 0;\s*lateBadge\.textContent = badgeText\(counts\.late\);\s*todayBadge\.hidden = counts\.today === 0;\s*todayBadge\.textContent = badgeText\(counts\.today\);\s*speakAs\(buttons\.get\('deadlines'\), deadlinesLabel\(counts\)\);/);
  // Recalculées à chaque changement, à minuit et à chaque minute
  assert.match(tabbar, /onDataChange\(\(\) => \{\s*drawBadge\(\);/);
  assert.match(tabbar, /watchNewDay\(drawBadge\);\s*watchMinute\(drawBadge\);/);
  const side = read('public/js/screens/pc-side.js');
  assert.match(side, /const deadlinesLate = h\('span', \{ class: 'count count--danger', 'aria-hidden': 'true', hidden: true \}\);/);
  assert.match(side, /const deadlinesToday = h\('span', \{ class: 'count count--success', 'aria-hidden': 'true', hidden: true \}\);/);
  assert.match(side, /fixedLink\('deadlines', 'calendar', t\('navigation\.echeances'\), deadlinesLate, deadlinesToday\)/);
  assert.match(side, /deadlinesLate\.hidden = counts\.late === 0;[\s\S]*?deadlinesToday\.hidden = counts\.today === 0;[\s\S]*?speakAs\(deadlinesLink, deadlinesLabel\(counts\)\);/);
  assert.match(side, /const stopDay = watchNewDay\(drawFixed\);[\s\S]*?const stopMinute = watchMinute\(drawFixed\);/);
  assert.match(side, /stopDay\(\);\s*stopMinute\(\);/);
  // Un seul calcul (deadlines.js) pour le téléphone et l'ordinateur
  for (const file of ['public/js/tabbar.js', 'public/js/screens/pc-side.js']) {
    assert.match(read(file), /deadlineBadges\(app\.data, undefined, app\.user\?\.id \?\? null\)/, file);
    assert.doesNotMatch(read(file), /deadlineBadge\(|> 99 \? '99\+'/, file);
  }
  // Kit : couleurs de la tuile Échéances (rouge, vert), rouge en haut à gauche de l'icône
  for (const file of ['public/css/listo.css', 'design/listo.css']) {
    const css = read(file);
    assert.match(css, /\.tabbar__badge--late \{ left: auto; right: calc\(100% - 2px\); background: var\(--color-danger\); color: var\(--color-on-danger\); \}/, file);
    assert.match(css, /\.tabbar__badge--today \{ background: var\(--color-success-ink\); color: var\(--color-surface\); \}/, file);
    assert.match(css, /\.tabbar__badge \{ position: absolute; top: -8px; left: calc\(100% - 2px\);/, file);
  }
});

test('recherche dans « Échéances » : sur le nom des tâches', () => {
  assert.deepEqual(ids(computeDeadlines(state(), { today: TODAY, query: 'PLOMB' })), [['today', ['c']]]);
  assert.deepEqual(computeDeadlines(state(), { today: TODAY, query: 'maison' }), [], 'pas sur le nom de la liste');
});

test('écran : cocher seulement avec le droit, par l\'opération de la liste (file hors ligne) ; rien d\'autre écrit', () => {
  const screen = read('public/js/screens/deadlines.js');
  assert.match(screen, /const canCheck = canEditList\(list\);/);
  assert.match(screen, /canCheck\s*\? h\('button', \{ class: 'check', type: 'button', 'aria-pressed': 'false', 'aria-label': item\.name, onClick: \(\) => check\(item\) \}/);
  assert.match(screen, /: h\('span', \{ class: 'check check--static', role: 'img', 'aria-label': t\('echeances\.lectureSeule'\) \}/);
  assert.equal(fr['echeances.lectureSeule'], 'Non coché, lecture seule');
  // Écritures : checkItem (actions.js → perform → file d'attente), et
  // updateItem seulement pour « Annuler » d'une tâche qui se répète
  // (l'ancienne date revient, et chacun son tour, la personne de cette
  // fois) ; nextDueOf, undoOfRepeat et nextTurnOf ne font que calculer
  const writes = [...screen.matchAll(/actions\.(\w+)\(/g)].map((m) => m[1]);
  // (subtasksOfItem et settleOf ne font que calculer aussi : sous-tâches,
  // décisions du 7 décembre 2026)
  assert.deepEqual([...new Set(writes)], ['nextDueOf', 'undoOfRepeat', 'nextTurnOf', 'checkItem', 'updateItem', 'subtasksOfItem', 'settleOf']);
  assert.match(screen, /if \(current && current\.dueDate === next\) actions\.updateItem\(current, before\);/);
  assert.match(read('public/js/actions.js'), /export function checkItem\(item, checked\) \{\s*const next = checked \? nextDueOf\(item\) : null;\s*return perform\(\{ type: 'item\.check', itemId: item\.id, checked, \.\.\.\(next \? \{ nextDue: next \} : \{\}\), \.\.\.\(checked \? parentNextDueOf\(item\) : \{\}\) \}\);\s*\}/);
  assert.doesNotMatch(screen, /fetch\(|api\.js|innerHTML/);
  // Trois .focus(), tous sur un bouton, jamais un champ (test/focus.test.js) :
  // l'autre vue (barre étroite du téléphone, après un appui), le bouton
  // « personne » (après « Tout afficher »), la case d'un jour du calendrier
  // (après une flèche du clavier)
  assert.deepEqual([...code('public/js/screens/deadlines.js').matchAll(/([\w$.]+?)\??\.focus\(/g)].map((m) => m[1]), ['other', 'mineToggle', 'day']);
  // Toucher la ligne : la tâche s'ouvre dans sa liste (fiche à l'arrivée, à consulter en lecture seule)
  assert.match(screen, /app\.openItem = \{ listId: item\.listId, itemId: item\.id \};\s*navigate\('list', \{ id: item\.listId \}\);/);
  const list = (read('public/js/screens/list.js') + read('public/js/screens/item-sheet.js'));
  assert.match(list, /if \(app\.openItem\?\.listId === listId\) \{[\s\S]*?if \(!item \|\| !view \|\| item\.listId !== listId\) return;\s*if \(canEditList\(view\.list\)\) openItemSheet\(item\);\s*else openItemView\(item\);/);
  // Texte ET icône sur les pastilles (jamais la couleur seule) ; recalcul à minuit
  assert.match(screen, /icon\(due\.state === 'late' \? 'alert' : 'calendar', 'icon--xs'\), due\.text/);
  assert.match(screen, /onLeave\(watchNewDay\(draw\)\);/);
});

test('bandeau du bas : cinq boutons (Accueil, Échéances, Listes, Notes, Réglages ; six avec Projets), même place partout, pas sur l\'Accueil, loupe seulement là où l\'écran la branche', () => {
  const tabbar = read('public/js/tabbar.js');
  assert.match(tabbar, /\['home', 'home', \(\) => t\('navigation\.accueil'\)\],\s*\['deadlines', 'calendar', \(\) => t\('navigation\.echeances'\)\],\s*\['lists', 'tasks', \(\) => t\('navigation\.listes'\)\],\s*\['notes', 'note', \(\) => t\('navigation\.notes'\)\],\s*\['projects', 'kanban', \(\) => t\('navigation\.projets'\)\],\s*\['settings', 'sliders', \(\) => t\('navigation\.reglages'\)\],/);
  assert.equal(fr['navigation.accueil'], 'Accueil');
  assert.equal(fr['navigation.listes'], 'Listes');
  assert.equal(fr['navigation.echeances'], 'Agenda');
  assert.equal(fr['navigation.reglages'], 'Réglages');
  assert.equal(fr['navigation.notes'], 'Notes');
  // Retour vers l'Accueil : un retour en arrière ; entre les autres, un écran remplace l'autre
  assert.match(tabbar, /if \(name === 'home'\) \{\s*goBackTo\('home'\);\s*return;\s*\}[\s\S]*?navigate\(name, \{\}, \{ replace: current !== 'home' \}\);/);
  // Pas de barre de menu sur l'Accueil (décision du propriétaire, de nouveau
  // le 23 novembre 2026), sauf option de chaque compte (3 décembre 2026,
  // test/barre-accueil.test.js) ; « À offrir » l'a, avec « Listes » marqué
  assert.match(tabbar, /export const hasTabs = \(routeName\) => \(routeName === 'home' \? tabsOnHome\(app\.data\.home, shownFeatures\(\)\) : tabOf\(routeName\) !== null\);/);
  assert.match(tabbar, /const TAB_OF = \{ gifts: 'lists' \};/);
  // Largeur de la pastille selon le nombre de boutons (cinq, ou quatre sans
  // « Accueil » quand il est coupé : test/home-tiles.test.js)
  assert.match(tabbar, /nav\.classList\.add\(`tabbar--\$\{names\.length\}`\);/);
  // La loupe est retirée à chaque écran ; « Mes listes » et « Échéances » la rebranchent, pas « Réglages »
  const app = read('public/js/app.js');
  assert.match(app, /if \(bar\) tabBar\(\)\.loupe\.set\(null\);\s*const content = /);
  assert.doesNotMatch(read('public/js/screens/settings.js'), /loupe/);
  // Bandeau toute la largeur ; la loupe flotte au-dessus, à droite (pas sur Réglages)
  const css = read('public/css/listo.css');
  assert.match(css, /\.tabdock > \.loupe \{ position: absolute; right: 0; bottom: calc\(100% \+ 12px\); \}/);
  assert.match(css, /\.loupe--off \{ display: none; \}/);
  assert.doesNotMatch(css, /addbar--with-loupe/);
  assert.match(tabbar, /button\.classList\.toggle\('loupe--off', !search\);/);
  // Pas sur ordinateur ni dans une liste
  assert.match(app, /const tabs = tabsOf \?\? app\.route\?\.name;\s*const bar = !pc && Boolean\(app\.user\) && withSide && hasTabs\(tabs\);/);
  // Bouton de l'écran affiché : aria-current ET pastille (jamais la couleur seule)
  assert.match(tabbar, /if \(tab === name\) button\.setAttribute\('aria-current', 'page'\);/);
  // Réglages sur téléphone : plus de bouton Retour
  assert.match(read('public/js/screens/settings.js'), /topbar\(t\('reglages\.titre'\)\),/);
  assert.equal(fr['reglages.titre'], 'Réglages');
  // Adresse de l'écran (#/agenda depuis le 1er décembre 2026 ; l'ancienne
  // est remplacée par la nouvelle, app.js)
  assert.deepEqual(matchRoute('#/agenda'), { name: 'deadlines', params: {} });
  assert.equal(pathFor('deadlines'), '#/agenda');
  assert.deepEqual(matchRoute('#/echeances'), { name: 'oldDeadlines', params: {} });
  assert.match(read('public/js/app.js'), /case 'oldDeadlines': navigate\('deadlines', \{\}, \{ replace: true \}\); break;/);
});

test('style verre : repli opaque sans flou ou avec « moins de transparence » ; mouvement réduit', () => {
  const css = read('public/css/listo.css');
  const section = css.slice(css.indexOf('/* 16.15 Navigation du bas'));
  assert.ok(section.length > 1000);
  assert.ok(read('design/listo.css').includes(section.trim()), 'même section dans design/listo.css');
  assert.doesNotMatch(section, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'couleurs du kit seulement');
  assert.match(section, /\.glass \{\s*background: var\(--color-surface\);\s*background: color-mix/);
  assert.match(section, /@supports not \(\(backdrop-filter: blur\(1px\)\) or \(-webkit-backdrop-filter: blur\(1px\)\)\) \{\s*\.glass \{ background: var\(--color-surface\); \}/);
  assert.match(section, /@media \(prefers-reduced-transparency: reduce\) \{\s*\.glass \{ background: var\(--color-surface\); -webkit-backdrop-filter: none; backdrop-filter: none; \}/);
  // Mouvement réduit : toutes les transitions coupées (section 15 du kit)
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.app \*, \.app \*::before, \.app \*::after \{ animation: none !important; transition: none !important; \}/);
  // Zones tactiles : 54 px (bandeau), 66 px (loupe)
  assert.match(section, /\.tabbar__tab \{[^}]*min-height: 54px;/);
  assert.match(section, /\.loupe \{[^}]*width: 56px; height: 56px;/);
});

test('filtre des types de « Mes listes » : retenu sur le téléphone, valeur inconnue = Toutes', () => {
  const memory = new Map();
  const storage = () => ({ getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) });
  assert.equal(loadTypeFilter(storage), 'all');
  saveTypeFilter('wishes', storage);
  assert.equal(memory.get(TYPE_FILTER_KEY), 'wishes');
  assert.equal(loadTypeFilter(storage), 'wishes');
  memory.set(TYPE_FILTER_KEY, 'n\'importe quoi');
  assert.equal(loadTypeFilter(storage), 'all');
  saveTypeFilter('<script>', storage);
  assert.equal(memory.get(TYPE_FILTER_KEY), 'all');
  // Stockage indisponible : « Toutes », sans erreur
  assert.equal(loadTypeFilter(() => { throw new Error('privé'); }), 'all');
  assert.doesNotThrow(() => saveTypeFilter('tasks', () => { throw new Error('privé'); }));
  // À l'écran : la recherche cherche dans le type choisi ; sous « Toutes », l'ordre du tri
  const lists = read('public/js/screens/lists.js');
  assert.match(lists, /const lists = all\.filter\(\(list\) => type === 'all' \|\| typeOf\(list\) === type\);/);
  assert.match(lists, /const found = filterLists\(lists, query\);/);
  assert.match(lists, /const all = computeSummaries\(app\.data, \{ sort: currentSort\(\) \}\);/);
});

test('service worker : nouveaux fichiers gardés pour l\'ouverture sans réseau', () => {
  const sw = read('public/sw.js');
  for (const file of ['/js/tabbar.js', '/js/deadlines.js', '/js/screens/deadlines.js']) assert.match(sw, new RegExp(`'${file.replace(/[/.]/g, '\\$&')}',`));
});

test('boutons arrondis (16.16) : tous les boutons en pilule, ni les champs ni les cartes de choix', () => {
  const css = read('public/css/listo.css');
  const section = css.slice(css.indexOf('/* 16.16 Boutons arrondis'), css.indexOf('/* 16.17 Choix du type'));
  assert.ok(section.length > 200);
  assert.ok(read('design/listo.css').includes(section.trim()), 'même section dans design/listo.css');
  const rule = section.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  assert.match(rule, /^\.btn, \.btn--icon, \.icon-btn, \.item__actions \.icon-btn,\s*\.segmented, \.segmented__opt, \.duration__opt, \.cart__action, \.fold-all \{ border-radius: var\(--radius-pill\); \}$/);
  assert.doesNotMatch(rule, /\.input|\.choice__opt|\.icon-grid__opt|\.searchfield|\.card|\.glass|backdrop/);
});

test('liste (téléphone) : barre d\'ajout toute la largeur, loupe au-dessus, cachée pendant la saisie', () => {
  const list = (read('public/js/screens/list.js') + read('public/js/screens/item-sheet.js'));
  assert.match(list, /const setTyping = \(typing\) => \{\s*if \(pc\) return;\s*loupeDock\.hidden = typing;\s*\};/);
  // Au-dessus de la barre si on peut ajouter (même pendant la recherche), en bas sinon
  assert.match(list, /loupeDock\?\.classList\.toggle\('list-dock--high', editable\(\)\);/);
  const css = read('public/css/listo.css');
  // Hauteur du bandeau : --dock-bottom (plus bas sur l'iPhone, 23 novembre 2026)
  assert.match(css, /--dock-bottom: max\(12px, calc\(env\(safe-area-inset-bottom, 0px\) - 10px\)\);/);
  assert.match(css, /\.list-dock--high \{ bottom: calc\(var\(--dock-bottom\) \+ 66px \+ 12px\); \}/);
  // Suggestions sur toute la largeur de la barre
  assert.match(css, /\.addbar--glass \.suggest \{ left: 0; right: 0; \}/);
  assert.match(list, /input\.addEventListener\('focus', \(\) => \{\s*setTyping\(true\);/);
  assert.match(list, /if \(document\.activeElement !== input\) setTyping\(false\);/);
});

test('choix du type en pilule (16.17) : comme le bandeau du bas, fond qui glisse, choix lu par aria-checked', () => {
  const css = read('public/css/listo.css');
  const section = css.slice(css.indexOf('/* 16.17 Choix du type'));
  assert.ok(section.length > 300);
  assert.ok(read('design/listo.css').includes(section.trim()), 'même section dans design/listo.css');
  assert.doesNotMatch(section, /#[0-9a-f]{3,8}\b|rgba?\(|\.glass|backdrop/i, 'couleurs du kit, pas de verre dans une fenêtre');
  assert.match(section, /\.choice--pill\[data-current="2"\] \.choice__pill \{ transform: translateX\(200%\); \}/);
  assert.match(section, /\.choice--row\.choice--pill \.choice__opt\[aria-checked="true"\] \{[^}]*color: var\(--color-accent-ink\); font-weight: 700; \}/);
  const form = read('public/js/screens/list-form.js');
  assert.match(form, /button\.setAttribute\('aria-checked', String\(on\)\);/);
  assert.match(form, /typeGroup\.dataset\.current = String\(Math\.max\(0, offered\.indexOf\(listType\)\)\);/);
});
