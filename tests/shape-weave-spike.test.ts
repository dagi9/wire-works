import { deflateSync, crc32 as nodeCrc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { solveShapeWeave } from '../src/features/weave/engine/geometry/shapeWeave';
import { pathSample, type Path3D, type Vec3 } from '../src/features/weave/engine/geometry/path3d';
import type { ShapeOutline } from '../src/features/weave/engine/geometry/outline';
import type { InterlaceMatrix } from '../src/features/weave/engine/matrix/types';

/** A tiny raster canvas so the geometry can be looked at. */
class Canvas {
  readonly data: Uint8Array;

  constructor(readonly width: number, readonly height: number) {
    this.data = new Uint8Array(width * height * 4);
  }

  clear(r: number, g: number, b: number): void {
    for (let i = 0; i < this.data.length; i += 4) {
      this.data[i] = r;
      this.data[i + 1] = g;
      this.data[i + 2] = b;
      this.data[i + 3] = 255;
    }
  }

  blend(x: number, y: number, r: number, g: number, b: number, alpha: number): void {
    if (alpha <= 0 || x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const index = (y * this.width + x) * 4;
    const a = Math.min(1, alpha);
    this.data[index] = Math.round(this.data[index] * (1 - a) + r * a);
    this.data[index + 1] = Math.round(this.data[index + 1] * (1 - a) + g * a);
    this.data[index + 2] = Math.round(this.data[index + 2] * (1 - a) + b * a);
    this.data[index + 3] = 255;
  }

  line(from: Vec3, to: Vec3, widthMm: number, colour: [number, number, number]): void {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    const radius = widthMm / 2;
    const minX = Math.floor(Math.min(from.x, to.x) - radius - 1);
    const maxX = Math.ceil(Math.max(from.x, to.x) + radius + 1);
    const minY = Math.floor(Math.min(from.y, to.y) - radius - 1);
    const maxY = Math.ceil(Math.max(from.y, to.y) + radius + 1);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const t = length > 0 ? Math.max(0, Math.min(1, ((px - from.x) * dx + (py - from.y) * dy) / (length * length))) : 0;
        const distance = Math.hypot(px - (from.x + dx * t), py - (from.y + dy * t));
        const alpha = Math.max(0, Math.min(1, radius + 0.5 - distance));
        if (alpha > 0) this.blend(x, y, colour[0], colour[1], colour[2], alpha);
      }
    }
  }

  dot(at: Vec3, radiusMm: number, colour: [number, number, number]): void {
    const minX = Math.floor(at.x - radiusMm - 1);
    const maxX = Math.ceil(at.x + radiusMm + 1);
    const minY = Math.floor(at.y - radiusMm - 1);
    const maxY = Math.ceil(at.y + radiusMm + 1);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const distance = Math.hypot(x + 0.5 - at.x, y + 0.5 - at.y);
        const alpha = Math.max(0, Math.min(1, radiusMm + 0.5 - distance));
        if (alpha > 0) this.blend(x, y, colour[0], colour[1], colour[2], alpha);
      }
    }
  }

  toPng(): Buffer {
    const stride = this.width * 4;
    const raw = Buffer.alloc((stride + 1) * this.height);
    for (let y = 0; y < this.height; y++) {
      raw[y * (stride + 1)] = 0;
      Buffer.from(this.data.buffer, y * stride, stride).copy(raw, y * (stride + 1) + 1);
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.width, 0);
    ihdr.writeUInt32BE(this.height, 4);
    ihdr[8] = 8;
    ihdr[9] = 6;
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      pngChunk('IHDR', ihdr),
      pngChunk('IDAT', deflateSync(raw)),
      pngChunk('IEND', Buffer.alloc(0))
    ]);
  }
}

