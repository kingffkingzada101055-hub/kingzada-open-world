import * as THREE from 'three';
import { PBRMaterialLibrary } from '../../materials/PBRMaterialLibrary';

/**
 * Road — constrói um segmento reto de rua: pista de asfalto com faixas
 * pintadas (lane markings reais via geometria fina, não decalque genérico),
 * meio-fio e calçada de concreto.
 */
export const LANE_WIDTH = 3.3;
export const SIDEWALK_WIDTH = 2.2;
export const CURB_WIDTH = 0.25;

export class RoadBuilder {
  constructor(private materials: PBRMaterialLibrary) {}

  /** Cria um segmento de rua ao longo do eixo X, centrado na origem local. */
  buildStraightSegment(length: number, laneCount = 2, wetness = 0): THREE.Group {
    const group = new THREE.Group();
    group.name = 'road_segment';

    const laneWidth = LANE_WIDTH;
    const roadWidth = laneWidth * laneCount;
    const sidewalkWidth = SIDEWALK_WIDTH;

    // pista
    const roadGeo = new THREE.PlaneGeometry(length, roadWidth);
    const road = new THREE.Mesh(roadGeo, this.materials.asphalt(wetness, Math.max(1, length / 6)));
    road.rotation.x = -Math.PI / 2;
    road.receiveShadow = true;
    road.name = 'road_surface';
    group.add(road);
    group.userData.roadMesh = road;

    // faixa central tracejada (apenas se houver 2+ faixas por sentido)
    if (laneCount >= 2) {
      const dashLength = 1.2, gap = 1.0;
      const dashCount = Math.floor(length / (dashLength + gap));
      const dashMat = new THREE.MeshStandardMaterial({ color: 0xf2d24a, roughness: 0.6, emissive: 0x000000 });
      for (let i = 0; i < dashCount; i++) {
        const dash = new THREE.Mesh(new THREE.PlaneGeometry(dashLength, 0.12), dashMat);
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(-length / 2 + i * (dashLength + gap) + dashLength / 2, 0.01, 0);
        dash.receiveShadow = true;
        group.add(dash);
      }
    }

    // faixas de borda (linhas contínuas brancas)
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0xe8e8e0, roughness: 0.6 });
    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(new THREE.PlaneGeometry(length, 0.12), edgeMat);
      edge.rotation.x = -Math.PI / 2;
      edge.position.set(0, 0.01, side * (roadWidth / 2 - 0.15));
      edge.receiveShadow = true;
      group.add(edge);
    }

    // meio-fio + calçada nos dois lados
    for (const side of [-1, 1]) {
      const curbGeo = new THREE.BoxGeometry(length, 0.18, 0.25);
      const curb = new THREE.Mesh(curbGeo, this.materials.concrete(1));
      curb.position.set(0, 0.09, side * (roadWidth / 2 + 0.12));
      curb.castShadow = true;
      curb.receiveShadow = true;
      group.add(curb);

      const sidewalkGeo = new THREE.PlaneGeometry(length, sidewalkWidth);
      const sidewalk = new THREE.Mesh(sidewalkGeo, this.materials.concrete(Math.max(1, length / 4)));
      sidewalk.rotation.x = -Math.PI / 2;
      sidewalk.position.set(0, 0.18, side * (roadWidth / 2 + 0.25 + sidewalkWidth / 2));
      sidewalk.receiveShadow = true;
      group.add(sidewalk);
    }

    group.userData.roadWidth = roadWidth;
    group.userData.sidewalkWidth = sidewalkWidth;
    group.userData.totalWidth = roadWidth + 2 * (0.25 + sidewalkWidth);
    return group;
  }
}
