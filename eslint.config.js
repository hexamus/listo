// Contrôle automatique du code (linter ESLint, audit QUAL-02 du 12 décembre 2026).
//
// Lancement : npm run lint (ESLint est téléchargé par npx à la demande :
// aucune dépendance ajoutée au projet, rien dans l'image Docker).
//
// Règles : celles qu'ESLint recommande (« recommended », écrites ici une par
// une pour ne rien importer), avec ces réglages :
// - no-irregular-whitespace : les espaces fines insécables voulues des textes
//   français (« 10 h », « ! », « ? ») sont permises dans les textes, les
//   commentaires, les gabarits et les expressions régulières ;
// - no-control-regex : gardée ; les quelques contrôles qui retirent
//   volontairement les caractères de contrôle d'un texte reçu le disent sur
//   la ligne (« eslint-disable-next-line no-control-regex ») ;
// - no-unused-vars : ignore les paramètres de fonction et les erreurs
//   attrapées non lues (un « catch » sans variable est aussi permis) et ce qui
//   commence par « _ » ;
// - no-regex-spaces : coupée dans les tests, dont les expressions régulières
//   recopient du code source indenté ;
// - public/vendor/ (lecteur de codes-barres, code d'un autre projet) n'est
//   pas contrôlé.
//
// Globales : seulement celles que Listo utilise vraiment (navigateur, Node.js,
// service worker). Une globale nouvelle (par exemple une nouvelle API du
// navigateur) est refusée par no-undef jusqu'à son ajout dans la liste.

const GLOBALS = [
  // Communes au navigateur et à Node.js
  'console', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask',
  'fetch', 'Request', 'Response', 'Headers', 'URL', 'URLSearchParams', 'AbortController', 'AbortSignal',
  'crypto', 'structuredClone', 'atob', 'TextDecoder', 'TextEncoder', 'Blob', 'ReadableStream', 'DOMException',
  'WebAssembly',
  // Navigateur
  'window', 'self', 'document', 'navigator', 'location', 'history', 'localStorage', 'sessionStorage',
  'indexedDB', 'caches', 'Worker', 'EventSource', 'Notification', 'XMLHttpRequest', 'createImageBitmap',
  'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'ResizeObserver', 'CSS',
  'Node', 'NodeFilter', 'Element', 'Event',
  // Node.js
  'process', 'Buffer', 'setImmediate',
];

const RECOMMENDED = [
  'constructor-super', 'for-direction', 'getter-return', 'no-async-promise-executor', 'no-case-declarations',
  'no-class-assign', 'no-compare-neg-zero', 'no-cond-assign', 'no-const-assign', 'no-constant-binary-expression',
  'no-constant-condition', 'no-debugger', 'no-delete-var', 'no-dupe-args', 'no-dupe-class-members',
  'no-dupe-else-if', 'no-dupe-keys', 'no-duplicate-case', 'no-empty', 'no-empty-character-class',
  'no-empty-pattern', 'no-empty-static-block', 'no-ex-assign', 'no-extra-boolean-cast', 'no-fallthrough',
  'no-func-assign', 'no-global-assign', 'no-import-assign', 'no-invalid-regexp', 'no-loss-of-precision',
  'no-misleading-character-class', 'no-new-native-nonconstructor', 'no-nonoctal-decimal-escape', 'no-obj-calls',
  'no-octal', 'no-prototype-builtins', 'no-redeclare', 'no-regex-spaces', 'no-self-assign', 'no-setter-return',
  'no-shadow-restricted-names', 'no-sparse-arrays', 'no-this-before-super', 'no-unassigned-vars', 'no-undef',
  'no-unexpected-multiline', 'no-unreachable', 'no-unsafe-finally', 'no-unsafe-negation',
  'no-unsafe-optional-chaining', 'no-unused-labels', 'no-unused-private-class-members', 'no-useless-assignment',
  'no-useless-backreference', 'no-useless-catch', 'no-useless-escape', 'no-with', 'require-yield', 'use-isnan',
  'valid-typeof',
];

export default [
  { ignores: ['node_modules/**', 'data/**', 'secrets/**', 'site/**', 'design/**', 'public/vendor/**'] },
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2025,
      sourceType: 'module',
      globals: Object.fromEntries(GLOBALS.map((name) => [name, 'readonly'])),
    },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      ...Object.fromEntries(RECOMMENDED.map((rule) => [rule, 'error'])),
      'no-control-regex': 'error',
      'no-irregular-whitespace': ['error', { skipStrings: true, skipComments: true, skipTemplates: true, skipRegExps: true }],
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
    },
  },
  { files: ['test/**/*.js'], rules: { 'no-regex-spaces': 'off' } },
];
