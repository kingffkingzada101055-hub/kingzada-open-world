/**
 * GraphicsSettings — define o que cada nível de qualidade realmente prioriza.
 *
 * Exigência do projeto: o modo Ultra NÃO deve ser "mais saturação/contraste".
 * Ultra prioriza, nesta ordem: resolução e filtragem de textura > qualidade e
 * resolução de sombra > reflexos (env map / planar) > nível de detalhe dos
 * veículos e personagens > densidade de cenário > pós-processamento.
 *
 * O pipeline de cor (tone mapping ACES Filmic + sRGB output) é FIXO e igual
 * em todos os níveis — isso é o que garante realismo. Nenhum nível mexe em
 * saturação, contraste ou exposição artificialmente; a diferença entre níveis
 * é sempre em FIDELIDADE DE DADO (resolução, amostragem, geometria), nunca em
 * "filtro" de cor.
 */

export type QualityTier = 'muito_baixo' | 'baixo' | 'medio' | 'alto' | 'ultra';

export interface ShadowSettings {
  mapSize: number;            // resolução do shadow map por luz
  cascadeCount: 1 | 2 | 3 | 4; // cascaded shadow maps para a luz do sol
  softness: number;            // raio de amostragem PCF (soft shadows)
  maxDistance: number;         // distância até onde sombras dinâmicas existem
  contactShadows: boolean;     // AO de contato aproximado em objetos próximos
}

export interface TextureSettings {
  maxResolution: 256 | 512 | 1024 | 2048 | 4096;
  anisotropy: number;          // filtragem anisotrópica (nitidez em ângulo)
  useNormalMaps: boolean;
  useDisplacement: boolean;    // parallax occlusion mapping em asfalto/concreto
  mipmaps: boolean;
}

export interface ReflectionSettings {
  envMapResolution: number;    // resolução do cubemap de ambiente (PMREM)
  dynamicProbes: number;       // nº de reflection probes atualizados por frame
  planarReflections: boolean;  // reflexo planar real em água/piso molhado
  carPaintClearCoat: boolean;  // clearcoat físico na pintura dos veículos
}

export interface GeometrySettings {
  vehicleDetailLevel: 'low' | 'medium' | 'high' | 'very_high';
  characterDetailLevel: 'low' | 'medium' | 'high' | 'very_high';
  vegetationDensity: number;   // 0..1, multiplicador de instâncias
  drawDistance: number;        // metros
  lodBias: number;             // >1 = troca para LOD baixo mais cedo
}

export interface PostProcessSettings {
  taa: boolean;                 // anti-aliasing temporal
  ssao: boolean;
  bloom: boolean;
  motionBlurStrength: number;   // 0 = desligado
  depthOfField: boolean;
}

export interface QualityProfile {
  tier: QualityTier;
  pixelRatioCap: number;
  shadows: ShadowSettings;
  textures: TextureSettings;
  reflections: ReflectionSettings;
  geometry: GeometrySettings;
  postProcess: PostProcessSettings;
  npcDensity: number;
  vehicleTrafficDensity: number;
}

