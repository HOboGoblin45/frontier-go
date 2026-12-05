/**
 * Atlas tile geometry: where a latitude and longitude land in a quadtree of
 * 512 px JPEG tiles cut from an equirectangular (plate carree) source image.
 *
 * The source is 2:1 -- 360 degrees of longitude across, 180 of latitude down
 * -- so level z is 2^(z+1) tiles across and 2^z down. Level 0 is therefore two
 * 512 px tiles (1024 x 512 px of map) and every tile splits into four children
 * at the next level, which is what a quadtree needs. Tiles stay square, and
 * the pyramid never invents detail: the highest level is the last one whose
 * width still fits inside the source.
 *
 * No image library is imported here. This module is pure arithmetic so the
 * tests need neither sharp nor a network.
 */

export const TILE_SIZE = 512;

/** A tile address. x runs west to east from 0, y runs north to south from 0. */
export interface TileCoord {
  z: number;
  x: number;
  y: number;
}

/** The geographic edges of a tile, in degrees. */
export interface TileBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** A rectangle of source pixels, integer, as sharp's extract() wants it. */
export interface PixelWindow {
  left: number;
  top: number;
  width: number;
  height: number;
}

function checkLevel(z: number): void {
  if (!Number.isInteger(z) || z < 0) {
    throw new RangeError(`tile level must be a non-negative integer, got ${z}`);
  }
}

/** Tiles across level z. One more bit than the level because the map is 2:1. */
export function columnsAt(z: number): number {
  checkLevel(z);
  return 2 ** (z + 1);
}

/** Tiles down level z. */
export function rowsAt(z: number): number {
  checkLevel(z);
  return 2 ** z;
}

/** Tiles in level z. */
export function tilesAt(z: number): number {
  return columnsAt(z) * rowsAt(z);
}

/** Width in pixels of a level image: columns times tile size. */
export function levelWidth(z: number): number {
  return columnsAt(z) * TILE_SIZE;
}

/** Height in pixels of a level image. Always half the width. */
export function levelHeight(z: number): number {
  return rowsAt(z) * TILE_SIZE;
}

/**
 * The deepest level worth rendering for a source of this width. Level z is
 * 1024 * 2^z pixels wide, so the answer is floor(log2(width / 1024)); a 3600 px
 * source stops at level 1 (2048 px) rather than stretching to level 2.
 */
export function maxLevelForWidth(width: number): number {
  if (!Number.isFinite(width) || width < TILE_SIZE * 2) {
    throw new RangeError(`source must be at least ${TILE_SIZE * 2} px wide, got ${width}`);
  }
  return Math.max(0, Math.floor(Math.log2(width / (TILE_SIZE * 2))));
}

/** Longitude (degrees east, -180..180) to column at level z. */
export function lonToTileX(lon: number, z: number): number {
  checkLevel(z);
  const cols = columnsAt(z);
  const x = Math.floor(((lon + 180) / 360) * cols);
  return clamp(x, 0, cols - 1);
}

/** Latitude (degrees north, -90..90) to row at level z. */
export function latToTileY(lat: number, z: number): number {
  checkLevel(z);
  const rows = rowsAt(z);
  const y = Math.floor(((90 - lat) / 180) * rows);
  return clamp(y, 0, rows - 1);
}

/** The tile that contains a point. */
export function tileForLonLat(lon: number, lat: number, z: number): TileCoord {
  return { z, x: lonToTileX(lon, z), y: latToTileY(lat, z) };
}

/** The geographic edges of a tile. Edges are exact: 360 / columns per step. */
export function tileBounds(z: number, x: number, y: number): TileBounds {
  const cols = columnsAt(z);
  const rows = rowsAt(z);
  const lonStep = 360 / cols;
  const latStep = 180 / rows;
  const west = -180 + x * lonStep;
  const north = 90 - y * latStep;
  return { west, south: north - latStep, east: west + lonStep, north };
}

/** Centre of a tile, as [lon, lat]. */
export function tileCenter(z: number, x: number, y: number): [number, number] {
  const b = tileBounds(z, x, y);
  return [(b.west + b.east) / 2, (b.south + b.north) / 2];
}

/**
 * The rectangle of source pixels that becomes this tile. Edges are rounded, so
 * neighbouring windows share a boundary and no source column is dropped; each
 * window is at least one pixel wide and tall.
 */
export function pixelWindow(
  z: number,
  x: number,
  y: number,
  sourceWidth: number,
  sourceHeight: number,
): PixelWindow {
  const cols = columnsAt(z);
  const rows = rowsAt(z);
  const left = Math.round((x * sourceWidth) / cols);
  const right = Math.round(((x + 1) * sourceWidth) / cols);
  const top = Math.round((y * sourceHeight) / rows);
  const bottom = Math.round(((y + 1) * sourceHeight) / rows);
  return {
    left,
    top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
}

/** Every tile in a level, west to east then north to south. */
export function tilesForLevel(z: number): TileCoord[] {
  const out: TileCoord[] = [];
  const cols = columnsAt(z);
  const rows = rowsAt(z);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) out.push({ z, x, y });
  }
  return out;
}

/** How many tiles a whole pyramid holds, levels 0..maxLevel inclusive. */
export function totalTiles(maxLevel: number): number {
  checkLevel(maxLevel);
  let n = 0;
  for (let z = 0; z <= maxLevel; z++) n += tilesAt(z);
  return n;
}

/** A source image's shape, as the tiler sees it. */
export interface SourceShape {
  width: number;
  height: number;
}

/**
 * The whole plan for a source: the level to stop at and the tile count.
 * An equirectangular source must be 2:1; anything else is a projection the
 * tiler cannot cut without reprojecting, so it is refused rather than stretched.
 */
export function planPyramid(source: SourceShape, maxLevelOverride?: number): {
  maxLevel: number;
  total: number;
} {
  if (!isEquirectangular(source)) {
    throw new RangeError(
      `source is ${source.width}x${source.height}; an equirectangular image must be 2:1 (got ${(
        source.width / source.height
      ).toFixed(4)})`,
    );
  }
  const maxLevel = maxLevelOverride ?? maxLevelForWidth(source.width);
  if (maxLevelOverride !== undefined) checkLevel(maxLevelOverride);
  return { maxLevel, total: totalTiles(maxLevel) };
}

/** True when the image is close enough to 2:1 to be a plate carree map. */
export function isEquirectangular(source: SourceShape): boolean {
  if (source.width <= 0 || source.height <= 0) return false;
  return Math.abs(source.width / source.height - 2) < 1e-6;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
