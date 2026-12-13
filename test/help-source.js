// Le texte source de l'aide en français, pour les tests qui le lisent :
// public/js/help-content.js et ses chapitres, un fichier chacun dans
// public/js/help-fr/ (audit QUAL-03, 13 décembre 2026).

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');

export const FRENCH_HELP_FILES = ['public/js/help-content.js',
  ...fs.readdirSync(path.join(ROOT, 'public/js/help-fr')).sort().map((name) => `public/js/help-fr/${name}`)];

export const frenchHelpSource = () => FRENCH_HELP_FILES.map((file) => fs.readFileSync(path.join(ROOT, file), 'utf8')).join('\n');
