// Prix d'une envie lu sur la page de son lien (LISTO_PRICE_WATCH=on, désactivé
// par défaut) : lecture du prix dans la page, garde-fous contre le SSRF
// (adresses privées, ports, redirections), route POST /api/lists/:id/price,
// case « Mettre à jour automatiquement », vérification quotidienne.
// Aucun vrai réseau : la lecture d'une page est simulée.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { once } from 'node:events';
import { startTestApp, setupAdmin, addUser, login } from './helpers.js';
import {
  isPublicAddress, allowedUrl, guardedLookup, parseAmount, extractPrice, fetchPage, createPriceWatch,
  ACCOUNT_PER_MINUTE, CACHE_MS, REFRESH_EVERY_MS, shopifyUrl, shopifyPrice, userAgent,
} from '../server/price-watch.js';
import { loadConfig, validUserAgent } from '../server/config.js';
import fr from '../public/js/i18n/fr.js';
import en from '../public/js/i18n/en.js';

const uuid = () => crypto.randomUUID();
const DAY = 24 * 60 * 60 * 1000;

// --- Adresses autorisées ---

test('adresses : seules les adresses IP publiques sont jointes', () => {
  for (const bad of ['127.0.0.1', '10.0.0.5', '172.16.0.1', '172.31.255.255', '192.168.1.10', '169.254.169.254', '100.64.0.1', '0.0.0.0',
    '224.0.0.1', '255.255.255.255', '198.18.0.1', '192.0.2.1', '::1', '::', 'fe80::1', 'fd12:3456::1', 'fc00::1', 'ff02::1',
    '::ffff:10.0.0.1', '::ffff:127.0.0.1', '::ffff:a00:1', '64:ff9b::7f00:1', '2001:db8::1', 'pas une adresse', '', null, undefined, 42]) {
    assert.equal(isPublicAddress(bad), false, String(bad));
  }
  for (const good of ['8.8.8.8', '1.1.1.1', '172.32.0.1', '172.15.0.1', '193.0.0.1', '2606:4700:4700::1111']) {
    assert.equal(isPublicAddress(good), true, good);
  }
});

test('adresse du lien : http(s), ports 80 et 443, pas de nom local, pas d\'IP privée', () => {
  for (const good of ['https://exemple.fr/produit?id=1', 'http://exemple.fr/p', 'https://exemple.fr:443/p', 'http://exemple.fr:80/p', 'https://8.8.8.8/p']) {
    assert.ok(allowedUrl(good), good);
  }
  for (const bad of ['http://localhost/', 'http://localhost:3000/', 'http://nas/', 'http://127.0.0.1/', 'http://10.0.0.1/', 'http://[::1]/',
    'http://192.168.1.1/admin', 'http://169.254.169.254/latest/meta-data/', 'https://exemple.fr:8443/', 'http://exemple.fr:22/',
    'http://routeur.local/', 'http://serveur.lan/', 'http://x.internal/', 'ftp://exemple.fr/', 'file:///etc/passwd', 'javascript:alert(1)',
    'https://user:pass@exemple.fr/', '', null, 42]) {
    assert.equal(allowedUrl(bad), null, String(bad));
  }
});

test('recherche DNS : refus d\'un nom qui mène à une adresse privée', async () => {
  // « localhost » mène à 127.0.0.1 : refusé au moment de la connexion
  const error = await new Promise((resolve) => guardedLookup('localhost', {}, (err) => resolve(err)));
  assert.equal(error?.code, 'ELISTOPRIVATE');
  const allOpts = await new Promise((resolve) => guardedLookup('localhost', { all: true }, (err) => resolve(err)));
  assert.equal(allOpts?.code, 'ELISTOPRIVATE');
});

