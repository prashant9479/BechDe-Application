import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { PNG } from 'npm:pngjs@7';
import * as jpegNs from 'npm:jpeg-js@0.4.4';

type StudioPresetId = 'studio_white' | 'soft_gray' | 'warm_desk' | 'teal_spotlight';

interface DecodedRgba {
  width: number;
  height: number;
  data: Uint8Array;
}

interface SubjectGuidance {
  box2d: [number, number, number, number]; // [ymin, xmin, ymax, xmax] normalized 0..1000
  fgPoints: [number, number][]; // [y, x] normalized 0..1000
  bgPoints: [number, number][]; // [y, x] normalized 0..1000
  provider: string;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

const PRESET_CONFIG: Record<
  StudioPresetId,
  {
    promptBackdrop: string;
    topRgb: [number, number, number];
    bottomRgb: [number, number, number];
    glowRgb: [number, number, number];
  }
> = {
  studio_white: {
    promptBackdrop:
      'clean bright pure white seamless e-commerce photography studio sweep with soft natural contact shadow underneath',
    topRgb: [255, 255, 255],
    bottomRgb: [236, 241, 246],
    glowRgb: [255, 255, 255],
  },
  soft_gray: {
    promptBackdrop:
      'minimal neutral matte light-gray photography studio backdrop with balanced diffused lighting and soft shadow',
    topRgb: [241, 245, 249],
    bottomRgb: [203, 213, 225],
    glowRgb: [255, 255, 255],
  },
  warm_desk: {
    promptBackdrop:
      'warm sunlit minimalist cream-and-sand tabletop studio surface with soft natural shadow and clean blurred backdrop',
    topRgb: [254, 243, 199],
    bottomRgb: [245, 214, 167],
    glowRgb: [255, 251, 235],
  },
  teal_spotlight: {
    promptBackdrop:
      'sleek deep dark-teal luxury product showcase spotlight gradient with soft radial center glow',
    topRgb: [0, 62, 69],
    bottomRgb: [0, 24, 28],
    glowRgb: [35, 229, 219],
  },
};

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  const clean = base64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function assertSafeImageDimensions(width: number, height: number) {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    width > 2500 ||
    height > 2500 ||
    width * height > 6_250_000
  ) {
    throw new Error('Image dimensions exceed allowed safety bounds (max 2500x2500).');
  }
}

function decodeInputImage(bytes: Uint8Array): DecodedRgba {
  const isPng =
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47;

  if (isPng) {
    if (bytes.length >= 24 && bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      assertSafeImageDimensions(view.getUint32(16, false), view.getUint32(20, false));
    }
    const png = PNG.sync.read(bytes);
    assertSafeImageDimensions(png.width, png.height);
    return { width: png.width, height: png.height, data: new Uint8Array(png.data) };
  }

  const jpegMod = jpegNs as unknown as {
    decode?: (data: Uint8Array, opts: { useTArray: boolean; formatAsRGBA: boolean }) => {
      width: number;
      height: number;
      data: Uint8Array;
    };
    default?: {
      decode?: (data: Uint8Array, opts: { useTArray: boolean; formatAsRGBA: boolean }) => {
        width: number;
        height: number;
        data: Uint8Array;
      };
    };
  };
  const decodeFn = jpegMod.decode ?? jpegMod.default?.decode;
  if (!decodeFn) {
    throw new Error('JPEG decoder unavailable.');
  }
  const decoded = decodeFn(bytes, { useTArray: true, formatAsRGBA: true });
  assertSafeImageDimensions(decoded.width, decoded.height);
  return {
    width: decoded.width,
    height: decoded.height,
    data: new Uint8Array(decoded.data),
  };
}

/**
 * Alpha-composites exact untouched foreground pixels using an alpha array (0..255) over a radial studio backdrop.
 * Zero pixel alteration to opaque subject pixels.
 */
