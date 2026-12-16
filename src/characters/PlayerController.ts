import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { PhysicsWorld } from '../physics/PhysicsWorld';

/**
 * PlayerController — controla o personagem usando o KinematicCharacterController
 * do próprio Rapier (RAPIER.KinematicCharacterController), que é a API oficial
 * da engine para isso: ela resolve colisão com "slide along walls" correto e
 * detecta chão real (apoio), evitando os dois problemas citados no briefing
 * ("não atravessar paredes" e "não parecer que desliza no chão").
 *
 * O modelo visual aqui é um humanoide de baixo nível (cápsula + blocos
 * proporcionais) — NÃO é um personagem rigged com esqueleto e animações por
 * quadro-chave, porque isso exige um asset .glb real (modelo + skinning +
 * clips de animação) que este ambiente não tem como gerar. Está documentado
 * como limitação no README; a física e o controle de movimento são reais e
 * funcionais mesmo com esse visual provisório, e um .glb completo pode ser
 * encaixado aqui depois trocando apenas `buildPlaceholderMesh()`.
 */

export interface PlayerInputState {
  moveX: number; // -1..1 (strafe)
  moveZ: number; // -1..1 (frente/trás)
  run: boolean;
  jumpPressed: boolean;
  cameraYaw: number; // direção da câmera em radianos, para mover relativo à câmera
}

const WALK_SPEED = 2.4;
const RUN_SPEED = 5.8;
const JUMP_SPEED = 5.5;
const GRAVITY = -9.81;
const CAPSULE_RADIUS = 0.35;
const CAPSULE_HALF_HEIGHT = 0.55; // altura total da parte cilíndrica; capsula total ~ 2*(half+radius)

export class PlayerController {
  public readonly mesh: THREE.Group;
  private controller: RAPIER.KinematicCharacterController;
  private rigidBody: RAPIER.RigidBody;
  private collider: RAPIER.Collider;
  private verticalVelocity = 0;
  private grounded = false;
  private facingAngle = 0;
  private legSwing = 0;
  private leftLeg!: THREE.Mesh;
  private rightLeg!: THREE.Mesh;
  private leftArm!: THREE.Mesh;
  private rightArm!: THREE.Mesh;