test('lecture réelle : un serveur local (127.0.0.1) n\'est jamais appelé', async (t) => {
  let hits = 0;
  const server = http.createServer((req, res) => { hits += 1; res.end('<html></html>'); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const { port } = server.address();
  assert.deepEqual(await fetchPage(`http://127.0.0.1:${port}/`), { notFound: true });
  assert.equal(hits, 0);
});

// --- Lecture de la page (fetchPage, avec des réponses simulées) ---

test('redirections : suivies à la main, chacune revérifiée, trois au plus', async () => {
  const seen = [];
  const pages = {
    'https://exemple.fr/a': { status: 301, location: 'https://exemple.fr/b' },
    'https://exemple.fr/b': { status: 302, location: '/c' },
    'https://exemple.fr/c': { status: 200, html: '<p>ok</p>' },
    'https://exemple.fr/vers-prive': { status: 302, location: 'http://169.254.169.254/latest/meta-data/' },
    'https://exemple.fr/vers-local': { status: 302, location: 'http://localhost/admin' },
    'https://exemple.fr/vers-port': { status: 302, location: 'https://exemple.fr:8443/x' },
    'https://exemple.fr/boucle': { status: 302, location: '/boucle' },
    'https://exemple.fr/absent': { status: 404 },
    'https://exemple.fr/panne': { status: 500 },
    'https://exemple.fr/interdit': { status: 403, server: 'cloudflare' },
    'https://exemple.fr/robot': { status: 429 },
  };
  const once = async (url) => {
    seen.push(url.href);
    return pages[url.href] ?? { status: 404 };
  };
  assert.deepEqual(await fetchPage('https://exemple.fr/a', { once }), { html: '<p>ok</p>' });
  for (const path of ['vers-prive', 'vers-local', 'vers-port', 'boucle', 'absent']) {
    assert.deepEqual(await fetchPage(`https://exemple.fr/${path}`, { once }), { notFound: true }, path);
  }
  // Jamais demandée : l'adresse privée de la redirection
  assert.equal(seen.some((url) => url.includes('169.254') || url.includes('localhost') || url.includes('8443')), false);
  await assert.rejects(fetchPage('https://exemple.fr/panne', { once }), (err) => /HTTP 500/.test(err.message) && !err.blocked);
  for (const path of ['interdit', 'robot']) await assert.rejects(fetchPage(`https://exemple.fr/${path}`, { once }), (err) => err.blocked === true, path);
  await assert.rejects(fetchPage('https://exemple.fr/interdit', { once }), { message: 'HTTP 403 (cloudflare)' }, 'le serveur qui refuse est nommé, jamais l\'adresse');
  // Une adresse refusée d'emblée n'est jamais demandée
  seen.length = 0;
  assert.deepEqual(await fetchPage('http://10.0.0.1/x', { once }), { notFound: true });
  assert.deepEqual(seen, []);
});

// --- Prix dans la page ---

test('montants : formes françaises, anglaises, nombres ; le reste est refusé', () => {
  const cases = [
    ['24.90', 2490], ['24,90', 2490], ['1 299,00 €', 129900], ['1 299,00', 129900], ['1,299.00', 129900], ['1.299,00', 129900],
    ['12,5', 1250], ['€ 8', 800], ['1299', 129900], ['1.299', 129900], [24.9, 2490], [12, 1200], ['0,99', 99],
  ];
  for (const [value, cents] of cases) assert.equal(parseAmount(value), cents, String(value));
  for (const bad of ['', 'gratuit', '0', '0,00', '-5', 'abc', '100000,01', '99999999', null, undefined, {}, [], NaN, Infinity]) {
    assert.equal(parseAmount(bad), null, String(bad));
  }
});

const ld = (data) => `<html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head></html>`;

test('page : données structurées JSON-LD (produit, offre, graphe, plusieurs offres)', () => {
  assert.deepEqual(extractPrice(ld({ '@type': 'Product', name: 'Casque', offers: { '@type': 'Offer', price: '59.99', priceCurrency: 'EUR' } })), { cents: 5999, currency: 'EUR' });
  assert.deepEqual(extractPrice(ld({ '@type': 'Product', offers: [{ '@type': 'Offer', price: 12.5, priceCurrency: 'usd' }, { '@type': 'Offer', price: 20 }] })), { cents: 1250, currency: 'USD' });
  assert.deepEqual(extractPrice(ld({ '@context': 'https://schema.org', '@graph': [{ '@type': 'WebPage' }, { '@type': 'Product', offers: { '@type': 'AggregateOffer', lowPrice: '9,90', priceCurrency: 'EUR' } }] })), { cents: 990, currency: 'EUR' });
  assert.deepEqual(extractPrice(ld([{ '@type': 'BreadcrumbList' }, { '@type': 'Product', offers: { '@type': 'Offer', priceSpecification: { price: '30', priceCurrency: 'CHF' } } }])), { cents: 3000, currency: 'CHF' });
  assert.deepEqual(extractPrice(ld({ '@type': 'Product', offers: { '@type': 'Offer', price: '15' } })), { cents: 1500, currency: null });
  // JSON abîmé : ignoré, la suite de la page est lue
  assert.deepEqual(extractPrice('<script type="application/ld+json">{ pas du json</script><meta property="og:price:amount" content="7.50">'), { cents: 750, currency: null });
});

test('page : balises meta, puis microdonnées ; rien de trouvé = null', () => {
  assert.deepEqual(extractPrice('<meta property="product:price:amount" content="1 299,00"><meta property="product:price:currency" content="eur">'), { cents: 129900, currency: 'EUR' });
  assert.deepEqual(extractPrice("<meta property='og:price:amount' content='5,5'>"), { cents: 550, currency: null });
  assert.deepEqual(extractPrice('<div itemprop="offers"><meta itemprop="priceCurrency" content="EUR"><span itemprop="price" content="42.00">42 €</span></div>'), { cents: 4200, currency: 'EUR' });
  // JSON-LD d'abord, même si une balise meta dit autre chose
  assert.equal(extractPrice(ld({ '@type': 'Offer', price: '10' }) + '<meta property="og:price:amount" content="99">').cents, 1000);
  for (const none of ['', '<html><body>Pas de prix ici</body></html>', ld({ '@type': 'Product', name: 'x' }), ld({ '@type': 'Offer', price: 'gratuit' }), null, undefined, 42]) {
    assert.equal(extractPrice(none), null, String(none));
  }
});

test('page : aucun texte de la page ne sort, seulement des nombres', () => {
  const hostile = ld({ '@type': 'Offer', price: '10', priceCurrency: '<b>x</b>', name: '<img onerror=x>' });
  const found = extractPrice(hostile);
  assert.deepEqual(found, { cents: 1000, currency: null }, 'monnaie illisible : inconnue, jamais renvoyée telle quelle');
  assert.equal(Number.isInteger(found.cents), true);
});

// --- Service ---

function service({ priceWatch = true, currency = 'EUR', request, now = () => 0 } = {}) {
  const asked = [];
  const watch = createPriceWatch({
    config: { ...loadConfig({}), priceWatch, currency },
    now,
    request: async (link, options) => {
      asked.push(link);
      return request(link, options);
    },
    log: () => {},
  });
  return { watch, asked };
}
const PAGE = ld({ '@type': 'Offer', price: '24.90', priceCurrency: 'EUR' });

test('service : désactivé par défaut, aucune demande', async () => {
  assert.equal(loadConfig({}).priceWatch, false);
  assert.equal(loadConfig({ LISTO_PRICE_WATCH: 'on' }).priceWatch, true);
  assert.equal(loadConfig({ LISTO_PRICE_WATCH: 'oui' }).priceWatch, false);
  const { watch, asked } = service({ priceWatch: false, request: async () => ({ html: PAGE }) });
  assert.deepEqual(await watch.detect('https://exemple.fr/p'), { status: 'disabled' });
  assert.deepEqual(asked, []);
});

test('service : prix trouvé, introuvable, autre monnaie, panne ; cache d\'une heure ; une panne n\'est pas gardée', async () => {
  let clock = 0;
  let mode = 'ok';
  const { watch, asked } = service({
    now: () => clock,
    request: async (link) => {
      if (link.endsWith('/panne')) throw new Error('délai dépassé');
      if (link.endsWith('/interdit')) throw Object.assign(new Error('HTTP 403'), { blocked: true });
      if (link.endsWith('/vide')) return { html: '<p>rien</p>' };
      if (link.endsWith('/absent')) return { notFound: true };
      if (link.endsWith('/usd')) return { html: ld({ '@type': 'Offer', price: '30', priceCurrency: 'USD' }) };
      return { html: mode === 'ok' ? PAGE : ld({ '@type': 'Offer', price: '19.90', priceCurrency: 'EUR' }) };
    },
  });
  assert.deepEqual(await watch.detect('https://exemple.fr/p'), { status: 'found', priceCents: 2490 });
  assert.deepEqual(await watch.detect('https://exemple.fr/vide'), { status: 'notfound' });
  assert.deepEqual(await watch.detect('https://exemple.fr/absent'), { status: 'notfound' });
  assert.deepEqual(await watch.detect('https://exemple.fr/usd'), { status: 'currency', currency: 'USD' });
  assert.deepEqual(await watch.detect('https://exemple.fr/panne'), { status: 'unavailable' });
  assert.deepEqual(await watch.detect('https://exemple.fr/interdit'), { status: 'blocked' });
  assert.deepEqual(await watch.detect('http://10.0.0.1/p'), { status: 'notfound' }, 'adresse privée : jamais demandée');
  assert.equal(asked.includes('http://10.0.0.1/p'), false);
  // Cache : la même page n'est pas redemandée avant une heure
  mode = 'baisse';
  await watch.detect('https://exemple.fr/p');
  assert.equal(asked.filter((l) => l === 'https://exemple.fr/p').length, 1);
  clock += CACHE_MS + 1;
  assert.deepEqual(await watch.detect('https://exemple.fr/p'), { status: 'found', priceCents: 1990 });
  // Une panne n'est pas gardée : redemandée aussitôt
  await watch.detect('https://exemple.fr/panne');
  assert.equal(asked.filter((l) => l.endsWith('/panne')).length, 2);
  watch.prune();
});

test('service : deux demandes simultanées, une seule demande sortante ; monnaie de l\'installation', async () => {
  const { watch, asked } = service({ currency: 'USD', request: async () => ({ html: PAGE }) });
  const both = await Promise.all([watch.detect('https://exemple.fr/x'), watch.detect('https://exemple.fr/x')]);
  assert.equal(asked.length, 1);
  assert.deepEqual(both[0], { status: 'currency', currency: 'EUR' });
  const same = service({ currency: 'EUR', request: async () => ({ html: PAGE }) });
  assert.equal((await same.watch.detect('https://exemple.fr/x')).status, 'found');
});

test('service : limite par compte et limite totale', async () => {
  let clock = 1_000_000;
  const { watch } = service({ now: () => clock, request: async () => ({ html: PAGE }) });
  for (let i = 0; i < ACCOUNT_PER_MINUTE; i += 1) assert.equal(watch.allow(1), true);
  assert.equal(watch.allow(1), false);
  assert.equal(watch.allow(2), true, 'un autre compte n\'est pas touché');
  clock += 61_000;
  assert.equal(watch.allow(1), true);
  // Limite totale : au-delà, « indisponible » sans demande
  const total = service({ now: () => clock, request: async () => ({ html: PAGE }) });
  const answers = [];
  for (let i = 0; i < 35; i += 1) answers.push((await total.watch.detect(`https://exemple.fr/p${i}`)).status);
  assert.equal(answers.filter((s) => s === 'found').length, 30);
  assert.equal(answers.filter((s) => s === 'unavailable').length, 5);
});

// --- Route et opérations ---

async function wishSetup(t, { priceWatch = true, request = async () => ({ html: PAGE }), config = {} } = {}) {
  const asked = [];
  const app = await startTestApp(t, {
    config: { priceWatch, ...config },
    priceRequest: async (link) => {
      asked.push(link);
      return request(link);
    },
  });
  const gabriel = await setupAdmin(app);
  const ids = { wishes: uuid(), tasks: uuid(), item: uuid() };
  const res = await gabriel.post('/api/ops', { ops: [
    { id: uuid(), type: 'list.create', listId: ids.wishes, name: 'Mes envies', listType: 'wishes' },
    { id: uuid(), type: 'list.create', listId: ids.tasks, name: 'Maison', listType: 'tasks' },
    { id: uuid(), type: 'item.create', listId: ids.wishes, itemId: ids.item, name: 'Casque', link: 'https://exemple.fr/casque', priceCents: 5000 },
  ] });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return { app, gabriel, ids, asked };
}
// Une opération : le statut de CETTE opération (le lot répond 200 avec un résultat par opération)
const op = async (client, body) => (await client.post('/api/ops', { ops: [{ id: uuid(), ...body }] })).body.results[0];
const row = (app, id) => app.db.prepare('SELECT price_cents, price_auto, price_checked_at, link FROM items WHERE id = ?').get(id);

test('route : prix trouvé, rien d\'enregistré, réponse champ par champ', async (t) => {
  const { app, gabriel, ids, asked } = await wishSetup(t);
  const res = await gabriel.post(`/api/lists/${ids.wishes}/price`, { link: 'https://exemple.fr/casque' });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: 'found', priceCents: 2490 });
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(asked, ['https://exemple.fr/casque']);
  assert.equal(row(app, ids.item).price_cents, 5000, 'la route propose, elle n\'enregistre pas');
  // Lien invalide ou privé : refusé ou « introuvable », jamais demandé
  assert.equal((await gabriel.post(`/api/lists/${ids.wishes}/price`, { link: 'javascript:alert(1)' })).status, 400);
  assert.equal((await gabriel.post(`/api/lists/${ids.wishes}/price`, {})).status, 400);
  assert.deepEqual((await gabriel.post(`/api/lists/${ids.wishes}/price`, { link: 'http://192.168.1.1/' })).body, { status: 'notfound' });
  assert.deepEqual((await gabriel.post(`/api/lists/${ids.wishes}/price`, { link: 'http://localhost/' })).body, { status: 'notfound' });
  assert.deepEqual(asked, ['https://exemple.fr/casque']);
});

