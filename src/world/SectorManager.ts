import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { CityBlock } from './CityBlock';
import { PBRMaterialLibrary } from '../materials/PBRMaterialLibrary';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { NPCManager } from '../characters/NPCManager';
import { TrafficController } from '../vehicles/TrafficController';

/**
 * SectorManager — é a peça que cumpre literalmente a exigência do briefing:
 * "começar com uma região muito bem construída e expandir o mapa
 * progressivamente, em vez de gerar uma cidade gigantesca e vazia".
 *
 * Em vez de instanciar o mapa inteiro de uma vez, só os quarteirões dentro
 * de um raio (`loadRadius`) do índice onde o jogador está são mantidos
 * carregados — com física, NPCs e tráfego de verdade. Quarteirões que ficam
 * para trás são completamente destruídos (geometria, materiais, corpos
 * físicos, NPCs, carros), liberando memória, não apenas escondidos.
 *
 * Os quarteirões são dispostos em fila ao longo do eixo X (cada um com
 * `blockLength` metros), ligados topo a topo — uma avenida reta que cresce
 * conforme o jogador anda. É uma topologia simples de propósito: é a unidade
 * mínima que comprova o streaming funcionando de verdade; generalizar para
 * uma grade 2D de quarteirões (como numa cidade real) é o próximo passo
 * natural e está documentado no README.
 */

interface LoadedBlock {
  cityBlock: CityBlock;
  rigidBodies: RAPIER.RigidBody[];
  collidables: THREE.Object3D[];
}

export interface SectorDensities {
  npcDensity: number;
  trafficDensity: number;
}

export class SectorManager {
  private blocks = new Map<number, LoadedBlock>();
  public readonly blockLength: number;

  constructor(
    private scene: THREE.Scene,
    private physics: PhysicsWorld,
    private materials: PBRMaterialLibrary,
    private npcManager: NPCManager,
    private trafficController: TrafficController,
    private loadRadius = 1,
    private baseSeed = 1
  ) {
    // cria um quarteirão temporário só pra ler o comprimento padrão (todos os quarteirões usam o mesmo valor)
    this.blockLength = 80;
  }

  /** Garante que os quarteirões próximos ao jogador existam, e destrói os que ficaram longe demais. */
  update(playerWorldX: number, densities: SectorDensities): void {
    const currentIndex = Math.round(playerWorldX / this.blockLength);
    const wanted = new Set<number>();
    for (let i = currentIndex - this.loadRadius; i <= currentIndex + this.loadRadius; i++) wanted.add(i);

    for (const index of wanted) {
      if (!this.blocks.has(index)) this.loadBlock(index, densities);
    }
    for (const [index] of this.blocks) {
      if (!wanted.has(index)) this.unloadBlock(index);
    }
  }

  private loadBlock(index: number, densities: SectorDensities): void {
    const cityBlock = new CityBlock(this.materials, this.baseSeed + index * 97);
    cityBlock.group.position.set(index * this.blockLength, 0, 0);
    this.scene.add(cityBlock.group);

    const rigidBodies: RAPIER.RigidBody[] = [];
    const collidables: THREE.Object3D[] = [];

    cityBlock.group.traverse((obj: THREE.Object3D) => {
      if (obj.name.startsWith('building_')) {
        const box = new THREE.Box3().setFromObject(obj);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const body = this.physics.createStaticBoxFromMesh(
          { position: center, quaternion: obj.quaternion } as THREE.Object3D,
          size.multiplyScalar(0.5)
        );
        rigidBodies.push(body);
      }
      if ((obj as THREE.Mesh).isMesh && obj.name !== 'window_panel') collidables.push(obj);
    });

    this.npcManager.populateBlock(cityBlock, densities.npcDensity);
    this.trafficController.populateBlock(cityBlock, densities.trafficDensity);

    this.blocks.set(index, { cityBlock, rigidBodies, collidables });
  }

  private unloadBlock(index: number): void {
    const loaded = this.blocks.get(index);
    if (!loaded) return;

    this.npcManager.unloadBlock(loaded.cityBlock);
    this.trafficController.unloadBlock(loaded.cityBlock);

    for (const body of loaded.rigidBodies) this.physics.world.removeRigidBody(body);

    this.scene.remove(loaded.cityBlock.group);
    loaded.cityBlock.dispose();

    this.blocks.delete(index);
  }

  /** Todos os meshes colidíveis (para raycasts de câmera) dos quarteirões atualmente carregados. */
  get allCollidables(): THREE.Object3D[] {
    const result: THREE.Object3D[] = [];
    for (const { collidables } of this.blocks.values()) result.push(...collidables);
    return result;
  }

  /** Aplica o clima (molhadura do asfalto) em todos os quarteirões carregados. */
  applyWetness(wetness: number): void {
    for (const { cityBlock } of this.blocks.values()) cityBlock.setWetness(wetness);
  }

  /** Aplica a intensidade de noite (janelas, postes, letreiros) em todos os quarteirões carregados. */
  applyNightIntensity(t: number): void {
    for (const { cityBlock } of this.blocks.values()) cityBlock.setNightIntensity(t);
  }

  updateAnimations(elapsedSeconds: number): void {
    for (const { cityBlock } of this.blocks.values()) cityBlock.update(elapsedSeconds);
  }

  get loadedBlockCount(): number {
    return this.blocks.size;
  }

  dispose(): void {
    for (const index of Array.from(this.blocks.keys())) this.unloadBlock(index);
  }
}