function compositeRgbaAndAlphaOnStudioPng(
  src: DecodedRgba,
  alphaValues: Uint8Array,
  preset: StudioPresetId
): string {
  const { width, height, data } = src;
  const cfg = PRESET_CONFIG[preset];
  const out = new PNG({ width, height });

  const cx = width / 2;
  const cy = height * 0.46;
  const maxDist = Math.hypot(cx, cy) || 1;
  const shadowOffsetY = Math.max(8, Math.round(height * 0.018));

  for (let y = 0; y < height; y++) {
    const tY = y / Math.max(height - 1, 1);
    for (let x = 0; x < width; x++) {
      const pIdx = y * width + x;
      const rgbaIdx = pIdx * 4;
      const alpha = alphaValues[pIdx] / 255;

      const d = Math.hypot(x - cx, y - cy) / maxDist;
      const radialGlow = Math.max(0, 1 - d * 1.15) * 0.28;

      const bgR = cfg.topRgb[0] * (1 - tY) + cfg.bottomRgb[0] * tY;
      const bgG = cfg.topRgb[1] * (1 - tY) + cfg.bottomRgb[1] * tY;
      const bgB = cfg.topRgb[2] * (1 - tY) + cfg.bottomRgb[2] * tY;

      const studioR = Math.min(255, bgR * (1 - radialGlow) + cfg.glowRgb[0] * radialGlow);
      const studioG = Math.min(255, bgG * (1 - radialGlow) + cfg.glowRgb[1] * radialGlow);
      const studioB = Math.min(255, bgB * (1 - radialGlow) + cfg.glowRgb[2] * radialGlow);

      let shadowAlpha = 0;
      if (alpha < 0.9 && y > shadowOffsetY) {
        const aboveAlpha = alphaValues[(y - shadowOffsetY) * width + x] / 255;
        if (aboveAlpha > 0.35) {
          shadowAlpha = 0.14 * aboveAlpha * (1 - alpha);
        }
      }

      const shadowedR = studioR * (1 - shadowAlpha);
      const shadowedG = studioG * (1 - shadowAlpha);
      const shadowedB = studioB * (1 - shadowAlpha);

      out.data[rgbaIdx] = Math.round(data[rgbaIdx] * alpha + shadowedR * (1 - alpha));
      out.data[rgbaIdx + 1] = Math.round(data[rgbaIdx + 1] * alpha + shadowedG * (1 - alpha));
      out.data[rgbaIdx + 2] = Math.round(data[rgbaIdx + 2] * alpha + shadowedB * (1 - alpha));
      out.data[rgbaIdx + 3] = 255;
    }
  }

  const buf = PNG.sync.write(out);
  return uint8ToBase64(new Uint8Array(buf));
}

function compositeForegroundOnStudioPng(cutoutBytes: Uint8Array, preset: StudioPresetId): string {
  const src = PNG.sync.read(cutoutBytes);
  const pixelCount = src.width * src.height;
  const alphaValues = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    alphaValues[i] = src.data[i * 4 + 3];
  }
  return compositeRgbaAndAlphaOnStudioPng(
    { width: src.width, height: src.height, data: new Uint8Array(src.data) },
    alphaValues,
    preset
  );
}

