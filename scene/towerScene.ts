import * as THREE from 'three';
import type { FaceEntrance } from '../types';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { TARGET_DATE, T_CARILLON_START, T_BALL_DOWN, T_ZOOM_START, T_ZOOM_END, T_QUARTERS_START, QUARTER_INTERVAL } from '../config/constants';

/**
 * La Puerta del Sol en 3D. Es sólo decorado: las horas, el sonido y la puntuación
 * viven fuera, así que si la escena falla el juego sigue igual.
 */

export interface SceneState {
  /** Desfase del ensayo; las agujas y la bola se calculan en cada fotograma con la hora exacta */
  offsetTime: number;
  /** Número de campanada (0 si no suena ninguna) */
  chime: number;
  showFace: boolean;
  /** Lado por el que entra girando la cara */
  entrance: FaceEntrance;
  /** 0 a 1: lo morada que está por comer demasiado rápido */
  choking: number;
  isEating: boolean;
  isCelebrating: boolean;
  /** Uvas comidas: hinchan los mofletes */
  eaten: number;
  /** Ha comido más uvas que campanadas han sonado: gota de sudor */
  isRushing: boolean;
}

export interface TowerSceneHandle {
  update(state: SceneState): void;
  /** Rectángulo de la pantalla (px) en el que debe quedar encuadrada la torre */
  setFocus(rect: { x: number; y: number; width: number; height: number }): void;
  /** Posición de la boca en la pantalla (px) */
  mouthPosition(): { x: number; y: number };
  /** Imagen de una uva en 3D, para los botones */
  grapeImage: string;
  dispose(): void;
}

const DIAL_R = 1.15;
/** Media anchura de la torre: su frente está en z = HALF */
const HALF = 1.85;
const DIAL_Z = HALF + 0.24;
// La bola cuelga dentro del templete
const BALL_TOP = 3.84;
const BALL_BOTTOM = 3.24;
const FOV = 30;

const SHOTS = {
  wide: { y: 1.95, h: 9.1, w: 4.9, camX: 2.2, camY: -1.3 },
  close: { y: 1.2, h: 6.5, w: 4.3, camX: 0.35, camY: -0.3 },
};

// Giro de la esfera (en vueltas de 180º) y lado hacia el que se asoma mientras gira
const ENTRANCES: Record<FaceEntrance, { turnX: number; turnY: number; x: number; y: number }> = {
  abajo: { turnX: -1, turnY: 0, x: 0, y: -1 },
  izquierda: { turnX: 0, turnY: 1, x: -1, y: 0 },
  derecha: { turnX: 0, turnY: -1, x: 1, y: 0 },
};

const clamp01 = (n: number) => Math.min(Math.max(n, 0), 1);
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Acercamiento suave que no depende de los fotogramas por segundo */
const approach = (from: number, to: number, speed: number, dt: number) => from + (to - from) * (1 - Math.exp(-speed * dt));

function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function dialTexture() {
  const S = 1024;
  return canvasTexture(S, S, (c) => {
    const g = c.createRadialGradient(S / 2, S * 0.45, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, '#fffdf4');
    g.addColorStop(1, '#ecdcb4');
    c.fillStyle = g;
    c.fillRect(0, 0, S, S);
    c.translate(S / 2, S / 2);
    c.strokeStyle = c.fillStyle = '#1d1a2e';
    for (let i = 0; i < 60; i++) {
      c.save();
      c.rotate((i * Math.PI) / 30);
      c.lineWidth = i % 5 ? 4 : 13;
      c.beginPath();
      c.moveTo(0, -S * 0.475);
      c.lineTo(0, -S * (i % 5 ? 0.45 : 0.43));
      c.stroke();
      c.restore();
    }
    c.font = "700 112px Cinzel, Georgia, serif";
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => {
      const a = (i * Math.PI) / 6;
      c.lineWidth = 5;
      c.strokeText(n, Math.sin(a) * S * 0.345, -Math.cos(a) * S * 0.345 + 5);
      c.fillText(n, Math.sin(a) * S * 0.345, -Math.cos(a) * S * 0.345 + 5);
    });
  });
}

/** Fachada de la Casa de Correos: piedra clara, paños de ladrillo entre ventanas y balcones encendidos. */
function facadeTextures(cols: number, rows: number) {
  const W = cols * 128;
  const H = 40 + rows * 236;
  const windows = (c: CanvasRenderingContext2D, glowOnly: boolean) => {
    for (let row = 0; row < rows; row++) {
      for (let i = 0; i < cols; i++) {
        const x = i * 128 + 38;
        const y = 40 + row * 236 + 56;
        if (!glowOnly) {
          c.fillStyle = '#8c3a28';
          c.fillRect(x + 72, y - 20, 36, 172);
          c.fillRect(x - 6, y - 38, 64, 18);
          c.fillStyle = '#f3ead6';
          c.fillRect(x - 9, y - 12, 70, 156);
        }
        const g = c.createLinearGradient(0, y, 0, y + 140);
        g.addColorStop(0, '#ffce73');
        g.addColorStop(1, '#d9812c');
        c.fillStyle = g;
        c.fillRect(x, y, 52, 140);
        c.fillStyle = glowOnly ? '#000' : '#4a3426';
        c.fillRect(x + 24, y, 4, 140);
        c.fillRect(x, y + 44, 52, 4);
        // Barandilla del balcón
        c.fillRect(x - 8, y + 104, 68, 4);
        for (let b = 0; b < 9; b++) c.fillRect(x - 8 + b * 8, y + 104, 2, 38);
      }
    }
  };
  const map = canvasTexture(W, H, (c) => {
    c.fillStyle = '#ddd0b4';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#8c3a28';
    for (let i = 0; i < cols; i++) c.fillRect(i * 128 + 34, 12, 60, 14);
    c.fillStyle = '#c5b694';
    for (let row = 0; row < rows; row++) c.fillRect(0, 34 + row * 236, W, 8);
    windows(c, false);
  });
  const glow = canvasTexture(W, H, (c) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, H);
    windows(c, true);
  });
  return { map, glow };
}

