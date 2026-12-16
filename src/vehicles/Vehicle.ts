import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { PBRMaterialLibrary } from '../materials/PBRMaterialLibrary';

/**
 * Vehicle — física de veículo por "raycast suspension" (técnica real e
 * amplamente usada, inclusive em jogos AAA, quando não se quer depender do
 * joint de veículo específico de uma engine): o chassi é um único rigid body
 * dinâmico; cada roda lança um raio pra baixo, e a distância de compressão
 * da mola gera uma força de suspensão aplicada no ponto da roda. A força
 * lateral de "grip" do pneu vem de cancelar parte da velocidade lateral no
 * contato — é isto que dá a sensação de aderência/derrapagem.
 *
 * Isso é física real rodando no Rapier (forças aplicadas via
 * applyImpulseAtPoint), não uma animação de carro "deslizando por cima do
 * mapa" fingindo física.
 */

export interface VehicleSpec {
  name: string;
  mass: number;
  chassisSize: THREE.Vector3;   // comprimento(x? não — usamos z=comprimento), largura, altura
  wheelRadius: number;
  wheelOffsets: THREE.Vector3[]; // posição local das 4 rodas relativa ao centro do chassi
  suspensionRestLength: number;
  suspensionStiffness: number;  // N por metro de compressão
  suspensionDamping: number;
  maxEngineForce: number;
  maxBrakeForce: number;
  maxSteerAngle: number;        // radianos
  tireGrip: number;             // 0..1, quanto da velocidade lateral é cancelada por passo
  color: number;
}

export const SPORTS_CAR_SPEC: VehicleSpec = {
  name: 'Veloz GT',
  mass: 1250,
  chassisSize: new THREE.Vector3(1.85, 1.1, 4.3),
  wheelRadius: 0.34,
  wheelOffsets: [
    new THREE.Vector3(-0.8, -0.35, 1.4),
    new THREE.Vector3(0.8, -0.35, 1.4),
    new THREE.Vector3(-0.8, -0.35, -1.35),
    new THREE.Vector3(0.8, -0.35, -1.35)
  ],
  suspensionRestLength: 0.32,
  suspensionStiffness: 38000,
  suspensionDamping: 2600,
  maxEngineForce: 9500,
  maxBrakeForce: 7000,
  maxSteerAngle: 0.55,
  tireGrip: 0.85,
  color: 0xc21e2a
};

export const SUV_SPEC: VehicleSpec = {
  name: 'Pathrunner SUV',
  mass: 2100,
  chassisSize: new THREE.Vector3(2.0, 1.55, 4.8),
  wheelRadius: 0.42,
  wheelOffsets: [
    new THREE.Vector3(-0.88, -0.5, 1.55),
    new THREE.Vector3(0.88, -0.5, 1.55),
    new THREE.Vector3(-0.88, -0.5, -1.5),
    new THREE.Vector3(0.88, -0.5, -1.5)
  ],
  suspensionRestLength: 0.42,
  suspensionStiffness: 45000,
  suspensionDamping: 3400,
  maxEngineForce: 8200,
  maxBrakeForce: 7800,
  maxSteerAngle: 0.42,
  tireGrip: 0.65, // menos grip, mais transferência de peso perceptível -> comportamento diferente do esportivo
  color: 0x29384a
};

export interface VehicleInput {
  throttle: number;  // 0..1
  brake: number;      // 0..1
  steer: number;      // -1..1
  handbrake: boolean;
}

interface WheelRuntime {
  localOffset: THREE.Vector3;
  mesh: THREE.Group;
  isFront: boolean;
  isGrounded: boolean;
  compression: number;
  prevCompression: number;
}

export class Vehicle {
  public readonly group = new THREE.Group();
  private rigidBody: RAPIER.RigidBody;
  private wheels: WheelRuntime[] = [];
  private speedKmh = 0;

  constructor(private physics: PhysicsWorld, private spec: VehicleSpec, materials: PBRMaterialLibrary, startPosition: THREE.Vector3) {
    this.group.position.copy(startPosition);

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(startPosition.x, startPosition.y, startPosition.z)
      .setLinearDamping(0.2)
      .setAngularDamping(1.2)
      .setCcdEnabled(true); // evita atravessar objetos finos em alta velocidade
    this.rigidBody = physics.world.createRigidBody(bodyDesc);

    const half = spec.chassisSize.clone().multiplyScalar(0.5);
    const colliderDesc = RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z)
      .setDensity(spec.mass / (spec.chassisSize.x * spec.chassisSize.y * spec.chassisSize.z))
      .setFriction(0.3)
      .setRestitution(0.05);
    physics.world.createCollider(colliderDesc, this.rigidBody);

