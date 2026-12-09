import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { along, ease, range, scrolled, type Key } from "../_three/path";
import { damp, paint, studio, type Stage, type World } from "../_three/stage";
import { signed, type StageFund } from "../_three/types";

export type VaultLive = {
  grams: number;
  /** The deposit box that is pulled out, or -1. */
  selected: number;
  onProgress: (p: number) => void;
  onPick: (index: number) => void;
};

const PATH: Key[] = [
  { p: 0, eye: [0, 0.2, 13.4], look: [0, 0, 0], shift: 0.4 },
  { p: 0.13, eye: [0.4, 0.2, 12.4], look: [0, 0, 0], shift: 0.4 },
  { p: 0.27, eye: [2.6, 0.6, 9.6], look: [0, 0, 0], shift: 0.36 },
  { p: 0.45, eye: [2.4, 0.5, 11.4], look: [-0.6, -0.2, -2], shift: 0.22 },
  { p: 0.55, eye: [0, -0.2, 4.2], look: [0, -1, -9], shift: 0 },
  { p: 0.66, eye: [0, -0.3, -1.4], look: [0, -1.9, -9], shift: 0.36 },
  { p: 0.75, eye: [1.2, -0.5, -2], look: [0, -1.9, -9], shift: 0.36 },
  { p: 0.83, eye: [0, -0.35, -6.2], look: [0, -0.35, -16], shift: 0 },
  { p: 0.93, eye: [0, -0.35, -6], look: [0, -0.35, -16], shift: 0 },
  { p: 1, eye: [0, 0.3, -2.4], look: [0, -0.9, -12], shift: 0 },
];

