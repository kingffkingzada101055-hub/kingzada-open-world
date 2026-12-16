import * as THREE from 'three';
import { CSM } from 'three/examples/jsm/csm/CSM.js';
import type { QualityProfile } from '../renderer/GraphicsSettings';

/**
 * DayNightCycle — controla um relógio de 24h e move o sol (luz direcional)
 * ao longo do céu, trocando temperatura de cor e intensidade de forma
 * contínua (sem "saltos" entre manhã/tarde/noite).
 *
 * Em tiers alto/ultra usa Cascaded Shadow Maps (módulo oficial do Three.js,
 * three/examples/jsm/csm/CSM.js) para sombra nítida perto da câmera e sombra
 * mais barata longe, cobrindo a grande distância de desenho de um mundo
 * aberto sem precisar de um shadow map gigante. Em tiers baixos usa uma
 * única DirectionalLight com shadow map comum — mais barato, menos nítido.
 */
export class DayNightCycle {
  /** Hora do jogo em horas decimais, 0–24. 1 hora de jogo = `minutesPerGameDay` minutos reais / 24. */
  public gameHour = 7.5;
  public minutesPerGameDay = 24; // 1 dia completo a cada 24 minutos reais por padrão

  private csm: CSM | null = null;
  private fallbackSun: THREE.DirectionalLight | null = null;
  private hemi: THREE.HemisphereLight;
  private usingCSM: boolean;

  constructor(
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    profile: QualityProfile
  ) {
    this.hemi = new THREE.HemisphereLight(0x8fb3ff, 0x4a3b2a, 0.4);
    this.scene.add(this.hemi);
    this.usingCSM = profile.shadows.cascadeCount > 1;
    this.buildSun(profile);
  }

  private buildSun(profile: QualityProfile): void {
    this.disposeSun();

    if (profile.shadows.cascadeCount > 1) {
      this.usingCSM = true;
      this.csm = new CSM({
        maxFar: profile.shadows.maxDistance,
        cascades: profile.shadows.cascadeCount,
        mode: 'practical',
        parent: this.scene,
        shadowMapSize: profile.shadows.mapSize,
        lightDirection: this.sunDirectionFromHour(this.gameHour).clone().negate(),
        camera: this.camera
      });
      for (const light of this.csm.lights) {
        light.shadow.bias = -0.00015;
        light.shadow.normalBias = 0.02;
      }
    } else {
      this.usingCSM = false;
      const sun = new THREE.DirectionalLight(0xffffff, 1.0);
      sun.castShadow = true;
      sun.shadow.mapSize.set(profile.shadows.mapSize, profile.shadows.mapSize);
      sun.shadow.camera.near = 1;
      sun.shadow.camera.far = profile.shadows.maxDistance;
      sun.shadow.camera.left = -60;
      sun.shadow.camera.right = 60;
      sun.shadow.camera.top = 60;
      sun.shadow.camera.bottom = -60;
      sun.shadow.bias = -0.0015;
      this.scene.add(sun);
      this.scene.add(sun.target);
      this.fallbackSun = sun;
    }
  }

  private disposeSun(): void {
    if (this.csm) {
      this.csm.dispose();
      this.csm.remove();
      this.csm = null;
    }
    if (this.fallbackSun) {
      this.scene.remove(this.fallbackSun);
      this.scene.remove(this.fallbackSun.target);
      this.fallbackSun.dispose();
      this.fallbackSun = null;
    }
  }

  /** Reconstrói o sistema de sol quando o jogador troca o nível gráfico em runtime. */
  applyProfile(profile: QualityProfile): void {
    this.buildSun(profile);
  }

  /** Direção normalizada do sol para uma hora do dia (0–24), em coordenadas de mundo. */
  private sunDirectionFromHour(hour: number): THREE.Vector3 {
    // mapeia 0–24h para um arco de 0–π (nascer a oeste do mapa, poente a leste, por simplicidade)
    const t = (hour / 24) * Math.PI * 2 - Math.PI / 2;
    const elevation = Math.sin(t); // -1 (meia-noite, sol sob o horizonte) .. 1 (meio-dia)
    const azimuth = Math.cos(t);
    const dir = new THREE.Vector3(azimuth, Math.max(elevation, -0.15), 0.35).normalize();
    return dir;
  }

  /** Cor e intensidade da luz solar variam com a altura no céu — quente no horizonte, neutra no zênite. */
  private sunColorAndIntensity(hour: number): { color: THREE.Color; intensity: number } {
    const dir = this.sunDirectionFromHour(hour);
    const elevation = dir.y; // -1..1

    if (elevation < -0.05) {
      // noite: sol praticamente sem contribuição direta
      return { color: new THREE.Color(0x101830), intensity: 0.02 };
    }

    const t = THREE.MathUtils.clamp(elevation / 0.9, 0, 1);
    // perto do horizonte (t baixo): tom alaranjado quente; no zênite: branco levemente azulado
    const horizonColor = new THREE.Color(0xff8a3d);
    const zenithColor = new THREE.Color(0xfff4e0);
    const color = horizonColor.clone().lerp(zenithColor, t);
    const intensity = THREE.MathUtils.lerp(0.4, 3.2, t);
    return { color, intensity };
  }

  /** Chamar a cada frame com deltaTime em segundos reais. */
  update(deltaSeconds: number): void {
    const hoursPerSecond = 24 / (this.minutesPerGameDay * 60);
    this.gameHour = (this.gameHour + deltaSeconds * hoursPerSecond) % 24;

    const dir = this.sunDirectionFromHour(this.gameHour);
    const { color, intensity } = this.sunColorAndIntensity(this.gameHour);

    if (this.usingCSM && this.csm) {
      this.csm.lightDirection.copy(dir).negate();
      for (const light of this.csm.lights) {
        light.color.copy(color);
        light.intensity = intensity;
      }
      this.csm.update();
    } else if (this.fallbackSun) {
      const distance = 80;
      this.fallbackSun.position.copy(dir).multiplyScalar(distance);
      this.fallbackSun.target.position.set(0, 0, 0);
      this.fallbackSun.color.copy(color);
      this.fallbackSun.intensity = intensity;
    }

    // Luz ambiente (céu/chão) acompanha a hora para evitar sombras "pretas" à noite
    const nightFactor = THREE.MathUtils.clamp(1 - Math.max(dir.y, 0) * 1.5, 0.08, 1);
    this.hemi.intensity = THREE.MathUtils.lerp(0.15, 0.55, 1 - nightFactor);
  }

  get isNight(): boolean {
    return this.sunDirectionFromHour(this.gameHour).y < 0.02;
  }

  dispose(): void {
    this.disposeSun();
    this.scene.remove(this.hemi);
  }
}