    this.buildVisual(materials);
  }

  private buildVisual(materials: PBRMaterialLibrary): void {
    const paint = materials.carPaint(this.spec.color);
    const glass = materials.glass(0x9fd4e8);
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 });
    const rimMat = materials.brushedMetal(0xd8d8de, 1);

    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(this.spec.chassisSize.x, this.spec.chassisSize.y * 0.6, this.spec.chassisSize.z),
      paint
    );
    chassis.position.y = -this.spec.chassisSize.y * 0.1;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    this.group.add(chassis);

    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(this.spec.chassisSize.x * 0.82, this.spec.chassisSize.y * 0.5, this.spec.chassisSize.z * 0.55),
      glass
    );
    cabin.position.set(0, this.spec.chassisSize.y * 0.28, -this.spec.chassisSize.z * 0.03);
    cabin.castShadow = true;
    this.group.add(cabin);

    // faróis dianteiros e lanternas traseiras (emissivos, ligam à noite via setNightIntensity)
    const headlightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6d0, emissiveIntensity: 0 });
    const taillightMat = new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff1a1a, emissiveIntensity: 0.4 });
    this.group.userData.headlightMaterial = headlightMat;
    this.group.userData.headlight = null as THREE.SpotLight | null;

    for (const side of [-1, 1]) {
      const headlight = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), headlightMat);
      headlight.position.set(side * this.spec.chassisSize.x * 0.35, 0, this.spec.chassisSize.z / 2 - 0.05);
      this.group.add(headlight);

      const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.05), taillightMat);
      taillight.position.set(side * this.spec.chassisSize.x * 0.35, 0.05, -this.spec.chassisSize.z / 2 + 0.03);
      this.group.add(taillight);
    }

    const spotlights: THREE.SpotLight[] = [];
    for (const side of [-1, 1]) {
      const spot = new THREE.SpotLight(0xfff3d6, 0, 18, Math.PI / 7, 0.4, 1.5);
      spot.position.set(side * this.spec.chassisSize.x * 0.35, 0, this.spec.chassisSize.z / 2);
      const target = new THREE.Object3D();
      target.position.set(side * this.spec.chassisSize.x * 0.2, -1, this.spec.chassisSize.z / 2 + 10);
      this.group.add(target);
      spot.target = target;
      this.group.add(spot);
      spotlights.push(spot);
    }
    this.group.userData.headlightMaterials = [headlightMat];
    this.group.userData.spotlights = spotlights;

    for (const offset of this.spec.wheelOffsets) {
      const wheelGroup = new THREE.Group();
      const tire = new THREE.Mesh(
        new THREE.CylinderGeometry(this.spec.wheelRadius, this.spec.wheelRadius, 0.26, 20),
        tireMat
      );
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      wheelGroup.add(tire);

      const rim = new THREE.Mesh(new THREE.CylinderGeometry(this.spec.wheelRadius * 0.55, this.spec.wheelRadius * 0.55, 0.28, 12), rimMat);
      rim.rotation.z = Math.PI / 2;
      wheelGroup.add(rim);

      wheelGroup.position.copy(offset);
      this.group.add(wheelGroup);
      this.wheels.push({
        localOffset: offset.clone(),
        mesh: wheelGroup,
        isFront: offset.z > 0,
        isGrounded: false,
        compression: 0,
        prevCompression: 0
      });
    }
  }

  get position(): THREE.Vector3 {
    const t = this.rigidBody.translation();
    return new THREE.Vector3(t.x, t.y, t.z);
  }

  get speedKilometersPerHour(): number {
    return this.speedKmh;
  }

  /** Expõe o rigid body do Rapier — usado pela IA de tráfego para excluir o próprio carro de raycasts. */
  get body(): RAPIER.RigidBody {
    return this.rigidBody;
  }

  getForwardVector(): THREE.Vector3 {
    const r = this.rigidBody.rotation();
    return new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w));
  }

  /** Reposiciona o veículo instantaneamente (usado para "respawn" de tráfego ao fim do trecho de rua), zerando velocidade. */
  teleportTo(position: THREE.Vector3, yawRadians: number): void {
    const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawRadians);
    this.rigidBody.setTranslation({ x: position.x, y: position.y, z: position.z }, true);
    this.rigidBody.setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w }, true);
    this.rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.rigidBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  /** Executa um passo de física do veículo. Deve ser chamado no mesmo passo fixo do PhysicsWorld. */
  update(input: VehicleInput, deltaSeconds: number): void {
    const rb = this.rigidBody;
    const rot = rb.rotation();
    const quat = new THREE.Quaternion(rot.x, rot.y, rot.z, rot.w);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(quat);
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(quat);

    const linvel = rb.linvel();
    const velocity = new THREE.Vector3(linvel.x, linvel.y, linvel.z);
    this.speedKmh = velocity.dot(forward) * 3.6;

    const steerAngle = input.steer * this.spec.maxSteerAngle;
    let groundedWheels = 0;

    for (const wheel of this.wheels) {
      const worldOffset = wheel.localOffset.clone().applyQuaternion(quat);
      const rayOrigin = rb.translation();
      const originVec = new THREE.Vector3(rayOrigin.x, rayOrigin.y, rayOrigin.z).add(worldOffset);
      const maxRayLength = this.spec.suspensionRestLength + this.spec.wheelRadius;

      const ray = new RAPIER.Ray(
        { x: originVec.x, y: originVec.y, z: originVec.z },
        { x: -up.x, y: -up.y, z: -up.z }
      );
      const hit = this.physics.world.castRay(ray, maxRayLength, true, undefined, undefined, undefined, rb);

      wheel.prevCompression = wheel.compression;

      if (hit) {
        const hitDistance = hit.timeOfImpact;
        const suspensionLength = hitDistance - this.spec.wheelRadius;
        wheel.compression = THREE.MathUtils.clamp(
          (this.spec.suspensionRestLength - suspensionLength) / this.spec.suspensionRestLength,
          0, 1
        );
        wheel.isGrounded = true;
        groundedWheels++;

        const compressionVelocity = (wheel.compression - wheel.prevCompression) / Math.max(deltaSeconds, 1e-5);
        const springForce = wheel.compression * this.spec.suspensionStiffness;
        const dampingForce = compressionVelocity * this.spec.suspensionDamping;
        const suspensionForceMag = Math.max(0, springForce + dampingForce);

        const contactPoint = originVec.clone().add(up.clone().multiplyScalar(-hitDistance));
        rb.applyImpulseAtPoint(
          { x: up.x * suspensionForceMag * deltaSeconds, y: up.y * suspensionForceMag * deltaSeconds, z: up.z * suspensionForceMag * deltaSeconds },
          { x: contactPoint.x, y: contactPoint.y, z: contactPoint.z },
          true
        );

        // direção da roda (apenas dianteiras)
        let wheelForward = forward.clone();
        let wheelRight = right.clone();
        if (wheel.isFront) {
          wheelForward = forward.clone().applyAxisAngle(up, steerAngle);
          wheelRight = right.clone().applyAxisAngle(up, steerAngle);
        }

        // tração/freio: força longitudinal aplicada no ponto de contato
        const driveForceMag = input.throttle * this.spec.maxEngineForce - input.brake * this.spec.maxBrakeForce * Math.sign(this.speedKmh || 1);
        const normalLoad = suspensionForceMag; // mais carga na roda = mais força de tração possível (transferência de peso natural)
        const tractionScale = THREE.MathUtils.clamp(normalLoad / (this.spec.mass * 9.81 / 4), 0, 1.6);
        const longitudinalForce = wheelForward.clone().multiplyScalar(driveForceMag * tractionScale * 0.25);
        rb.applyImpulseAtPoint(
          { x: longitudinalForce.x * deltaSeconds, y: 0, z: longitudinalForce.z * deltaSeconds },
          { x: contactPoint.x, y: contactPoint.y, z: contactPoint.z },
          true
        );

        // grip lateral: cancela parte da velocidade lateral no ponto de contato -> dá aderência/derrapagem.
        // Rapier-compat não expõe velocidade pontual (linvel + angvel × raio) diretamente no corpo rígido,
        // então usamos a velocidade do centro de massa como aproximação — suficiente para o comportamento
        // de grip/derrapagem pedido, mas menos preciso que uma roda com velocidade de contato real.
        const lateralSpeed = velocity.dot(wheelRight);
        const grip = input.handbrake && !wheel.isFront ? this.spec.tireGrip * 0.15 : this.spec.tireGrip;
        const lateralImpulse = wheelRight.clone().multiplyScalar(-lateralSpeed * grip * this.spec.mass * 0.25);
        rb.applyImpulseAtPoint(
          { x: lateralImpulse.x, y: 0, z: lateralImpulse.z },
          { x: contactPoint.x, y: contactPoint.y, z: contactPoint.z },
          true
        );

        wheel.mesh.position.set(wheel.localOffset.x, wheel.localOffset.y + (this.spec.suspensionRestLength - suspensionLength) - this.spec.suspensionRestLength, wheel.localOffset.z);
      } else {
        wheel.isGrounded = false;
        wheel.compression = 0;
        wheel.mesh.position.copy(wheel.localOffset).setY(wheel.localOffset.y - this.spec.suspensionRestLength);
      }

      if (wheel.isFront) wheel.mesh.rotation.y = steerAngle;
      const wheelSpin = (this.speedKmh / 3.6) / Math.max(this.spec.wheelRadius, 0.01) * deltaSeconds;
      wheel.mesh.children[0].rotation.x += wheelSpin;
      wheel.mesh.children[1].rotation.x += wheelSpin;
    }

    // sincroniza visual do chassi com o corpo físico
    const t = rb.translation();
    const r = rb.rotation();
    this.group.position.set(t.x, t.y, t.z);
    this.group.quaternion.set(r.x, r.y, r.z, r.w);
  }

  setNightLights(on: boolean): void {
    const mats = this.group.userData.headlightMaterials as THREE.MeshStandardMaterial[];
    for (const m of mats) m.emissiveIntensity = on ? 2.5 : 0;
    const spots = this.group.userData.spotlights as THREE.SpotLight[];
    for (const s of spots) s.intensity = on ? 12 : 0;
  }

  dispose(): void {
    this.physics.world.removeRigidBody(this.rigidBody);
  }
}
