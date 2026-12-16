import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

/**
 * PhysicsWorld — encapsula o mundo Rapier.js (WASM). O init() é assíncrono
 * porque o Rapier precisa carregar e instanciar o binário WASM antes de
 * qualquer chamada — isso é real, não opcional: chamar RAPIER.World antes de
 * RAPIER.init() resolver lança erro em runtime, então o boot do jogo espera
 * essa Promise antes de criar qualquer corpo físico.
 */
export class PhysicsWorld {
  public world!: RAPIER.World;
  private accumulator = 0;
  private readonly fixedStep = 1 / 60;
  private eventQueue!: RAPIER.EventQueue;

  private constructor() {}

  static async create(gravityY = -9.81): Promise<PhysicsWorld> {
    await RAPIER.init();
    const instance = new PhysicsWorld();
    instance.world = new RAPIER.World({ x: 0, y: gravityY, z: 0 });
    instance.eventQueue = new RAPIER.EventQueue(true);
    return instance;
  }

  /** Cria um corpo estático de colisão a partir de uma geometria de chão plano. */
  createStaticGroundPlane(width: number, depth: number): RAPIER.RigidBody {
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.05, 0);
    const body = this.world.createRigidBody(bodyDesc);
    const colliderDesc = RAPIER.ColliderDesc.cuboid(width / 2, 0.05, depth / 2)
      .setFriction(1.0)
      .setRestitution(0.0);
    this.world.createCollider(colliderDesc, body);
    return body;
  }

  /** Cria um corpo estático de caixa (para prédios, meio-fios etc.) alinhado a um THREE.Mesh. */
  createStaticBoxFromMesh(mesh: THREE.Object3D, halfExtents: THREE.Vector3): RAPIER.RigidBody {
    const bodyDesc = RAPIER.RigidBodyDesc.fixed()
      .setTranslation(mesh.position.x, mesh.position.y, mesh.position.z)
      .setRotation({ x: mesh.quaternion.x, y: mesh.quaternion.y, z: mesh.quaternion.z, w: mesh.quaternion.w });
    const body = this.world.createRigidBody(bodyDesc);
    const colliderDesc = RAPIER.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z)
      .setFriction(0.9);
    this.world.createCollider(colliderDesc, body);
    return body;
  }

  /** Step de física em passo fixo (determinístico), consumindo o deltaTime variável do rAF. */
  step(deltaSeconds: number): void {
    this.accumulator += Math.min(deltaSeconds, 0.25); // evita "spiral of death" se a aba ficar em background
    while (this.accumulator >= this.fixedStep) {
      this.world.timestep = this.fixedStep;
      this.world.step(this.eventQueue);
      this.accumulator -= this.fixedStep;
    }
  }

  get RAPIER_NS(): typeof RAPIER {
    return RAPIER;
  }

  dispose(): void {
    this.world.free();
  }
}