function downsampleRgba(src: DecodedRgba, maxDim = 240): DecodedRgba {
  const scale = Math.min(1, maxDim / Math.max(src.width, src.height));
  const w = Math.max(24, Math.round(src.width * scale));
  const h = Math.max(24, Math.round(src.height * scale));
  const out = new Uint8Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    const sy = Math.min(src.height - 1, Math.floor(((y + 0.5) * src.height) / h));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(src.width - 1, Math.floor(((x + 0.5) * src.width) / w));
      const sIdx = (sy * src.width + sx) * 4;
      const dIdx = (y * w + x) * 4;
      out[dIdx] = src.data[sIdx];
      out[dIdx + 1] = src.data[sIdx + 1];
      out[dIdx + 2] = src.data[sIdx + 2];
      out[dIdx + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}

function collectCentroids(
  data: Uint8Array,
  indices: number[],
  maxSamples = 400,
  k = 8
): [number, number, number][] {
  if (indices.length === 0) return [];
  const step = Math.max(1, Math.floor(indices.length / maxSamples));
  const samples: [number, number, number][] = [];
  for (let i = 0; i < indices.length; i += step) {
    const p = indices[i] * 4;
    samples.push([data[p], data[p + 1], data[p + 2]]);
  }
  if (samples.length <= k) return samples;

  const centroids: [number, number, number][] = [];
  for (let c = 0; c < k; c++) {
    const idx = Math.min(samples.length - 1, Math.floor((c * samples.length) / k));
    centroids.push([...samples[idx]]);
  }

  for (let iter = 0; iter < 5; iter++) {
    const sumR = new Float64Array(k);
    const sumG = new Float64Array(k);
    const sumB = new Float64Array(k);
    const counts = new Int32Array(k);

    for (let s = 0; s < samples.length; s++) {
      const [r, g, b] = samples[s];
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const dr = r - centroids[c][0];
        const dg = g - centroids[c][1];
        const db = b - centroids[c][2];
        const d = dr * dr + dg * dg + db * db;
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      sumR[best] += r;
      sumG[best] += g;
      sumB[best] += b;
      counts[best]++;
    }

    for (let c = 0; c < k; c++) {
      if (counts[c] > 0) {
        centroids[c] = [
          sumR[c] / counts[c],
          sumG[c] / counts[c],
          sumB[c] / counts[c],
        ];
      }
    }
  }
  return centroids;
}

function minColorDistSq(
  r: number,
  g: number,
  b: number,
  centroids: [number, number, number][]
): number {
  if (centroids.length === 0) return 195075;
  let best = Infinity;
  for (let c = 0; c < centroids.length; c++) {
    const dr = r - centroids[c][0];
    const dg = g - centroids[c][1];
    const db = b - centroids[c][2];
    const d = dr * dr + dg * dg + db * db;
    if (d < best) best = d;
  }
  return best;
}

/**
 * Combines Gemini Vision spatial grounding (subject box + FG/BG seed points) with
 * fast multi-centroid color likelihood, edge-weighted geodesic barrier flood, and
 * iterative Potts smoothness + joint-bilateral upsampling to produce crisp product cutouts
 * while keeping every subject pixel 100% unchanged.
 */
function buildSubjectLockStudioImage(
  src: DecodedRgba,
  guidance: SubjectGuidance,
  preset: StudioPresetId
): string {
  const work = downsampleRgba(src, 220);
  const { width: w, height: h, data } = work;
  const n = w * h;

  const [yMinN, xMinN, yMaxN, xMaxN] = guidance.box2d;
  const padX = Math.max(0.03, (xMaxN - xMinN) / 1000 * 0.04);
  const padY = Math.max(0.03, (yMaxN - yMinN) / 1000 * 0.04);

  const bx0 = Math.max(0, Math.floor((xMinN / 1000 - padX) * w));
  const by0 = Math.max(0, Math.floor((yMinN / 1000 - padY) * h));
  const bx1 = Math.min(w - 1, Math.ceil((xMaxN / 1000 + padX) * w));
  const by1 = Math.min(h - 1, Math.ceil((yMaxN / 1000 + padY) * h));

  const bgIndices: number[] = [];
  const fgIndices: number[] = [];
  const seedState = new Int8Array(n); // -1 = sure BG, 1 = sure FG, 0 = unknown

  // Outer box & image border seeds -> sure background
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const isOutsideBox = x < bx0 || x > bx1 || y < by0 || y > by1;
      const isFrameEdge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      if (isOutsideBox || isFrameEdge) {
        seedState[idx] = -1;
        bgIndices.push(idx);
      }
    }
  }

  // Gemini background hint points
  const bgRad = Math.max(2, Math.round(Math.min(w, h) * 0.02));
  for (const [pyN, pxN] of guidance.bgPoints) {
    const cx = Math.min(w - 1, Math.max(0, Math.round((pxN / 1000) * (w - 1))));
    const cy = Math.min(h - 1, Math.max(0, Math.round((pyN / 1000) * (h - 1))));
    for (let dy = -bgRad; dy <= bgRad; dy++) {
      for (let dx = -bgRad; dx <= bgRad; dx++) {
        if (dx * dx + dy * dy > bgRad * bgRad) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
          const idx = ny * w + nx;
          seedState[idx] = -1;
          bgIndices.push(idx);
        }
      }
    }
  }

  // Gemini foreground hint points (or box center core fallback)
  const fgPts: [number, number][] =
    guidance.fgPoints.length > 0
      ? guidance.fgPoints
      : [
          [(yMinN + yMaxN) / 2, (xMinN + xMaxN) / 2],
          [yMinN * 0.35 + yMaxN * 0.65, xMinN * 0.4 + xMaxN * 0.6],
          [yMinN * 0.65 + yMaxN * 0.35, xMinN * 0.6 + xMaxN * 0.4],
        ];

  const fgRad = Math.max(3, Math.round(Math.min(w, h) * 0.03));
  for (const [pyN, pxN] of fgPts) {
    const cx = Math.min(bx1, Math.max(bx0, Math.round((pxN / 1000) * (w - 1))));
    const cy = Math.min(by1, Math.max(by0, Math.round((pyN / 1000) * (h - 1))));
    for (let dy = -fgRad; dy <= fgRad; dy++) {
      for (let dx = -fgRad; dx <= fgRad; dx++) {
        if (dx * dx + dy * dy > fgRad * fgRad) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx > 0 && nx < w - 1 && ny > 0 && ny < h - 1) {
          const idx = ny * w + nx;
          if (seedState[idx] !== -1) {
            seedState[idx] = 1;
            fgIndices.push(idx);
          }
        }
      }
    }
  }

  const bgCentroids = collectCentroids(data, bgIndices, 450, 10);
  const fgCentroids = collectCentroids(data, fgIndices, 450, 10);

  // Edge-weighted Geodesic Background Barrier Flood (4 sweeps: TL->BR, BR->TL, TR->BL, BL->TR)
  const geoDist = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    geoDist[i] = seedState[i] === -1 ? 0 : 1e6;
  }

  const stepRelax = (idx: number, nbIdx: number) => {
    const p = idx * 4;
    const q = nbIdx * 4;
    const dr = data[p] - data[q];
    const dg = data[p + 1] - data[q + 1];
    const db = data[p + 2] - data[q + 2];
    const edgeCost = Math.sqrt(dr * dr + dg * dg + db * db);
    const dBg = minColorDistSq(data[p], data[p + 1], data[p + 2], bgCentroids);
    const dFg = minColorDistSq(data[p], data[p + 1], data[p + 2], fgCentroids);
    const colorPenalty = dFg < dBg * 0.72 ? 12 : 0.4;
    const cand = geoDist[nbIdx] + edgeCost + colorPenalty;
    if (cand < geoDist[idx]) geoDist[idx] = cand;
  };

  for (let pass = 0; pass < 3; pass++) {
    for (let y = 1; y < h; y++) {
      for (let x = 1; x < w; x++) {
        const idx = y * w + x;
        if (seedState[idx] === -1) continue;
        stepRelax(idx, idx - 1);
        stepRelax(idx, idx - w);
      }
    }
    for (let y = h - 2; y >= 0; y--) {
      for (let x = w - 2; x >= 0; x--) {
        const idx = y * w + x;
        if (seedState[idx] === -1) continue;
        stepRelax(idx, idx + 1);
        stepRelax(idx, idx + w);
      }
    }
  }

  // Unary FG likelihood + iterative Potts MRF refinement
  const unary = new Float32Array(n);
  const mask = new Float32Array(n);
  const boxCx = (bx0 + bx1) / 2;
  const boxCy = (by0 + by1) / 2;
  const boxRx = Math.max(1, (bx1 - bx0) / 2);
  const boxRy = Math.max(1, (by1 - by0) / 2);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (seedState[idx] === -1) {
        unary[idx] = -10;
        mask[idx] = 0;
        continue;
      }
      if (seedState[idx] === 1) {
        unary[idx] = 10;
        mask[idx] = 1;
        continue;
      }
      const p = idx * 4;
      const dBg = Math.sqrt(minColorDistSq(data[p], data[p + 1], data[p + 2], bgCentroids));
      const dFg = Math.sqrt(minColorDistSq(data[p], data[p + 1], data[p + 2], fgCentroids));
      const normD = Math.hypot((x - boxCx) / boxRx, (y - boxCy) / boxRy);
      const spatialBias = Math.max(-1.2, 0.9 - normD * 1.1);
      const geoBias = geoDist[idx] > 85 ? 1.15 : -0.65;
      const score = ((dBg - dFg) / 42) + spatialBias + geoBias;
      unary[idx] = score;
      mask[idx] = score > 0 ? 1 : 0;
    }
  }

  const nextMask = new Float32Array(n);
  const edgeBeta = 1 / 900;
  for (let iter = 0; iter < 6; iter++) {
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (seedState[idx] === -1) {
          nextMask[idx] = 0;
          continue;
        }
        if (seedState[idx] === 1) {
          nextMask[idx] = 1;
          continue;
        }
        const p = idx * 4;
        const nbs = [idx - 1, idx + 1, idx - w, idx + w];
        let smoothForce = 0;
        for (let k = 0; k < 4; k++) {
          const qIdx = nbs[k];
          const q = qIdx * 4;
          const dr = data[p] - data[q];
          const dg = data[p + 1] - data[q + 1];
          const db = data[p + 2] - data[q + 2];
          const wPair = 1.4 * Math.exp(-(dr * dr + dg * dg + db * db) * edgeBeta);
          smoothForce += wPair * (mask[qIdx] > 0.5 ? 1 : -1);
        }
        nextMask[idx] = unary[idx] + smoothForce > 0 ? 1 : 0;
      }
    }
    mask.set(nextMask);
  }

  // Fallback check: ensure reasonable subject area wasn't wiped out
  let fgCount = 0;
  for (let i = 0; i < n; i++) {
    if (mask[i] > 0.5) fgCount++;
  }
  if (fgCount < n * 0.04) {
    for (let y = by0; y <= by1; y++) {
      for (let x = bx0; x <= bx1; x++) {
        const normD = Math.hypot((x - boxCx) / boxRx, (y - boxCy) / boxRy);
        if (normD <= 0.85) mask[y * w + x] = 1;
      }
    }
  }

  // Joint-bilateral upsampling from coarse mask (w x h) to full resolution (src.width x src.height)
  const fullW = src.width;
  const fullH = src.height;
  const alphaFull = new Uint8Array(fullW * fullH);
  const colorSigmaSq = 28 * 28;

  for (let y = 0; y < fullH; y++) {
    const gy = (y + 0.5) * (h / fullH) - 0.5;
    const y0 = Math.max(0, Math.min(h - 1, Math.floor(gy)));
    const y1 = Math.max(0, Math.min(h - 1, y0 + 1));
    const fy = Math.max(0, Math.min(1, gy - y0));

    for (let x = 0; x < fullW; x++) {
      const gx = (x + 0.5) * (w / fullW) - 0.5;
      const x0 = Math.max(0, Math.min(w - 1, Math.floor(gx)));
      const x1 = Math.max(0, Math.min(w - 1, x0 + 1));
      const fx = Math.max(0, Math.min(1, gx - x0));

      const fIdx = (y * fullW + x) * 4;
      const fr = src.data[fIdx];
      const fg = src.data[fIdx + 1];
      const fb = src.data[fIdx + 2];

      const corners: [number, number][] = [
        [y0 * w + x0, (1 - fx) * (1 - fy)],
        [y0 * w + x1, fx * (1 - fy)],
        [y1 * w + x0, (1 - fx) * fy],
        [y1 * w + x1, fx * fy],
      ];

      let wSum = 0;
      let aSum = 0;
      for (let c = 0; c < 4; c++) {
        const [cIdx, spW] = corners[c];
        const cp = cIdx * 4;
        const dr = fr - data[cp];
        const dg = fg - data[cp + 1];
        const db = fb - data[cp + 2];
        const colW = Math.exp(-(dr * dr + dg * dg + db * db) / (2 * colorSigmaSq));
        const wt = (spW + 0.02) * (colW + 0.01);
        wSum += wt;
        aSum += wt * mask[cIdx];
      }

      const rawAlpha = wSum > 0 ? aSum / wSum : 0;
      const sharp = Math.max(0, Math.min(1, (rawAlpha - 0.32) / 0.36));
      alphaFull[y * fullW + x] = Math.round(sharp * 255);
    }
  }

  return compositeRgbaAndAlphaOnStudioPng(src, alphaFull, preset);
}

