import * as THREE from './three.module.js';
import { OrbitControls } from './OrbitControls.js';

const canvas = document.querySelector('#cubeCanvas');
const stage = document.querySelector('.stage');
const statusText = document.querySelector('#statusText');
const statusDot = document.querySelector('#statusDot');
const scrambleBtn = document.querySelector('#scrambleBtn');
const restoreBtn = document.querySelector('#restoreBtn');
const resetBtn = document.querySelector('#resetBtn');
const viewBtn = document.querySelector('#viewBtn');
const autoRotateBtn = document.querySelector('#autoRotateBtn');
const speedRange = document.querySelector('#speedRange');
const moveCount = document.querySelector('#moveCount');
const queueCount = document.querySelector('#queueCount');
const turnButtons = [...document.querySelectorAll('[data-move]')];

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xeef1f4);

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
camera.position.set(5.4, 4.2, 6.2);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.enablePan = true;
controls.minDistance = 3.8;
controls.maxDistance = 12;
controls.target.set(0, 0, 0);

const cubeRoot = new THREE.Group();
scene.add(cubeRoot);

const hemiLight = new THREE.HemisphereLight(0xffffff, 0xc7d1dc, 2.15);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xffffff, 2.5);
keyLight.position.set(4, 6, 5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0xffffff, 0.85);
rimLight.position.set(-5, -3, -4);
scene.add(rimLight);

const CUBE_SIZE = 0.92;
const SPACING = 1.08;
const STICKER_SIZE = 0.68;
const STICKER_OFFSET = CUBE_SIZE / 2 + 0.006;
const SCRAMBLE_LENGTH = 24;

const colorMap = {
  U: 0xf9fbff,
  D: 0xffd12e,
  F: 0x1aa461,
  B: 0x266bc8,
  R: 0xd82d3a,
  L: 0xff8a20,
};

const bodyMaterial = new THREE.MeshStandardMaterial({
  color: 0x171a1f,
  roughness: 0.52,
  metalness: 0.04,
});

const stickerMaterials = new Map();
for (const [key, color] of Object.entries(colorMap)) {
  stickerMaterials.set(
    key,
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.48,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
  );
}

const cubies = [];
const queue = [];
const history = [];
let activeTurn = null;
let mode = 'ready';

const faceMoves = {
  U: { axis: 'y', layer: 1, dir: 1 },
  D: { axis: 'y', layer: -1, dir: -1 },
  R: { axis: 'x', layer: 1, dir: 1 },
  L: { axis: 'x', layer: -1, dir: -1 },
  F: { axis: 'z', layer: 1, dir: -1 },
  B: { axis: 'z', layer: -1, dir: 1 },
};

function createCubie(x, y, z) {
  const group = new THREE.Group();
  group.position.set(x * SPACING, y * SPACING, z * SPACING);

  const body = new THREE.Mesh(new THREE.BoxGeometry(CUBE_SIZE, CUBE_SIZE, CUBE_SIZE), bodyMaterial);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  if (x === 1) addSticker(group, 'R', 'x', 1);
  if (x === -1) addSticker(group, 'L', 'x', -1);
  if (y === 1) addSticker(group, 'U', 'y', 1);
  if (y === -1) addSticker(group, 'D', 'y', -1);
  if (z === 1) addSticker(group, 'F', 'z', 1);
  if (z === -1) addSticker(group, 'B', 'z', -1);

  return {
    group,
    coord: { x, y, z },
  };
}

function addSticker(parent, face, axis, sign) {
  const sticker = new THREE.Mesh(
    new THREE.PlaneGeometry(STICKER_SIZE, STICKER_SIZE),
    stickerMaterials.get(face),
  );

  sticker.position[axis] = sign * STICKER_OFFSET;
  if (axis === 'x') sticker.rotation.y = sign > 0 ? Math.PI / 2 : -Math.PI / 2;
  if (axis === 'y') sticker.rotation.x = sign > 0 ? -Math.PI / 2 : Math.PI / 2;
  if (axis === 'z' && sign < 0) sticker.rotation.y = Math.PI;
  sticker.receiveShadow = true;
  parent.add(sticker);
}

