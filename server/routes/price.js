// Route de la détection du prix (listes d'envies, compte connecté) :
//   POST /api/lists/:id/price   { link }   prix affiché sur la page du lien
//
// Le lien est dans le corps de la requête, jamais dans l'adresse : il
// n'apparaît pas dans les journaux du proxy. Ni le lien ni le prix ne sont
// écrits dans les journaux de Listo. Rien n'est enregistré par cette route :
// elle propose un prix, c'est l'enregistrement de l'envie qui le garde.
//
// Réponses (toujours Cache-Control: no-store, comme toute l'API) :
// - 200 { status: 'found', priceCents } : prix trouvé ;
// - 200 { status: 'notfound' } : page sans prix lisible (ou introuvable) ;
// - 200 { status: 'currency', currency } : prix trouvé dans une autre monnaie
//   que celle de l'installation (LISTO_CURRENCY), jamais converti ;
// - 200 { status: 'blocked' } : le site refuse la lecture automatique (403, 429, 503…) ;
// - 200 { status: 'unavailable' } : page injoignable, lente, trop lente, ou limite atteinte ;
// - 200 { status: 'disabled' } : fonction désactivée (LISTO_PRICE_WATCH) ;
// - 400 : lien invalide ; 404 : liste inconnue, dont le compte n'est pas
//   membre avec le droit de modifier, ou qui n'est pas une liste d'envies ;
//   429 : plus de 20 recherches dans la minute pour ce compte.

import express from 'express';
import { OpError } from '../lists.js';
import { cleanLink } from '../../public/js/wishes.js';
import { isWishList } from '../../public/js/list-types.js';

export function priceRoutes(ctx) {
  const router = express.Router();

  router.post('/lists/:id/price', async (req, res) => {
    // Droits d'abord : membre avec le droit de modifier, et liste d'envies
    let list;
    try {
      list = ctx.lists.listForEditor(req.user, req.params.id);
    } catch (err) {
      if (err instanceof OpError) return res.status(err.status).json({ error: req.t(err.key, err.params) });
      throw err;
    }
    if (!isWishList(list)) return res.status(404).json({ error: req.t('references.prix.enviesSeulement') });
    if (!ctx.priceWatch.enabled()) return res.json({ status: 'disabled' });
    const link = cleanLink(req.body?.link);
    if (!link) return res.status(400).json({ error: req.t('ops.lienInvalide') });
    if (!ctx.priceWatch.allow(req.user.id)) return res.status(429).json({ error: req.t('references.prix.tropDeRecherches') });
    res.json(await ctx.priceWatch.detect(link));
  });

  return router;
}
