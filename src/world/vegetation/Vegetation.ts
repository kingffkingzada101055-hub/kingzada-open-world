import * as THREE from 'three';

/**
 * Vegetation — palmeiras e grama com movimento de vento real: em vez de
 * animar ossos, deslocamos vértices no vertex shader (onBeforeCompile),
 * que é o padrão usado em jogos para vegetação em massa, pois permite
 * usar InstancedMesh (milhares de instâncias, 1 draw call) sem custo de
 * CPU por folha.
 */

// Seed por instância derivado da própria matriz de instância (coluna de translação),
// assim não é preciso declarar um atributo customizado extra — funciona tanto para
// InstancedMesh (USE_INSTANCING definido pelo Three.js) quanto para Mesh comum,
// onde o seed cai para 0 (todas as plantas da mesma malha balançam em fase, o que
// é aceitável pois nesse caso cada planta já é um objeto/Group separado).
const WIND_VERTEX_INJECT = `
  #include <begin_vertex>
  #ifdef USE_INSTANCING
    float instanceSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
  #else
    float instanceSeed = 0.0;
  #endif
  float windPhase = uWindTime + position.y * 0.6 + instanceSeed * 6.2831;
  float sway = sin(windPhase) * uWindStrength * smoothstep(0.0, 2.5, position.y);
  transformed.x += sway;
  transformed.z += sway * 0.6;
`;

function applyWindShader(material: THREE.Material, windStrength: number): void {
  material.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uWindTime = { value: 0 };
    shader.uniforms.uWindStrength = { value: windStrength };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `
        #include <common>
        uniform float uWindTime;
        uniform float uWindStrength;
      `)
      .replace('#include <begin_vertex>', WIND_VERTEX_INJECT);
    (material as any).userData.shader = shader;
  };
  material.needsUpdate = true;
}

export class PalmTreeFactory {
  private trunkGeo: THREE.CylinderGeometry;
  private frondGeo: THREE.PlaneGeometry;
  private trunkMat: THREE.MeshStandardMaterial;
  private frondMat: THREE.MeshStandardMaterial;

  constructor() {
    this.trunkGeo = new THREE.CylinderGeometry(0.12, 0.22, 6, 7, 4);
    // leve curvatura do tronco (palmeiras raramente são perfeitamente retas)
    const pos = this.trunkGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const bend = Math.pow((y + 3) / 6, 2) * 0.4;
      pos.setX(i, pos.getX(i) + bend);
    }
    this.trunkGeo.computeVertexNormals();

    this.frondGeo = new THREE.PlaneGeometry(2.6, 0.5, 6, 1);
    this.trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b5338, roughness: 0.9 });
    this.frondMat = new THREE.MeshStandardMaterial({
      color: 0x3a7d3f, roughness: 0.75, side: THREE.DoubleSide,
      alphaTest: 0.4, transparent: true
    });
    // textura alfa sintética simples: faz a folha parecer recortada (serrilhada) em vez de retângulo perfeito
    this.frondMat.alphaMap = this.makeFrondAlpha();
    applyWindShader(this.frondMat, 0.15);
  }

  private makeFrondAlpha(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 32;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 128, 32);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(0, 16);
    for (let x = 0; x <= 128; x += 4) {
      const y = 16 - Math.sin((x / 128) * Math.PI) * 14;
      ctx.lineTo(x, y);
    }
    for (let x = 128; x >= 0; x -= 4) {
      const y = 16 + Math.sin((x / 128) * Math.PI) * 14;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    const tex = new THREE.CanvasTexture(c);
    return tex;
  }

  create(seed = 0): THREE.Group {
    const group = new THREE.Group();
    group.name = 'palm_tree';

    const trunk = new THREE.Mesh(this.trunkGeo, this.trunkMat);
    trunk.position.y = 3;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    group.add(trunk);

    const frondCount = 7;
    for (let i = 0; i < frondCount; i++) {
      const frond = new THREE.Mesh(this.frondGeo, this.frondMat);
      const angle = (i / frondCount) * Math.PI * 2 + seed;
      frond.position.set(0.4, 5.9, 0);
      frond.rotation.y = angle;
      frond.rotation.z = -0.35;
      frond.castShadow = true;
      group.add(frond);
    }

    return group;
  }

  /** Avança o tempo de vento para todos os materiais com shader de vento aplicado. */
  updateWind(time: number): void {
    const shader = (this.frondMat as any).userData.shader;
    if (shader) shader.uniforms.uWindTime.value = time;
  }
}

/**
 * Grama em instâncias — milhares de lâminas via InstancedMesh, com leve
 * vento por vértice. Densidade controlada pelo QualityProfile.
 */
export class GrassPatch {
  mesh: THREE.InstancedMesh;
  private material: THREE.MeshStandardMaterial;

  constructor(areaWidth: number, areaDepth: number, density: number) {
    const bladeGeo = new THREE.PlaneGeometry(0.06, 0.35, 1, 3);
    bladeGeo.translate(0, 0.175, 0); // pivot na base

    this.material = new THREE.MeshStandardMaterial({
      color: 0x4c8a3f, roughness: 0.8, side: THREE.DoubleSide
    });
    applyWindShader(this.material, 0.08);

    const count = Math.max(1, Math.floor(areaWidth * areaDepth * density * 4));
    this.mesh = new THREE.InstancedMesh(bladeGeo, this.material, count);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;

    const dummy = new THREE.Object3D();
    let s = 12345;
    const rand = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };

    for (let i = 0; i < count; i++) {
      dummy.position.set(
        (rand() - 0.5) * areaWidth,
        0,
        (rand() - 0.5) * areaDepth
      );
      dummy.rotation.y = rand() * Math.PI * 2;
      const scale = 0.7 + rand() * 0.6;
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  updateWind(time: number): void {
    const shader = (this.material as any).userData.shader;
    if (shader) shader.uniforms.uWindTime.value = time;
  }
}