function brickTexture() {
  const texture = canvasTexture(256, 256, (c) => {
    c.fillStyle = '#6d2c1f';
    c.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 16; row++) {
      for (let i = -1; i < 6; i++) {
        c.fillStyle = ['#8f3a28', '#843323', '#994330'][(row * 7 + i * 5 + 30) % 3];
        c.fillRect(i * 48 + (row % 2) * 24, row * 16, 45, 13);
      }
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  return texture;
}

/** Escamas de la cúpula */
function scalesTexture() {
  const texture = canvasTexture(128, 256, (c) => {
    c.fillStyle = '#565a78';
    c.fillRect(0, 0, 128, 256);
    c.lineWidth = 3;
    for (let row = 0; row < 17; row++) {
      for (let i = -1; i < 9; i++) {
        c.beginPath();
        c.arc(i * 16 + (row % 2) * 8, row * 16, 9, 0, Math.PI);
        c.fillStyle = '#666a8a';
        c.fill();
        c.strokeStyle = '#34374f';
        c.stroke();
      }
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

function grapeMesh() {
  const group = new THREE.Group();
  const berry = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 32),
    new THREE.MeshPhysicalMaterial({ color: '#7db51f', emissive: '#3d6a08', emissiveIntensity: 0.4, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12 }),
  );
  berry.scale.set(0.84, 1.08, 0.84); // las uvas de verdad son algo ovaladas
  const stem = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.95, 0), new THREE.Vector3(0.04, 1.2, 0), new THREE.Vector3(0.24, 1.42, 0)]), 12, 0.065, 8),
    new THREE.MeshStandardMaterial({ color: '#8a6a3a', roughness: 0.8 }),
  );
  group.add(berry, stem);
  return group;
}

function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    materials.forEach((m) => {
      Object.values(m).forEach((v) => v instanceof THREE.Texture && v.dispose());
      m.dispose();
    });
  });
}

interface Options {
  /** El móvil no puede con la escena o se ha perdido el contexto gráfico */
  onFail: () => void;
  /** No renunciar al 3D aunque vaya lento (?3d=si) */
  force?: boolean;
}

