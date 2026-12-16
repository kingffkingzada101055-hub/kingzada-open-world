import * as THREE from 'three';
import { synthAsphalt, synthConcrete, synthBrushedMetal, synthWood } from './TextureSynth';
import type { QualityProfile } from '../renderer/GraphicsSettings';

/**
 * PBRMaterialLibrary — monta THREE.MeshPhysicalMaterial reais a partir das
 * texturas sintetizadas, com o comportamento físico por tipo de superfície
 * pedido no briefing:
 *  - Vidro: transmission + ior + reflexo dependente de ângulo (Fresnel nativo
 *    do MeshPhysicalMaterial).
 *  - Metal: metalness=1, roughness variável por canal de textura (arranhões).
 *  - Asfalto: roughnessMap alto + normalMap de grão; variante "molhada" com
 *    roughness reduzida e uma clearcoat fina simulando a lâmina d'água.
 *  - Concreto: AO forte, albedo com manchas.
 *  - Madeira: veios reais via textura procedural, roughness media.
 *
 * A resolução das texturas é escolhida a partir do QualityProfile ativo —
 * isso é o "Ultra prioriza textura" exigido: no tier Ultra as texturas saem
 * em até 4096px, em muito_baixo caem para 256px, mas a MESMA lógica de
 * material físico é usada em todos os tiers (nada de atalho "ultra = filtro").
 */
export class PBRMaterialLibrary {
  private cache = new Map<string, THREE.Material>();
  private textureSize: number;

  constructor(private profile: QualityProfile) {
    this.textureSize = profile.textures.maxResolution;
  }

  updateProfile(profile: QualityProfile): void {
    this.profile = profile;
    this.textureSize = profile.textures.maxResolution;
    this.cache.clear(); // força resíntese na nova resolução
  }

  private configureRepeat(tex: THREE.Texture, repeat: number): void {
    tex.repeat.set(repeat, repeat);
    if (this.profile.textures.anisotropy > 1) tex.anisotropy = this.profile.textures.anisotropy;
  }

  asphalt(wetness = 0, repeat = 12): THREE.MeshPhysicalMaterial {
    const key = `asphalt_${wetness}_${this.textureSize}`;
    if (this.cache.has(key)) return this.cache.get(key) as THREE.MeshPhysicalMaterial;

    const maps = synthAsphalt(this.textureSize, 42, wetness);
    [maps.albedo, maps.normal, maps.roughness, maps.ao].forEach(t => this.configureRepeat(t, repeat));

    const mat = new THREE.MeshPhysicalMaterial({
      map: maps.albedo,
      normalMap: this.profile.textures.useNormalMaps ? maps.normal : null,
      roughnessMap: maps.roughness,
      aoMap: maps.ao,
      roughness: 1.0,
      metalness: 0.0,
      clearcoat: wetness > 0 ? wetness * 0.6 : 0,
      clearcoatRoughness: 0.15,
      envMapIntensity: wetness > 0 ? 1.2 : 0.3
    });
    this.cache.set(key, mat);
    return mat;
  }

  concrete(repeat = 8): THREE.MeshPhysicalMaterial {
    const key = `concrete_${this.textureSize}`;
    if (this.cache.has(key)) return this.cache.get(key) as THREE.MeshPhysicalMaterial;

    const maps = synthConcrete(this.textureSize);
    [maps.albedo, maps.normal, maps.roughness, maps.ao].forEach(t => this.configureRepeat(t, repeat));

    const mat = new THREE.MeshPhysicalMaterial({
      map: maps.albedo,
      normalMap: this.profile.textures.useNormalMaps ? maps.normal : null,
      roughnessMap: maps.roughness,
      aoMap: maps.ao,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.25
    });
    this.cache.set(key, mat);
    return mat;
  }

  brushedMetal(colorHex = 0xb8bac0, repeat = 2): THREE.MeshPhysicalMaterial {
    const key = `metal_${colorHex}_${this.textureSize}`;
    if (this.cache.has(key)) return this.cache.get(key) as THREE.MeshPhysicalMaterial;

    const c = new THREE.Color(colorHex);
    const maps = synthBrushedMetal(Math.min(this.textureSize, 1024), 11, [c.r, c.g, c.b]);
    [maps.albedo, maps.normal, maps.roughness, maps.ao].forEach(t => this.configureRepeat(t, repeat));

    const mat = new THREE.MeshPhysicalMaterial({
      map: maps.albedo,
      normalMap: this.profile.textures.useNormalMaps ? maps.normal : null,
      roughnessMap: maps.roughness,
      metalness: 1.0,
      envMapIntensity: 1.0
    });
    this.cache.set(key, mat);
    return mat;
  }

  wood(repeat = 3): THREE.MeshPhysicalMaterial {
    const key = `wood_${this.textureSize}`;
    if (this.cache.has(key)) return this.cache.get(key) as THREE.MeshPhysicalMaterial;

    const maps = synthWood(this.textureSize);
    [maps.albedo, maps.normal, maps.roughness, maps.ao].forEach(t => this.configureRepeat(t, repeat));

    const mat = new THREE.MeshPhysicalMaterial({
      map: maps.albedo,
      normalMap: this.profile.textures.useNormalMaps ? maps.normal : null,
      roughnessMap: maps.roughness,
      metalness: 0.0,
      envMapIntensity: 0.4
    });
    this.cache.set(key, mat);
    return mat;
  }

  /** Vidro de janela/vitrine: transmissão real (refração), não apenas transparência alfa. */
  glass(tint = 0x9fd4e8): THREE.MeshPhysicalMaterial {
    const key = `glass_${tint}`;
    if (this.cache.has(key)) return this.cache.get(key) as THREE.MeshPhysicalMaterial;

    const mat = new THREE.MeshPhysicalMaterial({
      color: tint,
      metalness: 0.0,
      roughness: 0.05,
      transmission: 1.0,
      thickness: 0.05,
      ior: 1.52,
      envMapIntensity: 1.5,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03
    });
    this.cache.set(key, mat);
    return mat;
  }

  /** Pintura automotiva com clearcoat físico — exigido pelo item "carros" do briefing. */
  carPaint(colorHex: number): THREE.MeshPhysicalMaterial {
    const key = `carpaint_${colorHex}`;
    if (this.cache.has(key)) return this.cache.get(key) as THREE.MeshPhysicalMaterial;

    const mat = new THREE.MeshPhysicalMaterial({
      color: colorHex,
      metalness: 0.6,
      roughness: 0.35,
      clearcoat: this.profile.reflections.carPaintClearCoat ? 1.0 : 0.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.3
    });
    this.cache.set(key, mat);
    return mat;
  }

  dispose(): void {
    for (const mat of this.cache.values()) mat.dispose();
    this.cache.clear();
  }
}