function buildCube() {
  cubeRoot.clear();
  cubies.length = 0;

  for (let x = -1; x <= 1; x += 1) {
    for (let y = -1; y <= 1; y += 1) {
      for (let z = -1; z <= 1; z += 1) {
        const cubie = createCubie(x, y, z);
        cubies.push(cubie);
        cubeRoot.add(cubie.group);
      }
    }
  }
}

function notationToMove(notation) {
  const face = notation[0];
  const base = faceMoves[face];
  const prime = notation.includes("'");
  return {
    axis: base.axis,
    layer: base.layer,
    dir: prime ? -base.dir : base.dir,
    notation,
  };
}

function invertMove(move) {
  const notation = move.notation.endsWith("'") ? move.notation.slice(0, -1) : `${move.notation}'`;
  return {
    ...move,
    dir: -move.dir,
    notation,
  };
}

function enqueueMove(move, record = true) {
  queue.push({ move, record });
  updateUi();
}

function startNextTurn() {
  if (activeTurn || queue.length === 0) return;

  const next = queue.shift();
  const { move } = next;
  const selected = cubies.filter((cubie) => cubie.coord[move.axis] === move.layer);
  const pivot = new THREE.Group();
  cubeRoot.add(pivot);
  selected.forEach((cubie) => pivot.attach(cubie.group));

  activeTurn = {
    ...next,
    pivot,
    selected,
    start: performance.now(),
    duration: 850 / Number(speedRange.value),
    target: move.dir * Math.PI * 0.5,
  };

  setStatus(`${move.notation} 旋转中`, true);
  updateUi();
}

function finishTurn() {
  const turn = activeTurn;
  turn.pivot.rotation[turn.move.axis] = turn.target;
  turn.pivot.updateMatrixWorld(true);

  turn.selected.forEach((cubie) => {
    cubeRoot.attach(cubie.group);
    cubie.coord = rotateCoord(cubie.coord, turn.move.axis, turn.move.dir);
    snapCubie(cubie);
  });

  cubeRoot.remove(turn.pivot);

  if (turn.record) {
    history.push({ ...turn.move });
  }

  activeTurn = null;
  updateUi();

  if (queue.length === 0) {
    mode = history.length ? 'changed' : 'ready';
    setStatus(mode === 'ready' ? '就绪' : '已变换', false);
  }
}

function rotateCoord(coord, axis, dir) {
  const next = { ...coord };
  const { x, y, z } = coord;

  if (axis === 'x') {
    next.y = dir === 1 ? -z : z;
    next.z = dir === 1 ? y : -y;
  }

  if (axis === 'y') {
    next.x = dir === 1 ? z : -z;
    next.z = dir === 1 ? -x : x;
  }

  if (axis === 'z') {
    next.x = dir === 1 ? -y : y;
    next.y = dir === 1 ? x : -x;
  }

  next.x = Math.round(next.x);
  next.y = Math.round(next.y);
  next.z = Math.round(next.z);
  return next;
}

function snapCubie(cubie) {
  cubie.group.updateMatrixWorld(true);
  const rotation = new THREE.Matrix4().extractRotation(cubie.group.matrixWorld);
  const elements = rotation.elements;

  for (let i = 0; i < elements.length; i += 1) {
    if (Math.abs(elements[i]) < 1e-5) elements[i] = 0;
    if (Math.abs(elements[i] - 1) < 1e-5) elements[i] = 1;
    if (Math.abs(elements[i] + 1) < 1e-5) elements[i] = -1;
  }

  cubie.group.position.set(
    cubie.coord.x * SPACING,
    cubie.coord.y * SPACING,
    cubie.coord.z * SPACING,
  );
  cubie.group.quaternion.setFromRotationMatrix(rotation).normalize();
  cubie.group.scale.set(1, 1, 1);
  cubie.group.updateMatrix();
}