test('route : seulement une liste d\'envies, droits de modification, jamais sans compte', async (t) => {
  const { app, gabriel, ids } = await wishSetup(t);
  const body = { link: 'https://exemple.fr/casque' };
  assert.equal((await gabriel.post(`/api/lists/${ids.tasks}/price`, body)).status, 404, 'liste de tâches');
  assert.equal((await gabriel.post(`/api/lists/${uuid()}/price`, body)).status, 404, 'liste inconnue');
  await addUser(app.db, { username: 'zoe', password: 'MotDePasse-zoe' });
  const zoe = app.client();
  await login(zoe, 'zoe', 'MotDePasse-zoe');
  assert.equal((await zoe.post(`/api/lists/${ids.wishes}/price`, body)).status, 404, 'pas membre');
  const anonymous = app.client();
  assert.equal((await anonymous.post(`/api/lists/${ids.wishes}/price`, body)).status, 401, 'sans compte');
  // Membre en « Lecture seule » : refusé
  const zoeId = app.db.prepare("SELECT id FROM users WHERE username = 'zoe'").pluck().get();
  app.db.prepare("INSERT INTO list_members (list_id, user_id, access) VALUES (?, ?, 'lecture')").run(ids.wishes, zoeId);
  assert.notEqual((await zoe.post(`/api/lists/${ids.wishes}/price`, body)).status, 200, 'lecture seule');
});

