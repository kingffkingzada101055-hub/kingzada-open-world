import * as THREE from 'three';
import { PBRMaterialLibrary } from '../materials/PBRMaterialLibrary';
import { BuildingFactory, randomBuildingParams, type BuildingParams } from './buildings/Building';
import { RoadBuilder, LANE_WIDTH } from './terrain/Road';
import { StreetFurnitureFactory } from './buildings/StreetFurniture';
import { PalmTreeFactory, GrassPatch } from './vegetation/Vegetation';

export interface LaneInfo {
  /** Offset lateral (local Z) do centro da faixa em relação ao eixo da rua. */
  zOffset: number;
  /** +1 = tráfego andando no sentido +X local, -1 = sentido -X. */
  direction: 1 | -1;
}

/**
 * CityBlock — monta UM quarteirão real e detalhado (não um mapa vazio nem um
 * gerador aleatório sem curadoria): uma rua principal com duas calçadas,
 * 6 lotes de prédios com estilos variados (vidro corporativo, residencial,
 * luxo), postes de luz espaçados, um letreiro de loja, palmeiras no canteiro
 * e grama ao redor.
 *
 * Esta é a unidade que o sistema de streaming (etapa futura) vai repetir e
 * variar para expandir o mapa progressivamente — exatamente como pedido:
 * "começar com uma região muito bem construída e expandir aos poucos".
 */
export class CityBlock {
  public readonly group = new THREE.Group();
  public readonly blockLength = 80;
  public totalWidth = 0;
  public sidewalkOuterOffset = 0;
  public sidewalkCenterOffset = 0;
  private roadMesh!: THREE.Mesh;
  private streetLights: THREE.PointLight[] = [];
  private lampMaterials: THREE.MeshStandardMaterial[] = [];
  private windowMaterials: THREE.MeshStandardMaterial[] = [];
  private signMaterials: THREE.MeshStandardMaterial[] = [];
  private palmFactory = new PalmTreeFactory();
  private grassPatches: GrassPatch[] = [];
  private currentWetness = 0;
  private puddleMeshes: THREE.Mesh[] = [];

  constructor(private materials: PBRMaterialLibrary, seed = 1) {
    this.group.name = 'city_block';
    this.build(seed);
  }

  private build(seed: number): void {
    const roadBuilder = new RoadBuilder(this.materials);
    const buildingFactory = new BuildingFactory(this.materials);
    const furniture = new StreetFurnitureFactory(this.materials);

    const blockLength = this.blockLength;

    // --- Rua principal ---
    const road = roadBuilder.buildStraightSegment(blockLength, 2, 0);
    this.group.add(road);
    const totalWidth = road.userData.totalWidth as number;
    const sidewalkWidth = road.userData.sidewalkWidth as number;
    const sidewalkOuterOffset = totalWidth / 2;
    this.totalWidth = totalWidth;
    this.sidewalkOuterOffset = sidewalkOuterOffset;
    this.sidewalkCenterOffset = sidewalkOuterOffset + 0.25 + sidewalkWidth / 2;
    this.roadMesh = road.userData.roadMesh as THREE.Mesh;

    // --- Lotes de prédios nos dois lados da rua ---
    const styles: BuildingParams['style'][] = ['corporate_glass', 'residential', 'luxury', 'favela', 'industrial'];
    const lotsPerSide = 4;
    const lotSpacing = blockLength / lotsPerSide;

    for (let side of [-1, 1]) {
      for (let i = 0; i < lotsPerSide; i++) {
        const localSeed = seed * 1000 + side * 100 + i;
        const style = styles[(i + (side > 0 ? 2 : 0)) % styles.length];
        const params = randomBuildingParams(localSeed, style);

        const building = buildingFactory.create(params);
        const x = -blockLength / 2 + lotSpacing * i + lotSpacing / 2;
        const z = side * (sidewalkOuterOffset + 1.5 + params.depth / 2);
        building.position.set(x, 0, z);
        building.rotation.y = side > 0 ? Math.PI : 0; // fachada de janelas sempre voltada pra rua
        this.group.add(building);
        this.windowMaterials.push(...(building.userData.windowMaterials as THREE.MeshStandardMaterial[]));

        // letreiro de loja no térreo dos prédios residenciais/luxo
        if (style === 'residential' || style === 'luxury') {
          const sign = furniture.createShopSign(i % 2 === 0 ? 'MERCADO' : 'CAFÉ', i % 2 === 0 ? 0xff5050 : 0x50c8ff);
          sign.position.set(x, 3.2, side * (sidewalkOuterOffset + 0.05));
          sign.rotation.y = side > 0 ? Math.PI : 0;
          this.group.add(sign);
          this.signMaterials.push(sign.material as THREE.MeshStandardMaterial);
        }
      }
    }

    // --- Postes de luz espaçados ao longo das duas calçadas ---
    const lightSpacing = 16;
    const lightCount = Math.floor(blockLength / lightSpacing);
    for (let side of [-1, 1]) {
      for (let i = 0; i <= lightCount; i++) {
        const { group: lightGroup, light } = furniture.createStreetLight();
        lightGroup.position.set(-blockLength / 2 + i * lightSpacing, 0, side * (sidewalkOuterOffset + 0.4));
        this.group.add(lightGroup);
        this.streetLights.push(light);
        this.lampMaterials.push(lightGroup.userData.lampMaterial);
      }
    }

    // --- Canteiro central com palmeiras + grama ---
    for (let i = 0; i < 6; i++) {
      const palm = this.palmFactory.create(i * 0.7);
      palm.position.set(-blockLength / 2 + 10 + i * 12, 0, (i % 2 === 0 ? 1 : -1) * (totalWidth / 2 - 0.5));
      palm.scale.setScalar(0.8 + (i % 3) * 0.15);
      this.group.add(palm);
    }

    const grass = new GrassPatch(blockLength, 3, 0.6);
    grass.mesh.position.set(0, 0.01, totalWidth / 2 + 1.5);
    this.group.add(grass.mesh);
    this.grassPatches.push(grass);

    const grass2 = new GrassPatch(blockLength, 3, 0.6);
    grass2.mesh.position.set(0, 0.01, -(totalWidth / 2 + 1.5));
    this.group.add(grass2.mesh);
    this.grassPatches.push(grass2);

    // --- Poças de chuva: existem sempre na cena, mas com opacidade 0 até chover (ver setWetness) ---
    const puddleMat = () => new THREE.MeshPhysicalMaterial({
      color: 0x0d1a22,
      roughness: 0.05,
      metalness: 0.0,
      transparent: true,
      opacity: 0,
      envMapIntensity: 1.5,
      depthWrite: false
    });
    let puddleSeed = seed * 7 + 3;
    const puddleRand = () => { puddleSeed = (puddleSeed * 1103515245 + 12345) & 0x7fffffff; return puddleSeed / 0x7fffffff; };
    for (let i = 0; i < 7; i++) {
      const w = 1.5 + puddleRand() * 2.2, d = 0.9 + puddleRand() * 1.6;
      const puddle = new THREE.Mesh(new THREE.CircleGeometry(1, 16), puddleMat());
      puddle.scale.set(w, d, 1);
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set(
        -blockLength / 2 + puddleRand() * blockLength,
        0.015,
        (puddleRand() - 0.5) * (totalWidth - 1.5)
      );
      this.group.add(puddle);
      this.puddleMeshes.push(puddle);
    }
  }

