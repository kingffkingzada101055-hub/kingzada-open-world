import * as THREE from 'three';
import { ValueNoise2D } from './ProceduralNoise';

/**
 * TextureSynth — sintetiza mapas de textura (albedo, altura, roughness, AO)
 * em canvas 2D e deriva o normal map da altura via Sobel. Usado pela
 * PBRMaterialLibrary para criar materiais com grão/imperfeição real em vez
 * de cor sólida lisa.
 */

export interface SynthResult {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  ao: THREE.CanvasTexture;
}

function makeCanvas(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  return { canvas, ctx };
}

function toTexture(canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Deriva um normal map (tangent space) de um canvas de altura em escala de cinza. */
function heightToNormal(heightCanvas: HTMLCanvasElement, strength = 2.0): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(heightCanvas.width);
  const hctx = heightCanvas.getContext('2d')!;
  const src = hctx.getImageData(0, 0, heightCanvas.width, heightCanvas.height);
  const out = ctx.createImageData(heightCanvas.width, heightCanvas.height);
  const w = heightCanvas.width, h = heightCanvas.height;

  const sample = (x: number, y: number) => {
    const xi = ((x % w) + w) % w;
    const yi = ((y % h) + h) % h;
    return src.data[(yi * w + xi) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Sobel operator
      const tl = sample(x - 1, y - 1), t = sample(x, y - 1), tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y), r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1), b = sample(x, y + 1), br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx /= len; ny /= len; nz /= len;

      const idx = (y * w + x) * 4;
      out.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      out.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return canvas;
}

function grayscaleToCanvas(size: number, fn: (x: number, y: number) => number): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = Math.max(0, Math.min(1, fn(x / size, y / size)));
      const idx = (y * size + x) * 4;
      const g = Math.round(v * 255);
      img.data[idx] = g; img.data[idx + 1] = g; img.data[idx + 2] = g; img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// ---------------------------------------------------------------------------
