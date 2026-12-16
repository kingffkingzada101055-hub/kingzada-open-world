import * as THREE from 'three';
import { PBRMaterialLibrary } from '../../materials/PBRMaterialLibrary';

/**
 * Building — gera um prédio proceduralmente a partir de parâmetros (não um
 * "prédio genérico repetido"): altura, largura, nº de andares, padrão de
 * janela e paleta de fachada variam por instância, então quarteirões vizinhos
 * não ficam idênticos mesmo usando o mesmo gerador.
 *
 * As janelas usam uma textura emissiva gerada em canvas: de dia o emissive
 * fica em zero (vidro reflete o céu via envMap), de noite acende em padrão
 * pseudo-aleatório (nem todo apartamento com luz acesa ao mesmo tempo).
 */

export interface BuildingParams {
  width: number;
  depth: number;
  floors: number;
  floorHeight: number;
  facadeColor: number;
  windowDensity: number; // 0..1, fração de janelas que existem na grade
  style: 'corporate_glass' | 'residential' | 'luxury' | 'favela' | 'industrial';
  seed: number;
}

function buildWindowLitTexture(cols: number, rows: number, density: number, seed: number): { day: THREE.CanvasTexture; night: THREE.CanvasTexture } {
  const cellPx = 24;
  const w = cols * cellPx, h = rows * cellPx;
  let s = seed;
  const rand = () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };

  const dayCanvas = document.createElement('canvas');
  dayCanvas.width = w; dayCanvas.height = h;
  const dctx = dayCanvas.getContext('2d')!;
  dctx.fillStyle = '#000000';
  dctx.fillRect(0, 0, w, h);

  const nightCanvas = document.createElement('canvas');
  nightCanvas.width = w; nightCanvas.height = h;
  const nctx = nightCanvas.getContext('2d')!;
  nctx.fillStyle = '#000000';
  nctx.fillRect(0, 0, w, h);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (rand() > density) continue;
      const x = c * cellPx + 3, y = r * cellPx + 3, size = cellPx - 6;
      // de dia: reflexo de céu sutil (quase preto, levemente azul) — o brilho real vem do envMap no material
      dctx.fillStyle = 'rgba(40,55,70,1)';
      dctx.fillRect(x, y, size, size);

      // de noite: ~35% das janelas acesas, cor quente/fria variando
      if (rand() < 0.35) {
        const warm = rand() > 0.4;
        nctx.fillStyle = warm ? '#ffce8a' : '#bcd8ff';
        nctx.fillRect(x, y, size, size);
      }
    }
  }

  const dayTex = new THREE.CanvasTexture(dayCanvas);
  dayTex.colorSpace = THREE.SRGBColorSpace;
  const nightTex = new THREE.CanvasTexture(nightCanvas);
  nightTex.colorSpace = THREE.SRGBColorSpace;
  return { day: dayTex, night: nightTex };
}

const STYLE_PALETTES: Record<BuildingParams['style'], number[]> = {
  corporate_glass: [0x7fa8c9, 0x6c93b5, 0x5b84a8],
  residential: [0xd8c9a8, 0xc7b898, 0xb8a888, 0xcbb9a0],
  luxury: [0xeae3d3, 0xf0ead8, 0xdccfb0],
  favela: [0xc98a5a, 0xa65f3e, 0x8a6a4a, 0xb57b48, 0x9a5a3a],
  industrial: [0x7a7a72, 0x686860, 0x8a8a80]
};

export class BuildingFactory {
  constructor(private materials: PBRMaterialLibrary) {}

  create(params: BuildingParams): THREE.Group {
    const group = new THREE.Group();
    group.name = `building_${params.style}`;

    const totalHeight = params.floors * params.floorHeight;
    const cols = Math.max(3, Math.round(params.width / 1.8));
    const rows = params.floors;

    const { day, night } = buildWindowLitTexture(cols, rows, params.windowDensity, params.seed);
    day.wrapS = day.wrapT = THREE.ClampToEdgeWrapping;
    night.wrapS = night.wrapT = THREE.ClampToEdgeWrapping;

    const windowMat = new THREE.MeshStandardMaterial({
      map: day,
      emissiveMap: night,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0, // ligado dinamicamente à noite por CityBlock/DayNightCycle
      metalness: params.style === 'corporate_glass' ? 0.9 : 0.1,
      roughness: params.style === 'corporate_glass' ? 0.15 : 0.6
    });
    windowMat.userData.isWindowMaterial = true;

    const facadeMat = new THREE.MeshPhysicalMaterial({
      color: params.facadeColor,
      roughness: params.style === 'luxury' ? 0.4 : 0.8,
      metalness: 0.0
    });

    // volume principal do prédio
    const bodyGeo = new THREE.BoxGeometry(params.width, totalHeight, params.depth);
    const body = new THREE.Mesh(bodyGeo, [facadeMat, facadeMat, facadeMat, facadeMat, facadeMat, facadeMat]);
    body.position.y = totalHeight / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // painel de janelas aplicado nas duas faces principais (frente/trás), levemente à frente da fachada
    const windowPanelGeo = new THREE.PlaneGeometry(params.width * 0.92, totalHeight * 0.94);
    const front = new THREE.Mesh(windowPanelGeo, windowMat);
    front.position.set(0, totalHeight / 2, params.depth / 2 + 0.02);
    front.name = 'window_panel';
    group.add(front);

    const back = new THREE.Mesh(windowPanelGeo, windowMat);
    back.position.set(0, totalHeight / 2, -params.depth / 2 - 0.02);
    back.rotation.y = Math.PI;
    back.name = 'window_panel';
    group.add(back);

    // telhado simples com variação por estilo (laje, água furtada, caixa d'água em favela)
    if (params.style === 'favela') {
      const roofGeo = new THREE.BoxGeometry(params.width * 0.3, 0.6, params.depth * 0.3);
      const tankMat = new THREE.MeshStandardMaterial({ color: 0x3a6b8a, roughness: 0.6, metalness: 0.3 });
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.9, 12), tankMat);
      tank.position.set(params.width * 0.25, totalHeight + 0.5, params.depth * 0.2);
      tank.castShadow = true;
      group.add(tank);
    } else if (params.style === 'luxury') {
      const cornice = new THREE.Mesh(
        new THREE.BoxGeometry(params.width * 1.05, 0.5, params.depth * 1.05),
        this.materials.concrete(1)
      );
      cornice.position.y = totalHeight + 0.25;
      cornice.castShadow = true;
      group.add(cornice);
    }

    group.userData.windowMaterials = [windowMat];
    group.userData.height = totalHeight;
    return group;
  }
}

/** Gera um conjunto de parâmetros variados a partir de um seed — evita prédios clonados perceptíveis. */
export function randomBuildingParams(seed: number, style: BuildingParams['style']): BuildingParams {
  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return ((s >>> 0) / 0xffffffff);
  };
  const palette = STYLE_PALETTES[style];
  return {
    width: 8 + rand() * 10,
    depth: 8 + rand() * 10,
    floors: style === 'luxury' ? 3 + Math.floor(rand() * 4) :
            style === 'favela' ? 1 + Math.floor(rand() * 3) :
            style === 'industrial' ? 1 + Math.floor(rand() * 2) :
            4 + Math.floor(rand() * 20),
    floorHeight: style === 'industrial' ? 4.5 : 3.2,
    facadeColor: palette[Math.floor(rand() * palette.length)],
    windowDensity: style === 'favela' ? 0.4 : style === 'industrial' ? 0.15 : 0.85,
    style,
    seed
  };
}