  /** Chamado pelo DayNightCycle (via Engine) para acender luzes/janelas/letreiros à noite. */
  setNightIntensity(t: number): void {
    // t: 0 = dia pleno, 1 = noite plena
    for (const light of this.streetLights) light.intensity = t * 6;
    for (const mat of this.lampMaterials) mat.emissiveIntensity = t * 1.5;
    for (const mat of this.windowMaterials) mat.emissiveIntensity = t * 2.2;
    for (const mat of this.signMaterials) mat.emissiveIntensity = t * 3.0;
  }

  update(elapsedSeconds: number): void {
    this.palmFactory.updateWind(elapsedSeconds);
    for (const patch of this.grassPatches) patch.updateWind(elapsedSeconds);
  }

  /**
   * Waypoints (em espaço local do grupo do quarteirão) ao longo das duas
   * calçadas, usados pelo NPCManager para rotas de pedestres. Cada polilinha
   * tem alguns pontos intermediários (não só início/fim) para permitir que o
   * pedestre pare em pontos variados, não apenas nas pontas do quarteirão.
   */
  getSidewalkPaths(): THREE.Vector3[][] {
    const margin = 4;
    const usableLength = this.blockLength - margin * 2;
    const pointsPerPath = 5;
    const paths: THREE.Vector3[][] = [];
    for (const side of [-1, 1] as const) {
      const z = side * this.sidewalkCenterOffset;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < pointsPerPath; i++) {
        const x = -usableLength / 2 + (usableLength * i) / (pointsPerPath - 1);
        pts.push(new THREE.Vector3(x, 0, z));
      }
      paths.push(pts);
    }
    return paths;
  }

  /** Centros de faixa (em Z local) para o tráfego de IA, com o sentido de circulação de cada uma. */
  getLaneInfos(): LaneInfo[] {
    return [
      { zOffset: -LANE_WIDTH / 2, direction: 1 },
      { zOffset: LANE_WIDTH / 2, direction: -1 }
    ];
  }

  /**
   * Troca o material do asfalto para a variante molhada/seca (sistema de
   * clima) e revela/esconde as poças. A resíntese de textura (asphalt())
   * só acontece quando o nível arredondado muda (10 níveis), não a cada
   * frame — resintetizar uma textura 4K todo frame seria um desperdício de
   * CPU sem ganho visual perceptível.
   */
  setWetness(wetness: number): void {
    const clamped = THREE.MathUtils.clamp(wetness, 0, 1);
    for (const puddle of this.puddleMeshes) {
      (puddle.material as THREE.MeshPhysicalMaterial).opacity = clamped * 0.85;
    }

    const rounded = Math.round(clamped * 10) / 10;
    if (rounded === this.currentWetness) return;
    this.currentWetness = rounded;
    const oldMat = this.roadMesh.material as THREE.Material;
    this.roadMesh.material = this.materials.asphalt(rounded, Math.max(1, this.blockLength / 6));
    oldMat.dispose();
  }

  dispose(): void {
    this.group.traverse((obj: THREE.Object3D) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        const mat = obj.material;
        if (Array.isArray(mat)) mat.forEach(m => m.dispose());
        else mat?.dispose();
      }
    });
  }
}
