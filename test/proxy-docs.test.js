// Documentation du proxy inverse : Listo demande un proxy HTTPS, peu importe
// lequel ; Nginx Proxy Manager n'est qu'un exemple. Les besoins écrits dans
// le guide sont ceux du code (taille des photos, signal du temps réel, un
// seul proxy de confiance, HTTPS obligatoire en production).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GUIDE, outline } from '../public/js/help-content.js';
import { MAX_PHOTO_BYTES } from '../server/photos.js';
import { KEEPALIVE_MS } from '../server/events.js';
import { PHOTO_BODY_LIMIT } from '../server/mcp.js';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const sectionText = (id) => {
  const section = GUIDE.flatMap((c) => c.sections ?? []).find((s) => s.id === id);
  return JSON.stringify(section.blocks);
};

test('guide : « Ce que doit faire le proxy », puis Nginx Proxy Manager présenté comme un exemple', () => {
  const titles = new Map(outline().map((e) => [e.id, e.title]));
  assert.equal(titles.get('proxy'), 'Ce que doit faire le proxy');
  assert.equal(titles.get('npm'), 'Exemple avec Nginx Proxy Manager');
  const ids = outline().map((e) => e.id);
  assert.ok(ids.indexOf('proxy') < ids.indexOf('npm'), 'les besoins avant l\'exemple');
  assert.match(sectionText('prerequis'), /peu importe lequel/);
  assert.match(sectionText('prerequis'), /Nginx Proxy Manager, Caddy, Traefik, nginx, Apache/);
  // Nginx Proxy Manager n'est cité que dans l'exemple (et le renvoi vers lui), la liste des produits
  // possibles et les réponses de dépannage « avec nginx ou Nginx Proxy Manager »
  for (const chapter of GUIDE) {
    for (const section of chapter.sections ?? []) {
      if (!JSON.stringify(section.blocks).includes('Nginx Proxy Manager')) continue;
      assert.ok(['prerequis', 'proxy', 'npm', 'faq-photo', 'faq-retard'].includes(section.id), `« Nginx Proxy Manager » cité dans ${section.id}`);
    }
  }
  assert.match(sectionText('faq-photo'), /Avec nginx ou Nginx Proxy Manager/);
  assert.match(sectionText('faq-retard'), /Avec nginx ou Nginx Proxy Manager/);
});

test('guide : les besoins du proxy correspondent au code', () => {
  const proxy = sectionText('proxy');
  // Photos : 2 Mo au plus depuis le téléphone (server/photos.js) ; jusqu'à 7 Mo pour une photo
  // de carte ajoutée par un assistant IA (server/mcp.js) : le proxy doit accepter 8 Mo
  assert.equal(MAX_PHOTO_BYTES, 2 * 1024 * 1024);
  assert.equal(PHOTO_BODY_LIMIT, 7 * 1024 * 1024);
  assert.match(proxy, /au moins 8 Mo/);
  assert.match(proxy, /au plus 2 Mo/);
  // Temps réel : un signal toutes les 25 secondes (server/events.js), en-tête X-Accel-Buffering
  assert.equal(KEEPALIVE_MS, 25 * 1000);
  assert.match(proxy, /dépasser 25 secondes/);
  assert.match(read('server/events.js'), /'X-Accel-Buffering': 'no'/);
  assert.match(proxy, /X-Accel-Buffering: no/);
  assert.match(proxy, /pas un WebSocket/);
  // Un seul proxy de confiance (X-Forwarded-For)
  assert.match(read('server/app.js'), /app\.set\('trust proxy', 1\);/);
  assert.match(proxy, /un seul proxy/);
  assert.match(proxy, /X-Forwarded-For/);
  // HTTPS : obligatoire en production (server/config.js), cookies « Secure »
  // Message de configProblem (server/config.js), rangé dans le dictionnaire des messages de la console
  assert.match(read('server/config.js'), /translate\(lang, 'demarrage\.config\.https'/);
  assert.match(read('public/js/i18n/fr/demarrage.js'), /En production, LISTO_PUBLIC_URL doit commencer par https:\/\//);
  assert.match(proxy, /refuse de démarrer si `LISTO_PUBLIC_URL` ne commence pas par `https:\/\/`/);
  // Origine : le navigateur doit être sur LISTO_PUBLIC_URL (server/auth.js)
  assert.match(read('server/auth.js'), /const origin = req\.get\('origin'\);/);
  assert.match(read('server/auth.js'), /if \(origin !== allowed && !ownForm\)/);
  assert.match(proxy, /en-tête `Origin`/);
});

test('documents publics : un proxy HTTPS quel qu\'il soit, Nginx Proxy Manager en exemple', () => {
  // README en anglais (README.md) et en français (README.fr.md)
  const readme = read('README.md');
  assert.match(readme, /an HTTPS reverse proxy, any one will do \(Nginx Proxy Manager, Caddy, Traefik, nginx, Apache…\)/);
  const readmeFr = read('README.fr.md');
  assert.match(readmeFr, /un proxy inverse HTTPS, peu importe lequel \(Nginx Proxy Manager, Caddy, Traefik, nginx, Apache…\)/);
  for (const text of [readme, readmeFr]) assert.doesNotMatch(text, /proxy HTTPS \(Nginx Proxy Manager\)|HTTPS proxy \(Nginx Proxy Manager\)/);
  // docker-compose.yml : commentaires en anglais (20 novembre 2026)
  const compose = read('docker-compose.yml');
  assert.match(compose.split('\n')[0], /behind an HTTPS reverse proxy \(Nginx Proxy Manager, Caddy,/);
  assert.doesNotMatch(compose, /behind Nginx Proxy Manager/);
  assert.match(read('SECURITY.md'), /\(Nginx Proxy Manager, Caddy, Traefik, nginx ou autre\)/);
  assert.match(read('docs/exploitation.md'), /\[Ce que doit faire le proxy\]\(guide\.md#proxy\)/);
  // docs/guide.md est fabriqué depuis la même source
  const guide = read('docs/guide.md');
  assert.match(guide, /Ce que doit faire le proxy/);
  assert.match(guide, /Exemple avec Nginx Proxy Manager/);
  assert.doesNotMatch(guide, /Régler Nginx Proxy Manager/);
});