  constructor(private physics: PhysicsWorld, startPosition: THREE.Vector3) {
    this.mesh = this.buildPlaceholderMesh();
    this.mesh.position.copy(startPosition);

    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(startPosition.x, startPosition.y, startPosition.z);
    this.rigidBody = physics.world.createRigidBody(bodyDesc);

    const colliderDesc = RAPIER.ColliderDesc.capsule(CAPSULE_HALF_HEIGHT, CAPSULE_RADIUS)
      .setFriction(0.1); // fricção baixa no próprio collider: o atrito "de andar" é resolvido pelo controller, não por deslize físico
    this.collider = physics.world.createCollider(colliderDesc, this.rigidBody);

    this.controller = physics.world.createCharacterController(0.08); // offset de 8cm evita travar em quinas
    this.controller.setMaxSlopeClimbAngle((45 * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((55 * Math.PI) / 180);
    this.controller.enableAutostep(0.35, 0.2, true);
    this.controller.enableSnapToGround(0.4);
  }

  private buildPlaceholderMesh(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'player_placeholder';

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xc89b78, roughness: 0.75 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0x2e4a6b, roughness: 0.8 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x2a2a32, roughness: 0.85 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.6 });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.5, 4, 8), shirtMat);
    torso.position.y = 1.05;
    torso.castShadow = true;
    group.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), skinMat);
    head.position.y = 1.55;
    head.castShadow = true;
    group.add(head);

    this.leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.45, 4, 6), skinMat);
    this.leftArm.position.set(-0.3, 1.05, 0);
    this.leftArm.castShadow = true;
    group.add(this.leftArm);

    this.rightArm = this.leftArm.clone();
    this.rightArm.position.x = 0.3;
    group.add(this.rightArm);

    this.leftLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.5, 4, 6), pantsMat);
    this.leftLeg.position.set(-0.12, 0.5, 0);
    this.leftLeg.castShadow = true;
    group.add(this.leftLeg);

    this.rightLeg = this.leftLeg.clone();
    this.rightLeg.position.x = 0.12;
    group.add(this.rightLeg);

    for (const [leg, side] of [[this.leftLeg, -1], [this.rightLeg, 1]] as const) {
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.24), shoeMat);
      shoe.position.set(side * 0.12, 0.05, 0.05);
      shoe.castShadow = true;
      group.add(shoe);
    }

    return group;
  }

  get position(): THREE.Vector3 {
    const t = this.rigidBody.translation();
    return new THREE.Vector3(t.x, t.y, t.z);
  }

  get isGrounded(): boolean {
    return this.grounded;
  }

  /** Chamado a cada frame de física (passo fixo) com o input atual. */
  update(input: PlayerInputState, deltaSeconds: number): void {
    const speed = input.run ? RUN_SPEED : WALK_SPEED;
    const hasInput = Math.abs(input.moveX) > 0.01 || Math.abs(input.moveZ) > 0.01;

    // movimento relativo à câmera: rotaciona o vetor de input pelo yaw da câmera
    let desiredX = 0, desiredZ = 0;
    if (hasInput) {
      const len = Math.hypot(input.moveX, input.moveZ) || 1;
      const nx = input.moveX / len, nz = input.moveZ / len;
      desiredX = (nx * Math.cos(input.cameraYaw) + nz * Math.sin(input.cameraYaw)) * speed;
      desiredZ = (nz * Math.cos(input.cameraYaw) - nx * Math.sin(input.cameraYaw)) * speed;
      this.facingAngle = Math.atan2(desiredX, desiredZ);
    }

    // gravidade + pulo
    if (this.grounded) {
      this.verticalVelocity = input.jumpPressed ? JUMP_SPEED : -0.1; // pequena força pra baixo mantém "grudado" no chão
    } else {
      this.verticalVelocity += GRAVITY * deltaSeconds;
    }

    const movement = { x: desiredX * deltaSeconds, y: this.verticalVelocity * deltaSeconds, z: desiredZ * deltaSeconds };
    this.controller.computeColliderMovement(this.collider, movement);
    this.grounded = this.controller.computedGrounded();
    const correctedMovement = this.controller.computedMovement();

    const current = this.rigidBody.translation();
    this.rigidBody.setNextKinematicTranslation({
      x: current.x + correctedMovement.x,
      y: current.y + correctedMovement.y,
      z: current.z + correctedMovement.z
    });

    // sincroniza visual
    const t = this.rigidBody.translation();
    this.mesh.position.set(t.x, t.y - (CAPSULE_HALF_HEIGHT + CAPSULE_RADIUS), t.z);

    const angleDiff = THREE.MathUtils.euclideanModulo(this.facingAngle - this.mesh.rotation.y + Math.PI, Math.PI * 2) - Math.PI;
    if (hasInput) this.mesh.rotation.y += angleDiff * Math.min(1, deltaSeconds * 12);

    // animação procedural simples de passada (sem esqueleto): balanço de pernas/braços
    const horizontalSpeed = Math.hypot(desiredX, desiredZ);
    if (this.grounded && horizontalSpeed > 0.05) {
      this.legSwing += deltaSeconds * (input.run ? 10 : 6);
      const swing = Math.sin(this.legSwing) * 0.5;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftArm.rotation.x = -swing * 0.8;
      this.rightArm.rotation.x = swing * 0.8;
    } else {
      this.legSwing = 0;
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, 0, 0.2);
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, 0, 0.2);
      this.leftArm.rotation.x = THREE.MathUtils.lerp(this.leftArm.rotation.x, 0, 0.2);
      this.rightArm.rotation.x = THREE.MathUtils.lerp(this.rightArm.rotation.x, 0, 0.2);
    }
  }

  dispose(): void {
    this.physics.world.removeRigidBody(this.rigidBody);
  }
}
