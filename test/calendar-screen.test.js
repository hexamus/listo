// L'Agenda dans le calendrier du téléphone, côté écran (carte « Agenda au
// format iCal », 13 décembre 2026, maquettes design/ical/) : résumé de la
// feuille « Exporter l'agenda », adresses des fichiers, téléchargement, et
// garde-fous sur les écrans (pas de texte sous « Ajouter à mon
// calendrier », pas de HTML, fichiers dans le service worker).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { agendaFileUrl, appointmentFileUrl, agendaFileSummary, downloadCalendarFile } from '../public/js/calendar-file.js';
import fr from '../public/js/i18n/fr.js';
import en from '../public/js/i18n/en.js';

const code = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

const rdv = (fields) => ({ id: fields.title, allDay: false, start: '10:00', end: '11:00', repeat: null, repeatInterval: 1, reminders: [], exceptions: [], deletedAt: null, ...fields });

test('résumé : seulement les rendez-vous à venir, séries comptées à part', () => {
  const today = '2026-11-23';
  const list = [
    rdv({ title: 'Passé', date: '2026-11-20' }),
    rdv({ title: 'Demain', date: '2026-11-24' }),
    rdv({ title: 'Aujourd’hui', date: '2026-11-23' }),
    rdv({ title: 'Corbeille', date: '2026-11-30', deletedAt: '2026-11-22T10:00:00Z' }),
    // Série commencée avant aujourd'hui : ses fois à venir comptent
    rdv({ title: 'Piscine', date: '2026-11-04', repeat: 'week' }),
    // Série finie avant aujourd'hui : plus rien à venir
    rdv({ title: 'Finie', date: '2026-10-01', repeat: 'week', repeatUntil: '2026-11-01' }),
  ];
  assert.deepEqual(agendaFileSummary(list, today), { count: 3, repeating: 1 });
  assert.deepEqual(agendaFileSummary([], today), { count: 0, repeating: 0 });
  assert.deepEqual(agendaFileSummary(undefined, today), { count: 0, repeating: 0 });
});

test('adresses des fichiers : paramètres encodés, toujours sous /api', () => {
  assert.equal(agendaFileUrl('2026-11-23'), '/api/agenda.ics?jour=2026-11-23');
  assert.equal(appointmentFileUrl('abc-123'), '/api/appointments/abc-123/calendar.ics');
  assert.equal(appointmentFileUrl('../x?y'), '/api/appointments/..%2Fx%3Fy/calendar.ics');
  assert.equal(agendaFileUrl('a&b'), '/api/agenda.ics?jour=a%26b');
});

test('téléchargement : un lien caché touché puis retiré', () => {
  const events = [];
  const body = { children: [], append(el) { this.children.push(el); events.push('append'); } };
  const doc = {
    body,
    createElement(tag) {
      assert.equal(tag, 'a');
      return { click() { events.push(`click ${this.href} ${this.download === '' ? 'download' : '?'} ${this.hidden}`); }, remove() { events.push('remove'); } };
    },
  };
  downloadCalendarFile('/api/agenda.ics?jour=2026-11-23', { doc });
  assert.deepEqual(events, ['append', 'click /api/agenda.ics?jour=2026-11-23 download true', 'remove']);
});

test('textes : mêmes clés en français et en anglais', () => {
  const keys = Object.keys(fr).filter((key) => key.startsWith('agenda.ics.'));
  assert.ok(keys.length >= 12);
  for (const key of keys) assert.ok(en[key], `anglais manquant : ${key}`);
  assert.equal(fr['agenda.ics.ajouter'], 'Ajouter à mon calendrier');
  assert.equal(en['agenda.ics.ajouter'], 'Add to my calendar');
});

test('écrans : pas de texte sous « Ajouter à mon calendrier », jamais de HTML', () => {
  const screen = code('public/js/screens/calendar-export.js');
  assert.doesNotMatch(screen, /innerHTML|insertAdjacentHTML|outerHTML/);
  // Le bouton de la fiche est seul : aucun texte d'explication dessous
  // (décision du propriétaire du 13 décembre 2026)
  const button = screen.slice(screen.indexOf('export function addToCalendarButton'), screen.indexOf('export function agendaExportRow'));
  assert.equal((button.match(/t\('/g) ?? []).length, 2); // libellé et « hors ligne »
  assert.doesNotMatch(button, /'p'|class: 'muted|note/);
  const fiche = code('public/js/screens/appointment.js');
  assert.match(fiche, /addToCalendarButton\(appointmentId\),\n\s+rights\.edit/);
  // Agenda du téléphone : les lignes en bas (« Importer un fichier .ics »
  // toujours, « Exporter l'agenda » s'il y a de quoi), jamais pendant une
  // recherche ; ordinateur : « Importer » après les choix de vue, « Exporter
  // l'agenda » tout à droite
  const agenda = code('public/js/screens/deadlines.js');
  assert.match(agenda, /!pc && !isSearching\(query\) && withAppointments\(\) \? agendaExportRow\(\{ withExport: exportShown\(\) \}\) : null/);
  assert.match(agenda, /class: 'pc-tools' }, viewSwitch, scope, importButton, searchMeta, exportButton/);
  assert.match(agenda, /exportShown = \(\) => withAppointments\(\) && agendaFileCount\(\) > 0/);
});

test('service worker : les deux fichiers sont mis en cache', () => {
  const sw = code('public/sw.js');
  assert.match(sw, /'\/js\/calendar-file\.js'/);
  assert.match(sw, /'\/js\/screens\/calendar-export\.js'/);
});
