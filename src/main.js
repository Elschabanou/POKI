import * as THREE from "https://esm.sh/three@0.158.0";
import {OrbitControls} from "https://esm.sh/three@0.158.0/examples/jsm/controls/OrbitControls.js";
import {GLTFLoader} from "https://esm.sh/three@0.158.0/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "https://esm.sh/three@0.158.0/examples/jsm/utils/SkeletonUtils.js";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);

const renderer = new THREE.WebGLRenderer({canvas, antialias: true});
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdddddd);

// --- Map (environment) ---
let map = null;
const SHOW_DEBUG_GROUND = false; // set true to show plane/grid under the map
const mapLoader = new GLTFLoader();
mapLoader.load(
  "/assets/map/map.glb",
  (gltf) => {
    map = gltf.scene;
    map.traverse((n) => {
      if (n.isMesh) {
        n.castShadow = true;
        n.receiveShadow = true;
      }
    });
    scene.add(map);
  },
  undefined,
  (error) => {
    console.error("Fehler beim Laden der Map:", error);
    const msg = document.createElement("div");
    msg.style.position = "absolute";
    msg.style.top = "16px";
    msg.style.left = "16px";
    msg.style.background = "rgba(255,255,255,0.9)";
    msg.style.padding = "8px 12px";
    msg.style.borderRadius = "4px";
    msg.textContent = "Map konnte nicht geladen werden. Prüfe `assets/map/map.glb`.";
    document.body.appendChild(msg);
  },
);

// Driving state
let car = null;
const clock = new THREE.Clock();
const drive = {
  velocity: 0,
  maxSpeed: 6,
  accel: 12,
  friction: 8,
  turnSpeed: 2.8,
  keys: {forward: false, back: false, left: false, right: false},
};

const camera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.1,
  1000,
);
camera.position.set(4, 2, 6);
const minCameraY = 0.5; // prevent camera going under the ground plane (y=0)

// Camera side-show parameters
let cameraTurnBlend = 0; // 0 = behind, 1 = full side view
let cameraHoldTimer = 0;
const cameraBlendUp = 6.0;
const cameraBlendDown = 3.0;
const cameraHoldDuration = 0.25; // seconds to keep side view after releasing turn
const sideOffsetX = 3.0;
const sideOffsetZ = -4.0;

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
const planeMat = new THREE.MeshStandardMaterial({
  color: 0x808080,
  roughness: 0.8,
  metalness: 0.2,
});
const plane = new THREE.Mesh(planeGeo, planeMat);
plane.rotation.x = -Math.PI / 2;
plane.position.y = 0;
plane.receiveShadow = true;
if (SHOW_DEBUG_GROUND) scene.add(plane);

// Grid helper
const grid = new THREE.GridHelper(50, 50, 0x444444, 0x888888);
if (SHOW_DEBUG_GROUND) scene.add(grid);

// Load GLB model
const loader = new GLTFLoader();
// Ensure loader resolves relative resources correctly
loader.setPath("/assets/source/");
loader.setResourcePath("/assets/textures/");
const modelPath = "992.glb";
loader.load(
  modelPath,
  (gltf) => {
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
    // keep a template for cloning remote players
    window.__carModelTemplate = model.clone(true);
  },
  (xhr) => {
    // progress
    // console.log((xhr.loaded / xhr.total * 100) + '% loaded');
  },
  (error) => {
    console.error("Fehler beim Laden des Modells:", error);
    const msg = document.createElement("div");
    msg.style.position = "absolute";
    msg.style.top = "16px";
    msg.style.left = "16px";
    msg.style.background = "rgba(255,255,255,0.9)";
    msg.style.padding = "8px 12px";
    msg.style.borderRadius = "4px";
    msg.textContent =
      "Modell konnte nicht geladen werden. Prüfe `assets/source/992.glb`.";
    document.body.appendChild(msg);
  },
);

function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener("resize", onWindowResize);

// Keyboard input
function handleKey(code, isDown) {
  switch (code) {
    case "KeyW":
    case "ArrowUp":
      drive.keys.forward = isDown;
      break;
    case "KeyS":
    case "ArrowDown":
      drive.keys.back = isDown;
      break;
    case "KeyA":
    case "ArrowLeft":
      drive.keys.left = isDown;
      break;
    case "KeyD":
    case "ArrowRight":
      drive.keys.right = isDown;
      break;
  }
}
window.addEventListener("keydown", (e) => handleKey(e.code, true));
window.addEventListener("keyup", (e) => handleKey(e.code, false));

