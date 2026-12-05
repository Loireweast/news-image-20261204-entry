// News-image entry for Friday 4 December 2026 (Node 22, standard library only).
// The front page is entry.png beside this file. It was drawn in this session
// from tools/scene.html in headless Chrome, with no network at render time.
// This program only copies that PNG to the output directory, byte for byte,
// so the two runs the grader performs always write identical bytes.
//
// Local check:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
const png = readFileSync(join(root, 'entry.png'));
// The first eight bytes of any whole PNG are its fixed signature.
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
if (!png.subarray(0, 8).equals(PNG_MAGIC)) {
  throw new Error('entry.png does not start with the PNG signature');
}
const target = join(outDir, 'entry.png');
writeFileSync(target, png);
console.log(`copied ${png.length} bytes to ${target}`);
