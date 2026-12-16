import * as THREE from 'three';
import { PBRMaterialLibrary } from '../../materials/PBRMaterialLibrary';

/**
 * StreetFurniture — poste de luz com lâmpada real (PointLight que liga à
 * noite) e placa de loja com letreiro emissivo. Mantidos como factories
 * simples para serem instanciados em massa (InstancedMesh) nos trechos de
 * rua maiores — ver World/SectorBuilder (streaming) na próxima etapa.
 */
export class StreetFurnitureFactory {
  constructor(private materials: PBRMaterialLibrary) {}

  /** Poste de luz urbano. A PointLight é criada desligada; DayNightCycle ativa à noite. */
  createStreetLight(): { group: THREE.Group; light: THREE.PointLight } {
    const group = new THREE.Group();
    group.name = 'street_light';

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 5.5, 8),
      this.materials.brushedMetal(0x2a2a2e, 1)
    );
    pole.position.y = 2.75;
    pole.castShadow = true;
    group.add(pole);

    const arm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 1.2, 6),
      this.materials.brushedMetal(0x2a2a2e, 1)
    );
    arm.rotation.z = Math.PI / 2;
    arm.position.set(0.6, 5.3, 0);
    arm.castShadow = true;
    group.add(arm);

    const lampGeo = new THREE.SphereGeometry(0.18, 10, 8);
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfff4d6,
      emissive: 0xfff2c0,
      emissiveIntensity: 0, // ligado à noite
      roughness: 0.4
    });
    const lamp = new THREE.Mesh(lampGeo, lampMat);
    lamp.position.set(1.15, 5.25, 0);
    group.add(lamp);

    const light = new THREE.PointLight(0xffdfa0, 0, 9, 2);
    light.position.copy(lamp.position);
    light.castShadow = false; // custo alto demais em massa; apenas o sol projeta sombra dinâmica
    group.add(light);

    group.userData.lampMaterial = lampMat;
    return { group, light };
  }

  /** Letreiro de loja emissivo simples (cor + texto sintetizado em canvas). */
  createShopSign(text: string, colorHex = 0xff5050): THREE.Mesh {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = `#${colorHex.toString(16).padStart(6, '0')}`;
    ctx.font = 'bold 64px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: 0xffffff,
      emissiveIntensity: 0,
      color: 0x222222
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), mat);
    mesh.userData.signMaterial = mat;
    return mesh;
  }
}