function easeInOut(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;
}

function animate() {
  requestAnimationFrame(animate);

  if (!activeTurn) {
    startNextTurn();
  }

  if (activeTurn) {
    const elapsed = performance.now() - activeTurn.start;
    const progress = Math.min(elapsed / activeTurn.duration, 1);
    activeTurn.pivot.rotation[activeTurn.move.axis] = activeTurn.target * easeInOut(progress);

    if (progress === 1) {
      finishTurn();
    }
  }

  controls.update();
  renderer.render(scene, camera);
}

function scrambleCube() {
  if (isBusy()) return;

  mode = 'scrambling';
  const faces = Object.keys(faceMoves);
  let previousFace = '';
  const moves = [];

  for (let i = 0; i < SCRAMBLE_LENGTH; i += 1) {
    let face = faces[Math.floor(Math.random() * faces.length)];
    while (face === previousFace) {
      face = faces[Math.floor(Math.random() * faces.length)];
    }
    previousFace = face;
    moves.push(notationToMove(`${face}${Math.random() > 0.52 ? "'" : ''}`));
  }

  moves.forEach((move) => enqueueMove(move, true));
  setStatus('打乱中', true);
}

function restoreCube() {
  if (isBusy() || history.length === 0) return;

  mode = 'restoring';
  const restoreMoves = history.slice().reverse().map(invertMove);
  history.length = 0;
  restoreMoves.forEach((move) => enqueueMove(move, false));
  setStatus('还原中', true);
}

function resetCube() {
  if (isBusy()) return;

  history.length = 0;
  queue.length = 0;
  mode = 'ready';
  buildCube();
  setStatus('就绪', false);
  updateUi();
}

function resetView() {
  camera.position.set(5.4, 4.2, 6.2);
  controls.target.set(0, 0, 0);
  controls.update();
}

function toggleAutoRotate() {
  controls.autoRotate = !controls.autoRotate;
  controls.autoRotateSpeed = 1.25;
  autoRotateBtn.setAttribute('aria-pressed', String(controls.autoRotate));
  autoRotateBtn.textContent = controls.autoRotate ? '开启' : '关闭';
}

function setStatus(text, busy) {
  statusText.textContent = text;
  statusDot.classList.toggle('busy', busy);
}

function isBusy() {
  return Boolean(activeTurn) || queue.length > 0;
}

function updateUi() {
  const busy = isBusy();
  moveCount.textContent = String(history.length);
  queueCount.textContent = String(queue.length + (activeTurn ? 1 : 0));

  scrambleBtn.disabled = busy;
  resetBtn.disabled = busy;
  restoreBtn.disabled = busy || history.length === 0;
  turnButtons.forEach((button) => {
    button.disabled = busy;
  });
}

function resizeRenderer() {
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / Math.max(height, 1);
  camera.updateProjectionMatrix();
}

scrambleBtn.addEventListener('click', scrambleCube);
restoreBtn.addEventListener('click', restoreCube);
resetBtn.addEventListener('click', resetCube);
viewBtn.addEventListener('click', resetView);
autoRotateBtn.addEventListener('click', toggleAutoRotate);

turnButtons.forEach((button) => {
  button.addEventListener('click', () => {
    if (isBusy()) return;
    mode = 'manual';
    enqueueMove(notationToMove(button.dataset.move), true);
  });
});

window.addEventListener('keydown', (event) => {
  const key = event.key.toUpperCase();
  if (!faceMoves[key] || isBusy() || event.target !== document.body) return;
  const notation = `${key}${event.shiftKey ? "'" : ''}`;
  enqueueMove(notationToMove(notation), true);
});

new ResizeObserver(resizeRenderer).observe(stage);
buildCube();
resizeRenderer();
updateUi();
animate();
