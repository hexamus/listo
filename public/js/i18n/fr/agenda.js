// Textes de l'écran « Agenda » (« Échéances » jusqu'au 1er décembre 2026 ;
// public/js/screens/deadlines.js) et de sa vue « Calendrier »
// (public/js/agenda-calendar.js), en français. Chaque nom commence par
// « agenda. ». Les textes de la vue « Liste » gardent leurs noms
// « echeances. » (public/js/i18n/fr/echeances.js).

export default {
  // Choix de la vue (retenu sur l'appareil ; téléphone : deux icônes dans la
  // barre du haut, noms lus ; ordinateur : sous le titre)
  'agenda.vue.label': 'Vue de l\'agenda',
  'agenda.vue.liste': 'Liste',
  'agenda.vue.calendrier': 'Calendrier',

  // Téléphone (1er décembre 2026) : bouton « personne » de la barre du haut
  // (« Les miennes », aria-pressed) et bandeau dessous quand il est enfoncé
  'agenda.miennes.bouton': 'Seulement les miennes',
  'agenda.miennes.bandeau': 'Seulement les miennes',
  'agenda.miennes.toutAfficher': 'Tout afficher',

  // Calendrier : navigation dans les mois
  'agenda.mois.precedent': 'Mois précédent, {month}',
  'agenda.mois.suivant': 'Mois suivant, {month}',
  'agenda.aujourdhui': 'Aujourd\'hui',

  // Nom lu d'un jour de la grille (agenda-calendar.js, dayLabel) :
  // « lundi 23 novembre, aujourd'hui, 2 tâches, 1 en retard »
  'agenda.jour.lu.aujourdhui': 'aujourd\'hui',
  'agenda.jour.lu.rendezVous': { one: '{count} rendez-vous', other: '{count} rendez-vous' },
  'agenda.jour.lu.taches': { one: '{count} tâche', other: '{count} tâches' },
  'agenda.jour.lu.tachesCartes': { one: '{count} tâche ou carte', other: '{count} tâches ou cartes' },
  // « en retard » ne s'accorde pas ; les formes restent pour une autre langue
  'agenda.jour.lu.retard': { one: '{count} en retard', other: '{count} en retard' },
  'agenda.jour.lu.rien': 'rien de prévu',

  // Légende sous la grille (« Rendez-vous » : étape 2 du cadrage)
  'agenda.legende.rendezVous': 'Rendez-vous',
  'agenda.legende.tache': 'Tâche',
  'agenda.legende.tacheCarte': 'Tâche ou carte',
  'agenda.legende.retard': 'En retard',

  // Agenda du jour choisi, sous la grille
  'agenda.jour.titre.aujourdhui': '{day} · aujourd\'hui',
  'agenda.jour.rien': 'Rien ce jour-là',

  // --- Rendez-vous (étape 2 du cadrage docs/cadrage-agenda.md ;
  // public/js/screens/appointment.js) ---
  'agenda.pc.sousTitre': 'Vos rendez-vous et vos tâches datées',
  'agenda.pc.sousTitre.cartes': 'Vos rendez-vous, vos tâches et les cartes de vos projets',
  // Nombre lu d'un groupe qui a des rendez-vous
  'agenda.groupe.nombre.rdv': { one: '{count} tâche ou rendez-vous', other: '{count} tâches ou rendez-vous' },
  'agenda.groupe.nombre.cartesRdv': { one: '{count} tâche, carte ou rendez-vous', other: '{count} tâches, cartes ou rendez-vous' },
  // Ligne d'un rendez-vous
  'agenda.rdv.nouveau': 'Nouveau rendez-vous',
  'agenda.rdv.journee': 'Toute la journée',
  'agenda.rdv.heures': '{start} – {end}',
  'agenda.rdv.dateHeure': '{date} · {time}',
  'agenda.rdv.termine': 'Terminé',
  'agenda.rdv.lu.journee': 'rendez-vous {day}, toute la journée',
  'agenda.rdv.lu.heures': 'rendez-vous {day} de {start} à {end}',
  'agenda.rdv.lu.heure': 'rendez-vous {day} à {start}',
  'agenda.rdv.lu.avec': 'avec {names}',
  'agenda.rdv.lu.termine': 'terminé',
  'agenda.rdv.lu.nouveaute': 'modifié depuis votre dernière visite',
  'agenda.rdv.lu.ouvrir': '{title}, {details}',
  // Répétition (choix de la feuille, phrase de la fiche)
  'agenda.rdv.repetition.aucune': 'Ne se répète pas',
  // count : N de « tous les N » (1 : chaque ; décision du 3 décembre 2026)
  'agenda.rdv.repetition.jour': { one: 'Chaque jour', other: 'Tous les {count} jours' },
  'agenda.rdv.repetition.semaine': { one: 'Chaque semaine (le {day})', other: 'Toutes les {count} semaines (le {day})' },
  // count : le jour du mois ; {n} : N de « tous les N mois » (2 à 24)
  'agenda.rdv.repetition.mois': { one: 'Chaque mois (le {count}er)', other: 'Chaque mois (le {count})' },
  'agenda.rdv.repetition.moisN': { one: 'Tous les {n} mois (le {count}er)', other: 'Tous les {n} mois (le {count})' },
  'agenda.rdv.repetition.annee': { one: 'Chaque année (le {date})', other: 'Tous les {count} ans (le {date})' },
  // Feuille « Nouveau rendez-vous » / « Modifier le rendez-vous »
  'agenda.rdv.modifier.titre': 'Modifier le rendez-vous',
  'agenda.rdv.modifier.cette': 'Modifier ce rendez-vous seulement',
  'agenda.rdv.champ.titre': 'Titre',
  'agenda.rdv.champ.date': 'Date',
  'agenda.rdv.champ.journee': 'Toute la journée',
  'agenda.rdv.champ.debut': 'Début',
  'agenda.rdv.champ.fin': 'Fin',
  'agenda.rdv.champ.lieu': 'Lieu',
  'agenda.rdv.champ.lieu.lu': 'Lieu (facultatif)',
  'agenda.rdv.champ.repetition': 'Répétition',
  'agenda.rdv.champ.finRepetition': 'Fin de la répétition',
  'agenda.rdv.champ.note': 'Note',
  'agenda.rdv.champ.note.lu': 'Note (facultative)',
  'agenda.rdv.champ.personnes': 'Personnes',
  'agenda.rdv.facultatif': 'facultatif',
  'agenda.rdv.facultative': 'facultative',
  'agenda.rdv.lieu.placeholder': 'Adresse, salle…',
  'agenda.rdv.note.placeholder': 'Une précision, un numéro…',
  'agenda.rdv.personnes.aide': 'Qui voit ce rendez-vous. Au départ, vous seul.',
  'agenda.rdv.fin.jamais': 'Jamais',
  'agenda.rdv.fin.le': 'Le …',
  'agenda.rdv.fin.apres': 'Après N fois',
  'agenda.rdv.fin.date': 'Le {date}',
  'agenda.rdv.fin.nombre': 'Nombre de fois',
  'agenda.rdv.fin.total': { one: '{count} rendez-vous', other: '{count} rendez-vous' },
  'agenda.rdv.fin.aucune': 'Aucune',
  'agenda.rdv.fin.effacer': 'Effacer l\'heure de fin',
  'agenda.rdv.choisir.date': 'Date : {value}',
  'agenda.rdv.choisir.debut': 'Début : {value}',
  'agenda.rdv.choisir.fin': 'Fin : {value}',
  'agenda.rdv.choisir.repetition': 'Répétition : {value}',
  'agenda.rdv.choisir.finRepetition': 'Dernier rendez-vous : {value}',
  'agenda.rdv.annuler': 'Annuler',
  'agenda.rdv.enregistrer': 'Enregistrer',
  'agenda.rdv.cree': 'Rendez-vous ajouté.',
  'agenda.rdv.enregistre': 'Rendez-vous enregistré.',
  'agenda.rdv.partageEchec': 'Le rendez-vous est enregistré, mais pas son partage : {message} Partagez-le depuis sa fiche quand le réseau revient.',
  'agenda.rdv.introuvable': 'Ce rendez-vous n\'est plus disponible.',
  // Fiche d'un rendez-vous
  'agenda.rdv.fiche.sous': 'Rendez-vous',
  'agenda.rdv.fiche.sous.repete': 'Rendez-vous qui se répète',
  'agenda.rdv.fiche.sous.lecture': 'Rendez-vous · Lecture seule',
  'agenda.rdv.fiche.aujourdhui': 'Aujourd\'hui, {day}',
  'agenda.rdv.fiche.termine': '{time} · terminé',
  'agenda.rdv.fiche.depuis': 'Depuis le {from}',
  'agenda.rdv.fiche.depuisJusqua': 'Depuis le {from} · jusqu\'au {to}',
  'agenda.rdv.fiche.depuisFois': { one: 'Depuis le {from} · {count} fois', other: 'Depuis le {from} · {count} fois' },
  'agenda.rdv.fiche.peutModifier': '{name} peut modifier',
  'agenda.rdv.fiche.enLecture': '{name} en lecture',
  'agenda.rdv.fiche.seul': 'Vous seul',
  'agenda.rdv.fiche.proprietaire': 'Propriétaire : {name} · vous pouvez modifier',
  'agenda.rdv.fiche.proprietaireLecture': 'Propriétaire : {name} · vous : lecture seule',
  'agenda.rdv.fiche.lectureSeule': '{name} a partagé ce rendez-vous avec vous en lecture seule.',
  'agenda.rdv.modifier': 'Modifier',
  'agenda.rdv.supprimer': 'Supprimer',
  'agenda.rdv.supprimer.question': 'Supprimer « {title} » ?',
  'agenda.rdv.supprimer.texte': 'Il va dans la corbeille pendant 30 jours. Les personnes avec qui il est partagé ne le verront plus.',
  'agenda.rdv.supprime': '« {title} » est dans la corbeille.',
  'agenda.rdv.foisSupprimee': 'Ce rendez-vous est supprimé.',
  'agenda.rdv.suivantsSupprimes': 'Ce rendez-vous et les suivants sont supprimés.',
  'agenda.rdv.annulerAction': 'Annuler',
  'agenda.rdv.quitter': 'Quitter le rendez-vous',
  'agenda.rdv.quitter.question': 'Quitter « {title} » ?',
  'agenda.rdv.quitter.texte': 'Il disparaîtra de votre agenda. {name} pourra vous le partager de nouveau.',
  'agenda.rdv.quitter.confirmer': 'Quitter',
  'agenda.rdv.quitte': 'Vous avez quitté « {title} ».',
  'agenda.rdv.menu': 'Plus d\'actions sur ce rendez-vous',
  'agenda.rdv.menu.partager': 'Partager',
  'agenda.rdv.menu.personnes': 'Personnes',
  'agenda.rdv.menu.nouveautes.masquer': 'Masquer les nouveautés',
  'agenda.rdv.menu.nouveautes.afficher': 'Afficher les nouveautés',
  'agenda.rdv.menu.notifications.couper': 'Couper les notifications',
  'agenda.rdv.menu.notifications.reactiver': 'Réactiver les notifications',
  // Rendez-vous qui se répète : lesquels modifier ou supprimer
  'agenda.rdv.portee.modifier': 'Modifier « {title} »',
  'agenda.rdv.portee.supprimer': 'Supprimer « {title} »',
  'agenda.rdv.portee.sous': 'Ce rendez-vous se répète : {repeat}.',
  'agenda.rdv.portee.cette': 'Ce rendez-vous seulement',
  'agenda.rdv.portee.suivants': 'Celui-ci et les suivants',
  'agenda.rdv.portee.tous': 'Tous',
  'agenda.rdv.portee.aPartirDu': 'À partir du {day}',
  'agenda.rdv.portee.depuis': 'Depuis le {day}',
  // Onglet « Rendez-vous » de la Corbeille
  'agenda.corbeille.intro': 'Vos rendez-vous supprimés restent ici 30 jours, puis ils sont effacés.',
  'agenda.corbeille.nombre': { one: '{count} rendez-vous', other: '{count} rendez-vous' },
  'agenda.corbeille.vider.texte': { one: '{count} rendez-vous sera effacé pour de bon.', other: '{count} rendez-vous seront effacés pour de bon.' },
  'agenda.corbeille.definitif.texte': 'Il sera effacé pour de bon, pour vous et pour les personnes avec qui il était partagé.',
  'agenda.corbeille.restaure': '« {name} » est de retour dans l\'Agenda.',
  'agenda.corbeille.restaurer.label': 'Restaurer le rendez-vous « {name} »',
  'agenda.corbeille.depuis': 'Se répète depuis le {date}',
  'agenda.corbeille.partage': { one: 'Partagé avec {count} personne', other: 'Partagé avec {count} personnes' },
  'agenda.corbeille.vide.titre': 'Aucun rendez-vous supprimé',
  'agenda.corbeille.vide.texte': 'Un rendez-vous supprimé reste ici 30 jours.',
  // L'Agenda dans le calendrier du téléphone (fichier .ics, design/ical/)
  'agenda.ics.ajouter': 'Ajouter à mon calendrier',
  'agenda.ics.exporter': 'Exporter l\'agenda',
  'agenda.ics.exporter.sous': 'Vos rendez-vous à venir, pour votre calendrier',
  'agenda.ics.feuille.sous': 'Un fichier .ics pour votre calendrier',
  'agenda.ics.nombre': { one: '{count} rendez-vous à venir', other: '{count} rendez-vous à venir' },
  'agenda.ics.series': { one: 'Dont {count} qui se répète, avec toutes ses fois', other: 'Dont {count} qui se répètent, avec toutes leurs fois' },
  'agenda.ics.partages': 'Ceux qu\'on partage avec vous compris',
  'agenda.ics.rappels': 'Vos rappels',
  'agenda.ics.rappels.sous': 'Deviennent des alarmes du calendrier',
  'agenda.ics.texte': 'Une copie : un changement fait ensuite dans Listo n\'arrivera pas dans votre calendrier ; refaites l\'export. Avec les rappels, vous pourriez être prévenu deux fois : par Listo et par le calendrier.',
  'agenda.ics.telecharger': 'Télécharger le fichier',
  'agenda.ics.horsLigne': 'Indisponible hors ligne.',
  'agenda.ics.trop': 'Trop de fichiers demandés. Réessayez dans une heure.',
};