export function buildVault(stage: Stage, funds: StageFund[], live: { current: VaultLive }): World {
  const { scene, camera, renderer } = stage;
  scene.fog = new THREE.Fog(0x070608, 22, 46);
  scene.environment = studio(renderer, 0x0a0908, [
    { color: 0xffdfae, power: 3.2, at: [0, 9, 5], size: [12, 4] },
    { color: 0xffffff, power: 4.5, at: [9, 2, 4], size: [1, 9] },
    { color: 0x8fb2ff, power: 2.2, at: [-10, 1, 3], size: [2, 8] },
    { color: 0xffb760, power: 1.4, at: [0, -6, -6], size: [12, 6] },
    { color: 0xffffff, power: 1.2, at: [-3, 3, 10], size: [3, 3] },
  ]);

  // Brushing: faint rings that break up the reflections the way machined steel does.
  const brushed = paint(1024, 1024, (pen, w) => {
    pen.fillStyle = "#7d7d7d";
    pen.fillRect(0, 0, w, w);
    for (let i = 0; i < 2600; i++) {
      const r = Math.random() * w * 0.72;
      pen.strokeStyle = `rgba(${Math.random() > 0.5 ? "255,255,255" : "0,0,0"},${Math.random() * 0.16})`;
      pen.lineWidth = 0.6 + Math.random() * 1.4;
      const a = Math.random() * Math.PI * 2;
      pen.beginPath();
      pen.arc(w / 2, w / 2, r, a, a + 0.4 + Math.random() * 2.4);
      pen.stroke();
    }
  });
  brushed.colorSpace = THREE.NoColorSpace;

  const metal = (color: number, roughness: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness: 1, ...extra });
  const steel = metal(0xaeb2bc, 0.5, { roughnessMap: brushed });
  const darkSteel = metal(0x4a4c55, 0.55, { roughnessMap: brushed });
  const chrome = metal(0xd9dbe0, 0.16);
  const brass = metal(0xd2a548, 0.26);
  const gold = metal(0xffbe3d, 0.27, { emissive: 0x2b1900 });
  const wallSteel = metal(0x23232a, 0.55);

  const add = <T extends THREE.Object3D>(object: T, parent: THREE.Object3D = scene) => { parent.add(object); return object; };
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0, parent: THREE.Object3D = scene) => {
    const made = new THREE.Mesh(geometry, material);
    made.position.set(x, y, z);
    return add(made, parent);
  };
  const disc = (radius: number, depth: number, material: THREE.Material, z: number, parent: THREE.Object3D, x = 0, y = 0) => {
    const made = mesh(new THREE.CylinderGeometry(radius, radius, depth, 96), material, x, y, z, parent);
    made.rotation.x = Math.PI / 2;
    return made;
  };
  const ring = (radius: number, tube: number, material: THREE.Material, z: number, parent: THREE.Object3D = scene) =>
    mesh(new THREE.TorusGeometry(radius, tube, 24, 160), material, 0, 0, z, parent);

  // The wall with its round doorway.
  const wallShape = new THREE.Shape().moveTo(-22, -12).lineTo(22, -12).lineTo(22, 14).lineTo(-22, 14).closePath();
  wallShape.holes.push(new THREE.Path().absarc(0, 0, 3.2, 0, Math.PI * 2, true));
  mesh(new THREE.ExtrudeGeometry(wallShape, { depth: 1.4, bevelEnabled: false, curveSegments: 96 }), wallSteel, 0, 0, -1.45);
  ring(3.42, 0.24, brass, 0);
  ring(3.86, 0.1, darkSteel, 0);
  ring(4.35, 0.05, brass, 0);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    mesh(new THREE.SphereGeometry(0.11, 20, 12), chrome, Math.cos(a) * 4.1, Math.sin(a) * 4.1, 0);
  }

  // The door, hinged on its left edge.
  const hinge = add(new THREE.Group());
  hinge.position.set(-3.15, 0, 0.12);
  const door = add(new THREE.Group(), hinge);
  door.position.x = 3.15;
  disc(3.12, 0.8, steel, -0.3, door);
  disc(3.0, 0.1, darkSteel, 0.12, door);
  ring(2.92, 0.11, chrome, 0.16, door);
  ring(2.34, 0.05, brass, 0.2, door);
  disc(2.12, 0.12, steel, 0.2, door);
  ring(1.62, 0.09, chrome, 0.28, door);
  disc(1.5, 0.1, darkSteel, 0.28, door);
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    mesh(new THREE.SphereGeometry(0.075, 16, 10), chrome, Math.cos(a) * 2.64, Math.sin(a) * 2.64, 0.17, door);
  }
  const bolts: { bolt: THREE.Mesh; angle: number }[] = [];
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const bolt = mesh(new THREE.CylinderGeometry(0.17, 0.17, 1.3, 32), chrome, 0, 0, 0.36, door);
    bolt.rotation.z = angle - Math.PI / 2;
    bolts.push({ bolt, angle });
    const housing = mesh(new RoundedBoxGeometry(0.56, 0.62, 0.36, 3, 0.08), brass, Math.cos(angle) * 2.14, Math.sin(angle) * 2.14, 0.36, door);
    housing.rotation.z = angle;
  }
  // The spoked wheel.
  const wheel = add(new THREE.Group(), door);
  wheel.position.z = 0.78;
  ring(1.16, 0.095, chrome, 0, wheel);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
    const spoke = mesh(new THREE.CylinderGeometry(0.065, 0.09, 1.46, 24), chrome, Math.cos(a) * 0.73, Math.sin(a) * 0.73, 0, wheel);
    spoke.rotation.z = a - Math.PI / 2;
    mesh(new THREE.SphereGeometry(0.15, 32, 20), brass, Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0, wheel);
  }
  disc(0.36, 0.42, brass, 0.02, wheel);
  disc(0.2, 0.56, chrome, 0.06, wheel);
  disc(0.12, 0.7, darkSteel, -0.2, wheel);
  // A combination dial under the wheel.
  const dialFace = paint(512, 512, (pen, w) => {
    pen.fillStyle = "#16151a";
    pen.fillRect(0, 0, w, w);
    pen.translate(w / 2, w / 2);
    pen.fillStyle = "#f1d58a";
    pen.font = "700 44px system-ui";
    pen.textAlign = "center";
    for (let i = 0; i < 100; i++) {
      pen.save();
      pen.rotate((i / 100) * Math.PI * 2);
      pen.fillRect(-2, -w / 2 + 14, i % 10 ? 3 : 7, i % 5 ? 22 : 42);
      if (i % 10 === 0) pen.fillText(String(i), 0, -w / 2 + 104);
      pen.restore();
    }
  });
  const dial = add(new THREE.Group(), door);
  dial.position.set(0, -1.88, 0.42);
  disc(0.34, 0.18, brass, -0.06, dial);
  mesh(new THREE.CircleGeometry(0.3, 64), new THREE.MeshStandardMaterial({ map: dialFace, metalness: 0.4, roughness: 0.35 }), 0, 0, 0.04, dial);
  disc(0.09, 0.16, chrome, 0.1, dial);
  for (const y of [-1.5, 1.5]) {
    mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.1, 32), brass, -3.45, y, 0.34);
    mesh(new RoundedBoxGeometry(0.75, 0.6, 0.24, 3, 0.05), darkSteel, -3.75, y, 0.08);
  }

  // Inside the vault.
  mesh(new THREE.PlaneGeometry(30, 18), metal(0x15141a, 0.22), 0, -4, -10).rotation.x = -Math.PI / 2;
  mesh(new THREE.PlaneGeometry(30, 18), wallSteel, 0, 0, -16.4);
  for (const side of [-1, 1]) mesh(new THREE.PlaneGeometry(18, 18), wallSteel, side * 10.2, 0, -10).rotation.y = (-side * Math.PI) / 2;

  // Deposit boxes. The ones with a fund inside carry an engraved brass plate.
  const tallLayout = stage.size.tall;
  const columns = tallLayout ? 3 : 5;
  const rows = Math.ceil(funds.length / columns);
  const stepX = 1.88, stepY = tallLayout ? 0.86 : 1.12;
  const width = 1.76, height = tallLayout ? 0.78 : 1.02;
  const front = new RoundedBoxGeometry(width, height, 0.34, 3, 0.05);
  const boxes = funds.map((fund, i) => {
    const plate = paint(512, Math.round((512 * height) / width), (pen, w, h) => {
      const shine = pen.createLinearGradient(0, 0, w, h);
      shine.addColorStop(0, "#8a6a28");
      shine.addColorStop(0.45, "#f3d68d");
      shine.addColorStop(0.7, "#b8913c");
      shine.addColorStop(1, "#e2c170");
      pen.fillStyle = shine;
      pen.fillRect(0, 0, w, h);
      pen.strokeStyle = "rgba(40,26,4,.55)";
      pen.lineWidth = 6;
      pen.strokeRect(14, 14, w - 28, h - 28);
      pen.fillStyle = "#241803";
      pen.textAlign = "center";
      pen.font = "700 38px system-ui";
      const lines = [""];
      for (const word of fund.name.split(" ")) {
        const longer = `${lines[lines.length - 1]} ${word}`.trim();
        if (pen.measureText(longer).width > w - 70 && lines[lines.length - 1]) lines.push(word);
        else lines[lines.length - 1] = longer;
      }
      lines.forEach((line, n) => pen.fillText(line, w / 2, h * 0.3 + n * 42));
      pen.font = "800 62px system-ui";
      pen.fillText(signed(fund.y1), w / 2, h - 40);
    });
    const face = new THREE.MeshStandardMaterial({ map: plate, metalness: 0.55, roughness: 0.38, emissive: 0xffc45c, emissiveIntensity: 0, emissiveMap: plate });
    const box = mesh(front, darkSteel, ((i % columns) - (columns - 1) / 2) * stepX, ((rows - 1) / 2 - Math.floor(i / columns)) * stepY - 0.35, -16.05);
    const label = mesh(new THREE.PlaneGeometry(width - 0.12, height - 0.12), face, 0, 0, 0.175, box);
    return { box, label, face };
  });
  const filled = { x: (columns * stepX) / 2, y: (rows * stepY) / 2 };
  const spare: THREE.Matrix4[] = [];
  const at = new THREE.Matrix4();
  for (let ix = -6; ix <= 6; ix++) {
    for (let iy = -4; iy <= 8; iy++) {
      const x = ix * stepX + (columns % 2 ? 0 : stepX / 2), y = iy * stepY - 0.35 + (rows % 2 ? 0 : stepY / 2);
      if ((Math.abs(x) < filled.x && Math.abs(y + 0.35) < filled.y) || y < -3.6 || Math.abs(x) > 9.4) continue;
      spare.push(at.clone().makeTranslation(x, y, -16.2));
    }
  }
  for (const side of [-1, 1]) {
    for (let iz = 0; iz < 7; iz++) {
      for (let iy = 0; iy < 9; iy++) {
        spare.push(new THREE.Matrix4().makeRotationY((-side * Math.PI) / 2).setPosition(side * 10.05, -3.4 + iy * stepY, -3.6 - iz * stepX));
      }
    }
  }
  const idle = add(new THREE.InstancedMesh(front, metal(0x5a5c66, 0.85, { roughnessMap: brushed }), spare.length));
  const locks = add(new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 20).rotateX(Math.PI / 2), brass, spare.length));
  spare.forEach((matrix, i) => {
    idle.setMatrixAt(i, matrix);
    locks.setMatrixAt(i, matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0.5, 0, 0.19)));
  });

  // Gold bars: two stacks, and one on a plinth that grows with the grams you choose.
  const outline = new THREE.Shape().moveTo(-0.5, 0).lineTo(0.5, 0).lineTo(0.4, 0.3).lineTo(-0.4, 0.3).closePath();
  const bar = new THREE.ExtrudeGeometry(outline, { depth: 1.5, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 3 });
  bar.translate(0, 0, -0.75);
  const stack: THREE.Matrix4[] = [];
  for (const side of [-1, 1]) {
    for (let layer = 0; layer < 6; layer++) {
      for (let i = 0; i < 6 - layer; i++) {
        for (let row = 0; row < 2; row++) {
          stack.push(new THREE.Matrix4().makeRotationY(side * 0.3).setPosition(side * 5.3 + (i - (5 - layer) / 2) * 1.08, -3.97 + layer * 0.37, -10 - row * 1.62));
        }
      }
    }
  }
  const bars = add(new THREE.InstancedMesh(bar, gold, stack.length));
  stack.forEach((matrix, i) => bars.setMatrixAt(i, matrix));
  mesh(new THREE.CylinderGeometry(1.35, 1.5, 1.2, 64), darkSteel, 0, -3.4, -9);
  mesh(new THREE.TorusGeometry(1.36, 0.045, 16, 96), brass, 0, -2.8, -9).rotation.x = Math.PI / 2;
  const stamp = paint(512, 768, (pen, w, h) => {
    pen.clearRect(0, 0, w, h);
    pen.strokeStyle = pen.fillStyle = "rgba(92,58,0,.85)";
    pen.lineWidth = 10;
    pen.strokeRect(60, 90, w - 120, h - 180);
    pen.textAlign = "center";
    pen.font = "800 120px system-ui";
    pen.fillText("999.9", w / 2, h / 2 - 40);
    pen.font = "700 54px system-ui";
    pen.fillText("FINE GOLD", w / 2, h / 2 + 60);
    pen.font = "700 130px system-ui";
    pen.fillText("₹", w / 2, h / 2 + 230);
  });
  const hero = add(new THREE.Group());
  hero.position.set(0, -2.25, -9);
  const heroBar = mesh(bar, gold, 0, 0, 0, hero);
  const heroStamp = mesh(new THREE.PlaneGeometry(0.74, 1.4), new THREE.MeshStandardMaterial({ map: stamp, transparent: true, metalness: 0.8, roughness: 0.4 }), 0, 0.337, 0, heroBar);
  heroStamp.rotation.x = -Math.PI / 2;

  // Light: cool and dim outside, warm and rich inside.
  add(new THREE.HemisphereLight(0x8d9ac0, 0x1a1208, 0.35));
  const key = add(new THREE.SpotLight(0xffe0b0, 260, 40, 0.55, 0.7));
  key.position.set(7, 8, 11);
  // These two sit high up, so their mirror image falls above the box wall instead of glaring off the plates.
  const within = add(new THREE.PointLight(0xffb14a, 0, 34, 1.6));
  within.position.set(0, 8.5, -5);
  const shelf = add(new THREE.PointLight(0xffd9a0, 190, 24, 1.7));
  shelf.position.set(0, 7.5, -12);
  for (const side of [-1, 1]) {
    const warm = add(new THREE.PointLight(0xffc46a, 34, 11, 1.7));
    warm.position.set(side * 4.2, 0.2, -8);
  }
  const plinth = add(new THREE.SpotLight(0xffe7bd, 120, 14, 0.5, 0.8));
  plinth.position.set(0, 3, -7);
  plinth.target.position.set(0, -2.6, -9);
  add(plinth.target);

  const dust = new Float32Array(500 * 3);
  for (let i = 0; i < 500; i++) dust.set([(Math.random() - 0.5) * 16, -3.8 + Math.random() * 8, -2 - Math.random() * 13], i * 3);
  const motes = add(new THREE.Points(
    new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(dust, 3)),
    new THREE.PointsMaterial({ color: 0xffd48a, size: 0.05, map: paint(64, 64, (pen, w) => {
      const glow = pen.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      glow.addColorStop(0, "#fff");
      glow.addColorStop(1, "transparent");
      pen.fillStyle = glow;
      pen.fillRect(0, 0, w, w);
    }), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }),
  ));

  const eye = new THREE.Vector3(), look = new THREE.Vector3();
  let p = 0, started = false, hovered = -1, grams = live.current.grams;
  const pickable = boxes.map((b) => b.label);

  stage.onClick(() => {
    if (p < 0.78 || p > 0.95) return;
    const hit = stage.pick(pickable);
    if (hit) live.current.onPick(pickable.indexOf(hit.object as THREE.Mesh));
  });

  return {
    update(time, dt) {
      const goal = scrolled();
      p = !started || stage.calm ? goal : damp(p, goal, dt, 0.004);
      started = true;
      live.current.onProgress(p);

      // Wheel, then bolts, then the door.
      const spin = ease(range(p, 0.12, 0.28));
      wheel.rotation.z = -spin * Math.PI * 4 + (p < 0.12 && !stage.calm ? Math.sin(time * 0.7) * 0.04 : 0);
      dial.rotation.z = Math.sin(range(p, 0.08, 0.2) * Math.PI * 3) * 2.4;
      const unlocked = ease(range(p, 0.22, 0.32));
      for (const { bolt, angle } of bolts) {
        const radius = 2.82 - unlocked * 0.62;
        bolt.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0.36);
      }
      const swing = ease(range(p, 0.32, 0.5));
      hinge.position.z = 0.12 + ease(range(p, 0.3, 0.36)) * 0.35;
      hinge.rotation.y = -swing * 1.9;
      // A phone sees much higher up the wall, where the lamps would glare, so they dim there.
      const lamps = stage.size.tall ? 1 - range(p, 0.74, 0.83) * 0.55 : 1;
      within.intensity = (30 + swing * 190) * lamps;
      shelf.intensity = 190 * lamps;
      stage.bloom.strength = 0.32 + Math.sin(range(p, 0.32, 0.62) * Math.PI) * 0.2;

      // Camera along its path.
      const aside = along(PATH, p, eye, look);
      const tall = stage.size.tall;
      const fov = tall ? 56 : 35;
      if (camera.fov !== fov) camera.fov = fov;
      const outside = 1 - range(p, 0.4, 0.55);
      if (tall) {
        eye.z += outside * 3.5;
        // Step back far enough for all three columns of boxes to fit.
        const need = 3.05 / (Math.tan(THREE.MathUtils.degToRad(fov / 2)) * stage.size.aspect);
        eye.z += Math.max(0, need - 9.9) * range(p, 0.76, 0.83);
      }
      const drift = stage.calm ? 0 : 1;
      eye.x += stage.pointer.nx * 0.35 * drift;
      eye.y += stage.pointer.ny * 0.2 * drift;
      camera.position.copy(eye);
      camera.lookAt(look);
      stage.shift.x = tall ? 0 : aside;
      // On a phone the words sit below, so the subject moves up.
      stage.shift.y = tall ? (p < 0.5 ? 0.24 : p < 0.78 ? 0.36 : 0.05) : 0;

      // Deposit boxes slide out under the pointer.
      const onShelf = p > 0.78 && p < 0.95;
      const hit = onShelf ? stage.pick(pickable) : null;
      hovered = hit ? pickable.indexOf(hit.object as THREE.Mesh) : -1;
      renderer.domElement.style.cursor = hovered >= 0 ? "pointer" : "";
      boxes.forEach(({ box, face }, i) => {
        const open = onShelf && i === live.current.selected;
        box.position.z = damp(box.position.z, -16.05 + (open ? 1.5 : i === hovered ? 0.45 : 0), dt, 0.001);
        face.emissiveIntensity = damp(face.emissiveIntensity, open ? 0.5 : i === hovered ? 0.3 : 0.06, dt, 0.001);
      });

      grams = damp(grams, live.current.grams, dt, 0.002);
      const scale = 0.62 + Math.cbrt(grams / 1000) * 0.95;
      hero.scale.setScalar(scale);
      hero.position.y = -2.72 + (stage.calm ? 0.25 : 0.25 + Math.sin(time * 1.1) * 0.08);
      hero.rotation.y = stage.calm ? 0.6 : time * 0.45;
      hero.rotation.x = 0.12;
      motes.position.y = stage.calm ? 0 : Math.sin(time * 0.2) * 0.25;
    },
  };
}
