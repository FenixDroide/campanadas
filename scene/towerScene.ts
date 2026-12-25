import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { TARGET_DATE, T_CARILLON_START, T_QUARTERS_START } from '../config/constants';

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
  isEating: boolean;
  isCelebrating: boolean;
  /** Uvas comidas: hinchan los mofletes */
  eaten: number;
  /** Cámara cerca del reloj (de los cuartos en adelante) */
  close: boolean;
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
const DIAL_Z = 1.62;
const BALL_TOP = 4.75;
const BALL_BOTTOM = 3.62;
const FOV = 30;

const SHOTS = {
  wide: { y: 1.55, h: 7.9, w: 4.4, camX: 1.5, camY: -1.0 },
  close: { y: 0.95, h: 5.7, w: 3.9, camX: 0.35, camY: -0.25 },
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

/** Fachada de la Casa de Correos: ladrillo, marcos de piedra y balcones encendidos. */
function facadeTextures(cols: number) {
  const W = cols * 128;
  const H = 512;
  const windows = (c: CanvasRenderingContext2D, glowOnly: boolean) => {
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < cols; i++) {
        const x = i * 128 + 38;
        const y = row * 240 + 64;
        if (!glowOnly) {
          c.fillStyle = '#e6d8b8';
          c.fillRect(x - 12, y - 14, 76, 162);
          c.fillRect(x - 20, y + 142, 92, 12);
        }
        const g = c.createLinearGradient(0, y, 0, y + 140);
        g.addColorStop(0, '#ffce73');
        g.addColorStop(1, '#d9812c');
        c.fillStyle = g;
        c.fillRect(x, y, 52, 140);
        c.fillStyle = glowOnly ? '#000' : '#4a3426';
        c.fillRect(x + 24, y, 4, 140);
        c.fillRect(x, y + 44, 52, 4);
      }
    }
  };
  const map = canvasTexture(W, H, (c) => {
    c.fillStyle = '#8f3d2d';
    c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(40,10,10,0.16)';
    for (let y = 0; y < H; y += 8) c.fillRect(0, y, W, 2);
    c.fillStyle = '#dccba6';
    c.fillRect(0, 236, W, 14);
    windows(c, false);
  });
  const glow = canvasTexture(W, H, (c) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, H);
    windows(c, true);
  });
  return { map, glow };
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
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 12), new THREE.MeshStandardMaterial({ color: '#4f8a1e', roughness: 0.55 }));
  leaf.scale.set(1.35, 0.22, 0.75);
  leaf.position.set(0.46, 1.17, 0.12);
  leaf.rotation.set(0.5, 0, 0.35);
  group.add(berry, stem, leaf);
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
  uplight.position.set(0, -2.1, 4.2);
  const rim = new THREE.DirectionalLight('#7a8cff', 1.6);
  rim.position.set(6, 3, -4);
  scene.add(key, uplight, rim);

  const stone = new THREE.MeshStandardMaterial({ color: '#e6d6b2', roughness: 0.82 });
  const brick = new THREE.MeshStandardMaterial({ color: '#84301f', roughness: 0.85 });
  const slate = new THREE.MeshStandardMaterial({ color: '#363a5c', roughness: 0.55, metalness: 0.2 });
  const iron = new THREE.MeshStandardMaterial({ color: '#34324c', roughness: 0.4, metalness: 0.75 });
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

  // Cuerpo de la torre
  box(3.1, 3.7, 2.8, stone, 0, 0.05, 0);
  for (const x of [-1.43, 1.43]) for (const z of [-1.3, 1.3]) box(0.42, 3.3, 0.42, brick, x, -0.05, z);
  box(3.5, 0.2, 3.2, stone, 0, -1.72, 0);
  box(3.45, 0.14, 3.15, stone, 0, 1.68, 0);
  box(3.75, 0.18, 3.45, stone, 0, 1.84, 0);
  box(3.3, 0.16, 3.0, stone, 0, 2.0, 0);
  for (const x of [-1.6, 1.6]) for (const z of [-1.45, 1.45]) {
    box(0.26, 0.34, 0.26, stone, x, 2.2, z);
    add(new THREE.SphereGeometry(0.16, 16, 12), stone, x, 2.48, z);
  }

  // Templete de hierro con la campana
  add(new THREE.CylinderGeometry(1.0, 1.1, 0.14, 32), iron, 0, 2.14, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    add(new THREE.CylinderGeometry(0.04, 0.04, 0.75, 8), iron, Math.cos(a) * 0.88, 2.55, Math.sin(a) * 0.88);
  }
  for (let i = 0; i < 4; i++) {
    const arch = add(new THREE.TorusGeometry(0.88, 0.04, 8, 32, Math.PI), iron, 0, 2.92, 0);
    arch.scale.y = 0.62;
    arch.rotation.y = (i * Math.PI) / 4 + Math.PI / 8;
  }
  const hoop = add(new THREE.TorusGeometry(0.88, 0.05, 8, 48), iron, 0, 2.92, 0);
  hoop.rotation.x = Math.PI / 2;
  add(new THREE.CylinderGeometry(0.035, 0.05, 1.95, 10), iron, 0, 4.3, 0);
  add(new THREE.SphereGeometry(0.08, 16, 12), gold, 0, 5.28, 0);

  const bell = new THREE.Group();
  bell.position.set(0, 3.2, 0);
  const profile = [[0, 0], [0.14, -0.02], [0.2, -0.12], [0.24, -0.34], [0.32, -0.5], [0.42, -0.6], [0.4, -0.62], [0, -0.6]];
  add(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 32), gold, 0, 0, 0, bell);
  add(new THREE.SphereGeometry(0.09, 16, 12), iron, 0, -0.64, 0, bell);
  scene.add(bell);

  // La bola
  const ball = add(new THREE.SphereGeometry(0.33, 40, 28), gold, 0, BALL_TOP, 0, scene);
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

  // Casa de Correos, bajo la torre
  const roofGeometry = new THREE.CylinderGeometry(3.4, 4.6, 0.9, 4, 1, false, Math.PI / 4);
  roofGeometry.scale(3.1, 1, 0.98);
  add(roofGeometry, slate, 0, -2.2, -0.6).material = Object.assign(slate.clone(), { flatShading: true });
  box(20.6, 0.22, 6.6, stone, 0, -2.72, -0.6);
  const facade = facadeTextures(14);
  add(new THREE.BoxGeometry(20, 5, 6), new THREE.MeshStandardMaterial({ map: facade.map, emissiveMap: facade.glow, emissive: '#ffffff', emissiveIntensity: 1.5, roughness: 0.9 }), 0, -5.3, -0.6);
  // Frontón central
  const gable = new THREE.Shape([new THREE.Vector2(-2.3, 0), new THREE.Vector2(2.3, 0), new THREE.Vector2(0, 0.85)]);
  add(new THREE.ExtrudeGeometry(gable, { depth: 0.35, bevelEnabled: false }), stone, 0, -2.62, 2.45);

  // Edificios de alrededor, en penumbra
  const far = facadeTextures(5);
  const farMaterial = new THREE.MeshStandardMaterial({ map: far.map, emissiveMap: far.glow, emissive: '#ffffff', emissiveIntensity: 0.8, color: '#5a5a92', roughness: 1 });
  ([[-9.5, -3.4, -9, 6, 6], [-4.2, -4, -13, 5, 5], [4.6, -3.6, -12, 5, 6], [10, -3, -8.5, 6, 7], [-16, -3, -7, 6, 8], [16.5, -3.4, -7, 6, 7]] as const)
    .forEach(([x, y, z, w, h]) => {
      add(new THREE.BoxGeometry(w, h, 4), farMaterial, x, y, z).castShadow = false;
      box(w + 0.3, 0.3, 4.3, slate, x, y + h / 2, z).castShadow = false;
    });

  // ---------- Reloj: una moneda con la esfera por delante y la cara por detrás ----------
  const frame = add(new THREE.TorusGeometry(DIAL_R + 0.1, 0.13, 20, 72), gold, 0, 0, 1.45);
  frame.castShadow = false;
  add(new THREE.CircleGeometry(DIAL_R + 0.1, 64), ink, 0, 0, 1.42).castShadow = false;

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
  const cap = add(new THREE.SphereGeometry(0.085, 20, 14), gold, 0, 0, 0.17, coin);
  cap.scale.z = 0.6;

  // La cara
  const face = new THREE.Group();
  face.rotation.y = Math.PI;
  face.position.z = -0.06;
  coin.add(face);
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
  const wave = add(new THREE.RingGeometry(DIAL_R * 1.12, DIAL_R * 1.2, 72), waveMaterial, 0, 0, 1.75, scene);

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

  let state: SceneState = { offsetTime: 0, chime: 0, showFace: false, isEating: false, isCelebrating: false, eaten: 0, close: false };
  let zoom = 0;
  let flip = 0;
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
    secondHand.rotation.z = (-s * Math.PI) / 30;

    const left = TARGET_DATE.getTime() - now;
    const drop = clamp01((-T_CARILLON_START - left) / (T_QUARTERS_START - T_CARILLON_START));
    ball.position.y = BALL_TOP + (BALL_BOTTOM - BALL_TOP) * drop;
    halo.position.copy(ball.position);
    halo.scale.setScalar(drop > 0 && drop < 1 ? 2.5 + Math.sin(clock * 6) * 0.2 : 1.7);

    zoom = approach(zoom, state.close ? 1 : 0, 1.6, dt);
    flip = approach(flip, state.showFace ? 1 : 0, 6, dt);
    coin.rotation.y = flip * Math.PI;
    coin.position.z = DIAL_Z + Math.sin(clamp01(flip) * Math.PI) * 1.2;

    sinceChime += dt;
    const hit = Math.exp(-sinceChime * 3);
    bell.rotation.z = reducedMotion ? 0 : Math.sin(sinceChime * 7) * 0.5 * Math.exp(-sinceChime * 0.9);
    coin.scale.setScalar(1 + hit * 0.07);
    uplight.intensity = 26 + hit * 60;
    waveMaterial.opacity = reducedMotion ? 0 : Math.max(0, 0.75 * (1 - sinceChime / 1.3));
    wave.scale.setScalar(1 + sinceChime * 0.6);

    const { isEating, isCelebrating } = state;
    cheek = approach(cheek, isCelebrating ? 1 : 1 + state.eaten * 0.055, 6, dt);
    cheeks.forEach((c) => c.scale.set(cheek, cheek, 0.45 * cheek * cheek));
    mouthOpen = approach(mouthOpen, isEating ? 1 : 0, 16, dt);
    smile.visible = !isCelebrating && mouthOpen < 0.3;
    open.visible = !isCelebrating && mouthOpen >= 0.3;
    open.scale.setScalar(Math.max(0.1, mouthOpen * 1.15));
    heart.visible = isCelebrating;
    heart.scale.setScalar(1.05 + Math.sin(clock * 10) * 0.12);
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
      mouthAnchor.getWorldPosition(projected).project(camera);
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
