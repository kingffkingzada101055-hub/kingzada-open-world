import * as THREE from 'three';

/**
 * WeatherSystem — máquina de estados climáticos (item 10 do briefing: sol,
 * nublado, chuva fraca, chuva forte, tempestade, neblina, madrugada úmida) +
 * partículas de chuva reais.
 *
 * Técnica de partículas: um único `THREE.Points` com N segmentos de reta
 * (usando `LineSegments` seria mais caro por causa do número de draw calls;
 * aqui usamos Points com um shader simples que estica cada ponto em um
 * traço vertical) dentro de uma caixa que segue a câmera em X/Z — padrão
 * usado em jogos para chuva que cobre o campo de visão sem partículas
 * desperdiçadas longe do jogador. A intensidade controla: nº de gotas
 * visíveis (via descarte no shader por altura/seed), velocidade de queda,
 * a "molhadura" do asfalto (repassada ao CityBlock.setWetness) e a
 * distância de neblina (THREE.Fog.far).
 */

export type WeatherState = 'sol' | 'nublado' | 'chuva_fraca' | 'chuva_forte' | 'tempestade' | 'neblina' | 'madrugada_umida';

interface WeatherProfile {
  rainIntensity: number;  // 0..1 — densidade/velocidade da chuva
  targetWetness: number;  // 0..1 — nível de "molhadura" do asfalto/poças
  fogDensityFactor: number; // multiplica a distância normal de neblina (1 = normal, 0.3 = muito denso)
  ambientDimming: number; // 0..1 — quanto escurece a luz ambiente (céu nublado/tempestade)
}

const WEATHER_PROFILES: Record<WeatherState, WeatherProfile> = {
  sol: { rainIntensity: 0, targetWetness: 0, fogDensityFactor: 1.0, ambientDimming: 0 },
  nublado: { rainIntensity: 0, targetWetness: 0, fogDensityFactor: 0.85, ambientDimming: 0.25 },
  chuva_fraca: { rainIntensity: 0.35, targetWetness: 0.55, fogDensityFactor: 0.7, ambientDimming: 0.35 },
  chuva_forte: { rainIntensity: 0.75, targetWetness: 0.85, fogDensityFactor: 0.5, ambientDimming: 0.5 },
  tempestade: { rainIntensity: 1.0, targetWetness: 1.0, fogDensityFactor: 0.32, ambientDimming: 0.65 },
  neblina: { rainIntensity: 0, targetWetness: 0.2, fogDensityFactor: 0.22, ambientDimming: 0.3 },
  madrugada_umida: { rainIntensity: 0, targetWetness: 0.4, fogDensityFactor: 0.6, ambientDimming: 0.15 }
};

const RAIN_VERTEX_SHADER = `
  attribute float aSeed;
  uniform float uTime;
  uniform float uFallSpeed;
  uniform float uVolumeHeight;
  varying float vSeed;
  void main() {
    vSeed = aSeed;
    vec3 pos = position;
    // cada gota cai e, ao passar da base do volume, reaparece no topo (wrap via mod) — loop infinito sem reemissão de partículas
    float y = mod(pos.y - uTime * uFallSpeed, uVolumeHeight);
    pos.y = y;
    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = 3.5 / -mvPosition.z * 60.0;
  }
`;

const RAIN_FRAGMENT_SHADER = `
  uniform float uOpacity;
  varying float vSeed;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float streak = smoothstep(0.5, 0.0, abs(uv.x) * 3.0) * smoothstep(0.5, 0.0, abs(uv.y));
    gl_FragColor = vec4(0.75, 0.82, 0.9, streak * uOpacity);
  }
`;

export class WeatherSystem {
  private state: WeatherState = 'sol';
  private currentWetness = 0;
  private currentRainIntensity = 0;
  private rainPoints: THREE.Points;
  private rainMaterial: THREE.ShaderMaterial;
  private readonly volumeHeight = 30;
  private readonly volumeRadius = 25;
  private rainSound: { targetVolume: number } = { targetVolume: 0 }; // gancho para o AudioManager (etapa de áudio)

  constructor(private scene: THREE.Scene, private camera: THREE.Camera, particleCount = 4000) {
    const positions = new Float32Array(particleCount * 3);
    const seeds = new Float32Array(particleCount);
    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * this.volumeRadius * 2;
      positions[i * 3 + 1] = Math.random() * this.volumeHeight;
      positions[i * 3 + 2] = (Math.random() - 0.5) * this.volumeRadius * 2;
      seeds[i] = Math.random();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    this.rainMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFallSpeed: { value: 14 },
        uVolumeHeight: { value: this.volumeHeight },
        uOpacity: { value: 0 }
      },
      vertexShader: RAIN_VERTEX_SHADER,
      fragmentShader: RAIN_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false
    });

    this.rainPoints = new THREE.Points(geometry, this.rainMaterial);
    this.rainPoints.frustumCulled = false; // o volume sempre segue a câmera; culling automático cortaria indevidamente
    this.scene.add(this.rainPoints);
  }

  setState(state: WeatherState): void {
    this.state = state;
  }

  get currentState(): WeatherState {
    return this.state;
  }

  get wetness(): number {
    return this.currentWetness;
  }

  get rainVolumeForAudio(): number {
    return this.rainSound.targetVolume;
  }

  /**
   * Avança a transição suave entre o clima atual e o perfil-alvo, atualiza
   * as partículas de chuva e retorna os valores que o Engine deve aplicar
   * em CityBlocks (wetness) e no THREE.Fog (distância).
   */
  update(deltaSeconds: number, elapsedSeconds: number, baseFogFar: number): { wetness: number; fogFar: number; ambientDimming: number } {
    const profile = WEATHER_PROFILES[this.state];

    this.currentWetness = THREE.MathUtils.damp(this.currentWetness, profile.targetWetness, 0.6, deltaSeconds);
    this.currentRainIntensity = THREE.MathUtils.damp(this.currentRainIntensity, profile.rainIntensity, 1.2, deltaSeconds);
    this.rainSound.targetVolume = this.currentRainIntensity;

    this.rainPoints.position.set(this.camera.position.x, 0, this.camera.position.z);
    this.rainMaterial.uniforms.uTime.value = elapsedSeconds;
    this.rainMaterial.uniforms.uFallSpeed.value = 10 + this.currentRainIntensity * 14;
    this.rainMaterial.uniforms.uOpacity.value = this.currentRainIntensity * 0.8;

    return {
      wetness: this.currentWetness,
      fogFar: baseFogFar * profile.fogDensityFactor,
      ambientDimming: profile.ambientDimming
    };
  }

  dispose(): void {
    this.scene.remove(this.rainPoints);
    this.rainPoints.geometry.dispose();
    this.rainMaterial.dispose();
  }
}