async function locateSubjectWithGemini(
  geminiKey: string | undefined,
  cleanBase64: string,
  mimeType: string,
  categoryHint: string
): Promise<SubjectGuidance> {
  const fallback: SubjectGuidance = {
    box2d: [110, 110, 890, 890],
    fgPoints: [
      [500, 500],
      [420, 460],
      [560, 540],
      [460, 550],
    ],
    bgPoints: [
      [35, 35],
      [35, 965],
      [965, 35],
      [965, 965],
    ],
    provider: 'local-saliency-subject-lock',
  };

  if (!geminiKey) return fallback;

  const prompt = `Detect the primary ${categoryHint || 'product'} being sold in this marketplace photograph.
Return ONLY JSON with integer normalized coordinates 0..1000:
{
  "box_2d": [ymin, xmin, ymax, xmax],
  "fg_points": [[y, x], ...],
  "bg_points": [[y, x], ...]
}
Rules:
- "box_2d": tight bounding box around the entire main product item.
- "fg_points": 6 points guaranteed strictly INSIDE the main product body.
- "bg_points": 6 points guaranteed strictly on the surrounding background/floor/wall outside the product.`;

  const models = ['gemini-3.5-flash-lite'];
  for (const model of models) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 18000);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          geminiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  { text: prompt },
                  { inlineData: { mimeType, data: cleanBase64 } },
                ],
              },
            ],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0,
            },
          }),
        }
      );
      clearTimeout(timer);
      if (!res.ok) continue;
      const json = await res.json();
      const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof rawText !== 'string') continue;
      const parsed = JSON.parse(rawText) as {
        box_2d?: number[] | number[][];
        fg_points?: number[][];
        bg_points?: number[][];
      };
      const rawBox = Array.isArray(parsed.box_2d?.[0])
        ? (parsed.box_2d[0] as number[])
        : (parsed.box_2d as number[] | undefined);
      if (Array.isArray(rawBox) && rawBox.length === 4) {
        const clamp = (v: number) => Math.max(0, Math.min(1000, Math.round(Number(v) || 0)));
        const y0 = clamp(rawBox[0]);
        const x0 = clamp(rawBox[1]);
        const y1 = Math.max(y0 + 50, clamp(rawBox[2]));
        const x1 = Math.max(x0 + 50, clamp(rawBox[3]));
        const fgPts = (parsed.fg_points ?? [])
          .filter((p) => Array.isArray(p) && p.length >= 2)
          .map((p): [number, number] => [clamp(p[0]), clamp(p[1])]);
        const bgPts = (parsed.bg_points ?? [])
          .filter((p) => Array.isArray(p) && p.length >= 2)
          .map((p): [number, number] => [clamp(p[0]), clamp(p[1])]);

        return {
          box2d: [y0, x0, Math.min(1000, y1), Math.min(1000, x1)],
          fgPoints: fgPts.length > 0 ? fgPts : fallback.fgPoints,
          bgPoints: bgPts.length > 0 ? bgPts : fallback.bgPoints,
          provider: `${model}-subject-lock`,
        };
      }
    } catch {
      // Try fallback cleanly
    }
  }
  return fallback;
}

