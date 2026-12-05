/**
 * Cut an equirectangular atlas image into a quadtree of 512 px JPEG tiles.
 *
 *   npx tsx tools/atlas/tile.ts --body earth-night --source app/.cache/atlas/src/earth-night.jpg
 *   npx tsx tools/atlas/tile.ts --list
 *
 * Tiles land in app/.cache/atlas/<body>/<z>/<x>/<y>.jpg (gitignored), which is
 * what the native globe reads. The geometry -- which tile holds which degrees,
 * which source pixels feed a tile, how deep the pyramid goes -- lives in
 * tiles.ts and is unit tested; this file only turns that plan into JPEGs.
 *
 * The source must already be equirectangular and 2:1. Nothing here reprojects;
 * a Mars mosaic in simple cylindrical or a star map in plate carree both
 * qualify, a Mercator or polar stereographic image does not and is refused.
 *
 * sharp is the only image library. It cannot read OpenEXR, so the star map has
 * to be converted to TIFF or PNG first; see docs/ATLAS-IMAGERY.md.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import {
  TILE_SIZE,
  columnsAt,
  levelHeight,
  levelWidth,
  planPyramid,
  rowsAt,
  tileBounds,
  tilesAt,
  pixelWindow,
  type TileCoord,
} from './tiles.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_APP = path.resolve(HERE, '../..');
const DEFAULT_OUT = path.join(REPO_APP, '.cache/atlas');
const MANIFEST = path.join(HERE, 'manifest.json');

/** Levels whose decoded pixels stay under this many pixels are held in RAM. */
const IN_MEMORY_PIXELS = 32 * 1024 * 1024;

interface ManifestEntry {
  id: string;
  body: string;
  role: string;
  label: string;
  url: string;
  format: string;
  width: number | null;
  height: number | null;
  projection: string;
  licence: { id: string; statement: string; source: string };
}

interface Manifest {
  version: number;
  tileSize: number;
  layout: string;
  datasets: ManifestEntry[];
}

interface Args {
  body?: string;
  source?: string;
  out: string;
  maxLevel?: number;
  quality: number;
  force: boolean;
  dryRun: boolean;
  list: boolean;
  manifest: string;
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    out: DEFAULT_OUT,
    quality: 82,
    force: false,
    dryRun: false,
    list: false,
    manifest: MANIFEST,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = (): string => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    switch (a) {
      case '--body': args.body = next(); break;
      case '--source': args.source = next(); break;
      case '--out': args.out = path.resolve(next()); break;
      case '--max-level': args.maxLevel = Number(next()); break;
      case '--quality': args.quality = Number(next()); break;
      case '--manifest': args.manifest = path.resolve(next()); break;
      case '--force': args.force = true; break;
      case '--dry-run': args.dryRun = true; break;
      case '--list': args.list = true; break;
      case '--help':
      case '-h':
        console.log(usage());
        process.exit(0);
        break;
      default:
        throw new Error(`unknown argument ${a}\n\n${usage()}`);
    }
  }
  if (!Number.isFinite(args.quality) || args.quality < 1 || args.quality > 100) {
    throw new Error('--quality must be 1..100');
  }
  return args;
}

function usage(): string {
  return [
    'Cut an equirectangular image into 512 px JPEG quadtree tiles.',
    '',
    '  npx tsx tools/atlas/tile.ts --body <id> --source <image> [options]',
    '',
    'Options:',
    '  --body <id>        dataset id from tools/atlas/manifest.json',
    '  --source <path>    the equirectangular source image (jpg, png, tif, webp)',
    '  --out <dir>        output root (default app/.cache/atlas)',
    '  --max-level <n>    stop at level n (default: the deepest level the source supports)',
    '  --quality <n>      JPEG quality (default 82)',
    '  --manifest <path>  manifest to read dimensions from (default tools/atlas/manifest.json)',
    '  --force            re-render tiles that already exist',
    '  --dry-run          print the plan and tile count, write nothing',
    '  --list             print the datasets in the manifest',
  ].join('\n');
}

function loadManifest(file: string): Manifest {
  const text = fs.readFileSync(file, 'utf8');
  return JSON.parse(text) as Manifest;
}

function printList(m: Manifest, file: string): void {
  console.log(`${m.datasets.length} datasets in ${path.basename(file)}`);
  for (const d of m.datasets) {
    const size = d.width && d.height ? `${d.width}x${d.height}` : 'size at download';
    console.log(`  ${d.id.padEnd(16)} ${d.body.padEnd(7)} ${size.padEnd(13)} ${d.label}`);
  }
}