test('route : fonction désactivée (défaut) = « disabled », aucune demande ; panne = « unavailable »', async (t) => {
  const off = await wishSetup(t, { priceWatch: false });
  assert.deepEqual((await off.gabriel.post(`/api/lists/${off.ids.wishes}/price`, { link: 'https://exemple.fr/casque' })).body, { status: 'disabled' });
  assert.deepEqual(off.asked, []);
  const down = await wishSetup(t, { request: async () => { throw new Error('délai dépassé'); } });
  assert.deepEqual((await down.gabriel.post(`/api/lists/${down.ids.wishes}/price`, { link: 'https://exemple.fr/casque' })).body, { status: 'unavailable' });
  // Ni le lien ni le prix dans les journaux
  assert.equal(down.app.logs.some((line) => line.includes('exemple.fr')), false);
});

test('route : 20 recherches par minute et par compte, puis 429', async (t) => {
  const { gabriel, ids } = await wishSetup(t);
  for (let i = 0; i < ACCOUNT_PER_MINUTE; i += 1) {
    assert.equal((await gabriel.post(`/api/lists/${ids.wishes}/price`, { link: `https://exemple.fr/p${i}` })).status, 200);
  }
  assert.equal((await gabriel.post(`/api/lists/${ids.wishes}/price`, { link: 'https://exemple.fr/trop' })).status, 429);
});

