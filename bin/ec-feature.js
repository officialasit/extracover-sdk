#!/usr/bin/env node
'use strict';

// ec-feature: build an Extra Cover feature on your own machine.
// "ec-feature help" lists the commands. Each is one file in lib/commands/; what
// they share is in lib/cli/ (CONTRIBUTING.md, "Where things are").
// No dependencies beyond Node 18+ and LuaJIT, which the Windows download has inside.

const { VERSION, InputError, say, die } = require('../lib/cli/io.js');
const { help } = require('../lib/cli/help.js');
const { command } = require('../lib/commands/index.js');

// output piped into a program that stops reading (| head) ends quietly
process.stdout.on('error', (err) => { if (err.code === 'EPIPE') process.exit(0); throw err; });

const [name, ...rest] = process.argv.slice(2);
if (name === '--version' || name === '-v') { say(VERSION); process.exit(0); }
if (name === '--help' || name === '-h' || name === 'help') { help(); process.exit(0); }
const run = command(name);
if (!run) { if (name) say(`There is no command "${name}".\n`); help(); process.exit(1); }
if (rest.includes('--help') || rest.includes('-h')) { help(name); process.exit(0); }
try { run(...rest); }
catch (err) { die(err instanceof InputError ? `  - ${err.message}` : (err && err.message) || String(err)); }
