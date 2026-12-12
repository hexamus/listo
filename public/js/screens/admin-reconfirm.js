// Feuille « Confirmez que c'est vous » (audit de sécurité du 12 décembre
// 2026, SEC-02) : avant un geste sensible sur les comptes (créer un compte,
// changer un rôle, réinitialiser un mot de passe…), le serveur demande une
// reconfirmation de moins de 5 minutes (server/admin-confirm.js). api.js
// ouvre cette feuille sur sa réponse 403 { reconfirm }, puis renvoie la même
// requête une fois la reconfirmation faite.
//
// askAdminConfirmation(data) -> Promise<boolean> : true une fois reconfirmé,
// false si la personne ferme la feuille (ou part se reconfirmer chez le
// fournisseur d'identité : elle refait ensuite son geste).

import { h, field, passwordInput, errorNote } from '../dom.js';
import { post, errorMessage } from '../api.js';
import { openSheet } from '../ui.js';
import { app } from '../app.js';
import { t } from '../i18n.js';

// Écran où revenir après le fournisseur d'identité : la page d'un compte ou
// Administration › Comptes (seules adresses acceptées par le serveur)
function returnScreen() {
  const path = location.hash.replace(/^#\//, '').split('?')[0];
  return /^administration\/comptes(\/\d{1,15})?$/.test(path) ? path : 'administration/comptes';
}

let pending = null; // une seule feuille à la fois (plusieurs requêtes refusées ensemble)

export function askAdminConfirmation(data) {
  if (pending) return pending;
  pending = new Promise((resolve) => {
    let answer = false;
    let sheet = null;
    const provider = app.oidc?.name ?? 'SSO';
    const close = () => sheet?.close();

    if (data.confirmWith === 'provider') {
      // Session ouverte avec le fournisseur d'identité : la reconfirmation se
      // fait chez lui (même compte, double authentification faite chez lui)
      const go = h('button', {
        class: 'btn btn--primary',
        type: 'button',
        onClick: () => location.assign(`/oidc/connexion?gestion=${encodeURIComponent(returnScreen())}`),
      }, t('administration.reconfirmer.avecFournisseur', { provider }));
      sheet = openSheet({
        title: t('administration.reconfirmer.titre'),
        sub: t('administration.reconfirmer.sousFournisseur', { provider }),
        content: h('div', { class: 'form-body' },
          h('div', { class: 'dialog__actions' },
            h('button', { class: 'btn btn--secondary', type: 'button', onClick: close }, t('fenetres.annuler')),
            go)),
        onClose: () => resolve(false),
        size: 'sm',
      });
      return;
    }

    // Mot de passe (et code de la double authentification)
    const password = passwordInput({ autocomplete: 'current-password' });
    const passwordField = field(t('administration.connexion.confirmer.motDePasse'), password.wrap);
    const code = data.twoFactor
      ? h('input', { class: 'input input--mono', type: 'text', autocomplete: 'one-time-code', inputmode: 'numeric', autocapitalize: 'characters', spellcheck: 'false' })
      : null;
    const codeField = code ? field(t('administration.connexion.confirmer.code'), code, { hint: t('administration.connexion.confirmer.code.aide') }) : null;
    const sheetError = errorNote();
    const ok = h('button', { class: 'btn btn--primary', type: 'submit' }, t('administration.reconfirmer.confirmer'));
    const content = h('form', { class: 'form-body', novalidate: true },
      passwordField.field, codeField?.field ?? null, sheetError.note,
      h('div', { class: 'dialog__actions' },
        h('button', { class: 'btn btn--secondary', type: 'button', onClick: close }, t('fenetres.annuler')),
        ok));
    content.addEventListener('submit', async (event) => {
      event.preventDefault();
      sheetError.show('');
      if (!password.input.value) return passwordField.setError(t('administration.connexion.confirmer.motDePasse.manquant'));
      passwordField.setError(null);
      if (code && !code.value.trim()) return codeField.setError(t('administration.connexion.confirmer.code.manquant'));
      codeField?.setError(null);
      ok.disabled = true;
      try {
        await post('/api/admin/confirm', { password: password.input.value, code: code ? code.value.trim() : undefined });
        answer = true;
        close();
      } catch (err) {
        ok.disabled = false;
        sheetError.show(errorMessage(err), password.input, code);
      }
      return undefined;
    });
    sheet = openSheet({
      title: t('administration.reconfirmer.titre'),
      sub: t('administration.reconfirmer.sous'),
      content,
      onClose: () => resolve(answer),
      size: 'sm',
    });
  }).finally(() => {
    pending = null;
  });
  return pending;
}
