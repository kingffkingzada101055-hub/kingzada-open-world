import * as THREE from 'three';

/**
 * ThirdPersonCamera — câmera em terceira pessoa com colisão real: lança um
 * raio do ponto de foco (perto da cabeça do personagem) até a posição ideal
 * da câmera e, se um prédio/objeto estiver no caminho, aproxima a câmera até
 * o ponto de impacto. Isso evita a câmera atravessar paredes, que é um dos
 * itens pedidos no briefing ("colisões da câmera").
 */
export class ThirdPersonCamera {
  public yaw = 0;
  public pitch = 0.15;
  public distance = 5.5;
  private readonly minDistance = 1.2;
  private readonly maxDistance = 7.5;
  private readonly raycaster = new THREE.Raycaster();

  constructor(private camera: THREE.PerspectiveCamera) {}

  addYawPitch(dYaw: number, dPitch: number): void {
    this.yaw -= dYaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dPitch, -0.3, 1.2);
  }

  zoom(delta: number): void {
    this.distance = THREE.MathUtils.clamp(this.distance + delta, this.minDistance, this.maxDistance);
  }

  update(target: THREE.Vector3, collidables: THREE.Object3D[]): void {
    const focusPoint = target.clone().add(new THREE.Vector3(0, 1.5, 0));

    const offsetDir = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch)
    );

    let desiredDistance = this.distance;

    this.raycaster.set(focusPoint, offsetDir);
    this.raycaster.far = this.distance;
    const hits = this.raycaster.intersectObjects(collidables, true);
    if (hits.length > 0) {
      desiredDistance = Math.max(this.minDistance, hits[0].distance - 0.2);
    }

    const desiredPosition = focusPoint.clone().add(offsetDir.multiplyScalar(desiredDistance));
    this.camera.position.lerp(desiredPosition, 1); // sem smoothing extra aqui: suavização já vem do input (ver InputManager)
    this.camera.lookAt(focusPoint);
  }

  get cameraYaw(): number {
    return this.yaw;
  }
}
