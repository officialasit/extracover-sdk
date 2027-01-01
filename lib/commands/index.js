'use strict';

// Every command, one file each: lib/commands/<name>.js exports the function
// that runs it, given what follows its name on the command line. A new command
// is a file here, its name in this list, and its lines in lib/cli/help.js.

const NAMES = [
  'init', 'add', 'doctor', 'check', 'test', 'build', 'review', 'submit', 'game', 'head', 'dev', 'log', 'find',
  'screens', 'fixture', 'trace', 'preview', 'ui-diff', 'listing', 'docs', 'agents',
];

// only the command asked for is loaded
const command = (name) => (NAMES.includes(name) ? require(`./${name}.js`) : null);

module.exports = { NAMES, command };
