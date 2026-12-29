import { describe, expect, test } from "bun:test";

import {
  ALIGN_MIN_SCORE,
  alignResultToOriginal,
  containPlacement,
  grayFromRgba,
  placementToCssPercent,
  type GrayImage,
  type Placement,
} from "../src/engines/align/index.js";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

type Shape =
  | { kind: "rect"; x: number; y: number; w: number; h: number; g: number }
  | { kind: "circle"; x: number; y: number; r: number; g: number };

function world(seed: number) {
  const random = rng(seed);
  const shapes: Shape[] = [];
  for (let i = 0; i < 40; i++) {
    shapes.push(
      random() < 0.5
        ? {
            kind: "rect",
            x: random() * 1.4 - 0.2,
            y: random() * 1.4 - 0.2,
            w: 0.04 + random() * 0.25,
            h: 0.04 + random() * 0.25,
            g: random(),
          }
        : {
            kind: "circle",
            x: random() * 1.4 - 0.2,
            y: random() * 1.4 - 0.2,
            r: 0.02 + random() * 0.12,
            g: random(),
          },
    );
  }
  return (u: number, v: number) => {
    let g = 0.35 + 0.3 * u;
    for (const s of shapes) {
      if (
        s.kind === "rect"
          ? u >= s.x && u <= s.x + s.w && v >= s.y && v <= s.y + s.h
          : (u - s.x) ** 2 + (v - s.y) ** 2 <= s.r ** 2
      ) {
        g = s.g;
      }
    }
    return g;
  };
}

function render(
  scene: (u: number, v: number) => number,
  width: number,
  height: number,
  view: Placement,
  tone: (g: number) => number = (g) => g,
  noise = 0,
  seed = 1,
): GrayImage {
  const random = rng(seed);
  const data = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (const oy of [0.25, 0.75]) {
        for (const ox of [0.25, 0.75]) {
          sum += scene(
            view.x + ((x + ox) / width) * view.width,
            view.y + ((y + oy) / height) * view.height,
          );
        }
      }
      data[y * width + x] = Math.min(
        1,
        Math.max(0, tone(sum / 4) + (random() - 0.5) * noise),
      );
    }
  }
  return { width, height, data };
}

const IDENTITY: Placement = { x: 0, y: 0, width: 1, height: 1 };
const expectNear = (actual: Placement, expected: Placement, tol: number) => {
  for (const key of ["x", "y", "width", "height"] as const) {
    expect(Math.abs(actual[key] - expected[key])).toBeLessThanOrEqual(tol);
  }
};

const O = { width: 512, height: 214 };

describe("before-after-align", () => {
  test("exact framing with heavy tone curve snaps to identity", () => {
    const scene = world(1);
    const original = render(scene, O.width, O.height, IDENTITY);
    const result = render(scene, 512, 214, IDENTITY, (g) => 0.15 + 0.8 * g ** 0.7);
    const aligned = alignResultToOriginal(original, result);
    expect(aligned.confident).toBe(true);
    expectNear(aligned.placement, IDENTITY, 0.002);
  });

  test("discrete 21:9 aspect ratio snap with off-center crop", () => {
    const scene = world(2);
    const original = render(scene, O.width, O.height, IDENTITY);
    const truth = { x: -0.015, y: 0.01, width: 1.03, height: 1.03 * (2.397 / 2.333) * 0.97 };
    const result = render(scene, 512, Math.round(512 / 2.333), truth);
    const aligned = alignResultToOriginal(original, result);
    expect(aligned.confident).toBe(true);
    expectNear(aligned.placement, truth, 0.004);
    const contain = containPlacement(O, { width: 512, height: Math.round(512 / 2.333) });
    expect(Math.abs(contain.height - truth.height) > 0.02 || Math.abs(contain.y - truth.y) > 0.01).toBe(true);
  });

  test("anisotropic stretch with film noise and non-linear colorization curve", () => {
    const scene = world(14);
    const original = render(scene, 512, 328, IDENTITY, (g) => g, 0.1, 3);
    const truth = { x: 0.004, y: -0.008, width: 0.991, height: 1.036 };
    const result = render(scene, 512, 344, truth, (g) => 0.9 - 0.7 * (g - 0.5) ** 2 * 3, 0.05, 9);
    const aligned = alignResultToOriginal(original, result);
    expect(aligned.confident).toBe(true);
    expectNear(aligned.placement, truth, 0.005);
  });

  test("large zoom (1.35x) and offset translation", () => {
    const scene = world(3);
    const original = render(scene, O.width, O.height, IDENTITY);
    const truth = { x: -0.22, y: -0.12, width: 1.35, height: 1.35 };
    const result = render(scene, 512, 214, truth, (g) => 1 - g * 0.6);
    const aligned = alignResultToOriginal(original, result);
    expect(aligned.confident).toBe(true);
    expectNear(aligned.placement, truth, 0.006);
  });

  test("rejects unrelated images and flat frames", () => {
    const a = render(world(10), O.width, O.height, IDENTITY);
    const b = render(world(11), 512, 220, IDENTITY);
    const unrelated = alignResultToOriginal(a, b);
    expect(unrelated.confident).toBe(false);
    expect(unrelated.score).toBeLessThan(ALIGN_MIN_SCORE);

    const flat: GrayImage = { width: 256, height: 107, data: new Float32Array(256 * 107).fill(0.5) };
    expect(alignResultToOriginal(flat, flat).confident).toBe(false);
  });

  test("1024 px benchmark finishes under 1 s within 1.5 px error", () => {
    const scene = world(13);
    const truth = { x: -0.05, y: 0.02, width: 1.08, height: 1.04 };
    const original = render(scene, 1024, 428, IDENTITY);
    const result = render(scene, 1024, 438, truth);
    const started = performance.now();
    const aligned = alignResultToOriginal(original, result);
    expect(performance.now() - started).toBeLessThan(1000);
    const p = aligned.placement;
    for (const u of [0, 0.5, 1]) {
      for (const v of [0, 0.5, 1]) {
        const pr = (u - truth.x) / truth.width;
        const qr = (v - truth.y) / truth.height;
        const errPx = Math.hypot(
          (p.x + pr * p.width - u) * 1024,
          (p.y + qr * p.height - v) * 428,
        );
        expect(errPx).toBeLessThanOrEqual(1.5);
      }
    }
  });

  test("helpers: grayFromRgba and placementToCssPercent", () => {
    const gray = grayFromRgba(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 0]), 2, 1);
    expect(gray.data[0]).toBeCloseTo(1, 4);
    expect(gray.data[1]).toBeCloseTo(1, 4); // transparent composited on white
    const css = placementToCssPercent({ x: -0.02, y: 0.01, width: 1.04, height: 0.98 });
    expect(css).toEqual({ left: "-2.0000%", top: "1.0000%", width: "104.0000%", height: "98.0000%" });
  });
});
