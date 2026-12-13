// Contrôle de santé (recommandation du propriétaire du 11 décembre 2026) :
// le HEALTHCHECK est dans le Dockerfile, pour qu'un compose qui l'oublie ne
// laisse pas Listo sans surveillance. Les fichiers compose ne le
// redéfinissent pas : ils montrent seulement, en commentaire, comment changer
// une valeur (mêmes valeurs que l'image) ou le couper
// (healthcheck: { disable: true }). Aucun curl ni wget : l'image n'en a pas,
// node fait la requête. Le guide (fr et en) l'explique.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

// Commande lancée par Docker, et durées de l'image
const COMMAND = "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/healthz').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))";
const TIMINGS = { interval: '30s', timeout: '5s', start_period: '15s', retries: '3' };

// Lignes de l'exemple en commentaire « # healthcheck: » d'un fichier compose
function exampleOf(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => /^ {4}# healthcheck:\s*$/.test(line));
  assert.ok(start >= 0, 'exemple « # healthcheck: » absent');
  const block = [];
  for (const line of lines.slice(start + 1)) {
    const match = line.match(/^ {4}# {3}(\S.*)$/);
    if (!match) break;
    block.push(match[1].replace(/\s+#.*$/, '').trim());
  }
  return block;
}

test('Dockerfile : HEALTHCHECK sur /healthz, avec node', () => {
  const dockerfile = read('Dockerfile');
  assert.ok(dockerfile.includes('HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3'));
  assert.ok(dockerfile.includes(`CMD ["node", "-e", "${COMMAND}"]`));
});

for (const file of ['docker-compose.yml', 'docker-compose.dev.yml']) {
  test(`${file} : pas de healthcheck redéfini, exemple aux valeurs de l'image`, () => {
    const text = read(file);
    assert.ok(!/^ {4}healthcheck:/m.test(text), 'healthcheck redéfini dans le compose');
    const block = exampleOf(text);
    for (const [key, value] of Object.entries(TIMINGS)) assert.ok(block.includes(`${key}: ${value}`), `${key}: ${value} dans ${file}`);
    const testLine = block.find((line) => line.startsWith('test:'));
    if (testLine) assert.equal(testLine, `test: ["CMD", "node", "-e", "${COMMAND}"]`);
    assert.ok(!/curl|wget/.test(block.join('\n')), 'ni curl ni wget dans l\'image');
  });
}

test('docker-compose.yml : comment couper le contrôle', () => {
  assert.ok(read('docker-compose.yml').includes('healthcheck: { disable: true }'));
});

test('guide fr et en : le contrôle de santé est expliqué', () => {
  for (const file of ['public/js/help-fr/installation.js', 'public/js/help-en/installation.js']) {
    const text = read(file);
    assert.ok(text.includes('`healthcheck:`') && text.includes('disable: true'), file);
  }
});