test('opérations : priceAuto seulement avec un lien, listes d\'envies seulement ; effacer le lien l\'arrête', async (t) => {
  const { app, gabriel, ids } = await wishSetup(t);
  // Activer : ok, contrôle à faire (price_checked_at vide)
  assert.equal((await op(gabriel, { type: 'item.update', itemId: ids.item, priceAuto: true })).status, 200);
  assert.deepEqual(row(app, ids.item), { price_cents: 5000, price_auto: 1, price_checked_at: null, link: 'https://exemple.fr/casque' });
  // Valeur invalide
  for (const bad of ['oui', 1, {}]) assert.equal((await op(gabriel, { type: 'item.update', itemId: ids.item, priceAuto: bad })).status, 400, JSON.stringify(bad));
  // Pas de lien : refusé
  const bare = uuid();
  assert.equal((await op(gabriel, { type: 'item.create', listId: ids.wishes, itemId: bare, name: 'Livre', priceAuto: true })).status, 400);
  assert.equal((await op(gabriel, { type: 'item.create', listId: ids.wishes, itemId: bare, name: 'Livre' })).status, 200);
  assert.equal((await op(gabriel, { type: 'item.update', itemId: bare, priceAuto: true })).status, 400);
  // Liste de tâches : refusé
  const task = uuid();
  assert.equal((await op(gabriel, { type: 'item.create', listId: ids.tasks, itemId: task, name: 'Ampoule', priceAuto: true })).status, 400);
  // Création avec lien et prix automatique
  const created = uuid();
  assert.equal((await op(gabriel, { type: 'item.create', listId: ids.wishes, itemId: created, name: 'Lampe', link: 'https://exemple.fr/lampe', priceAuto: true })).status, 200);
  assert.equal(row(app, created).price_auto, 1);
  // Effacer le lien arrête la mise à jour automatique
  assert.equal((await op(gabriel, { type: 'item.update', itemId: ids.item, link: null })).status, 200);
  assert.equal(row(app, ids.item).price_auto, 0);
  // La lecture donne les deux champs
  const list = (await gabriel.get(`/api/lists/${ids.wishes}`)).body;
  const item = list.items?.find((i) => i.id === created) ?? list.groups?.flatMap((g) => g.items).find((i) => i.id === created);
  assert.equal(item.priceAuto, true);
  assert.equal(item.priceCheckedAt, null);
});

test('vérification quotidienne : prix mis à jour, contrôle noté, une panne garde l\'ancien prix', async (t) => {
  const pages = { '/casque': '24.90', '/lampe': '10', '/panne': null };
  const { app, gabriel, ids } = await wishSetup(t, {
    request: async (link) => {
      const price = pages[new URL(link).pathname];
      if (price === null) throw new Error('délai dépassé');
      return { html: ld({ '@type': 'Offer', price, priceCurrency: 'EUR' }) };
    },
  });
  const ctx = app.ctx;
  const lampe = uuid();
  const panne = uuid();
  const manuel = uuid();
  await op(gabriel, { type: 'item.create', listId: ids.wishes, itemId: lampe, name: 'Lampe', link: 'https://exemple.fr/lampe', priceCents: 1000, priceAuto: true });
  await op(gabriel, { type: 'item.create', listId: ids.wishes, itemId: panne, name: 'Panne', link: 'https://exemple.fr/panne', priceCents: 777, priceAuto: true });
  await op(gabriel, { type: 'item.create', listId: ids.wishes, itemId: manuel, name: 'Manuel', link: 'https://exemple.fr/casque', priceCents: 5000 });
  await op(gabriel, { type: 'item.update', itemId: ids.item, priceAuto: true });
  const watch = createPriceWatch({ config: { ...loadConfig({}), priceWatch: true }, now: () => app.clock.now, request: async (link) => {
    const price = pages[new URL(link).pathname];
    if (price === null) throw new Error('délai dépassé');
    return { html: ld({ '@type': 'Offer', price, priceCurrency: 'EUR' }) };
  }, log: () => {} });
  const updatedBefore = app.db.prepare('SELECT updated_at FROM items WHERE id = ?').pluck().get(lampe);
  assert.equal(await watch.refreshDue(ctx.lists), 3, 'trois envies à relire, pas la manuelle');
  assert.equal(row(app, ids.item).price_cents, 2490);
  assert.equal(row(app, lampe).price_cents, 1000, 'même prix : inchangé');
  assert.equal(app.db.prepare('SELECT updated_at FROM items WHERE id = ?').pluck().get(lampe), updatedBefore, 'prix inchangé : l\'envie n\'est pas « modifiée »');
  assert.equal(row(app, panne).price_cents, 777, 'panne : ancien prix gardé');
  assert.equal(row(app, manuel).price_cents, 5000);
  for (const id of [ids.item, lampe, panne]) assert.notEqual(row(app, id).price_checked_at, null, 'contrôle noté');
  assert.equal(row(app, manuel).price_checked_at, null);
  // Une seule fois par jour : rien à refaire tout de suite
  assert.equal(await watch.refreshDue(ctx.lists), 0);
  // Le lendemain : de nouveau (le prix de la lampe a changé)
  app.clock.now += REFRESH_EVERY_MS + 60_000;
  pages['/lampe'] = '8.50';
  assert.equal(await watch.refreshDue(ctx.lists), 3);
  assert.equal(row(app, lampe).price_cents, 850);
  // Pas de nouveauté ni de notification pour un prix qui bouge tout seul
  assert.equal(app.db.prepare("SELECT COUNT(*) FROM list_events WHERE item_id = ? AND type = 'update'").pluck().get(lampe), 0);
});

