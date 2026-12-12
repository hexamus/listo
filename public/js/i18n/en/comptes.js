// Textes de server/auth.js, server/routes/auth.js, server/routes/me.js, server/routes/admin-users.js, server/passwords.js (réponses du serveur), en anglais (traduction à l'étape 4).
// Mêmes noms que public/js/i18n/fr/comptes.js.

export default {
  // Contrôles d'accès (server/auth.js)
  'comptes.connexionRequise': 'Sign-in required.',
  'comptes.motDePasse.aChanger': 'Change your password before continuing.',
  'comptes.reserveAdmin': 'Admins only.',
  'comptes.origineInconnue': 'Request rejected: unknown origin.',

  // Règles du mot de passe (server/passwords.js)
  'comptes.motDePasse.manquant': 'Password missing.',
  'comptes.motDePasse.tropCourt': 'Password must be at least {min} characters.',
  'comptes.motDePasse.tropCourant': 'This password is too common: it is among the most used. Choose another one, for example a short sentence.',
  'comptes.motDePasse.identifiant': 'The password must not repeat the account username. Choose another one.',
  'comptes.motDePasse.tropLong': 'Password must be no more than {max} characters.',

  // Règle de l'identifiant (server/validate.js)
  'comptes.identifiant.invalide': 'Invalid username: 2 to 50 characters (letters with no accents, numbers, . _ -).',

  // Premier Admin et connexion (server/routes/auth.js)
  'comptes.tropDeTentatives': 'Too many attempts. Try again in 15 minutes.',
  'comptes.dejaConfigure': 'Listo is already set up.',
  'comptes.nomAffiche.invalide': 'Invalid display name (1 to 100 characters).',
  'comptes.connexion.motDePasseDesactive': 'Password sign-in is disabled: use “Sign in with {provider}”.',
  'comptes.connexion.requis': 'Username and password required.',
  'comptes.connexion.incorrecte': 'Incorrect username or password.',
  'comptes.connexion.expiree': 'Sign-in expired: enter your password again.',
  'comptes.code.incorrect': 'Incorrect code.',

  // Mon compte : langue, mot de passe, double authentification (server/routes/me.js)
  'comptes.langue.inconnue': 'Unknown language.',
  'comptes.fournisseur.gere': 'Signed in with {provider}: your password and two-factor authentication are managed in {provider}.',
  'comptes.motDePasse.actuelIncorrect': 'Current password is incorrect.',
  'comptes.relier.incorrect': 'Incorrect password.',
  'comptes.motDePasse.different': 'Choose a password different from the one the Admin gave you.',
  'comptes.deuxFacteurs.dejaActive': 'Two-factor authentication is already enabled.',
  'comptes.deuxFacteurs.aucuneActivation': 'No two-factor authentication setup in progress.',
  'comptes.deuxFacteurs.demanderQr': 'Start by requesting the setup QR code.',
  'comptes.deuxFacteurs.codeIncorrect': 'Incorrect code. Check the time on your phone and try again.',
  'comptes.deuxFacteurs.inactive': 'Two-factor authentication isn\'t enabled.',
  'comptes.deuxFacteurs.refus': 'Incorrect password or code.',
  'comptes.deuxFacteurs.obligatoire': 'First enable two-factor authentication: it is required for an Admin account.',
  'comptes.deuxFacteurs.obligatoireAdmin': 'Two-factor authentication is required for an Admin account: it cannot be disabled. To switch phones, another Admin can reset it; otherwise, use the rescue command.',

  // Administration des comptes et demandes de compte (server/routes/admin-users.js, server/oidc.js)
  'comptes.introuvable': 'Account not found.',
  'comptes.routeInconnue': 'Unknown route.',
  'comptes.demande.introuvable': 'Request not found or already handled.',
  'comptes.identifiant.pris': 'This username is already taken.',
  'comptes.fournisseur.dejaRelie': 'This {provider} account is already linked to a Listo account.',
  // Request linked to an existing account (10 December 2026)
  'comptes.relier.compteDejaRelie': 'This Listo account is already linked to a {provider} account. Unlink it first.',
  'comptes.relier.motDePasseRequis': 'Type your Listo password.',
  'comptes.relier.dejaEnAttente': 'Another request is already waiting for {name} to confirm.',
  'comptes.role.invalide': 'Invalid role (user, guest or admin).',
  // Rôles (docs/cadrage-comptes.md) : jamais Admin ↔ Invité directement
  'comptes.role.inviteVersAdmin': 'A guest can\'t become an Admin directly: make them a user first.',
  'comptes.role.adminVersInvite': 'An Admin can\'t become a guest directly: make them a user first.',
  'comptes.role.destinataireEnvies': {
    one: 'A wish list is meant for {name}: this account can\'t become a guest.',
    other: '{count} wish lists are meant for {name}: this account can\'t become a guest.',
  },
  'comptes.identifiant.existe': 'This username already exists.',
  'comptes.rienAModifier': 'Nothing to change.',
  'comptes.fonctions.invalides': 'Invalid allowed features: lists, notes, projects, projectsCreate, mcp or agenda, true or false.',
  'comptes.fonctions.listesInviteSeulement': 'A User always has lists: only a guest\'s page has the “Lists” box.',
  'comptes.fonctions.agendaInviteSeulement': 'A User always has Agenda appointments: only a guest\'s page has the “Agenda” box.',
  'comptes.fonctions.admin': 'An Admin has access to everything: no features to allow.',
  'comptes.actif.invalide': 'Invalid “active” value (true or false).',
  'comptes.soiMeme.desactiver': 'You can\'t disable your own account or remove your own Admin role.',
  'comptes.dernierAdmin': 'There must always be at least one active Admin.',
  'comptes.motDePasse.desactiveServeur': 'Password sign-in is disabled on this server.',
  'comptes.soiMeme.motDePasse': 'Change your own password from your settings.',
  'comptes.soiMeme.deuxFacteurs': 'Disable your own 2FA from your settings.',
  'comptes.soiMeme.supprimer': 'You can\'t delete your own account.',
  'comptes.dejaServi': 'This account has already been used: it can be disabled, not deleted.',

  // Connexion « … seulement » (Administration › compte, « Connexion » ;
  // server/auth.js, passwordLoginAllowed)
  'comptes.connexion.fournisseurSeulement': 'This account signs in with {provider}: use “Sign in with {provider}”.',
  'comptes.connexion.invalide': 'Invalid sign-in setting (ssoOnly: true or false).',
  'comptes.connexion.serveurFournisseur': 'Password sign-in is disabled on this server: everyone already signs in with {provider}.',
  'comptes.connexion.soiMeme': 'Your own sign-in setting is changed from another Admin\'s account.',
  'comptes.connexion.dernierAdmin': 'There must always be at least one active Admin who signs in with a password: they can still get in if {provider} is down.',
  'comptes.motDePasse.fournisseurSeulement': '{name} signs in with {provider} only: there is no Listo password to reset.',
};
