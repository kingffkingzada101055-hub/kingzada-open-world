/**
 * ProceduralNoise — gerador de ruído determinístico (sem dependências externas)
 * usado para sintetizar texturas PBR em canvas 2D: grão de asfalto, poros de
 * concreto, veios de madeira, arranhões de metal, etc.
 *
 * Isso existe porque este ambiente de build não tem acesso a um banco de
 * texturas/fotografias real nem a um gerador de imagens — a alternativa
 * honesta e tecnicamente sólida é texturização procedural, que é uma técnica
 * real usada em produção (ex.: Houdini, Substance Designer, shaders de jogos).
 * Qualidade visual final é inferior a fotografia escaneada, mas é material
 * genuíno, sem "fingir" uma textura que não existe.
 */

// PRNG determinístico (mulberry32) para texturas reproduzíveis por seed.
export function mulberry32(seed: number): () => number {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Ruído de valor 2D simples, suficiente para grão/manchas procedurais. */
export class ValueNoise2D {
  private grid: Float32Array;
  private size: number;
  private rand: () => number;

  constructor(size = 256, seed = 1337) {
    this.size = size;
    this.rand = mulberry32(seed);
    this.grid = new Float32Array(size * size);
    for (let i = 0; i < this.grid.length; i++) this.grid[i] = this.rand();
  }

  private sample(x: number, y: number): number {
    const xi = ((Math.floor(x) % this.size) + this.size) % this.size;
    const yi = ((Math.floor(y) % this.size) + this.size) % this.size;
    return this.grid[yi * this.size + xi];
  }

  noise(x: number, y: number): number {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const xf = fade(x - x0), yf = fade(y - y0);
    const v00 = this.sample(x0, y0);
    const v10 = this.sample(x0 + 1, y0);
    const v01 = this.sample(x0, y0 + 1);
    const v11 = this.sample(x0 + 1, y0 + 1);
    return lerp(lerp(v00, v10, xf), lerp(v01, v11, xf), yf);
  }

  /** Fractal Brownian Motion — soma oitavas de ruído para detalhe multi-escala. */
  fbm(x: number, y: number, octaves = 4, lacunarity = 2.0, gain = 0.5): number {
    let amp = 0.5, freq = 1.0, sum = 0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.noise(x * freq, y * freq);
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }
}
