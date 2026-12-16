import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vehicle, SPORTS_CAR_SPEC, SUV_SPEC, type VehicleSpec } from './Vehicle';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { PBRMaterialLibrary } from '../materials/PBRMaterialLibrary';
import { CityBlock } from '../world/CityBlock';

/**
 * TrafficController — dirige carros de IA usando a MESMA física real de
 * suspensão por raycast do `Vehicle.ts` (não é animação fingindo física).
 * Cada carro:
 *  - mantém-se no centro da própria faixa com um controlador proporcional
 *    de direção (erro lateral -> ângulo de esterço);
 *  - acelera até uma velocidade-alvo e freia se estiver acima dela;
 *  - lança um raio à frente e freia se detectar outro veículo ou o jogador
 *    (detecção real de obstáculo, item 19 do briefing: "reação a obstáculos",
 *    "frenagem", "distância de segurança");
 *  - ao alcançar o fim do trecho de rua do quarteirão, "reaparece" no início
 *    da mesma faixa — simplificação honesta: ainda não há rede de rotas
 *    entre quarteirões (isso depende do SectorManager ligar as pontas das
 *    ruas, documentado como próximo passo no README).
 */

interface TrafficVehicleRuntime {
  vehicle: Vehicle;
  block: CityBlock;
  laneZOffset: number;
  direction: 1 | -1;
  targetSpeedKmh: number;
}

const TRAFFIC_SPECS: VehicleSpec[] = [SPORTS_CAR_SPEC, SUV_SPEC];

export class TrafficController {
  private vehicles: TrafficVehicleRuntime[] = [];
  private vehiclesByBlock = new Map<CityBlock, TrafficVehicleRuntime[]>();

  constructor(
    private physics: PhysicsWorld,
    private materials: PBRMaterialLibrary,
    private scene: THREE.Scene
  ) {}

  /** Popula um quarteirão com carros de tráfego nas suas faixas, escalado por densidade (QualityProfile.vehicleTrafficDensity). */
  populateBlock(block: CityBlock, density: number): void {
    const lanes = block.getLaneInfos();
    const carsPerLane = Math.max(0, Math.round(2 * density));
    const runtimeList: TrafficVehicleRuntime[] = [];

    for (const lane of lanes) {
      for (let i = 0; i < carsPerLane; i++) {
        const spec = TRAFFIC_SPECS[Math.floor(Math.random() * TRAFFIC_SPECS.length)];
        const localX = -block.blockLength / 2 + (block.blockLength * (i + 0.5)) / carsPerLane;
        const localPos = new THREE.Vector3(localX, 1.0, lane.zOffset);
        const worldPos = block.group.localToWorld(localPos.clone());

        const vehicle = new Vehicle(this.physics, spec, this.materials, worldPos);
        const yaw = lane.direction > 0 ? Math.PI / 2 : -Math.PI / 2;
        vehicle.teleportTo(worldPos, yaw);
        this.scene.add(vehicle.group);

        const runtime: TrafficVehicleRuntime = {
          vehicle,
          block,
          laneZOffset: lane.zOffset,
          direction: lane.direction,
          targetSpeedKmh: 28 + Math.random() * 14
        };
        runtimeList.push(runtime);
        this.vehicles.push(runtime);
      }
    }
    this.vehiclesByBlock.set(block, runtimeList);
  }

  unloadBlock(block: CityBlock): void {
    const list = this.vehiclesByBlock.get(block);
    if (!list) return;
    for (const r of list) {
      this.scene.remove(r.vehicle.group);
      r.vehicle.dispose();
      const idx = this.vehicles.indexOf(r);
      if (idx >= 0) this.vehicles.splice(idx, 1);
    }
    this.vehiclesByBlock.delete(block);
  }

  /** Chamado no mesmo passo fixo da física, depois de `physics.step()`. */
  update(deltaSeconds: number): void {
    for (const r of this.vehicles) {
      const { vehicle, block, laneZOffset, direction, targetSpeedKmh } = r;

      const localPos = block.group.worldToLocal(vehicle.position.clone());
      const forward = vehicle.getForwardVector();

      // --- respawn ao chegar no fim do trecho (simplificação documentada no README) ---
      const halfLength = block.blockLength / 2 - 2;
      if ((direction > 0 && localPos.x > halfLength) || (direction < 0 && localPos.x < -halfLength)) {
        const respawnLocalX = direction > 0 ? -halfLength : halfLength;
        const respawnWorld = block.group.localToWorld(new THREE.Vector3(respawnLocalX, 1.0, laneZOffset));
        vehicle.teleportTo(respawnWorld, direction > 0 ? Math.PI / 2 : -Math.PI / 2);
        continue;
      }

      // --- controlador de direção: erro lateral até o centro da própria faixa ---
      const lateralError = laneZOffset - localPos.z; // local, mesma orientação dos eixos do mundo (blocos não rotacionam)
      const desiredDirLocal = new THREE.Vector3(direction, 0, THREE.MathUtils.clamp(lateralError * 0.6, -0.6, 0.6)).normalize();
      const currentYaw = Math.atan2(forward.x, forward.z);
      const desiredYaw = Math.atan2(desiredDirLocal.x, desiredDirLocal.z);
      let yawError = desiredYaw - currentYaw;
      yawError = THREE.MathUtils.euclideanModulo(yawError + Math.PI, Math.PI * 2) - Math.PI;
      const steer = THREE.MathUtils.clamp(yawError * 1.4, -1, 1);

      // --- detecção de obstáculo à frente (outro carro ou o jogador) ---
      const origin = vehicle.position.clone().addScaledVector(forward, 2.2);
      origin.y += 0.4;
      const ray = new RAPIER.Ray({ x: origin.x, y: origin.y, z: origin.z }, { x: forward.x, y: forward.y, z: forward.z });
      const safeDistance = 2 + vehicle.speedKilometersPerHour / 10;
      const hit = this.physics.world.castRay(ray, safeDistance, true, undefined, undefined, undefined, vehicle.body);
      const obstacleAhead = hit !== null;

      // --- controlador de velocidade ---
      const speed = vehicle.speedKilometersPerHour * direction; // sinal considera o sentido da faixa
      let throttle = 0, brake = 0;
      if (obstacleAhead) {
        brake = 1;
      } else if (speed < targetSpeedKmh) {
        throttle = THREE.MathUtils.clamp((targetSpeedKmh - speed) / targetSpeedKmh, 0.2, 1);
      } else {
        brake = THREE.MathUtils.clamp((speed - targetSpeedKmh) / targetSpeedKmh, 0, 0.5);
      }

      vehicle.update({ throttle, brake, steer, handbrake: false }, deltaSeconds);
    }
  }

  get count(): number {
    return this.vehicles.length;
  }
}