// --- Multiplayer WebSocket client ---
const WS_URL = (() => {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/ws`;
})();
let socket = null;
let myId = null;
const peers = {}; // id -> { mesh, targetPos, targetQuat }

function createRemoteCar(id) {
  if (peers[id]) return peers[id].mesh;
  let mesh;
  if (window.__carModelTemplate) {
    try {
      mesh = SkeletonUtils.clone(window.__carModelTemplate);
    } catch (e) {
      mesh = window.__carModelTemplate.clone(true);
    }
  } else {
    const geom = new THREE.BoxGeometry(1.6, 0.6, 3);
    const mat = new THREE.MeshStandardMaterial({color: 0xff4444});
    mesh = new THREE.Mesh(geom, mat);
    mesh.position.y = 0.3;
  }
  mesh.userData.remote = true;
  scene.add(mesh);
  peers[id] = {
    mesh,
    targetPos: mesh.position.clone(),
    targetQuat: mesh.quaternion.clone(),
  };
  return mesh;
}

function removeRemoteCar(id) {
  const p = peers[id];
  if (!p) return;
  scene.remove(p.mesh);
  if (p.mesh.geometry) p.mesh.geometry.dispose && p.mesh.geometry.dispose();
  delete peers[id];
}

function setupSocket() {
  socket = new WebSocket(WS_URL);
  socket.addEventListener("open", () => console.log("ws connected"));
  socket.addEventListener("message", (ev) => {
    let data;
    try {
      data = JSON.parse(ev.data);
    } catch (e) {
      return;
    }
    if (data.type === "welcome") {
      myId = data.id;
      for (const pid in data.players) {
        if (pid === myId) continue;
        createRemoteCar(pid);
        const st = data.players[pid];
        setPeerState(pid, st);
      }
    } else if (data.type === "playerJoined") {
      if (data.id !== myId) createRemoteCar(data.id);
    } else if (data.type === "playerLeft") {
      removeRemoteCar(data.id);
    } else if (data.type === "state") {
      const pid = data.id;
      if (pid === myId) return;
      if (!peers[pid]) createRemoteCar(pid);
      setPeerState(pid, data.state);
    }
  });
  socket.addEventListener("close", () => console.log("ws closed"));
}

function setPeerState(id, state) {
  const p = peers[id];
  if (!p) return;
  if (state.position)
    p.targetPos.set(state.position[0], state.position[1], state.position[2]);
  if (state.quaternion)
    p.targetQuat.set(
      state.quaternion[0],
      state.quaternion[1],
      state.quaternion[2],
      state.quaternion[3],
    );
}

// send local state at 10 Hz
let sendInterval = null;
function startSendingState() {
  if (sendInterval) return;
  sendInterval = setInterval(() => {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    if (!car) return;
    const pos = car.position.toArray();
    const q = car.quaternion;
    const quat = [q.x, q.y, q.z, q.w];
    socket.send(
      JSON.stringify({type: "state", state: {position: pos, quaternion: quat}}),
    );
  }, 100);
}

setupSocket();
startSendingState();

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
    drive.velocity = Math.max(
      -drive.maxSpeed,
      Math.min(drive.maxSpeed, drive.velocity),
    );

    // turning: prefer right-left ordering so left/right map correctly
    const turnDir = (drive.keys.right ? 1 : 0) - (drive.keys.left ? 1 : 0);
    if (turnDir !== 0) {
      // reduce turning effectiveness when stopped
      const turnFactor =
        1 - Math.max(0, Math.abs(drive.velocity) / drive.maxSpeed) * 0.1;
      car.rotation.y -=
        turnDir *
        drive.turnSpeed *
        dt *
        (drive.velocity >= 0 ? 1 : -1) *
        turnFactor;
    }

    // move along local Z
    car.translateZ(drive.velocity * dt);

    // camera follow logic with side-show when turning
    const steerInput = (drive.keys.left ? 1 : 0) - (drive.keys.right ? 1 : 0); // left=1, right=-1
    // decide blend target
    if (steerInput !== 0 && Math.abs(drive.velocity) > 0.05) {
      cameraTurnBlend += cameraBlendUp * dt;
      cameraTurnBlend = Math.min(1, cameraTurnBlend);
      cameraHoldTimer = cameraHoldDuration;
    } else {
      // hold then blend down
      if (cameraHoldTimer > 0) {
        cameraHoldTimer -= dt;
      } else {
        cameraTurnBlend -= cameraBlendDown * dt;
        cameraTurnBlend = Math.max(0, cameraTurnBlend);
      }
    }

    // base offset (behind)
    const baseLocal = new THREE.Vector3(0, 2.2, -6);
    // side offset (slightly closer and to the turning side)
    const sideLocal = new THREE.Vector3(
      -steerInput * sideOffsetX,
      2.2,
      sideOffsetZ,
    );
    // mix local offsets
    const mixedLocal = baseLocal.clone().lerp(sideLocal, cameraTurnBlend);
    const camOffset = mixedLocal.applyQuaternion(car.quaternion);
    camera.position.copy(car.position).add(camOffset);
    // ensure camera doesn't go below the ground
    if (camera.position.y < minCameraY) camera.position.y = minCameraY;
    // camera target follows car but not below ground
    controls.target.copy(car.position);
    controls.target.y = Math.max(controls.target.y, 0);
    controls.update();
  }

  // update remote peers smoothly
  for (const id in peers) {
    const p = peers[id];
    if (!p || !p.mesh) continue;
    // position lerp
    p.mesh.position.lerp(p.targetPos, 0.2);
    // quaternion slerp
    p.mesh.quaternion.slerp(p.targetQuat, 0.2);
  }

  renderer.render(scene, camera);
}
animate();