test('vérification quotidienne : ni reçue, ni supprimée, ni liste archivée ou supprimée ; désactivée = rien', async (t) => {
  const { app, gabriel, ids } = await wishSetup(t);
  const ctx = app.ctx;
  const make = async (name) => {
    const id = uuid();
    await op(gabriel, { type: 'item.create', listId: ids.wishes, itemId: id, name, link: `https://exemple.fr/${name}`, priceAuto: true });
    return id;
  };
  const received = await make('recu');
  const deleted = await make('supprime');
  const active = await make('actif');
  await op(gabriel, { type: 'item.check', itemId: received, checked: true });
  await op(gabriel, { type: 'item.delete', itemId: deleted });
  const due = () => ctx.lists.autoPriceDue(50, '9999-01-01T00:00:00.000Z').map((r) => r.id);
  assert.deepEqual(due(), [active]);
  await op(gabriel, { type: 'list.archive', listId: ids.wishes, archived: true });
  assert.deepEqual(due(), [], 'liste archivée');
  await op(gabriel, { type: 'list.archive', listId: ids.wishes, archived: false });
  assert.deepEqual(due(), [active]);
  const off = createPriceWatch({ config: { ...loadConfig({}), priceWatch: false }, request: async () => { throw new Error('jamais'); } });
  assert.equal(await off.refreshDue(ctx.lists), 0);
});

// --- Compte, textes et fichiers ---

test('compte : le téléphone sait si la détection est activée', async (t) => {
  const on = await wishSetup(t);
  assert.equal((await on.gabriel.get('/api/me')).body.user.priceWatch, true);
  const off = await wishSetup(t, { priceWatch: false });
  assert.equal((await off.gabriel.get('/api/me')).body.user.priceWatch, false);
});

test('textes : tous les textes de la fonction existent en français et en anglais', () => {
  const keys = Object.keys(fr).filter((key) => /^liste\.fiche\.prix\.(detecter|detecte|autreMonnaie|introuvable|desactive|indisponible|bloque|auto)|^references\.prix\.|^ops\.prixAuto|^demarrage\.prixImpossible/.test(key));
  assert.ok(keys.length >= 14, `${keys.length} textes`);
  for (const key of keys) {
    assert.ok(en[key], `anglais manquant : ${key}`);
    assert.equal([...fr[key].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(), [...en[key].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(), `variables : ${key}`);
  }
});

// --- Chemin HTTP réel (serveur local, la vérification des adresses est remplacée) ---

import zlib from 'node:zlib';
import { getOnce } from '../server/price-watch.js';

test('lecture réelle : page compressée (gzip, br, deflate), flux coupé trop long, redirection, types refusés', async (t) => {
  const page = `<html><head>${ld({ '@type': 'Product', offers: { '@type': 'Offer', price: '24.90', priceCurrency: 'EUR' } })}</head><body>${'x'.repeat(5000)}</body></html>`;
  const server = http.createServer((req, res) => {
    const accept = String(req.headers['accept-encoding'] ?? '');
    if (req.url === '/gzip') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Encoding': 'gzip' }); return res.end(zlib.gzipSync(page)); }
    if (req.url === '/br') { res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'br' }); return res.end(zlib.brotliCompressSync(page)); }
    if (req.url === '/deflate') { res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'deflate' }); return res.end(zlib.deflateSync(page)); }
    if (req.url === '/plain') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(page); }
    if (req.url === '/gros') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(page + 'y'.repeat(300_000)); }
    if (req.url === '/bombe') { res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip' }); return res.end(zlib.gzipSync('z'.repeat(5_000_000))); }
    if (req.url === '/json') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{}'); }
    if (req.url === '/inconnu') { res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'zstd' }); return res.end('x'); }
    if (req.url === '/redir') { res.writeHead(302, { Location: '/plain' }); return res.end(); }
    if (req.url === '/lent') { res.writeHead(200, { 'Content-Type': 'text/html' }); const timer = setInterval(() => res.write('.'), 30); res.on('close', () => clearInterval(timer)); return; }
    res.writeHead(404); res.end(accept);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  // Ici seulement : la vérification des adresses est remplacée (le serveur de test est en 127.0.0.1)
  const get = (path, extra = {}) => getOnce(new URL(base + path), { agent: 'test', timeoutMs: 2000, maxBytes: 100_000, lookup: localLookup, ...extra });
  for (const path of ['/gzip', '/br', '/deflate', '/plain']) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.deepEqual(extractPrice(res.html), { cents: 2490, currency: 'EUR' }, path);
  }
  // Page trop longue : début gardé (le prix y est), jamais plus que la limite
  const big = await get('/gros', { maxBytes: 20_000 });
  assert.equal(big.status, 200);
  assert.ok(big.html.length <= 20_000);
  assert.equal(extractPrice(big.html).cents, 2490);
  // Bombe de décompression : coupée à la limite
  const bomb = await get('/bombe', { maxBytes: 50_000 });
  assert.ok(bomb.html.length <= 50_000);
  // Types refusés, compression inconnue, redirection rendue telle quelle
  assert.equal((await get('/json')).status, 415);
  assert.equal((await get('/inconnu')).status, 415);
  assert.deepEqual([(await get('/redir')).status, (await get('/redir')).location], [302, '/plain']);
  // Serveur qui distille sa réponse : coupé par le délai total
  await assert.rejects(get('/lent', { timeoutMs: 300 }), /délai/);
});