async function tryRemoveBg(
  apiKey: string,
  imageBytes: Uint8Array,
  mimeType: string,
  preset: StudioPresetId
): Promise<{ enhancedBase64: string; mimeType: string; provider: string } | null> {
  try {
    const form = new FormData();
    form.append('image_file', new Blob([imageBytes], { type: mimeType }), 'product.jpg');
    form.append('size', 'auto');
    form.append('format', 'png');

    const res = await fetch('https://api.remove.bg/v1.0/removebg', {
      method: 'POST',
      headers: { 'X-Api-Key': apiKey },
      body: form,
    });
    if (!res.ok) return null;
    const cutout = new Uint8Array(await res.arrayBuffer());
    return {
      enhancedBase64: compositeForegroundOnStudioPng(cutout, preset),
      mimeType: 'image/png',
      provider: 'removebg-subject-lock',
    };
  } catch {
    return null;
  }
}

async function tryHuggingFaceRmbg(
  hfToken: string,
  cleanBase64: string,
  mimeType: string,
  preset: StudioPresetId
): Promise<{ enhancedBase64?: string; mimeType?: string; provider?: string } | null> {
  try {
    const res = await fetch(
      'https://router.huggingface.co/fal-ai/fal-ai/bria/background/remove',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${hfToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          image_url: `data:${mimeType};base64,${cleanBase64}`,
        }),
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { image?: { url?: string } };
    const cutoutUrl = json?.image?.url;
    if (!cutoutUrl || !cutoutUrl.startsWith('https://')) return null;
    const imgRes = await fetch(cutoutUrl, { redirect: 'error' });
    if (!imgRes.ok) return null;
    const cutout = new Uint8Array(await imgRes.arrayBuffer());
    return {
      enhancedBase64: compositeForegroundOnStudioPng(cutout, preset),
      mimeType: 'image/png',
      provider: 'hf-rmbg2-subject-lock',
    };
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: CORS_HEADERS,
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authErr,
    } = await userClient.auth.getUser();

    if (authErr || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: CORS_HEADERS,
      });
    }

    const body = (await req.json().catch(() => ({}))) as {
      imageBase64?: string;
      mimeType?: string;
      preset?: StudioPresetId;
      categoryHint?: string;
    };

    const rawBase64 = (body.imageBase64 ?? '').trim();
    if (!rawBase64) {
      return new Response(
        JSON.stringify({ ok: false, code: 'ENHANCE_FAILED', message: 'Image data is missing.' }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const imageBytes = base64ToUint8(rawBase64);
    if (imageBytes.byteLength === 0 || imageBytes.byteLength > 5_000_000) {
      return new Response(
        JSON.stringify({ ok: false, code: 'ENHANCE_FAILED', message: 'Image must be under 5MB.' }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const mimeType = body.mimeType?.startsWith('image/') ? body.mimeType : 'image/jpeg';
    const preset: StudioPresetId =
      body.preset && body.preset in PRESET_CONFIG ? body.preset : 'studio_white';
    const categoryHint = (body.categoryHint ?? '').trim();

    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: userProfile } = await adminClient
      .from('profiles')
      .select('is_banned')
      .eq('id', user.id)
      .maybeSingle();

    if (userProfile?.is_banned) {
      return new Response(
        JSON.stringify({ ok: false, code: 'ACCOUNT_BANNED', message: 'Suspended accounts cannot use Studio AI.' }),
        { status: 403, headers: CORS_HEADERS }
      );
    }

    async function readSecret(name: string): Promise<string | undefined> {
      const envVal = Deno.env.get(name)?.trim();
      if (envVal) return envVal;
      try {
        const { data } = await adminClient.rpc('internal_read_ai_key', { p_name: name });
        return typeof data === 'string' && data.trim() ? data.trim() : undefined;
      } catch {
        return undefined;
      }
    }

    const removeBgKey = await readSecret('REMOVEBG_API_KEY');
    const hfToken = await readSecret('HF_TOKEN');
    const geminiKey = await readSecret('GEMINI_API_KEY');
    const cleanBase64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

    let result: { enhancedBase64: string; mimeType: string; provider: string } | null = null;

    // 1. Optional paid/free commercial cutout providers when active
    if (removeBgKey) {
      result = await tryRemoveBg(removeBgKey, imageBytes, mimeType, preset);
    }
    if (!result && hfToken) {
      const hf = await tryHuggingFaceRmbg(hfToken, cleanBase64, mimeType, preset);
      if (hf?.enhancedBase64 && hf.provider) {
        result = {
          enhancedBase64: hf.enhancedBase64,
          mimeType: hf.mimeType || 'image/png',
          provider: hf.provider,
        };
      }
    }

    // 2. Always-free Hybrid Gemini Vision + Edge-Aware GrabCut Studio Engine (100% subject-locked)
    if (!result) {
      const decoded = decodeInputImage(imageBytes);
      const guidance = await locateSubjectWithGemini(geminiKey, cleanBase64, mimeType, categoryHint);
      const enhancedBase64 = buildSubjectLockStudioImage(decoded, guidance, preset);
      result = {
        enhancedBase64,
        mimeType: 'image/png',
        provider: guidance.provider,
      };
    }

    return new Response(
      JSON.stringify({
        ok: true,
        enhancedBase64: result.enhancedBase64,
        mimeType: result.mimeType,
        provider: result.provider,
        preset,
      }),
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err) {
    const safeMsg =
      err instanceof Error && err.message.startsWith('Image dimensions exceed')
        ? err.message
        : 'Unexpected studio enhancement error.';
    return new Response(
      JSON.stringify({
        ok: false,
        code: 'ENHANCE_FAILED',
        message: safeMsg,
      }),
      { status: 500, headers: CORS_HEADERS }
    );
  }
});