export async function createTowerScene(canvas: HTMLCanvasElement, { onFail, force }: Options): Promise<TowerSceneHandle> {
  // Los números romanos se pintan en una textura: la letra tiene que estar cargada antes
  await Promise.race([document.fonts?.load('700 92px Cinzel').catch(() => null), new Promise((r) => setTimeout(r, 1500))]);

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  // ---------- Retrato de la uva para los botones ----------
  const grapeScene = new THREE.Scene();
  grapeScene.environment = environment;
  const grapeLight = new THREE.DirectionalLight('#fff6d8', 2.2);
  grapeLight.position.set(-2, 3, 4);
  const grape = grapeMesh();
  grapeScene.add(grape, grapeLight);
  const grapeCamera = new THREE.OrthographicCamera(-1.22, 1.22, 1.5, -1.1, 0.1, 20);
  grapeCamera.position.set(0, 0.5, 6);
  grapeCamera.lookAt(0, 0, 0);
  renderer.setPixelRatio(1);
  renderer.setSize(216, 230, false);
  renderer.render(grapeScene, grapeCamera);
  const grapeImage = canvas.toDataURL('image/png');
  disposeTree(grape);

  // ---------- Escena ----------
  const scene = new THREE.Scene();
  scene.environment = environment;
  scene.environmentIntensity = 0.28;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 120);

  scene.add(new THREE.HemisphereLight('#7f8cff', '#ff9d4a', 0.7));
  const key = new THREE.DirectionalLight('#ffd9a0', 1.75);
  key.position.set(-5, 6, 9);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 });
  key.shadow.bias = -0.0008;
  key.shadow.normalBias = 0.03;
  const uplight = new THREE.PointLight('#ffb35c', 26, 11, 1.8);
  uplight.position.set(0, -2.2, 5.2);
  const rim = new THREE.DirectionalLight('#7a8cff', 1.6);
  rim.position.set(6, 3, -4);
  scene.add(key, uplight, rim);

  const stone = new THREE.MeshStandardMaterial({ color: '#ece0c6', roughness: 0.82 });
  const brick = new THREE.MeshStandardMaterial({ map: brickTexture(), roughness: 0.9 });
  const slate = new THREE.MeshStandardMaterial({ color: '#363a5c', roughness: 0.55, metalness: 0.2 });
  const iron = new THREE.MeshStandardMaterial({ color: '#4b4d68', roughness: 0.45, metalness: 0.55 });
  const bronze = new THREE.MeshStandardMaterial({ color: '#6f6a62', roughness: 0.38, metalness: 0.7, envMapIntensity: 1.8 });
  const gold = new THREE.MeshStandardMaterial({ color: '#f5b52e', roughness: 0.2, metalness: 1, envMapIntensity: 2.6, emissive: '#7a4300', emissiveIntensity: 0.35 });
  const ink = new THREE.MeshStandardMaterial({ color: '#1d1a2e', roughness: 0.35 });

  // Todo lo que no se mueve proyecta y recibe sombra; el mapa de sombras se calcula una sola vez
  const town = new THREE.Group();
  scene.add(town);
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], x: number, y: number, z: number, parent: THREE.Object3D = town) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = parent === town;
    parent.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z);

  /** Muchas piezas iguales en una sola llamada de dibujo */
  const many = (geometry: THREE.BufferGeometry, material: THREE.Material, places: THREE.Object3D[]) => {
    const mesh = new THREE.InstancedMesh(geometry, material, places.length);
    places.forEach((p, i) => {
      p.updateMatrix();
      mesh.setMatrixAt(i, p.matrix);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    town.add(mesh);
  };
  const place = (x: number, y: number, z: number, rotationY = 0) => {
    const p = new THREE.Object3D();
    p.position.set(x, y, z);
    p.rotation.y = rotationY;
    return p;
  };
  const SIDES = [0, 1, 2, 3].map((i) => (i * Math.PI) / 2);

  // Torre cuadrada de piedra: cuerpo del reloj y, debajo, otro más bajo con un paño de ladrillo
  const W = HALF * 2;
  const joints = new THREE.MeshStandardMaterial({ color: '#a89672', roughness: 0.9 });
  box(W - 0.06, 6.4, W - 0.06, joints, 0, -1.4, 0);
  box(W + 0.16, 0.12, W + 0.16, stone, 0, -1.98, 0);
  box(W + 0.3, 0.1, W + 0.3, stone, 0, -1.87, 0);
  // Esquinas almohadilladas
  const blocks: THREE.Object3D[] = [];
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    for (let i = 0; i < 8; i++) blocks.push(place(x * (HALF - 0.17), -1.6 + i * 0.425, z * (HALF - 0.17)));
    for (let i = 0; i < 4; i++) blocks.push(place(x * (HALF - 0.17), -2.26 - i * 0.425, z * (HALF - 0.17)));
  }
  many(new THREE.BoxGeometry(0.42, 0.37, 0.42), stone, blocks);
  // Paños de ladrillo en las cuatro caras
  const at = (side: number, distance: number, y: number) => place(Math.sin(side) * distance, y, Math.cos(side) * distance, side);
  many(new THREE.BoxGeometry(2.78, 3.3, 0.05), brick, SIDES.map((a) => at(a, HALF - 0.02, -0.08)));
  many(new THREE.BoxGeometry(1.5, 0.72, 0.05), stone, SIDES.map((a) => at(a, HALF - 0.02, -2.72)));
  many(new THREE.BoxGeometry(1.3, 0.54, 0.05), brick, SIDES.map((a) => at(a, HALF, -2.72)));
  // Entrepaños lisos por encima y por debajo del ladrillo
  many(new THREE.BoxGeometry(2.9, 0.16, 0.05), stone, SIDES.map((a) => at(a, HALF - 0.02, 1.64)));
  many(new THREE.BoxGeometry(2.9, 1.3, 0.04), stone, SIDES.map((a) => at(a, HALF - 0.03, -2.65)));
  // Molduras y cornisa
  box(W + 0.14, 0.12, W + 0.14, stone, 0, 1.76, 0);
  box(W + 0.26, 0.08, W + 0.26, stone, 0, 1.86, 0);
  box(W + 0.36, 0.1, W + 0.36, stone, 0, 2.06, 0);
  box(W + 0.62, 0.12, W + 0.62, stone, 0, 2.17, 0);
  const CORNICE = 2.23;

  // Un frontón pequeño en cada cara, con el centro de ladrillo
  const triangle = (half: number, h: number, depth: number) => new THREE.ExtrudeGeometry(
    new THREE.Shape([new THREE.Vector2(-half, 0), new THREE.Vector2(half, 0), new THREE.Vector2(0, h)]), { depth, bevelEnabled: false });
  many(triangle(1.22, 0.58, 0.62), stone, SIDES.map((a) => at(a, HALF - 0.52, CORNICE)));
  many(triangle(0.72, 0.34, 0.04), brick, SIDES.map((a) => at(a, HALF + 0.09, CORNICE + 0.06)));

  // Templete octogonal de hierro
  const octagon = (top: number, bottom: number, h: number) => new THREE.CylinderGeometry(top, bottom, h, 8, 1, false, Math.PI / 8);
  const TEMPLE_R = 1.14;
  const COLUMN_TOP = 4.2;
  add(octagon(1.3, 1.42, 0.2), iron, 0, CORNICE + 0.1, 0);
  const corners = [...Array(8)].map((_, i) => Math.PI / 8 + (i * Math.PI) / 4);
  const around = (radius: number, y: number) => corners.map((a) => place(Math.sin(a) * radius, y, Math.cos(a) * radius, a));
  const columnHeight = COLUMN_TOP - CORNICE - 0.2;
  many(new THREE.CylinderGeometry(0.05, 0.06, columnHeight, 10), iron, around(TEMPLE_R, CORNICE + 0.2 + columnHeight / 2));
  many(new THREE.CylinderGeometry(0.11, 0.06, 0.12, 10), iron, around(TEMPLE_R, COLUMN_TOP - 0.06));
  many(new THREE.CylinderGeometry(0.08, 0.1, 0.16, 10), iron, around(TEMPLE_R, CORNICE + 0.28));
  // Barandilla
  const rail: THREE.Object3D[] = [];
  const bars: THREE.Object3D[] = [];
  const apothem = TEMPLE_R * Math.cos(Math.PI / 8);
  const sideLength = 2 * TEMPLE_R * Math.sin(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    rail.push(at(a, apothem, CORNICE + 0.66));
    for (let k = -2; k <= 2; k++) {
      const p = at(a, apothem, CORNICE + 0.43);
      p.position.x += Math.cos(a) * k * (sideLength / 6);
      p.position.z -= Math.sin(a) * k * (sideLength / 6);
      bars.push(p);
    }
  }
  many(new THREE.BoxGeometry(sideLength, 0.035, 0.035), iron, rail);
  many(new THREE.CylinderGeometry(0.012, 0.012, 0.46, 5), iron, bars);

  // Cornisa del templete, crestería y cúpula de gajos con escamas
  add(octagon(1.24, 1.16, 0.12), iron, 0, COLUMN_TOP + 0.06, 0);
  add(octagon(1.38, 1.3, 0.1), iron, 0, COLUMN_TOP + 0.17, 0);
  add(octagon(1.24, 1.24, 0.12), iron, 0, COLUMN_TOP + 0.28, 0);
  const DOME_Y = COLUMN_TOP + 0.3;
  const crest: THREE.Object3D[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    for (let k = -2; k <= 2; k++) {
      const p = at(a, 1.24 * Math.cos(Math.PI / 8), DOME_Y + 0.04);
      p.position.x += Math.cos(a) * k * 0.18;
      p.position.z -= Math.sin(a) * k * 0.18;
      crest.push(p);
    }
  }
  many(new THREE.TorusGeometry(0.075, 0.02, 6, 10, Math.PI), iron, crest);
  const DOME_H = 1.12;
  const domeProfile = [...Array(17)].map((_, i) => {
    const t = i / 16;
    return new THREE.Vector2(Math.max(0.05, 1.15 * Math.sqrt(1 - Math.pow(t, 2.3))), t * DOME_H);
  });
  const scales = scalesTexture();
  scales.repeat.set(8 * 3, 1);
  add(new THREE.LatheGeometry(domeProfile, 8, Math.PI / 8), new THREE.MeshStandardMaterial({ map: scales, roughness: 0.5, metalness: 0.35, flatShading: true }), 0, DOME_Y, 0);
  const ribCurve = new THREE.CatmullRomCurve3(domeProfile.map((p) => new THREE.Vector3(0, p.y, p.x)));
  many(new THREE.TubeGeometry(ribCurve, 24, 0.032, 6), iron, corners.map((a) => place(0, DOME_Y, 0, a)));

  // Remate: bolas, rosa de los vientos y veleta
  const TIP = DOME_Y + DOME_H;
  add(new THREE.CylinderGeometry(0.07, 0.14, 0.1, 14), iron, 0, TIP + 0.03, 0);
  add(new THREE.SphereGeometry(0.1, 16, 12), iron, 0, TIP + 0.15, 0);
  add(new THREE.CylinderGeometry(0.014, 0.022, 0.72, 8), iron, 0, TIP + 0.55, 0);
  add(new THREE.TorusGeometry(0.21, 0.013, 6, 36), iron, 0, TIP + 0.32, 0).rotation.x = Math.PI / 2;
  box(0.42, 0.013, 0.013, iron, 0, TIP + 0.32, 0);
  box(0.013, 0.013, 0.42, iron, 0, TIP + 0.32, 0);
  const vane = new THREE.Shape([[-0.2, 0.04], [-0.2, -0.04], [0.08, -0.012], [0.08, -0.05], [0.2, 0], [0.08, 0.05], [0.08, 0.012]].map(([x, y]) => new THREE.Vector2(x, y)));
  add(new THREE.ExtrudeGeometry(vane, { depth: 0.012, bevelEnabled: false }), iron, 0, TIP + 0.66, 0).rotation.y = 0.5;
  add(new THREE.SphereGeometry(0.035, 10, 8), iron, 0, TIP + 0.9, 0);

  // Las tres campanas de los cuartos, fuera del templete, en las esquinas
  const bellProfile = [[0, 0], [0.16, -0.02], [0.24, -0.12], [0.27, -0.36], [0.33, -0.56], [0.45, -0.7], [0.43, -0.73], [0, -0.68]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const hangBell = (x: number, z: number, size: number) => {
    const turn = Math.atan2(x, z);
    const top = CORNICE + 0.12 + size * 1.02;
    const rack = new THREE.Group();
    rack.position.set(x, 0, z);
    rack.rotation.y = turn;
    town.add(rack);
    const piece = (g: THREE.BufferGeometry, px: number, py: number) => {
      const m = add(g, iron, px, py, 0, rack);
      m.castShadow = true;
      return m;
    };
    for (const side of [-1, 1]) {
      const px = side * (0.45 * size + 0.1);
      piece(new THREE.CylinderGeometry(0.028, 0.034, top - CORNICE + 0.16, 8), px, (top + CORNICE + 0.16) / 2);
      piece(new THREE.ConeGeometry(0.045, 0.16, 8), px, top + 0.24);
    }
    piece(new THREE.CylinderGeometry(0.022, 0.022, size * 0.9 + 0.5, 8), 0, top + 0.02).rotation.z = Math.PI / 2;
    const bell = new THREE.Group();
    bell.position.set(0, top, 0);
    bell.scale.setScalar(size);
    add(new THREE.LatheGeometry(bellProfile, 32), bronze, 0, 0, 0, bell);
    add(new THREE.SphereGeometry(0.08, 14, 10), ink, 0, -0.74, 0, bell);
    rack.add(bell);
    return bell;
  };
  const CORNER = HALF - 0.32;
  const bigBell = hangBell(CORNER, CORNER, 1);
  const smallBells = [hangBell(-CORNER, CORNER, 0.78), hangBell(-CORNER, -CORNER, 0.68)];

  // La bola
  const ball = add(new THREE.SphereGeometry(0.3, 40, 28), gold, 0, BALL_TOP, 0, scene);
  const haloTexture = canvasTexture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,205,95,0.9)');
    g.addColorStop(0.35, 'rgba(255,180,60,0.28)');
    g.addColorStop(1, 'rgba(255,170,40,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(halo);
  // Ilumina por dentro el templete
  const lantern = new THREE.PointLight('#ffc065', 5, 5, 1.6);
  lantern.position.set(0, 3.5, 0);
  scene.add(lantern);

  // Casa de Correos: los dos cuerpos escalonados que abrazan la torre, el frontón y la fachada
  const WING = 4.6;
  box(WING * 2, 1.1, 3.9, stone, 0, -3.35, 0);
  box(WING * 2 + 0.2, 0.12, 4.1, stone, 0, -2.76, 0);
  box(WING * 2 + 0.16, 0.12, 4.06, stone, 0, -3.92, 0);
  box(WING * 2 + 0.06, 2.0, 3.96, stone, 0, -4.9, 0);
  many(new THREE.BoxGeometry(1.0, 0.36, 0.05), brick, [-3.15, 3.15].map((x) => place(x, -3.32, 1.96)));
  many(new THREE.BoxGeometry(1.9, 0.7, 0.05), brick, [-3.15, 3.15].map((x) => place(x, -4.6, 1.99)));
  const gable = add(triangle(4.9, 1.75, 0.5), stone, 0, -6.1, 2.2);
  gable.castShadow = true;
  add(triangle(3.7, 1.25, 0.04), new THREE.MeshStandardMaterial({ color: '#c9b994', roughness: 0.9 }), 0, -5.92, 2.69);
  box(10.2, 0.2, 0.9, stone, 0, -6.18, 2.4);
  // Tejados de teja a los lados
  const tiles = new THREE.MeshStandardMaterial({ color: '#8a4a34', roughness: 0.9 });
  for (const x of [-9.3, 9.3]) {
    const roof = box(9.3, 0.12, 4.2, tiles, x, -5.55, 0.1);
    roof.rotation.x = 0.22;
  }
  box(28.4, 0.18, 5.9, stone, 0, -6.05, -0.5);
  const facade = facadeTextures(20, 3);
  add(new THREE.BoxGeometry(28, 8.4, 5.6), new THREE.MeshStandardMaterial({ map: facade.map, emissiveMap: facade.glow, emissive: '#ffffff', emissiveIntensity: 1.3, roughness: 0.9 }), 0, -10.3, -0.5);

  // Edificios de alrededor, en penumbra
  const far = facadeTextures(5, 2);
  const farMaterial = new THREE.MeshStandardMaterial({ map: far.map, emissiveMap: far.glow, emissive: '#ffffff', emissiveIntensity: 0.8, color: '#5a5a92', roughness: 1 });
  ([[-10.5, -4.6, -9, 6, 6], [-4.6, -5, -13, 5, 5], [5.2, -4.6, -12, 5, 6], [11, -4.2, -9, 6, 7], [-17, -4.2, -8, 6, 8], [17.5, -4.6, -8, 6, 7]] as const)
    .forEach(([x, y, z, w, h]) => {
      add(new THREE.BoxGeometry(w, h, 4), farMaterial, x, y, z).castShadow = false;
      box(w + 0.3, 0.3, 4.3, slate, x, y + h / 2, z).castShadow = false;
    });

  // ---------- Reloj: una moneda con la esfera por delante y la cara por detrás ----------
  const frame = add(new THREE.TorusGeometry(DIAL_R + 0.1, 0.13, 20, 72), iron, 0, 0, HALF + 0.05);
  frame.castShadow = false;
  add(new THREE.CircleGeometry(DIAL_R + 0.1, 64), ink, 0, 0, HALF + 0.02).castShadow = false;

  const coin = new THREE.Group();
  coin.position.z = DIAL_Z;
  scene.add(coin);
  const rimMesh = add(new THREE.CylinderGeometry(DIAL_R, DIAL_R, 0.12, 64, 1, true), gold, 0, 0, 0, coin);
  rimMesh.rotation.x = Math.PI / 2;
  const dialMap = dialTexture();
  const dialMaterial = new THREE.MeshStandardMaterial({ map: dialMap, emissiveMap: dialMap, emissive: '#ffe6b0', emissiveIntensity: 0.3, roughness: 0.6 });
  add(new THREE.CircleGeometry(DIAL_R, 64), dialMaterial, 0, 0, 0.061, coin);

  const hand = (length: number, width: number, material: THREE.Material, z: number) => {
    const pivot = new THREE.Group();
    const shape = new THREE.Shape([
      new THREE.Vector2(-width * 0.6, -length * 0.18), new THREE.Vector2(width * 0.6, -length * 0.18),
      new THREE.Vector2(width, length * 0.62), new THREE.Vector2(0, length), new THREE.Vector2(-width, length * 0.62),
    ]);
    add(new THREE.ExtrudeGeometry(shape, { depth: 0.025, bevelEnabled: false }), material, 0, 0, z, pivot);
    coin.add(pivot);
    return pivot;
  };
  const hourHand = hand(0.62, 0.06, ink, 0.09);
  const minuteHand = hand(0.92, 0.042, ink, 0.13);
  const secondHand = hand(0.98, 0.014, new THREE.MeshStandardMaterial({ color: '#b8321f', roughness: 0.4 }), 0.17);
  // Los relojes de los lados: la torre real tiene uno en cada cara
  const sideHands = [-1, 1].map((side) => {
    const clockFace = new THREE.Group();
    clockFace.position.x = side * (HALF + 0.04);
    clockFace.rotation.y = (side * Math.PI) / 2;
    scene.add(clockFace);
    add(new THREE.TorusGeometry(DIAL_R + 0.06, 0.11, 14, 56), iron, 0, 0, 0, clockFace);
    add(new THREE.CircleGeometry(DIAL_R, 48), dialMaterial, 0, 0, 0.02, clockFace);
    const hands = [hourHand.clone(), minuteHand.clone()];
    hands.forEach((h) => clockFace.add(h));
    return hands;
  });
  const cap = add(new THREE.SphereGeometry(0.085, 20, 14), gold, 0, 0, 0.17, coin);
  cap.scale.z = 0.6;

  // La cara
  const face = new THREE.Group();
  face.rotation.y = Math.PI;
  face.position.z = -0.06;
  coin.add(face);
  const [SKIN, SKIN_PURPLE, GLOW, GLOW_PURPLE, BLUSH, BLUSH_PURPLE] =
    ['#ffe2a0', '#6a1cc4', '#c98a30', '#4a10b0', '#ff8a70', '#a82490'].map((c) => new THREE.Color(c));
  const skin = new THREE.MeshStandardMaterial({ color: '#ffe2a0', roughness: 0.5, emissive: '#c98a30', emissiveIntensity: 0.12 });
  const dome = add(new THREE.SphereGeometry(DIAL_R, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2), skin, 0, 0, 0, face);
  dome.rotation.x = Math.PI / 2;
  dome.scale.y = 0.34;
  /** Altura de la superficie de la cara en un punto */
  const surface = (x: number, y: number) => 0.34 * Math.sqrt(Math.max(0, DIAL_R * DIAL_R - x * x - y * y));
  const blob = (r: number, material: THREE.Material, x: number, y: number, sx: number, sy: number, sz: number, parent: THREE.Object3D = face) => {
    const m = add(new THREE.SphereGeometry(r, 28, 20), material, x, y, parent === face ? surface(x, y) : 0, parent);
    m.scale.set(sx, sy, sz);
    return m;
  };
  const blush = new THREE.MeshStandardMaterial({ color: '#ff8a70', roughness: 0.55, emissive: '#b03a24', emissiveIntensity: 0.25 });
  const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.25, emissive: '#ffffff', emissiveIntensity: 0.35 });
  const cheeks = [-0.68, 0.68].map((x) => blob(0.24, blush, x, -0.2, 1, 1, 0.45));
  const eyes = [-0.38, 0.38].map((x) => {
    const eye = new THREE.Group();
    eye.position.set(x, 0.24, surface(x, 0.24));
    blob(0.19, white, 0, 0, 1, 1.2, 0.5, eye);
    blob(0.115, ink, 0.01, -0.02, 1, 1.15, 0.6, eye).position.z = 0.055;
    blob(0.036, white, -0.035, 0.045, 1, 1, 0.6, eye).position.z = 0.12;
    face.add(eye);
    return eye;
  });
  // Ojos apretados (comiendo) o contentos (al final)
  const happyEyes = [-0.38, 0.38].map((x) => {
    const arc = add(new THREE.TorusGeometry(0.15, 0.036, 12, 24, Math.PI), ink, x, 0.18, surface(x, 0.2) + 0.04, face);
    return arc;
  });
  const brows = [-1, 1].map((side) => {
    const brow = add(new THREE.CapsuleGeometry(0.04, 0.24, 6, 12), ink, side * 0.4, 0.58, surface(0.4, 0.58) + 0.05, face);
    brow.rotation.z = Math.PI / 2 - side * 0.2;
    return brow;
  });
  // Gota de sudor, que resbala por la sien
  const dropProfile = [[0, -0.13], [0.07, -0.11], [0.105, -0.05], [0.1, 0.01], [0.065, 0.09], [0.025, 0.17], [0, 0.23]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const sweat = add(new THREE.LatheGeometry(dropProfile, 24), new THREE.MeshPhysicalMaterial({ color: '#58b9f5', emissive: '#1d6fae', emissiveIntensity: 0.5, roughness: 0.12, clearcoat: 1 }), 0, 0, 0, face);
  sweat.visible = false;
  const mouthAnchor = new THREE.Object3D();
  mouthAnchor.position.set(0, -0.42, surface(0, -0.42) + 0.04);
  face.add(mouthAnchor);
  const lipRed = new THREE.MeshStandardMaterial({ color: '#d8364a', roughness: 0.3 });
  const smile = add(new THREE.TorusGeometry(0.25, 0.045, 14, 32, Math.PI), lipRed, 0, 0.12, 0, mouthAnchor);
  smile.rotation.z = Math.PI;
  const open = new THREE.Group();
  add(new THREE.TorusGeometry(0.24, 0.055, 14, 36), lipRed, 0, 0, 0.02, open);
  add(new THREE.CircleGeometry(0.24, 32), new THREE.MeshBasicMaterial({ color: '#3a0c18' }), 0, 0, 0.02, open);
  mouthAnchor.add(open);
  const heartShape = new THREE.Shape();
  heartShape.moveTo(0, -0.24);
  heartShape.bezierCurveTo(-0.1, -0.12, -0.28, 0, -0.26, 0.13);
  heartShape.bezierCurveTo(-0.24, 0.27, -0.05, 0.27, 0, 0.12);
  heartShape.bezierCurveTo(0.05, 0.27, 0.24, 0.27, 0.26, 0.13);
  heartShape.bezierCurveTo(0.28, 0, 0.1, -0.12, 0, -0.24);
  const heart = add(new THREE.ExtrudeGeometry(heartShape, { depth: 0.06, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 4 }), lipRed, 0, 0, 0, mouthAnchor);

  // Onda dorada de cada campanada
  const waveMaterial = new THREE.MeshBasicMaterial({ color: '#ffd873', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const wave = add(new THREE.RingGeometry(DIAL_R * 1.12, DIAL_R * 1.2, 72), waveMaterial, 0, 0, HALF + 0.4, scene);

  // Fuegos artificiales
  const BURSTS = 5;
  const SPARKS = 90;
  const sparkPositions = new Float32Array(BURSTS * SPARKS * 3).fill(-999);
  const sparkColors = new Float32Array(BURSTS * SPARKS * 3);
  const sparkVelocity = new Float32Array(BURSTS * SPARKS * 3);
  const burstAge = new Array(BURSTS).fill(0).map((_, i) => -i * 0.45);
  const burstColor = new Array(BURSTS).fill(0).map(() => new THREE.Color());
  const sparkGeometry = new THREE.BufferGeometry();
  sparkGeometry.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
  sparkGeometry.setAttribute('color', new THREE.BufferAttribute(sparkColors, 3));
  const sparks = new THREE.Points(sparkGeometry, new THREE.PointsMaterial({ size: 0.42, map: haloTexture, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  sparks.frustumCulled = false;
  sparks.visible = false;
  scene.add(sparks);
  const FIREWORK_COLORS = ['#ffd45e', '#ff5a6e', '#ffffff', '#b8ec4a', '#7fb4ff'];
  const launch = (b: number) => {
    burstColor[b].set(FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)]);
    const cx = (Math.random() - 0.5) * 7;
    const cy = 2 + Math.random() * 3.5;
    for (let i = b * SPARKS; i < (b + 1) * SPARKS; i++) {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const v = 2.3 + Math.random() * 0.7;
      const s = Math.sqrt(1 - u * u) * v;
      sparkVelocity.set([Math.cos(a) * s, u * v, Math.sin(a) * s], i * 3);
      sparkPositions.set([cx, cy, -4], i * 3);
    }
  };
  const updateSparks = (dt: number) => {
    for (let b = 0; b < BURSTS; b++) {
      const before = burstAge[b];
      burstAge[b] += dt;
      if (burstAge[b] < 0) continue;
      if (before < 0 || burstAge[b] > 2) {
        burstAge[b] = 0;
        launch(b);
      }
      const fade = Math.pow(1 - burstAge[b] / 2, 1.5);
      const drag = Math.exp(-1.3 * dt);
      for (let i = b * SPARKS * 3; i < (b + 1) * SPARKS * 3; i += 3) {
        sparkVelocity[i] *= drag;
        sparkVelocity[i + 1] = sparkVelocity[i + 1] * drag - 1.1 * dt;
        sparkVelocity[i + 2] *= drag;
        for (let k = 0; k < 3; k++) sparkPositions[i + k] += sparkVelocity[i + k] * dt;
        sparkColors[i] = burstColor[b].r * fade;
        sparkColors[i + 1] = burstColor[b].g * fade;
        sparkColors[i + 2] = burstColor[b].b * fade;
      }
    }
    sparkGeometry.attributes.position.needsUpdate = true;
    sparkGeometry.attributes.color.needsUpdate = true;
  };

  // ---------- Encuadre ----------
  let width = 1;
  let height = 1;
  let ratio = Math.min(window.devicePixelRatio || 1, 2);
  let focus = { x: 0, y: 0, width: 1, height: 1 };
  const resize = () => {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
  };
  resize();
  focus = { x: 0, y: 0, width, height };
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  let state: SceneState = { offsetTime: 0, chime: 0, showFace: false, entrance: 'izquierda', choking: 0, isEating: false, isCelebrating: false, eaten: 0, isRushing: false };
  let zoom = 0;
  let flip = 0;
  let entrance = ENTRANCES.izquierda;
  let purple = 0;
  let cheek = 1;
  let mouthOpen = 0;
  let sinceChime = 99;
  let clock = 0;
  const lookAt = new THREE.Vector3();

  const placeCamera = () => {
    const t = smooth(zoom);
    const mix = (k: keyof typeof SHOTS.wide) => SHOTS.wide[k] + (SHOTS.close[k] - SHOTS.wide[k]) * t;
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    // Distancia a la que la torre llena el hueco que le deja la interfaz
    const distance = Math.max((mix('h') * height) / focus.height, (mix('w') * height) / focus.width) / (2 * tan);
    const sway = reducedMotion ? 0 : Math.sin(clock * 0.15) * (1 - t * 0.6);
    const angle = (mix('camX') + sway * 0.7) / 10;
    lookAt.set(0, mix('y'), 0);
    camera.position.set(Math.sin(angle) * distance, lookAt.y + mix('camY') * (distance / 14), Math.cos(angle) * distance + 1);
    camera.lookAt(lookAt);
    camera.setViewOffset(width, height, width / 2 - (focus.x + focus.width / 2), height / 2 - (focus.y + focus.height / 2), width, height);
  };

  const tick = (dt: number) => {
    clock += dt;
    const now = Date.now() + state.offsetTime;
    const date = new Date(now);
    const s = date.getSeconds();
    const m = date.getMinutes() + s / 60;
    const h = (date.getHours() % 12) + m / 60;
    hourHand.rotation.z = (-h * Math.PI) / 6;
    minuteHand.rotation.z = (-m * Math.PI) / 30;
    sideHands.forEach(([hh, mm]) => {
      hh.rotation.z = hourHand.rotation.z;
      mm.rotation.z = minuteHand.rotation.z;
    });
    secondHand.rotation.z = (-s * Math.PI) / 30;

    const left = TARGET_DATE.getTime() - now;
    const drop = clamp01((-T_CARILLON_START - left) / (T_BALL_DOWN - T_CARILLON_START));
    ball.position.y = BALL_TOP + (BALL_BOTTOM - BALL_TOP) * drop;
    halo.position.copy(ball.position);
    halo.scale.setScalar(drop > 0 && drop < 1 ? 2.2 + Math.sin(clock * 6) * 0.2 : 1.4);

    // Se acerca con la hora exacta; al volver atrás (salir de un ensayo) se aleja en segundo y medio
    zoom = Math.max(clamp01((-T_ZOOM_START - left) / (T_ZOOM_END - T_ZOOM_START)), zoom - dt / 1.5);
    // El lado sólo cambia con la cara escondida; si no, daría un salto
    if (flip < 0.01) {
      entrance = ENTRANCES[state.entrance];
      // Dada la vuelta por abajo, la cara tiene que quedar igualmente derecha
      if (entrance.turnX) face.rotation.set(Math.PI, 0, 0);
      else face.rotation.set(0, Math.PI, 0);
    }
    flip = approach(flip, state.showFace ? 1 : 0, 7, dt);
    const out = Math.sin(clamp01(flip) * Math.PI);
    coin.rotation.set(entrance.turnX * flip * Math.PI, entrance.turnY * flip * Math.PI, 0);
    coin.position.set(entrance.x * out * 0.45, entrance.y * out * 0.45, DIAL_Z + out * 1.2);

    sinceChime += dt;
    const hit = Math.exp(-sinceChime * 3);
    // Las campanas de fuera son las de los cuartos: se balancean con ellos y se quedan quietas en las campanadas
    const swing = (seconds: number) => (reducedMotion || seconds < 0 ? 0 : Math.sin(seconds * 7) * 0.4 * Math.exp(-seconds * 0.9));
    const quarters = -T_QUARTERS_START - left;
    const sinceQuarter = quarters >= 0 && left > 0
      ? (quarters - Math.min(3, Math.floor(quarters / QUARTER_INTERVAL)) * QUARTER_INTERVAL) / 1000
      : -1;
    // Primero la aguda y luego la grave
    smallBells.forEach((b) => (b.rotation.z = swing(sinceQuarter)));
    bigBell.rotation.z = swing(sinceQuarter - 0.9);
    coin.scale.setScalar(1 + hit * 0.07);
    uplight.intensity = 26 + hit * 60;
    waveMaterial.opacity = reducedMotion ? 0 : Math.max(0, 0.75 * (1 - sinceChime / 1.3));
    wave.scale.setScalar(1 + sinceChime * 0.6);

    const { isEating, isCelebrating } = state;
    cheek = approach(cheek, isCelebrating ? 1 : 1 + state.eaten * 0.055, 6, dt);
    purple = approach(purple, state.choking, 5, dt);
    const tint = purple ** 0.6; // los tonos intermedios salen muy pálidos con la luz de la escena
    skin.color.lerpColors(SKIN, SKIN_PURPLE, tint);
    skin.emissive.lerpColors(GLOW, GLOW_PURPLE, tint);
    blush.color.lerpColors(BLUSH, BLUSH_PURPLE, tint);
    cheeks.forEach((c) => c.scale.set(cheek, cheek, 0.45 * cheek * cheek));
    mouthOpen = approach(mouthOpen, isEating ? 1 : 0, 16, dt);
    smile.visible = !isCelebrating && mouthOpen < 0.3;
    open.visible = !isCelebrating && mouthOpen >= 0.3;
    open.scale.setScalar(Math.max(0.1, mouthOpen * 1.15));
    heart.visible = isCelebrating;
    heart.scale.setScalar(1.05 + Math.sin(clock * 10) * 0.12);
    sweat.visible = state.isRushing;
    if (state.isRushing) {
      const fall = reducedMotion ? 0.35 : (clock % 1.3) / 1.3;
      const y = 0.52 - fall * fall * 0.5;
      sweat.position.set(0.72, y, surface(0.72, y) + 0.06);
      // Brota, resbala y se encoge antes de volver a salir
      sweat.scale.setScalar(1.45 * Math.min(1, fall * 5, (1 - fall) * 6));
    }
    const closedEyes = isCelebrating || isEating;
    eyes.forEach((e) => (e.visible = !closedEyes));
    // Parpadeo
    eyes.forEach((e) => (e.scale.y = clock % 3.4 < 0.12 ? 0.12 : 1));
    happyEyes.forEach((e) => (e.visible = closedEyes));
    brows.forEach((b) => (b.position.y = 0.58 + (isCelebrating ? 0.05 : state.eaten * 0.008) + mouthOpen * 0.05));

    sparks.visible = isCelebrating && !reducedMotion;
    if (sparks.visible) updateSparks(dt);
    placeCamera();
  };

  // ---------- Bucle, con calidad adaptable ----------
  let raf = 0;
  let last = performance.now();
  let slowSum = 0;
  let slowCount = 0;
  const born = last;
  const loop = (t: number) => {
    raf = requestAnimationFrame(loop);
    const elapsed = t - last;
    last = t;
    tick(Math.min(Math.max(elapsed, 0) / 1000, 0.1));
    renderer.render(scene, camera);

    // Los dos primeros segundos (compilar materiales) y los parones de pestaña oculta no cuentan
    if (t - born < 2000 || elapsed > 1000 || force) return;
    slowSum += elapsed;
    if (++slowCount < 40) return;
    const average = slowSum / slowCount;
    slowSum = slowCount = 0;
    if (average > 24 && ratio > 1) {
      ratio = Math.max(1, ratio - 0.5);
      resize();
    } else if (average > 55) {
      onFail();
    }
  };
  const onLost = (e: Event) => {
    e.preventDefault();
    onFail();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  tick(0);
  renderer.render(scene, camera);
  raf = requestAnimationFrame(loop);

  const projected = new THREE.Vector3();
  return {
    grapeImage,
    update(next) {
      if (next.chime !== state.chime && next.chime > 0) sinceChime = 0;
      state = next;
    },
    setFocus(rect) {
      if (rect.width > 0 && rect.height > 0) focus = rect;
    },
    mouthPosition() {
      // Donde queda con la cara ya de frente, aunque ahora esté escondida o girando
      projected.set(0, mouthAnchor.position.y, DIAL_Z + 0.06 + mouthAnchor.position.z).project(camera);
      return { x: ((projected.x + 1) / 2) * width, y: ((1 - projected.y) / 2) * height };
    },
    dispose() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      disposeTree(scene);
      environment.dispose();
      renderer.dispose();
    },
  };
}
