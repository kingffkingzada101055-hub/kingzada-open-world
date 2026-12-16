import * as THREE from 'three';

/**
 * Pedestrian — NPC simples que caminha num trecho de calçada (polilinha de
 * waypoints), para, "conversa" (pausa com leve animação de cabeça) e volta.
 * Não usa física do Rapier (seria caro em massa); em vez disso segue os
 * waypoints diretamente e varre colisão apenas contra o jogador via distância
 * (ver NPCManager), suficiente para um pedestre que não atravessa prédios
 * porque os próprios waypoints já ficam dentro da faixa de calçada.
 *
 * Visual: boneco de cápsulas como o do jogador, mas com paleta de roupa e
 * velocidade variadas por instância — isso evita "todos andam exatamente
 * igual", que é uma exigência explícita do briefing.
 */

export type PedestrianState = 'walking' | 'idle_talking' | 'crossing';

export interface PedestrianAppearance {
  skinTone: number;
  shirtColor: number;
  pantsColor: number;
  heightScale: number;
}

const APPEARANCE_POOL: PedestrianAppearance[] = [
  { skinTone: 0xc89b78, shirtColor: 0x8a3b3b, pantsColor: 0x24262e, heightScale: 1.0 },
  { skinTone: 0x8a5a3c, shirtColor: 0x2e5c3f, pantsColor: 0x1c1c22, heightScale: 0.95 },
  { skinTone: 0xe0b894, shirtColor: 0x3b5a8a, pantsColor: 0x3a3a3a, heightScale: 1.05 },
  { skinTone: 0x5c4028, shirtColor: 0xc9a227, pantsColor: 0x202020, heightScale: 0.9 },
  { skinTone: 0xd8a878, shirtColor: 0x6b3b8a, pantsColor: 0x2a2a30, heightScale: 1.02 },
  { skinTone: 0x9a6a46, shirtColor: 0x3a3a3a, pantsColor: 0x1a2a4a, heightScale: 0.97 }
];

export class Pedestrian {
  public readonly mesh: THREE.Group;
  public state: PedestrianState = 'walking';
  private waypoints: THREE.Vector3[];
  private currentTarget = 0;
  private direction = 1;
  private speed: number;
  private idleTimer = 0;
  private legSwing = Math.random() * Math.PI;
  private leftLeg!: THREE.Mesh;
  private rightLeg!: THREE.Mesh;
  private head!: THREE.Mesh;

  constructor(waypoints: THREE.Vector3[], startOffset = Math.random()) {
    this.waypoints = waypoints;
    this.speed = 0.9 + Math.random() * 0.7; // m/s — variação de passo entre pedestres
    const appearance = APPEARANCE_POOL[Math.floor(Math.random() * APPEARANCE_POOL.length)];
    this.mesh = this.buildMesh(appearance);

    // posiciona num ponto aleatório ao longo do primeiro segmento pra não nascerem todos empilhados
    const a = waypoints[0], b = waypoints[1] ?? waypoints[0];
    this.mesh.position.lerpVectors(a, b, startOffset);
    this.idleTimer = Math.random() * 6;
  }

  private buildMesh(a: PedestrianAppearance): THREE.Group {
    const group = new THREE.Group();
    group.scale.setScalar(a.heightScale);

    const skinMat = new THREE.MeshStandardMaterial({ color: a.skinTone, roughness: 0.8 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: a.shirtColor, roughness: 0.85 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: a.pantsColor, roughness: 0.85 });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.42, 4, 8), shirtMat);
    torso.position.y = 0.95;
    torso.castShadow = true;
    group.add(torso);

    this.head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), skinMat);
    this.head.position.y = 1.38;
    this.head.castShadow = true;
    group.add(this.head);

    this.leftLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.42, 4, 6), pantsMat);
    this.leftLeg.position.set(-0.1, 0.44, 0);
    this.leftLeg.castShadow = true;
    group.add(this.leftLeg);

    this.rightLeg = this.leftLeg.clone();
    this.rightLeg.position.x = 0.1;
    group.add(this.rightLeg);

    const armGeo = new THREE.CapsuleGeometry(0.05, 0.38, 4, 6);
    const leftArm = new THREE.Mesh(armGeo, skinMat);
    leftArm.position.set(-0.26, 0.95, 0);
    group.add(leftArm);
    const rightArm = leftArm.clone();
    rightArm.position.x = 0.26;
    group.add(rightArm);

    return group;
  }

  update(deltaSeconds: number, playerPosition: THREE.Vector3): void {
    if (this.state === 'idle_talking') {
      this.idleTimer -= deltaSeconds;
      this.head.rotation.y = Math.sin(performance.now() * 0.002) * 0.3; // leve "aceno de conversa"
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, 0, 0.15);
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, 0, 0.15);
      if (this.idleTimer <= 0) this.state = 'walking';
      return;
    }

    const target = this.waypoints[this.currentTarget];
    const toTarget = target.clone().sub(this.mesh.position);
    toTarget.y = 0;
    const dist = toTarget.length();

    if (dist < 0.3) {
      // ~15% de chance de parar e "conversar" ao chegar num ponto, em vez de andar para sempre sem parar
      if (Math.random() < 0.15) {
        this.state = 'idle_talking';
        this.idleTimer = 2 + Math.random() * 4;
      }
      this.currentTarget += this.direction;
      if (this.currentTarget >= this.waypoints.length) {
        this.currentTarget = this.waypoints.length - 2;
        this.direction = -1;
      } else if (this.currentTarget < 0) {
        this.currentTarget = 1;
        this.direction = 1;
      }
      return;
    }

    toTarget.normalize();
    this.mesh.position.addScaledVector(toTarget, this.speed * deltaSeconds);

    const targetAngle = Math.atan2(toTarget.x, toTarget.z);
    const diff = THREE.MathUtils.euclideanModulo(targetAngle - this.mesh.rotation.y + Math.PI, Math.PI * 2) - Math.PI;
    this.mesh.rotation.y += diff * Math.min(1, deltaSeconds * 8);

    this.legSwing += deltaSeconds * this.speed * 4.5;
    const swing = Math.sin(this.legSwing) * 0.5;
    this.leftLeg.rotation.x = swing;
    this.rightLeg.rotation.x = -swing;

    // reage à proximidade do jogador: pequena guinada de "desviar" se estiver muito perto (item do briefing: "desviar de obstáculos")
    const distToPlayer = this.mesh.position.distanceTo(playerPosition);
    if (distToPlayer < 1.2) {
      const away = this.mesh.position.clone().sub(playerPosition).setY(0).normalize();
      this.mesh.position.addScaledVector(away, deltaSeconds * 1.5);
    }
  }
}
