import * as THREE from 'three';
import type { QualityProfile } from './GraphicsSettings';

/**
 * Renderer — encapsula o WebGLRenderer com o pipeline de cor físico correto.
 *
 * Decisões de realismo que NÃO mudam entre tiers de qualidade (isso é o que
 * o usuário pediu explicitamente: Ultra não é "mais saturado"):
 *  - ACESFilmicToneMapping: resposta de cor igual à usada em produção de
 *    cinema/jogos AAA, evita o visual "estourado" do Reinhard/Linear.
 *  - outputColorSpace = SRGBColorSpace: garante que as texturas e luzes
 *    sejam interpretadas em espaço linear e convertidas corretamente na saída.
 *  - physicallyCorrectLights (via decay realista + intensidades em lumens
 *    equivalentes): a luz se comporta de forma fisicamente coerente com a
 *    distância, não um brilho arbitrário.
 */
export class Renderer {
  public readonly webgl: THREE.WebGLRenderer;
  private currentPixelRatio = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.webgl = new THREE.WebGLRenderer({
      canvas,
      antialias: false, // substituído por TAA em pós-processamento nos tiers altos
      powerPreference: 'high-performance',
      stencil: false,
      alpha: false
    });

    this.webgl.toneMapping = THREE.ACESFilmicToneMapping;
    this.webgl.toneMappingExposure = 1.0;
    this.webgl.outputColorSpace = THREE.SRGBColorSpace;

    this.webgl.shadowMap.enabled = true;
    this.webgl.shadowMap.type = THREE.PCFSoftShadowMap;

    this.webgl.setSize(window.innerWidth, window.innerHeight, false);
  }

  /** Aplica um QualityProfile ao renderer (chamado no boot e ao trocar de tier em runtime). */
  applyProfile(profile: QualityProfile): void {
    this.currentPixelRatio = Math.min(window.devicePixelRatio, profile.pixelRatioCap);
    this.webgl.setPixelRatio(this.currentPixelRatio);

    // Em tiers baixos, PCF simples; em tiers altos, PCFSoft (mais caro, mais suave).
    this.webgl.shadowMap.type = profile.shadows.softness > 0
      ? THREE.PCFSoftShadowMap
      : THREE.BasicShadowMap;
  }

  resize(width: number, height: number): void {
    this.webgl.setSize(width, height, false);
  }

  get domElement(): HTMLCanvasElement {
    return this.webgl.domElement;
  }

  dispose(): void {
    this.webgl.dispose();
  }
}
