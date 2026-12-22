#!/usr/bin/env node
// Bake the campus bronze statues into assets/statues/*.bin.
//   node tools/bake_statues.mjs <makehuman-download-folder> [name ...]
// The folder is the MakeHuman (CC0) asset download (makehuman/data/3dobjs/base.obj, rigs/, targets/); only data
// files are read from it. Nothing from it is copied: the output is our own posed, dressed and re-meshed figures.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadMH } from './statues/mh.mjs';
import { finish } from './statues/finish.mjs';
import { FIGURES } from './statues/figures.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [dir, ...names] = process.argv.slice(2);
if (!dir || !fs.existsSync(path.join(dir, 'makehuman', 'data', '3dobjs', 'base.obj'))) {
  console.error('usage: node tools/bake_statues.mjs <makehuman-download-folder> [name ...]');
  process.exit(1);
}
const mh = loadMH(dir);
const outDir = path.join(root, 'assets', 'statues');
fs.mkdirSync(outDir, { recursive: true });
let total = 0;
for (const [name, build] of Object.entries(FIGURES)) {
  if (names.length && !names.includes(name)) continue;
  const t0 = Date.now();
  const spec = build(mh);
  const { buf, info } = finish(spec);
  fs.writeFileSync(path.join(outDir, name + '.bin'), buf);
  total += buf.length;
  console.log(`${name}: ${info} ${(buf.length / 1024).toFixed(0)} KB, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
const all = fs.readdirSync(outDir).filter((f) => f.endsWith('.bin')).reduce((s, f) => s + fs.statSync(path.join(outDir, f)).size, 0);
console.log(`written ${(total / 1024).toFixed(0)} KB; folder total ${(all / 1024).toFixed(0)} KB`);
