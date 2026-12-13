// Tâches régulières protégées (audit OPS-02 et OPS-04, 13 décembre 2026) :
// ménage de chaque heure, envoi des notifications, résumé du matin,
// rappels. Une erreur inattendue dans l'une d'elles est écrite dans la
// console (docker logs), avec le nom de la tâche et le message de l'erreur
// seulement (jamais le contenu d'une liste, d'une note ni une adresse), et
// Listo continue. Avant, une seule erreur pouvait arrêter tout le serveur
// (ménage) ou passer sans laisser de trace (notifications).

import { translate } from '../public/js/i18n.js';
import { consoleLocale } from './config.js';

// Fonction qui écrit l'erreur d'une tâche (pour .catch d'une promesse)
export function reportTaskError(config, task, log = (...line) => console.error(...line)) {
  return (err) => log(translate(consoleLocale(config), 'demarrage.erreur.tache', { task }), err?.message ?? String(err));
}

// Lance une étape d'une tâche ; une erreur (ou une promesse refusée) est
// écrite, jamais propagée
export function runSafely(config, task, step, log) {
  const report = reportTaskError(config, task, log);
  try {
    const result = step();
    if (result && typeof result.catch === 'function') return result.catch(report);
    return result;
  } catch (err) {
    report(err);
    return undefined;
  }
}