function crc32(data: Buffer): number {
  if (typeof nodeCrc32 === 'function') return nodeCrc32(data) >>> 0;
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

type Projection = (point: Vec3) => { x: number; y: number };

function isometric(): Projection {
  const cos = Math.cos(Math.PI / 6);
  const sin = Math.sin(Math.PI / 6);
  return (point) => ({ x: (point.x - point.y) * cos, y: (point.x + point.y) * sin - point.z });
}

function plan(): Projection {
  return (point) => ({ x: point.x, y: point.y });
}

/** Draw a solved weave into a canvas. */
function draw(
  weave: ReturnType<typeof solveShapeWeave>,
  projection: Projection,
  width: number,
  height: number,
  scale: number
): Canvas {
  const canvas = new Canvas(width, height);
  canvas.clear(18, 20, 26);
  const baseColours: [number, number, number][] = [
    [86, 132, 194],
    [64, 104, 160],
    [44, 78, 126]
  ];
  for (const strand of weave.strands) {
    const samples = pathSample(strand.path, Math.max(12, Math.ceil(strand.lengthMm * 2)));
    const colour: [number, number, number] =
      strand.role === 'base' ? baseColours[strand.index % baseColours.length] : [232, 146, 62];
    for (let i = 0; i + 1 < samples.length; i++) {
      const a = projection(samples[i]);
      const b = projection(samples[i + 1]);
      canvas.line(
        { x: width / 2 + a.x * scale, y: height / 2 + a.y * scale, z: 0 },
        { x: width / 2 + b.x * scale, y: height / 2 + b.y * scale, z: 0 },
        Math.max(1.2, strand.wireDiameterMm * scale),
        colour
      );
    }
  }
  for (const crossing of weave.crossings) {
    const at = projection({ x: crossing.xMm, y: crossing.yMm, z: crossing.zMm });
    canvas.dot(
      { x: width / 2 + at.x * scale, y: height / 2 + at.y * scale, z: 0 },
      Math.max(1, 0.45 * scale),
      crossing.warpOver ? [250, 235, 190] : [30, 30, 36]
    );
  }
  return canvas;
}

function circleOutline(radiusMm: number): ShapeOutline {
  return {
    segments: [{ kind: 'arc', center: { x: 0, y: 0 }, radiusMm, startAngleRad: 0, sweepAngleRad: Math.PI * 2 }]
  };
}

function plainWeave(stations: number, baseWires: number): InterlaceMatrix {
  const rows: string[] = [];
  for (let station = 0; station < stations; station++) {
    let row = '';
    for (let end = 0; end < baseWires; end++) row += (station + end) % 2 === 0 ? 'U' : 'D';
    rows.push(row);
  }
  return { pickCount: stations, endCount: baseWires, rows };
}

/**
 * Where the pictures go.
 *
 * The spike is a look-at-the-geometry harness: it draws the bundle and the
 * nested rings so they can be read as pictures. The pictures land outside the
 * repository, so running the tests never leaves anything behind.
 */
const OUT_DIR = process.env.SHAPE_WEAVE_SPIKE_DIR ?? join(tmpdir(), 'koko-shape-weave');

describe('shape weave — geometry spike', () => {
  it('draws the threaded bundle and the nested rings', () => {
    mkdirSync(OUT_DIR, { recursive: true });
    const outline = circleOutline(20);
    const matrix = plainWeave(12, 3);
    const params = {
      outline,
      baseWireMm: 1,
      weaveWireMm: 0.8,
      bendFactor: 2,
      clearanceMm: 0.05,
      tailMm: 4
    };

    const threading = solveShapeWeave(matrix, { ...params, mode: 'threading' });
    const crossing = solveShapeWeave(matrix, { ...params, mode: 'crossing' });

    writeFileSync(join(OUT_DIR, 'threading-iso.png'), draw(threading, isometric(), 900, 900, 13).toPng());
    writeFileSync(join(OUT_DIR, 'crossing-iso.png'), draw(crossing, isometric(), 900, 900, 13).toPng());
    writeFileSync(join(OUT_DIR, 'crossing-plan.png'), draw(crossing, plan(), 900, 900, 13).toPng());

    const report = {
      threading: {
        strands: threading.strands.length,
        crossings: threading.crossings.length,
        outlineLengthMm: threading.outlineLengthMm,
        stationPitchMm: threading.stationPitchMm,
        stackHeightMm: threading.stackHeightMm,
        bend: threading.transitionBendFactor,
        diagnostics: threading.diagnostics,
        pickLengths: threading.strands.filter((s) => s.role === 'weft').map((s) => Number(s.lengthMm.toFixed(3)))
      },
      crossing: {
        strands: crossing.strands.length,
        crossings: crossing.crossings.length,
        bundleWidthMm: crossing.bundleWidthMm,
        bend: crossing.transitionBendFactor,
        diagnostics: crossing.diagnostics,
        pickLengths: crossing.strands.filter((s) => s.role === 'weft').map((s) => Number(s.lengthMm.toFixed(3)))
      }
    };
    writeFileSync(join(OUT_DIR, 'report.json'), JSON.stringify(report, null, 2));
    console.log(
      `shape weave spike: ${report.threading.strands} strands, ${report.threading.crossings} crossings, pictures in ${OUT_DIR}`
    );
    expect(threading.strands.length).toBeGreaterThan(0);
  });
});
