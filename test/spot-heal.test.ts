import { describe, expect, test } from "bun:test";

import { extractRectRgba, rasterizeStrokeMask } from "../src/engines/spot-heal/brush-mask.js";
import {
  applyCloneStampRoi,
  applySpotHealRoi,
  poissonBlendRoi,
  spotHealSearchPad,
} from "../src/engines/spot-heal/spot-heal.js";

function makeGradientImage(w: number, h: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      rgba[p] = Math.round(60 + (x / w) * 120);
      rgba[p + 1] = Math.round(80 + (y / h) * 100);
      rgba[p + 2] = Math.round(100 + ((x + y) / (w + h)) * 80);
      rgba[p + 3] = 255;
    }
  }
  return rgba;
}

describe("spot-heal & clone-stamp", () => {
  test("heals a small white dust speck via Telea FMM", () => {
    const w = 80;
    const h = 80;
    const clean = makeGradientImage(w, h);
    const dirty = new Uint8ClampedArray(clean);

    // Paint a bright white 5x5 dust speck at (40, 40)
    for (let y = 38; y <= 42; y++) {
      for (let x = 38; x <= 42; x++) {
        const p = (y * w + x) * 4;
        dirty[p] = 255;
        dirty[p + 1] = 255;
        dirty[p + 2] = 255;
      }
    }

    const mask = rasterizeStrokeMask(
      [{ x: 40, y: 40 }],
      4,
      0.85,
      w,
      h,
      spotHealSearchPad(4),
    )!;
    expect(mask.maxInscribedRadius).toBeLessThanOrEqual(5);

    const roi = extractRectRgba(dirty, w, mask.roiRect);
    applySpotHealRoi(
      roi,
      mask.roiRect.width,
      mask.roiRect.height,
      mask.alpha,
      mask.binaryMask,
      mask.maxInscribedRadius,
    );

    // Center pixel should be very close to original clean gradient (not 255)
    const lx = 40 - mask.roiRect.x;
    const ly = 40 - mask.roiRect.y;
    const rp = (ly * mask.roiRect.width + lx) * 4;
    const cp = (40 * w + 40) * 4;
    expect(Math.abs(roi[rp]! - clean[cp]!)).toBeLessThan(12);
    expect(Math.abs(roi[rp + 1]! - clean[cp + 1]!)).toBeLessThan(12);
    expect(Math.abs(roi[rp + 2]! - clean[cp + 2]!)).toBeLessThan(12);
  });

  test("heals a medium blemish seamlessly via patch search + Poisson blend", () => {
    const w = 160;
    const h = 160;
    const clean = makeGradientImage(w, h);
    const dirty = new Uint8ClampedArray(clean);

    // Paint a dark circular stain (radius 10) at (80, 80)
    for (let y = 68; y <= 92; y++) {
      for (let x = 68; x <= 92; x++) {
        if ((x - 80) * (x - 80) + (y - 80) * (y - 80) <= 100) {
          const p = (y * w + x) * 4;
          dirty[p] = 15;
          dirty[p + 1] = 15;
          dirty[p + 2] = 15;
        }
      }
    }

    const mask = rasterizeStrokeMask(
      [{ x: 80, y: 80 }],
      13,
      0.75,
      w,
      h,
      spotHealSearchPad(13),
    )!;
    expect(mask.maxInscribedRadius).toBeGreaterThan(5);

    const roi = extractRectRgba(dirty, w, mask.roiRect);
    const beforeOutside = roi[0];
    applySpotHealRoi(
      roi,
      mask.roiRect.width,
      mask.roiRect.height,
      mask.alpha,
      mask.binaryMask,
      mask.maxInscribedRadius,
    );

    // Unmasked pixel outside brush must stay bit-for-bit identical
    expect(roi[0]).toBe(beforeOutside);

    // Mean absolute error inside the stain vs clean ground truth should be tiny
    let totalErr = 0;
    let count = 0;
    for (let y = 72; y <= 88; y++) {
      for (let x = 72; x <= 88; x++) {
        if ((x - 80) * (x - 80) + (y - 80) * (y - 80) <= 64) {
          const rp = ((y - mask.roiRect.y) * mask.roiRect.width + (x - mask.roiRect.x)) * 4;
          const cp = (y * w + x) * 4;
          totalErr +=
            Math.abs(roi[rp]! - clean[cp]!) +
            Math.abs(roi[rp + 1]! - clean[cp + 1]!) +
            Math.abs(roi[rp + 2]! - clean[cp + 2]!);
          count += 3;
        }
      }
    }
    expect(totalErr / count).toBeLessThan(10);
  });

  test("heals an elongated scratch via Criminisi exemplar + Poisson without artifacts", () => {
    const w = 180;
    const h = 120;
    const clean = makeGradientImage(w, h);
    const dirty = new Uint8ClampedArray(clean);

    // Long scratch from (20, 60) to (160, 60)
    for (let x = 20; x <= 160; x++) {
      for (let y = 55; y <= 65; y++) {
        const p = (y * w + x) * 4;
        dirty[p] = 250;
        dirty[p + 1] = 20;
        dirty[p + 2] = 20;
      }
    }

    const mask = rasterizeStrokeMask(
      [
        { x: 20, y: 60 },
        { x: 160, y: 60 },
      ],
      8,
      0.7,
      w,
      h,
      spotHealSearchPad(8),
    )!;
    const roi = extractRectRgba(dirty, w, mask.roiRect);
    applySpotHealRoi(
      roi,
      mask.roiRect.width,
      mask.roiRect.height,
      mask.alpha,
      mask.binaryMask,
      mask.maxInscribedRadius,
    );

    // Scratch center at (90, 60) should no longer be bright red (250, 20, 20)
    const rp = ((60 - mask.roiRect.y) * mask.roiRect.width + (90 - mask.roiRect.x)) * 4;
    const cp = (60 * w + 90) * 4;
    expect(Math.abs(roi[rp]! - clean[cp]!)).toBeLessThan(20);
    expect(Math.abs(roi[rp + 1]! - clean[cp + 1]!)).toBeLessThan(20);
  });

  test("clone stamp normal copies exact donor color; heal mode matches target illumination", () => {
    const w = 120;
    const h = 80;
    const img = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        // Left half dark (60), right half bright (200)
        const base = x < 60 ? 60 : 200;
        img[p] = base;
        img[p + 1] = base;
        img[p + 2] = base;
        img[p + 3] = 255;
      }
    }

    const mask = rasterizeStrokeMask([{ x: 90, y: 40 }], 10, 0.9, w, h, 4)!;

    // Normal clone from left half (dx = -60) into right half -> paints dark 60
    const roiNormal = extractRectRgba(img, w, mask.roiRect);
    applyCloneStampRoi(
      img,
      w,
      h,
      roiNormal,
      mask.roiRect,
      mask.alpha,
      mask.binaryMask,
      { dx: -60, dy: 0 },
      1,
      "normal",
      mask.maxInscribedRadius,
    );
    const center = ((40 - mask.roiRect.y) * mask.roiRect.width + (90 - mask.roiRect.x)) * 4;
    expect(roiNormal[center]).toBe(60);

    // Heal clone from flat dark 60 into bright 200 -> Poisson matches surrounding 200 brightness!
    const roiHeal = extractRectRgba(img, w, mask.roiRect);
    applyCloneStampRoi(
      img,
      w,
      h,
      roiHeal,
      mask.roiRect,
      mask.alpha,
      mask.binaryMask,
      { dx: -60, dy: 0 },
      1,
      "heal",
      mask.maxInscribedRadius,
    );
    expect(Math.abs(roiHeal[center]! - 200)).toBeLessThan(6);
  });

  test("preserves transparent pixels untouched during spot heal", () => {
    const w = 64;
    const h = 64;
    const img = makeGradientImage(w, h);
    // Make left half fully transparent
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < 32; x++) {
        const p = (y * w + x) * 4;
        img[p] = 0;
        img[p + 1] = 0;
        img[p + 2] = 0;
        img[p + 3] = 0;
      }
    }

    const mask = rasterizeStrokeMask([{ x: 32, y: 32 }], 8, 0.8, w, h, 24)!;
    const roi = extractRectRgba(img, w, mask.roiRect);
    applySpotHealRoi(
      roi,
      mask.roiRect.width,
      mask.roiRect.height,
      mask.alpha,
      mask.binaryMask,
      mask.maxInscribedRadius,
    );

    // Every pixel with x < 32 must still have alpha === 0 and rgb === 0
    for (let ly = 0; ly < mask.roiRect.height; ly++) {
      for (let lx = 0; lx < mask.roiRect.width; lx++) {
        if (mask.roiRect.x + lx < 32) {
          const p = (ly * mask.roiRect.width + lx) * 4;
          expect(roi[p + 3]).toBe(0);
          expect(roi[p]).toBe(0);
        }
      }
    }
  });

  test("Poisson blend seamlessly matches a large brightness shift between donor and target rim", () => {
    const w = 64;
    const h = 64;
    // Target is bright (200), donor interior is dark (60) + subtle wave texture (±8),
    // while donor outside mask is intentionally left equal to target (200) — the exact
    // condition produced by exemplar synthesis when no shifted collar exists.
    const target = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      target[i * 4] = 200;
      target[i * 4 + 1] = 200;
      target[i * 4 + 2] = 200;
      target[i * 4 + 3] = 255;
    }
    const mask = rasterizeStrokeMask([{ x: 32, y: 32 }], 12, 1, w, h, 8)!;
    const roiW = mask.roiRect.width;
    const roiH = mask.roiRect.height;

    // 1. Exemplar case (`donorCollarValid` omitted): donor outside mask === target (200), inside === 60
    const roiExemplar = extractRectRgba(target, w, mask.roiRect);
    const donorExemplar = new Uint8ClampedArray(roiExemplar);
    for (let i = 0; i < roiW * roiH; i++) {
      if (mask.binaryMask[i]) {
        donorExemplar[i * 4] = 60;
        donorExemplar[i * 4 + 1] = 60;
        donorExemplar[i * 4 + 2] = 60;
      }
    }
    poissonBlendRoi(
      roiExemplar,
      donorExemplar,
      roiW,
      roiH,
      mask.alpha,
      mask.binaryMask,
      1,
      50,
    );
    const cIdx = ((32 - mask.roiRect.y) * roiW + (32 - mask.roiRect.x)) * 4;
    // Must seamlessly match target rim brightness (~200), NEVER stay stuck at donor 60!
    expect(Math.abs(roiExemplar[cIdx]! - 200)).toBeLessThan(4);

    // 2. Rigid shifted-collar case (`donorCollarValid` set on ∂Ω): donor collar === 60, interior === 60 ± 8 texture
    const roiRigid = extractRectRgba(target, w, mask.roiRect);
    const donorRigid = new Uint8ClampedArray(roiRigid);
    const collarValid = new Uint8Array(roiW * roiH);
    for (let y = 0; y < roiH; y++) {
      for (let x = 0; x < roiW; x++) {
        const i = y * roiW + x;
        const val = 60 + (((x + y) & 1) === 0 ? 8 : -8);
        if (mask.binaryMask[i]) {
          donorRigid[i * 4] = val;
          donorRigid[i * 4 + 1] = val;
          donorRigid[i * 4 + 2] = val;
        } else {
          donorRigid[i * 4] = val;
          donorRigid[i * 4 + 1] = val;
          donorRigid[i * 4 + 2] = val;
          collarValid[i] = 1;
        }
      }
    }
    poissonBlendRoi(
      roiRigid,
      donorRigid,
      roiW,
      roiH,
      mask.alpha,
      mask.binaryMask,
      1,
      50,
      collarValid,
    );
    // Center average matches target 200 while preserving local ±texture gradient
    expect(Math.abs(roiRigid[cIdx]! - 200)).toBeLessThan(12);
    expect(roiRigid[cIdx]!).toBeGreaterThan(185);
  });

  test("spot heal blends a bright blemish cleanly on a steep illumination gradient", () => {
    const w = 160;
    const h = 100;
    // Steep horizontal lighting ramp (left=40 -> right=235) where ANY shifted donor patch
    // has a significant brightness mismatch against the hole's rim!
    const clean = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = Math.round(40 + (x / (w - 1)) * 195);
        const p = (y * w + x) * 4;
        clean[p] = v;
        clean[p + 1] = v;
        clean[p + 2] = v;
        clean[p + 3] = 255;
      }
    }
    const dirty = new Uint8ClampedArray(clean);
    // Put a dark blotch near the bright right side (x=125, y=50, r=11)
    for (let y = 39; y <= 61; y++) {
      for (let x = 114; x <= 136; x++) {
        if ((x - 125) * (x - 125) + (y - 50) * (y - 50) <= 121) {
          const p = (y * w + x) * 4;
          dirty[p] = 10;
          dirty[p + 1] = 10;
          dirty[p + 2] = 10;
        }
      }
    }

    const mask = rasterizeStrokeMask(
      [{ x: 125, y: 50 }],
      13,
      0.85,
      w,
      h,
      spotHealSearchPad(13),
    )!;
    const roi = extractRectRgba(dirty, w, mask.roiRect);
    applySpotHealRoi(
      roi,
      mask.roiRect.width,
      mask.roiRect.height,
      mask.alpha,
      mask.binaryMask,
      mask.maxInscribedRadius,
    );

    const cp = (50 * w + 125) * 4;
    const rp =
      ((50 - mask.roiRect.y) * mask.roiRect.width + (125 - mask.roiRect.x)) * 4;
    // Must seamlessly match local ramp brightness (~193) instead of copying a darker donor patch!
    expect(Math.abs(roi[rp]! - clean[cp]!)).toBeLessThan(8);
  });

  test("handles large 4K-scale blemishes and elongated strokes rapidly via multi-scale synthesis", () => {
    const w = 900;
    const h = 700;
    const clean = makeGradientImage(w, h);
    const dirty = new Uint8ClampedArray(clean);

    // Paint a large 180px-diameter blemish at (450, 350)
    for (let y = 260; y <= 440; y++) {
      for (let x = 360; x <= 540; x++) {
        if ((x - 450) * (x - 450) + (y - 350) * (y - 350) <= 90 * 90) {
          const p = (y * w + x) * 4;
          dirty[p] = 10;
          dirty[p + 1] = 10;
          dirty[p + 2] = 10;
        }
      }
    }

    const mask = rasterizeStrokeMask(
      [{ x: 450, y: 350 }],
      110,
      0.6,
      w,
      h,
      spotHealSearchPad(110),
    )!;
    const roi = extractRectRgba(dirty, w, mask.roiRect);
    const t0 = performance.now();
    applySpotHealRoi(
      roi,
      mask.roiRect.width,
      mask.roiRect.height,
      mask.alpha,
      mask.binaryMask,
      mask.maxInscribedRadius,
    );
    const elapsed = performance.now() - t0;

    // Must complete well under 1s (previously hung for >20s on large strokes!)
    expect(elapsed).toBeLessThan(1000);
    const cp = (350 * w + 450) * 4;
    const rp =
      ((350 - mask.roiRect.y) * mask.roiRect.width + (450 - mask.roiRect.x)) * 4;
    expect(Math.abs(roi[rp]! - clean[cp]!)).toBeLessThan(16);
    expect(Math.abs(roi[rp + 1]! - clean[cp + 1]!)).toBeLessThan(16);
  });
});
