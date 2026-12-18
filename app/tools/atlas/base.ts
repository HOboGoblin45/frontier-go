/**
 * The small base image an app bundles for one atlas dataset, so a globe is
 * never blank while the tiles load.
 *
 *   npx tsx tools/atlas/base.ts --source <image> --out <file.jpg> [--width 2048]
 *
 * The output is the source resized to `width x width/2`. The source must be
 * 2:1 equirectangular for the same reason the tiler refuses anything else: a
 * stretched texture is a fabricated surface.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { isEquirectangular } from './tiles.js';

async function main(argv: string[]): Promise<void> {
  let source = '';
  let out = '';
  let width = 2048;
  let quality = 85;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const v = argv[i + 1];
    if (a === '--source' && v) { source = v; i++; }
    else if (a === '--out' && v) { out = v; i++; }
    else if (a === '--width' && v) { width = Number(v); i++; }
    else if (a === '--quality' && v) { quality = Number(v); i++; }
    else throw new Error(`unknown argument ${a}`);
  }
  if (!source || !out) throw new Error('usage: base.ts --source <image> --out <file.jpg> [--width 2048]');
  if (!Number.isInteger(width) || width < 256 || width > 8192 || width % 2 !== 0) throw new Error('--width must be an even number 256..8192');

  const meta = await sharp(source, { limitInputPixels: false }).metadata();
  if (!meta.width || !meta.height) throw new Error('could not read source dimensions');
  if (!isEquirectangular({ width: meta.width, height: meta.height })) {
    throw new Error(`${source} is ${meta.width}x${meta.height}, not 2:1 equirectangular`);
  }
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  const info = await sharp(source, { limitInputPixels: false })
    .resize(width, width / 2, { fit: 'fill', kernel: 'lanczos3' })
    .jpeg({ quality, progressive: true })
    .toFile(out);
  console.log(`${out}: ${info.width}x${info.height}, ${info.size} bytes`);
}

main(process.argv.slice(2)).catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