/** Map one level's tiles, eight at a time. Decoding is the cost, not writing. */
async function renderLevel(
  levelImage: string | Buffer,
  z: number,
  outRoot: string,
  body: string,
  quality: number,
  force: boolean,
  dryRun: boolean,
  onTile: (bytes: number) => void,
): Promise<number> {
  const cols = columnsAt(z);
  const rows = rowsAt(z);
  const width = levelWidth(z);
  const height = levelHeight(z);
  const tiles: TileCoord[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) tiles.push({ z, x, y });
  }

  let done = 0;
  for (let i = 0; i < tiles.length; i += 8) {
    const batch = tiles.slice(i, i + 8);
    await Promise.all(
      batch.map(async (t) => {
        const target = path.join(outRoot, body, String(z), String(t.x), `${t.y}.jpg`);
        if (dryRun) {
          done++;
          if (done % 64 === 0 || done === tiles.length) process.stdout.write(`\r  level ${z}: ${done}/${tiles.length}`);
          return;
        }
        if (!force && fs.existsSync(target)) {
          onTile(fs.statSync(target).size);
          done++;
          return;
        }
        await fsp.mkdir(path.dirname(target), { recursive: true });
        const { left, top, width: w, height: h } = pixelWindow(z, t.x, t.y, width, height);
        const buf = await sharp(levelImage)
          .extract({ left, top, width: w, height: h })
          .resize(TILE_SIZE, TILE_SIZE, { fit: 'fill', kernel: 'lanczos3' })
          .jpeg({ quality, progressive: true, chromaSubsampling: '4:2:0' })
          .toBuffer();
        await fsp.writeFile(target, buf);
        onTile(buf.length);
        done++;
        if (done % 32 === 0 || done === tiles.length) {
          process.stdout.write(`\r  level ${z}: ${done}/${tiles.length}`);
        }
      }),
    );
  }
  if (!dryRun) process.stdout.write(`\r  level ${z}: ${done}/${tiles.length} tiles, ${cols}x${rows} grid`);
  console.log('');
  return tiles.length;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const manifest = loadManifest(args.manifest);

  if (args.list) {
    printList(manifest, args.manifest);
    return;
  }
  if (!args.body) throw new Error(`--body is required\n\n${usage()}`);
  if (!args.source) throw new Error(`--source is required\n\n${usage()}`);
  if (!fs.existsSync(args.source)) throw new Error(`source not found: ${args.source}`);

  const entry = manifest.datasets.find((d) => d.id === args.body || d.body === args.body);
  // The output directory is the dataset id, not the body: Earth has a day and a
  // night dataset, and naming both `earth` would let the second overwrite the first.
  const body = entry?.id ?? args.body;

  const meta = await sharp(args.source).metadata();
  if (!meta.width || !meta.height) throw new Error('could not read source dimensions');
  const { width, height } = meta;

  if (entry?.width && entry.width !== width) {
    console.warn(`note: manifest says ${entry.width} px wide, source is ${width} px`);
  }

  const plan = planPyramid({ width, height }, args.maxLevel);
  console.log(`${args.body}: ${width}x${height}, levels 0..${plan.maxLevel}, ${plan.total} tiles`);
  console.log(`  ${manifest.layout}`);
  console.log(`  out ${path.relative(process.cwd(), path.join(args.out, body))}`);

  const workDir = path.join(args.out, '.work');
  await fsp.mkdir(workDir, { recursive: true });
  await fsp.mkdir(path.join(args.out, body), { recursive: true });

  let bytes = 0;
  let count = 0;
  const started = Date.now();

  for (let z = 0; z <= plan.maxLevel; z++) {
    const w = levelWidth(z);
    const h = levelHeight(z);
    const pixels = w * h;
    let levelImage: string | Buffer;
    let temp: string | null = null;
    if (args.dryRun) {
      levelImage = args.source;
    } else if (pixels <= IN_MEMORY_PIXELS) {
      levelImage = await sharp(args.source)
        .resize(w, h, { fit: 'fill', kernel: 'lanczos3' })
        .png({ compressionLevel: 1 })
        .toBuffer();
    } else {
      temp = path.join(workDir, `${body}-L${z}.png`);
      await sharp(args.source)
        .resize(w, h, { fit: 'fill', kernel: 'lanczos3' })
        .png({ compressionLevel: 1 })
        .toFile(temp);
      levelImage = temp;
    }
    try {
      count += await renderLevel(levelImage, z, args.out, body, args.quality, args.force, args.dryRun, (n) => {
        bytes += n;
      });
    } finally {
      if (temp) await fsp.rm(temp, { force: true });
    }
  }

  // The staging file is gone; drop the directory too when nothing else is in it.
  await fsp.rm(workDir).catch(() => undefined);

  if (args.dryRun) {
    console.log(`dry run: ${count} tiles would be written to ${path.join(args.out, body)}`);
    return;
  }

  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const mib = bytes / (1024 * 1024);
  console.log(
    `${count} tiles, ${mib.toFixed(2)} MiB (${(bytes / 1024).toFixed(0)} KiB), ${seconds} s -> ${path.join(args.out, body)}`,
  );
  if (entry) {
    const bounds = tileBounds(plan.maxLevel, columnsAt(plan.maxLevel) - 1, rowsAt(plan.maxLevel) - 1);
    console.log(
      `  ${entry.projection}; level ${plan.maxLevel} is ${levelWidth(plan.maxLevel)}x${levelHeight(
        plan.maxLevel,
      )} px, ${tilesAt(plan.maxLevel)} tiles, south-east corner ${bounds.south.toFixed(2)} deg`,
    );
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