// --- Boutiques Shopify, signature ---

test('Shopify : adresse JSON du produit, déclinaison choisie, jamais pour une autre adresse', () => {
  assert.equal(shopifyUrl('https://boutique.fr/products/sweat-sauge'), 'https://boutique.fr/products/sweat-sauge.js');
  assert.equal(shopifyUrl('https://boutique.fr/fr-eu/products/sechoir?variant=51007647481954&utm_source=fb'), 'https://boutique.fr/fr-eu/products/sechoir.js?variant=51007647481954');
  assert.equal(shopifyUrl('https://boutique.fr/collections/hiver/products/chausson/'), 'https://boutique.fr/collections/hiver/products/chausson.js');
  assert.equal(shopifyUrl('https://boutique.fr/products/chausson?variant=abc'), 'https://boutique.fr/products/chausson.js', 'déclinaison invalide : ignorée');
  for (const other of ['https://www.lego.com/fr-fr/product/mini-40975', 'https://boutique.fr/', 'https://boutique.fr/products/', 'https://boutique.fr/products/a/b', 'https://boutique.fr/pages/products/x.js', 'pas une adresse', '']) {
    assert.equal(shopifyUrl(other), null, other);
  }
  const data = { price: 2490, variants: [{ id: 11, price: 2490 }, { id: 22, price: 3000 }] };
  assert.deepEqual(shopifyPrice(data, 'https://b.fr/products/a'), { cents: 2490, currency: null });
  assert.deepEqual(shopifyPrice(data, 'https://b.fr/products/a?variant=22'), { cents: 3000, currency: null });
  assert.deepEqual(shopifyPrice({ variants: [{ id: 1, price: '19.90' }] }, 'https://b.fr/products/a'), { cents: 1990, currency: null });
  for (const bad of [null, 'x', {}, { price: 0 }, { price: -5 }, { price: 99999999999 }, { price: 'gratuit' }]) assert.equal(shopifyPrice(bad, 'https://b.fr/products/a'), null, JSON.stringify(bad));
});

test('service : page refusée (403) mais boutique Shopify = prix lu par l\'adresse JSON ; sinon le refus est annoncé', async () => {
  const asked = [];
  const { watch } = service({
    request: async (link, options) => {
      asked.push([link, Boolean(options?.json)]);
      if (options?.json && link.startsWith('https://shop.fr/')) return { json: { price: 3290, variants: [{ id: 5, price: 3290 }] } };
      throw Object.assign(new Error('HTTP 403'), { blocked: true });
    },
  });
  assert.deepEqual(await watch.detect('https://shop.fr/products/sweat'), { status: 'found', priceCents: 3290 });
  assert.deepEqual(asked, [['https://shop.fr/products/sweat', false], ['https://shop.fr/products/sweat.js', true]]);
  // Pas une adresse de produit Shopify : le refus est annoncé, une seule demande
  asked.length = 0;
  assert.deepEqual(await watch.detect('https://www.lego.com/fr-fr/product/mini-40975'), { status: 'blocked' });
  assert.equal(asked.length, 1);
  // Boutique Shopify dont l'adresse JSON est refusée aussi : refus annoncé
  assert.deepEqual(await watch.detect('https://autre.fr/products/x'), { status: 'blocked' });
});

test('service : page sans prix lisible + adresse JSON Shopify = prix trouvé', async () => {
  const { watch } = service({
    request: async (link, options) => (options?.json ? { json: { price: 1500 } } : { html: '<p>prix écrit par JavaScript</p>' }),
  });
  assert.deepEqual(await watch.detect('https://shop.fr/products/lampe'), { status: 'found', priceCents: 1500 });
});

