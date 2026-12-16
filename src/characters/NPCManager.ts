import * as THREE from 'three';
import { Pedestrian } from './Pedestrian';
import { CityBlock } from '../world/CityBlock';

/**
 * NPCManager — povoa cada CityBlock com pedestres nas duas calçadas. A
 * quantidade por quarteirão é escalada pelo `npcDensity` do QualityProfile
 * ativo (item 27 do briefing: "densidade de NPCs" é um parâmetro de
 * desempenho, não um número fixo).
 */
export class NPCManager {
  private pedestrians: Pedestrian[] = [];
  private pedestriansByBlock = new Map<CityBlock, Pedestrian[]>();

  /** Popula um quarteirão recém-criado/carregado com pedestres nas duas calçadas. */
  populateBlock(block: CityBlock, density: number): void {
    const paths = block.getSidewalkPaths();
    const pedestriansPerSidewalk = Math.max(0, Math.round(4 * density));
    const blockPedestrians: Pedestrian[] = [];

    for (const path of paths) {
      for (let i = 0; i < pedestriansPerSidewalk; i++) {
        const ped = new Pedestrian(path, Math.random());
        block.group.add(ped.mesh);
        blockPedestrians.push(ped);
        this.pedestrians.push(ped);
      }
    }
    this.pedestriansByBlock.set(block, blockPedestrians);
  }

  /** Remove e libera os pedestres de um quarteirão descarregado pelo SectorManager. */
  unloadBlock(block: CityBlock): void {
    const list = this.pedestriansByBlock.get(block);
    if (!list) return;
    for (const ped of list) {
      ped.mesh.parent?.remove(ped.mesh);
      const idx = this.pedestrians.indexOf(ped);
      if (idx >= 0) this.pedestrians.splice(idx, 1);
    }
    this.pedestriansByBlock.delete(block);
  }

  /**
   * `playerPosition` chega em coordenadas de MUNDO. Como cada pedestre é
   * filho do `group` do seu CityBlock (que pode estar deslocado pelo
   * SectorManager), convertemos a posição do jogador para o espaço local de
   * cada quarteirão antes de atualizar — senão a lógica de "desviar do
   * jogador" ficaria errada em qualquer setor que não esteja na origem.
   */
  update(deltaSeconds: number, playerPosition: THREE.Vector3): void {
    const localPlayerPos = new THREE.Vector3();
    for (const [block, list] of this.pedestriansByBlock) {
      localPlayerPos.copy(playerPosition);
      block.group.worldToLocal(localPlayerPos);
      for (const ped of list) ped.update(deltaSeconds, localPlayerPos);
    }
  }

  get count(): number {
    return this.pedestrians.length;
  }
}
