import { describe, expect, it } from 'vitest';
import {
  TILE_SIZE,
  columnsAt,
  isEquirectangular,
  latToTileY,
  levelHeight,
  levelWidth,
  lonToTileX,
  maxLevelForWidth,
  pixelWindow,
  planPyramid,
  rowsAt,
  tileBounds,
  tileCenter,
  tileForLonLat,
  tilesAt,
  tilesForLevel,
  totalTiles,
} from '../../../tools/atlas/tiles';

describe('atlas tile geometry', () => {
  it('lays level z out as 2^(z+1) columns by 2^z rows', () => {
    expect([columnsAt(0), rowsAt(0), tilesAt(0)]).toEqual([2, 1, 2]);
    expect([columnsAt(1), rowsAt(1), tilesAt(1)]).toEqual([4, 2, 8]);
    expect([columnsAt(3), rowsAt(3), tilesAt(3)]).toEqual([16, 8, 128]);
    expect(tilesAt(4)).toBe(512);
  });

  it('keeps every level 2:1 so the pyramid stays square-tiled', () => {
    for (let z = 0; z <= 6; z++) {
      expect(levelWidth(z)).toBe(columnsAt(z) * TILE_SIZE);
      expect(levelHeight(z) * 2).toBe(levelWidth(z));
    }
    expect(levelWidth(0)).toBe(1024);
    expect(levelHeight(0)).toBe(512);
  });

  it('counts a whole pyramid as the sum of its levels', () => {
    expect(totalTiles(0)).toBe(2);
    expect(totalTiles(1)).toBe(10);
    expect(totalTiles(2)).toBe(42);
    expect(totalTiles(4)).toBe(682);
  });

  it('lists every tile of a level exactly once', () => {
    const lvl = tilesForLevel(2);
    expect(lvl).toHaveLength(32);
    expect(new Set(lvl.map((t) => `${t.z}/${t.x}/${t.y}`)).size).toBe(32);
    expect(lvl[0]).toEqual({ z: 2, x: 0, y: 0 });
    expect(lvl[lvl.length - 1]).toEqual({ z: 2, x: 7, y: 3 });
  });

  it('stops at the deepest level the source can fill', () => {
    expect(maxLevelForWidth(1024)).toBe(0);
    expect(maxLevelForWidth(2048)).toBe(1);
    expect(maxLevelForWidth(3600)).toBe(1);
    expect(maxLevelForWidth(4096)).toBe(2);
    expect(maxLevelForWidth(8192)).toBe(3);
    expect(maxLevelForWidth(13500)).toBe(3);
    expect(maxLevelForWidth(21600)).toBe(4);
    expect(maxLevelForWidth(92160)).toBe(6);
  });

  it('refuses a source too small to make a level 0 tile', () => {
    expect(() => maxLevelForWidth(1023)).toThrow(RangeError);
  });

  it('maps longitude -180..180 across the columns', () => {
    expect(lonToTileX(-180, 0)).toBe(0);
    expect(lonToTileX(-0.001, 0)).toBe(0);
    expect(lonToTileX(0, 0)).toBe(1);
    expect(lonToTileX(179.999, 0)).toBe(1);
    expect(lonToTileX(0, 2)).toBe(4);
    expect(lonToTileX(-90, 2)).toBe(2);
    expect(lonToTileX(90, 2)).toBe(6);
  });

  it('clamps longitude past the antimeridian into the last column', () => {
    expect(lonToTileX(180, 2)).toBe(7);
    expect(lonToTileX(540, 1)).toBe(3);
    expect(lonToTileX(-540, 1)).toBe(0);
  });

  it('maps latitude 90..-90 down the rows, north first', () => {
    expect(latToTileY(90, 0)).toBe(0);
    expect(latToTileY(89.999, 0)).toBe(0);
    expect(latToTileY(0, 0)).toBe(0);
    expect(latToTileY(-0.001, 0)).toBe(0);
    expect(latToTileY(-90, 0)).toBe(0);
    expect(latToTileY(0, 2)).toBe(2);
    expect(latToTileY(45, 2)).toBe(1);
    expect(latToTileY(-45, 2)).toBe(3);
  });

  it('clamps latitude past the poles', () => {
    expect(latToTileY(95, 3)).toBe(0);
    expect(latToTileY(-95, 3)).toBe(7);
    expect(latToTileY(-90, 3)).toBe(7);
  });

  it('gives a tile exact degree edges', () => {
    expect(tileBounds(0, 0, 0)).toEqual({ west: -180, south: -90, east: 0, north: 90 });
    expect(tileBounds(0, 1, 0)).toEqual({ west: 0, south: -90, east: 180, north: 90 });
    expect(tileBounds(1, 0, 0)).toEqual({ west: -180, south: 0, east: -90, north: 90 });
    expect(tileBounds(1, 3, 1)).toEqual({ west: 90, south: -90, east: 180, north: 0 });
    expect(tileCenter(0, 1, 0)).toEqual([90, 0]);
  });

  it('puts a point inside the bounds of its own tile at every level', () => {
    const points: Array<[number, number]> = [
      [-180, 90],
      [0, 0],
      [12.5, 41.9],
      [-122.4, 37.8],
      [179.99, -89.99],
      [-73.9, -40.1],
      [151.2, -33.9],
    ];
    for (let z = 0; z <= 5; z++) {
      for (const [lon, lat] of points) {
        const t = tileForLonLat(lon, lat, z);
        const b = tileBounds(z, t.x, t.y);
        expect(lon).toBeGreaterThanOrEqual(b.west);
        expect(lon).toBeLessThanOrEqual(b.east);
        expect(lat).toBeGreaterThanOrEqual(b.south);
        expect(lat).toBeLessThanOrEqual(b.north);
        expect(b.west).toBeGreaterThanOrEqual(-180);
        expect(b.east).toBeLessThanOrEqual(180);
        expect(b.south).toBeGreaterThanOrEqual(-90);
        expect(b.north).toBeLessThanOrEqual(90);
      }
    }
  });

  it('splits a tile into exactly four children', () => {
    const parent = tileForLonLat(12.5, 41.9, 2);
    const child = tileForLonLat(12.5, 41.9, 3);
    expect(Math.floor(child.x / 2)).toBe(parent.x);
    expect(Math.floor(child.y / 2)).toBe(parent.y);
    expect([parent.x * 2, parent.x * 2 + 1]).toContain(child.x);
    expect([parent.y * 2, parent.y * 2 + 1]).toContain(child.y);
  });

  it('selects source pixels that tile the image without gaps or overlap', () => {
    const w = 21600;
    const h = 10800;
    for (let z = 0; z <= 3; z++) {
      let covered = 0;
      for (let x = 0; x < columnsAt(z); x++) {
        const win = pixelWindow(z, x, 0, w, h);
        expect(win.left).toBe(covered);
        expect(win.width).toBeGreaterThan(0);
        covered += win.width;
      }
      expect(covered).toBe(w);

      let rows = 0;
      for (let y = 0; y < rowsAt(z); y++) {
        const win = pixelWindow(z, 0, y, w, h);
        expect(win.top).toBe(rows);
        expect(win.height).toBeGreaterThan(0);
        rows += win.height;
      }
      expect(rows).toBe(h);
    }
  });

  it('gives a 2:1 source square 512 px windows at the top level', () => {
    const win = pixelWindow(0, 0, 0, 1024, 512);
    expect(win).toEqual({ left: 0, top: 0, width: 512, height: 512 });
    const win2 = pixelWindow(0, 1, 0, 1024, 512);
    expect(win2).toEqual({ left: 512, top: 0, width: 512, height: 512 });
  });

  it('never returns a zero-sized window for a small source', () => {
    const win = pixelWindow(2, 7, 3, 1024, 512);
    expect(win.width).toBeGreaterThanOrEqual(1);
    expect(win.height).toBeGreaterThanOrEqual(1);
    expect(win.left + win.width).toBe(1024);
    expect(win.top + win.height).toBe(512);
  });

  it('plans a pyramid and refuses an image that is not 2:1', () => {
    expect(planPyramid({ width: 21600, height: 10800 })).toEqual({ maxLevel: 4, total: 682 });
    expect(planPyramid({ width: 3600, height: 1800 })).toEqual({ maxLevel: 1, total: 10 });
    expect(planPyramid({ width: 3600, height: 1800 }, 3)).toEqual({ maxLevel: 3, total: 170 });
    expect(isEquirectangular({ width: 8192, height: 4096 })).toBe(true);
    expect(isEquirectangular({ width: 4096, height: 4096 })).toBe(false);
    expect(() => planPyramid({ width: 4096, height: 4096 })).toThrow(/2:1/);
    expect(() => planPyramid({ width: 7200, height: 3600 }, -1)).toThrow(RangeError);
  });
});
