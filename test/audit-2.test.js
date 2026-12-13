// Corrections de l'audit du 12 décembre 2026, deuxième partie (AUDIT.md,
// gardé hors du dépôt public) : accessibilité (A11Y-02 à A11Y-05) et
// performance (PERF-02, PERF-04, PERF-05). Garde-fous lus dans le code :
// ils empêchent un retour en arrière discret.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openDatabase } from '../server/db.js';

const read = (file) => fs.readFileSync(path.join(import.meta.dirname, '..', file), 'utf8');

// Tous les fichiers .js d'un dossier (sous-dossiers compris)
function jsFiles(dir) {
  const root = path.join(import.meta.dirname, '..', dir);
  return fs.readdirSync(root, { recursive: true })
    .filter((name) => name.endsWith('.js'))
    .map((name) => path.join(dir, name));
}

test('A11Y-03 : chaque bouton « ⋮ » qui ouvre un menu passe par asMenuButton (aria-haspopup="menu" et aria-expanded)', () => {
  const dom = read('public/js/dom.js');
  assert.match(dom, /export function asMenuButton\(button\) \{\n  button\?\.setAttribute\('aria-haspopup', 'menu'\);\n  button\?\.setAttribute\('aria-expanded', 'false'\);\n  return button;\n\}/);
  let checked = 0;
  for (const file of jsFiles('public/js')) {
    const source = read(file);
    for (const match of source.matchAll(/(?:const (\w+) = (?:[\w.]+ \? )?)?(asMenuButton\()?iconButton\('more',/g)) {
      // La seule exception : le « ⋮ » d'une ligne de Comptes ouvre une page,
      // pas un menu
      const line = source.slice(source.lastIndexOf('\n', match.index) + 1, source.indexOf('\n', match.index));
      if (file.endsWith('admin.js') && /navigate\('adminAccount'/.test(line)) continue;
      checked += 1;
      if (match[2]) continue;
      assert.ok(match[1], `${file} : bouton « ⋮ » sans nom`);
      assert.match(source, new RegExp(`asMenuButton\\(${match[1]}\\)`), `${file} : ${match[1]} sans asMenuButton`);
    }
  }
  assert.ok(checked >= 12, `trop peu de boutons « ⋮ » trouvés (${checked})`);
  // Le tri d'une liste ouvre aussi un menu
  assert.match((read('public/js/screens/list.js') + read('public/js/screens/item-sheet.js')), /asMenuButton\(sortButton\);/);
});

test('A11Y-04 : le menu de gauche ne met aucun titre avant le titre de l\'écran (groupes en paragraphes)', () => {
  const side = read('public/js/screens/pc-side.js');
  assert.doesNotMatch(side, /h\('h[1-6]'/);
  assert.match(side, /h\('p', \{ class: 'pc-nav__group'/);
});

test('A11Y-05 : la touche affichée (keycap) est cachée aux lecteurs d\'écran, le bouton annonce son raccourci', () => {
  assert.match(read('public/js/shortcuts.js'), /h\('kbd', \{ class: 'keycap', 'aria-hidden': 'true' \}, label\)/);
  // Chaque fichier qui affiche une touche annonce au moins un raccourci
  for (const file of jsFiles('public/js/screens')) {
    const source = read(file);
    if (/keycap\('/.test(source)) assert.match(source, /'aria-keyshortcuts'/, `${file} : keycap sans aria-keyshortcuts`);
  }
});

test('A11Y-02 : sous 360 px, les onglets se resserrent au lieu de déborder', () => {
  const css = read('public/css/app.css');
  assert.match(css, /@media \(max-width: 359px\) \{\n  \.tabs:not\(\.tabs--sub\) \.tab \{ padding: 0 2px; font-size: var\(--text-sm\); \}\n\}/);
});

test('PERF-05 : rappels et historique lus par leurs index (migration 66) ; synchronisation préparée une seule fois', () => {
  const db = openDatabase(':memory:');
  const plan = (sql, params) => db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(params).map((row) => row.detail).join(' | ');
  // Les requêtes telles qu'elles sont écrites dans le serveur
  const reminderTasks = read('server/notify.js').match(/reminderTasks: db\.prepare\(`([^`]+)`\)/)[1];
  assert.match(plan(reminderTasks, { from: '2026-12-01', to: '2026-12-09' }), /SEARCH items USING INDEX items_reminders_due/);
  const lists = (read('server/lists.js') + read('server/list-fields.js') + read('server/list-handlers.js'));
  const syncHistory = lists.match(/syncHistory: db\.prepare\('([^']+)'\)/)[1];
  assert.match(plan(syncHistory, ['2026-12-01', '2026-12-01']), /item_history_hidden/);
  // changesSince ne prépare plus de requête à chaque appel (ni une par liste)
  const start = lists.indexOf('function changesSince(');
  const body = lists.slice(start, lists.indexOf('\n  }\n', start));
  assert.doesNotMatch(body, /db\.prepare/);
  db.close();
});

test('PERF-02 et PERF-04 : fichiers revalidés (no-cache) ; un seul script de démarrage dans la page', () => {
  const app = read('server/app.js');
  // no-cache pour tout, sauf le lecteur de codes-barres (public/vendor/,
  // adresse versionnée, voir test/scan-rapide.test.js)
  assert.match(app, /express\.static\(PUBLIC_DIR, \{\s*cacheControl: false,\s*setHeaders: \(res, filePath\) => res\.set\('Cache-Control', filePath\.startsWith\(VENDOR_DIR\)\s*\? 'public, max-age=31536000, immutable'\s*: 'no-cache'\),\s*\}\)/);
  const index = read('public/index.html');
  assert.equal(index.match(/<script /g).length, 2);
  assert.match(index, /<script src="\/js\/boot\.js"><\/script>/);
});

test('PERF-03 : l\'Aide et l\'Administration chargées à leur première ouverture ; le guide anglais seulement s\'il est lu', async () => {
  const app = read('public/js/app.js');
  // Plus aucun import au démarrage
  assert.doesNotMatch(app, /^import .*screens\/(help|admin)\.js/m);
  assert.match(app, /const loadHelpScreen = async \(\) => \{\n  const screen = await import\('\.\/screens\/help\.js'\);\n  await screen\.helpReady\(\);/);
  assert.match(app, /const loadAdminScreen = \(\) => import\('\.\/screens\/admin\.js'\);/);
  // Posé seulement si la personne est encore sur cet écran
  assert.match(app, /\(module\) => \{ if \(app\.route === route\) mount\(screen\(module\), options\); \}/);
  // Aucun autre module de l'application n'importe l'Aide, l'Administration ni le guide
  for (const file of jsFiles('public/js')) {
    if (['public/js/screens/help.js', 'public/js/screens/admin.js'].includes(file) || /help-(fr|en)\/|help-content/.test(file)) continue;
    assert.doesNotMatch(read(file), /^import .*(screens\/help\.js|screens\/admin\.js|\.\/help\.js|\.\/admin\.js|help-content)/m, file);
  }
  // help-content.js n'importe plus l'anglais : chargé par loadHelp('en')
  const help = read('public/js/help-content.js');
  assert.doesNotMatch(help, /^import .*help-content-en\.js/m);
  assert.match(help, /const english = await import\('\.\/help-content-en\.js'\);/);
  assert.match(read('public/js/screens/help.js'), /export const helpReady = \(\) => loadHelp\(getLocale\(\)\);/);
  // Hors navigateur (scripts, tests) : l'anglais est là tout de suite
  const { helpFor } = await import('../public/js/help-content.js');
  assert.equal(helpFor('en').DOC.title, 'Listo: the guide');
});

test('OPS-05 : sans LISTO_PUBLIC_URL, l\'adresse par défaut prend le port réglé', async () => {
  const { loadConfig } = await import('../server/config.js');
  assert.equal(loadConfig({}).publicUrl, 'http://localhost:3000');
  assert.equal(loadConfig({ PORT: '3911' }).publicUrl, 'http://localhost:3911');
  assert.equal(loadConfig({ PORT: '3911', LISTO_PUBLIC_URL: 'https://listo.exemple.fr' }).publicUrl, 'https://listo.exemple.fr');
});

test('OPS-02 : un fichier qui disparaît pendant le ménage des photos ne fait plus tomber le serveur', async () => {
  const os = await import('node:os');
  const { createPhotoStore } = await import('../server/photos.js');
  const { randomUUID } = await import('node:crypto');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'listo-photos-'));
  try {
    const store = createPhotoStore(dir);
    const temps = [];
    for (let i = 0; i < 20; i += 1) {
      fs.writeFileSync(path.join(dir, `${randomUUID()}.jpg`), 'x');
      const temp = path.join(dir, `.envoi-${i}.tmp`);
      fs.writeFileSync(temp, 'x');
      temps.push(temp);
    }
    // Les fichiers temporaires disparaissent au milieu du ménage (envois
    // qui se terminent à ce moment-là)
    let first = true;
    const isKnown = () => {
      if (first) for (const temp of temps) fs.rmSync(temp, { force: true });
      first = false;
      return true;
    };
    assert.doesNotThrow(() => store.sweep(isKnown, Date.now() + 2 * 60 * 60 * 1000));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('OPS-02 et OPS-04 : tâches régulières protégées, erreurs écrites sans contenu, Listo continue', async () => {
  const { runSafely, reportTaskError } = await import('../server/safe-task.js');
  const lines = [];
  const log = (...line) => lines.push(line.join(' '));
  // Une étape qui échoue : écrite, jamais propagée ; la suivante tourne
  assert.equal(runSafely({ lang: 'fr' }, 'cleanup', () => { throw new Error('disque plein'); }, log), undefined);
  assert.equal(runSafely({ lang: 'fr' }, 'cleanup', () => 42, log), 42);
  await runSafely({ lang: 'en' }, 'reminders', () => Promise.reject(new Error('boom')), log);
  reportTaskError({ lang: 'en' }, 'digest', log)(new Error('db locked'));
  assert.deepEqual(lines, [
    'Erreur inattendue (tâche « cleanup », Listo continue) : disque plein',
    'Unexpected error (task "reminders", Listo keeps running): boom',
    'Unexpected error (task "digest", Listo keeps running): db locked',
  ]);
  // Branché sur le ménage de chaque heure, les notifications et les rappels
  const app = read('server/app.js');
  assert.match(app, /const step = \(fn\) => runSafely\(config, 'cleanup', fn\);/);
  const cleanup = app.slice(app.indexOf('  const cleanup = () => {'), app.indexOf('  cleanup();\n'));
  for (const line of cleanup.split('\n').slice(1, -2)) assert.match(line, /^    step\(\(\) => /, line);
  const notify = read('server/notify.js');
  assert.doesNotMatch(notify, /\.catch\(\(\) => \{\}\)/);
  assert.match(notify, /runReminders\(\)\.catch\(failed\('reminders'\)\);/);
  assert.match(read('server/photos.js'), /if \(err\.code === 'ENOENT'\) return now;/);
});

test('CI-02 : image publiée sans garder le jeton GitHub, avec attestation d\'origine et liste des composants', () => {
  const workflow = read('.github/workflows/docker.yml');
  assert.match(workflow, /uses: actions\/checkout@[0-9a-f]{40} # v[\d.]+\n        with:\n          persist-credentials: false\n/);
  assert.match(workflow, /\n          provenance: true\n          sbom: true\n?$/);
  // Toujours épinglées par empreinte, jamais par étiquette
  for (const line of workflow.split('\n').filter((l) => /^\s*uses: /.test(l))) assert.match(line, /@[0-9a-f]{40} # v/, line);
});

test('OPS-03 et OPS-04 : la restauration remet tout le dossier secrets/ ; une copie hors de la machine est conseillée', () => {
  const ops = read('docs/exploitation.md');
  const restore = ops.slice(ops.indexOf('## 1. Restaurer une sauvegarde'), ops.indexOf('## 2. Mettre à jour Listo'));
  for (const file of ['secrets/secret.key', 'secrets/vapid.json', 'secrets/oidc-client-secret']) assert.ok(restore.includes(`\`${file}\``), file);
  assert.match(restore, /\*\*Une copie hors de la machine\*\*/);
  // Même chose dans l'aide, en français et en anglais
  assert.match(read('public/js/help-fr/installation.js'), /`secrets\/oidc-client-secret`[\s\S]*gardez-en régulièrement une copie hors de cette machine/);
  assert.match(read('public/js/help-en/installation.js'), /`secrets\/oidc-client-secret`[\s\S]*regularly keep a copy off this machine/);
});
