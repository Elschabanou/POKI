import * as THREE from 'https://esm.sh/three@0.158.0';
import { OrbitControls } from 'https://esm.sh/three@0.158.0/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'https://esm.sh/three@0.158.0/examples/jsm/loaders/GLTFLoader.js';

const canvas = document.createElement('canvas');
document.body.appendChild(canvas);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdddddd);

// Driving state
let car = null;
const clock = new THREE.Clock();
const drive = {
  velocity: 0,
  maxSpeed: 6,
  accel: 12,
  friction: 8,
  turnSpeed: 2.8,
  keys: { forward: false, back: false, left: false, right: false }
};

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(4, 2, 6);
const minCameraY = 0.5; // prevent camera going under the ground plane (y=0)

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.7, 0);
controls.update();

// Lights
const ambient = new THREE.AmbientLight(0xffffff, 0.6);
scene.add(ambient);
const dir = new THREE.DirectionalLight(0xffffff, 0.8);
dir.position.set(5, 10, 7.5);
dir.castShadow = true;
scene.add(dir);

// Plane (ground)
const planeGeo = new THREE.PlaneGeometry(50, 50);
const planeMat = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.8, metalness: 0.2 });
const plane = new THREE.Mesh(planeGeo, planeMat);
plane.rotation.x = -Math.PI / 2;
plane.position.y = 0;
plane.receiveShadow = true;
scene.add(plane);

// Grid helper
const grid = new THREE.GridHelper(50, 50, 0x444444, 0x888888);
scene.add(grid);

// Load GLB model
const loader = new GLTFLoader();
// Ensure loader resolves relative resources correctly
loader.setPath('/assets/source/');
loader.setResourcePath('/assets/textures/');
const modelPath = '992.glb';
loader.load(modelPath, (gltf) => {
  const model = gltf.scene;
  car = model;
  // Center model and scale if needed
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z);
  if (maxDim > 0) {
    const scale = 1.5 / maxDim;
    model.scale.setScalar(scale);
  }
  // Place model on ground
  box.setFromObject(model);
  box.getCenter(model.position).multiplyScalar(-1);
  model.position.y = 0; // ensure it's on the plane
  // rotate model 180 degrees so forward corresponds to 'forward' input
  model.rotation.y += Math.PI;
  // enable shadows on meshes
  model.traverse((n) => {
    if (n.isMesh) {
      n.castShadow = true;
      n.receiveShadow = true;
    }
  });
  scene.add(model);
}, (xhr) => {
  // progress
  // console.log((xhr.loaded / xhr.total * 100) + '% loaded');
}, (error) => {
  console.error('Fehler beim Laden des Modells:', error);
  const msg = document.createElement('div');
  msg.style.position = 'absolute';
  msg.style.top = '16px';
  msg.style.left = '16px';
  msg.style.background = 'rgba(255,255,255,0.9)';
  msg.style.padding = '8px 12px';
  msg.style.borderRadius = '4px';
  msg.textContent = 'Modell konnte nicht geladen werden. Prüfe `assets/source/992.glb`.';
  document.body.appendChild(msg);
});

function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', onWindowResize);

// Keyboard input
function handleKey(code, isDown) {
  switch (code) {
    case 'KeyW': case 'ArrowUp': drive.keys.forward = isDown; break;
    case 'KeyS': case 'ArrowDown': drive.keys.back = isDown; break;
    case 'KeyA': case 'ArrowLeft': drive.keys.left = isDown; break;
    case 'KeyD': case 'ArrowRight': drive.keys.right = isDown; break;
  }
}
window.addEventListener('keydown', (e) => handleKey(e.code, true));
window.addEventListener('keyup', (e) => handleKey(e.code, false));

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.max(0, Math.min(0.05, clock.getDelta()));

  if (car) {
    // accelerate / brake
    const forward = (drive.keys.forward ? 1 : 0) - (drive.keys.back ? 1 : 0);
    if (forward !== 0) {
      drive.velocity += forward * drive.accel * dt;
    } else {
      // apply friction toward zero
      const sign = Math.sign(drive.velocity);
      const dec = Math.min(Math.abs(drive.velocity), drive.friction * dt);
      drive.velocity -= sign * dec;
    }
    // clamp
    drive.velocity = Math.max(-drive.maxSpeed, Math.min(drive.maxSpeed, drive.velocity));

    // turning (turn direction opposes backward movement)
    const turnDir = (drive.keys.left ? 1 : 0) - (drive.keys.right ? 1 : 0);
    if (turnDir !== 0) {
      // reduce turning effectiveness when stopped
      const turnFactor = 1 - Math.max(0, Math.abs(drive.velocity) / drive.maxSpeed) * 0.1;
      car.rotation.y += turnDir * drive.turnSpeed * dt * (drive.velocity >= 0 ? 1 : -1) * turnFactor;
    }

    // move along local Z
    car.translateZ(-drive.velocity * dt);

    // camera follow behind car (z negative to sit behind model forward direction)
    const camOffset = new THREE.Vector3(0, 2.2, -6).applyQuaternion(car.quaternion);
    camera.position.copy(car.position).add(camOffset);
    // ensure camera doesn't go below the ground
    if (camera.position.y < minCameraY) camera.position.y = minCameraY;
    // camera target follows car but not below ground
    controls.target.copy(car.position);
    controls.target.y = Math.max(controls.target.y, 0);
    controls.update();
  }

  renderer.render(scene, camera);
}
animate();