// ASFALTO — grão fino + manchas de desgaste + marcas de pneu + leve variação
// de cor (não é cinza uniforme).
// ---------------------------------------------------------------------------
export function synthAsphalt(size = 1024, seed = 42, wetness = 0): SynthResult {
  const noise = new ValueNoise2D(256, seed);
  const grain = new ValueNoise2D(256, seed + 1);

  const { canvas: albedoCanvas, ctx } = makeCanvas(size);
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const base = 0.1 + 0.05 * noise.fbm(u * 18, v * 18, 5);
      const fine = grain.fbm(u * 90, v * 90, 3) * 0.04;
      // marca de pneu: duas faixas escuras ao longo de y
      const tireLane = Math.exp(-Math.pow((u - 0.28) * 10, 2)) + Math.exp(-Math.pow((u - 0.72) * 10, 2));
      const tireMark = tireLane * 0.04;
      let g = base + fine - tireMark;
      g = Math.max(0.03, Math.min(0.22, g));

      // leve dessaturação azulada quando molhado (reflete céu)
      const wetTint = wetness * 0.08;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round((g) * 255);
      img.data[idx + 1] = Math.round((g) * 255);
      img.data[idx + 2] = Math.round((g + wetTint) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const heightCanvas = grayscaleToCanvas(size, (u, v) => 0.5 + grain.fbm(u * 90, v * 90, 4) * 0.5 - noise.fbm(u * 18, v * 18, 3) * 0.3);
  const normalCanvas = heightToNormal(heightCanvas, wetness > 0.3 ? 0.8 : 2.2);

  const roughCanvas = grayscaleToCanvas(size, (u, v) => {
    const rough = 0.75 + grain.fbm(u * 90, v * 90, 3) * 0.2;
    return wetness > 0 ? rough * (1 - wetness * 0.7) : rough; // molhado = mais liso/especular
  });

  const aoCanvas = grayscaleToCanvas(size, (u, v) => 0.85 + noise.fbm(u * 18, v * 18, 4) * 0.15);

  return {
    albedo: toTexture(albedoCanvas, true),
    normal: toTexture(normalCanvas, false),
    roughness: toTexture(roughCanvas, false),
    ao: toTexture(aoCanvas, false)
  };
}

// ---------------------------------------------------------------------------
// CONCRETO — porosidade, manchas de umidade, microfissuras.
// ---------------------------------------------------------------------------
export function synthConcrete(size = 1024, seed = 7): SynthResult {
  const noise = new ValueNoise2D(256, seed);
  const pores = new ValueNoise2D(128, seed + 3);

  const { canvas: albedoCanvas, ctx } = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      let g = 0.55 + noise.fbm(u * 10, v * 10, 5) * 0.12 - pores.fbm(u * 60, v * 60, 3) * 0.08;
      // manchas de umidade localizadas
      const stain = Math.max(0, noise.fbm(u * 3 + 50, v * 3 + 50, 2) - 0.6) * 0.5;
      g -= stain;
      g = Math.max(0.2, Math.min(0.75, g));
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(g * 245);
      img.data[idx + 1] = Math.round(g * 240);
      img.data[idx + 2] = Math.round(g * 232);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const heightCanvas = grayscaleToCanvas(size, (u, v) => 0.5 + pores.fbm(u * 60, v * 60, 4) * 0.4);
  const normalCanvas = heightToNormal(heightCanvas, 1.4);
  const roughCanvas = grayscaleToCanvas(size, (u, v) => 0.85 + pores.fbm(u * 60, v * 60, 3) * 0.1);
  const aoCanvas = grayscaleToCanvas(size, (u, v) => 0.8 + noise.fbm(u * 10, v * 10, 4) * 0.2);

  return {
    albedo: toTexture(albedoCanvas, true),
    normal: toTexture(normalCanvas, false),
    roughness: toTexture(roughCanvas, false),
    ao: toTexture(aoCanvas, false)
  };
}

// ---------------------------------------------------------------------------
// METAL ESCOVADO — riscos direcionais finos + variação de rugosidade.
// ---------------------------------------------------------------------------
export function synthBrushedMetal(size = 512, seed = 11, baseColor = [0.72, 0.73, 0.76]): SynthResult {
  const noise = new ValueNoise2D(128, seed);
  const { canvas: albedoCanvas, ctx } = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const scratch = noise.fbm(u * 400, v * 2, 2) * 0.06; // riscos horizontais finos
      const smudge = noise.fbm(u * 4, v * 4, 3) * 0.04;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(Math.min(1, baseColor[0] + scratch - smudge) * 255);
      img.data[idx + 1] = Math.round(Math.min(1, baseColor[1] + scratch - smudge) * 255);
      img.data[idx + 2] = Math.round(Math.min(1, baseColor[2] + scratch - smudge) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const heightCanvas = grayscaleToCanvas(size, (u, v) => 0.5 + noise.fbm(u * 400, v * 2, 2) * 0.5);
  const normalCanvas = heightToNormal(heightCanvas, 1.0);
  const roughCanvas = grayscaleToCanvas(size, (u, v) => 0.18 + noise.fbm(u * 20, v * 20, 3) * 0.15);
  const aoCanvas = grayscaleToCanvas(size, () => 0.95);

  return {
    albedo: toTexture(albedoCanvas, true),
    normal: toTexture(normalCanvas, false),
    roughness: toTexture(roughCanvas, false),
    ao: toTexture(aoCanvas, false)
  };
}

// ---------------------------------------------------------------------------
// MADEIRA — veios curvos via noise distorcido.
// ---------------------------------------------------------------------------
export function synthWood(size = 1024, seed = 19): SynthResult {
  const noise = new ValueNoise2D(128, seed);
  const warp = new ValueNoise2D(64, seed + 5);

  const { canvas: albedoCanvas, ctx } = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const distortion = warp.fbm(u * 3, v * 3, 3) * 0.3;
      const rings = Math.sin((u + distortion) * 60) * 0.5 + 0.5;
      const grain = noise.fbm(u * 50, v * 4, 2) * 0.1;
      const g = 0.35 + rings * 0.15 + grain;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(Math.min(1, g + 0.15) * 255);
      img.data[idx + 1] = Math.round(Math.min(1, g * 0.65) * 255);
      img.data[idx + 2] = Math.round(Math.min(1, g * 0.4) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const heightCanvas = grayscaleToCanvas(size, (u, v) => {
    const distortion = warp.fbm(u * 3, v * 3, 3) * 0.3;
    return 0.5 + Math.sin((u + distortion) * 60) * 0.25;
  });
  const normalCanvas = heightToNormal(heightCanvas, 0.8);
  const roughCanvas = grayscaleToCanvas(size, (u, v) => 0.55 + noise.fbm(u * 50, v * 4, 2) * 0.15);
  const aoCanvas = grayscaleToCanvas(size, () => 0.9);

  return {
    albedo: toTexture(albedoCanvas, true),
    normal: toTexture(normalCanvas, false),
    roughness: toTexture(roughCanvas, false),
    ao: toTexture(aoCanvas, false)
  };
}