test('signature : celle de l\'Admin si elle est bien formée, sinon celle de Listo ; jamais dans les journaux', async () => {
  assert.equal(validUserAgent('Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0.0.0 Safari/537.36'), 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0.0.0 Safari/537.36');
  for (const bad of ['court', 'a'.repeat(201), 'ligne\nen plus: x', 'accentué é pas permis', '', '   ', null, undefined, 42]) assert.equal(validUserAgent(bad), null, String(bad));
  assert.equal(loadConfig({ LISTO_PRICE_USER_AGENT: 'Mozilla/5.0 Chrome/130' }).priceUserAgent, 'Mozilla/5.0 Chrome/130');
  assert.equal(loadConfig({}).priceUserAgent, null);
  assert.match(userAgent(), /^Listo\/\d+\.\d+\.\d+ \(\+https:\/\/github\.com\/magicgg91\/listo\)$/);
  assert.equal(userAgent('Mozilla/5.0 Chrome/130'), 'Mozilla/5.0 Chrome/130');
  // Transmise à la lecture des pages
  const seen = [];
  const custom = createPriceWatch({ config: { ...loadConfig({}), priceWatch: true, priceUserAgent: 'Mozilla/5.0 Chrome/130' }, request: async (link, options) => { seen.push(options.agent); return { html: PAGE }; }, log: () => {} });
  await custom.detect('https://exemple.fr/p');
  const plain = createPriceWatch({ config: { ...loadConfig({}), priceWatch: true }, request: async (link, options) => { seen.push(options.agent); return { html: PAGE }; }, log: () => {} });
  await plain.detect('https://exemple.fr/p');
  assert.equal(seen[0], 'Mozilla/5.0 Chrome/130');
  assert.match(seen[1], /^Listo\//);
});

// --- HTTPS : HTTP/2 annoncé et utilisé quand le serveur le propose, HTTP/1.1 sinon ---

import http2 from 'node:http2';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Recherche DNS des tests : toujours 127.0.0.1 (forme « all » comprise, comme la vraie)
function localLookup(host, opts, cb) {
  const done = typeof opts === 'function' ? opts : cb;
  if (typeof opts === 'object' && opts.all) return done(null, [{ address: '127.0.0.1', family: 4 }]);
  return done(null, '127.0.0.1', 4);
}

function testCertificate(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'listo-cert-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem'), '-days', '1', '-subj', '/CN=localhost'], { stdio: 'ignore' });
  } catch {
    return null; // openssl absent : tests ignorés
  }
  return { key: fs.readFileSync(path.join(dir, 'k.pem')), cert: fs.readFileSync(path.join(dir, 'c.pem')) };
}

test('https : HTTP/2 annoncé et utilisé si le serveur le propose (en-têtes de navigation, refus nommé), HTTP/1.1 sinon', async (t) => {
  const pems = testCertificate(t);
  if (!pems) return t.skip('openssl absent');
  const page = `<html><head>${ld({ '@type': 'Offer', price: '24.90', priceCurrency: 'EUR' })}</head></html>`;
  const seen = [];
  const handler = (req, res) => {
    seen.push({ version: req.httpVersion, ua: req.headers['user-agent'], fetchMode: req.headers['sec-fetch-mode'], lang: req.headers['accept-language'] });
    if (req.url === '/refus') { res.writeHead(403, { Server: 'cloudflare', 'Content-Type': 'text/html' }); return res.end('non'); }
    res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip' });
    res.end(zlib.gzipSync(page));
  };
  const h2server = http2.createSecureServer({ ...pems, allowHTTP1: false }, handler);
  const h1server = https.createServer({ ...pems, ALPNProtocols: ['http/1.1'] }, handler);
  for (const server of [h2server, h1server]) {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => server.close());
  }
  const get = (server, p) => getOnce(new URL(`https://localhost:${server.address().port}${p}`), {
    agent: 'Mozilla/5.0 Chrome/130', timeoutMs: 3000, maxBytes: 100_000,
    lookup: localLookup,
    tlsOptions: { rejectUnauthorized: false },
  });
  const viaH2 = await get(h2server, '/');
  assert.equal(viaH2.status, 200);
  assert.deepEqual(extractPrice(viaH2.html), { cents: 2490, currency: 'EUR' });
  assert.equal(seen.at(-1).version, '2.0', 'HTTP/2 utilisé');
  assert.equal(seen.at(-1).ua, 'Mozilla/5.0 Chrome/130');
  assert.equal(seen.at(-1).fetchMode, 'navigate');
  assert.equal(seen.at(-1).lang, 'fr-FR,fr;q=0.9,en;q=0.8');
  const refused = await get(h2server, '/refus');
  assert.deepEqual([refused.status, refused.server], [403, 'cloudflare']);
  // Serveur sans HTTP/2 : repli en HTTP/1.1, même résultat
  const viaH1 = await get(h1server, '/');
  assert.equal(viaH1.status, 200);
  assert.equal(seen.at(-1).version, '1.1', 'HTTP/1.1 en repli');
  assert.deepEqual(extractPrice(viaH1.html), { cents: 2490, currency: 'EUR' });
});

test('https : certificat non valable refusé (jamais d\'exception pour un site mal configuré)', async (t) => {
  const pems = testCertificate(t);
  if (!pems) return t.skip('openssl absent');
  const server = https.createServer(pems, (req, res) => res.end('x'));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  await assert.rejects(getOnce(new URL(`https://localhost:${server.address().port}/`), {
    agent: 'x', timeoutMs: 3000, maxBytes: 1000, lookup: localLookup,
  }), /self.signed|certificate|unable to verify/i);
});