export const QUALITY_PROFILES: Record<QualityTier, QualityProfile> = {
  muito_baixo: {
    tier: 'muito_baixo',
    pixelRatioCap: 1.0,
    shadows: { mapSize: 512, cascadeCount: 1, softness: 0, maxDistance: 40, contactShadows: false },
    textures: { maxResolution: 256, anisotropy: 1, useNormalMaps: false, useDisplacement: false, mipmaps: true },
    reflections: { envMapResolution: 64, dynamicProbes: 0, planarReflections: false, carPaintClearCoat: false },
    geometry: { vehicleDetailLevel: 'low', characterDetailLevel: 'low', vegetationDensity: 0.15, drawDistance: 180, lodBias: 2.0 },
    postProcess: { taa: false, ssao: false, bloom: false, motionBlurStrength: 0, depthOfField: false },
    npcDensity: 0.1,
    vehicleTrafficDensity: 0.1
  },
  baixo: {
    tier: 'baixo',
    pixelRatioCap: 1.0,
    shadows: { mapSize: 1024, cascadeCount: 1, softness: 1, maxDistance: 70, contactShadows: false },
    textures: { maxResolution: 512, anisotropy: 2, useNormalMaps: true, useDisplacement: false, mipmaps: true },
    reflections: { envMapResolution: 128, dynamicProbes: 0, planarReflections: false, carPaintClearCoat: false },
    geometry: { vehicleDetailLevel: 'low', characterDetailLevel: 'low', vegetationDensity: 0.3, drawDistance: 280, lodBias: 1.5 },
    postProcess: { taa: false, ssao: false, bloom: true, motionBlurStrength: 0, depthOfField: false },
    npcDensity: 0.25,
    vehicleTrafficDensity: 0.25
  },
  medio: {
    tier: 'medio',
    pixelRatioCap: 1.25,
    shadows: { mapSize: 1536, cascadeCount: 2, softness: 2, maxDistance: 110, contactShadows: false },
    textures: { maxResolution: 1024, anisotropy: 4, useNormalMaps: true, useDisplacement: false, mipmaps: true },
    reflections: { envMapResolution: 256, dynamicProbes: 1, planarReflections: false, carPaintClearCoat: true },
    geometry: { vehicleDetailLevel: 'medium', characterDetailLevel: 'medium', vegetationDensity: 0.5, drawDistance: 380, lodBias: 1.15 },
    postProcess: { taa: true, ssao: true, bloom: true, motionBlurStrength: 0.2, depthOfField: false },
    npcDensity: 0.5,
    vehicleTrafficDensity: 0.45
  },
  alto: {
    tier: 'alto',
    pixelRatioCap: 1.5,
    shadows: { mapSize: 2048, cascadeCount: 3, softness: 3, maxDistance: 160, contactShadows: true },
    textures: { maxResolution: 2048, anisotropy: 8, useNormalMaps: true, useDisplacement: true, mipmaps: true },
    reflections: { envMapResolution: 512, dynamicProbes: 3, planarReflections: true, carPaintClearCoat: true },
    geometry: { vehicleDetailLevel: 'high', characterDetailLevel: 'high', vegetationDensity: 0.75, drawDistance: 520, lodBias: 1.0 },
    postProcess: { taa: true, ssao: true, bloom: true, motionBlurStrength: 0.35, depthOfField: true },
    npcDensity: 0.75,
    vehicleTrafficDensity: 0.7
  },
  ultra: {
    tier: 'ultra',
    // devicePixelRatio real do aparelho, sem corte — custo alto, assumido de propósito
    pixelRatioCap: 2.0,
    shadows: { mapSize: 4096, cascadeCount: 4, softness: 4, maxDistance: 240, contactShadows: true },
    textures: { maxResolution: 4096, anisotropy: 16, useNormalMaps: true, useDisplacement: true, mipmaps: true },
    reflections: { envMapResolution: 1024, dynamicProbes: 6, planarReflections: true, carPaintClearCoat: true },
    geometry: { vehicleDetailLevel: 'very_high', characterDetailLevel: 'very_high', vegetationDensity: 1.0, drawDistance: 700, lodBias: 0.85 },
    postProcess: { taa: true, ssao: true, bloom: true, motionBlurStrength: 0.4, depthOfField: true },
    npcDensity: 1.0,
    vehicleTrafficDensity: 1.0
  }
};

/**
 * Heurística simples de auto-detecção para o primeiro boot: olha devicePixelRatio,
 * nº de cores lógicos e se é mobile, e sugere um tier conservador — o jogador
 * sempre pode trocar manualmente depois. Isso evita abrir em Ultra num aparelho
 * fraco e travar na primeira cena.
 */
export function detectRecommendedTier(): QualityTier {
  const cores = navigator.hardwareConcurrency ?? 4;
  const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
  const mem = (navigator as any).deviceMemory as number | undefined; // Chrome/Android only

  if (isMobile) {
    if (mem !== undefined) {
      if (mem <= 2) return 'muito_baixo';
      if (mem <= 4) return 'baixo';
      if (mem <= 6) return 'medio';
      return 'alto';
    }
    return cores >= 8 ? 'medio' : 'baixo';
  }
  return cores >= 12 ? 'ultra' : cores >= 8 ? 'alto' : 'medio';
}
