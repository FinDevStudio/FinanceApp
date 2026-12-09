"use client";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

export type StageOptions = {
  background: THREE.ColorRepresentation;
  fov?: number;
  exposure?: number;
  /** strength, radius, threshold */
  bloom?: [number, number, number];
};

export type Pointer = { x: number; y: number; nx: number; ny: number; over: boolean; down: boolean };

export type Stage = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  bloom: UnrealBloomPass;
  pointer: Pointer;
  size: { w: number; h: number; aspect: number; tall: boolean };
  calm: boolean;
  /** Slides the picture so the subject can sit beside the words: -1 to 1 of half the screen. */
  shift: { x: number; y: number };
  /** The first object under the pointer from a list, or null. */
  pick: (objects: THREE.Object3D[]) => THREE.Intersection | null;
  onClick: (fn: () => void) => void;
};

export type World = { update: (time: number, dt: number) => void; dispose?: () => void };

/** Moves `from` towards `to`, closing all but `left` of the gap each second. */
export const damp = (from: number, to: number, dt: number, left = 0.02) => from + (to - from) * (1 - Math.pow(left, dt));

type Panel = { color: THREE.ColorRepresentation; power: number; at: [number, number, number]; size: [number, number] };

/** A made-up photo studio for metal and glass to reflect. Nothing is downloaded. */
export function studio(renderer: THREE.WebGLRenderer, base: THREE.ColorRepresentation, panels: Panel[]) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(base);
  for (const panel of panels) {
    const light = new THREE.Mesh(
      new THREE.PlaneGeometry(...panel.size),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(panel.color).multiplyScalar(panel.power), side: THREE.DoubleSide }),
    );
    light.position.set(...panel.at);
    light.lookAt(0, 0, 0);
    room.add(light);
  }
  const maker = new THREE.PMREMGenerator(renderer);
  const texture = maker.fromScene(room, 0.035).texture;
  maker.dispose();
  release(room);
  return texture;
}

/** A texture drawn with the 2D canvas, for engraved words, windows and screens. */
export function paint(width: number, height: number, draw: (pen: CanvasRenderingContext2D, w: number, h: number) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d")!, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Repaints a texture made by `paint`. */
export function repaint(texture: THREE.CanvasTexture, draw: (pen: CanvasRenderingContext2D, w: number, h: number) => void) {
  const canvas = texture.image as HTMLCanvasElement;
  const pen = canvas.getContext("2d")!;
  pen.clearRect(0, 0, canvas.width, canvas.height);
  draw(pen, canvas.width, canvas.height);
  texture.needsUpdate = true;
}

function release(root: THREE.Object3D) {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    mesh.geometry?.dispose();
    for (const material of [mesh.material].flat().filter(Boolean)) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
      material.dispose();
    }
    (object as THREE.InstancedMesh).isInstancedMesh && (object as THREE.InstancedMesh).dispose();
  });
}

/** Sets up a three.js picture that fills `host` and runs `build` once to fill it. */
export function useStage(options: StageOptions, build: (stage: Stage) => World) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const builder = useRef(build);

  useEffect(() => {
    const box = host.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    } catch {
      setFailed(true);
      return;
    }
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = options.exposure ?? 1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.cssText = "display:block;width:100%;height:100%";
    box.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(options.background);
    const camera = new THREE.PerspectiveCamera(options.fov ?? 35, 1, 0.1, 400);
    const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, camera));
    const [strength, radius, threshold] = options.bloom ?? [0.35, 0.5, 0.85];
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), strength, radius, threshold);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    const pointer: Pointer = { x: 0, y: 0, nx: 0, ny: 0, over: false, down: false };
    const clicks: (() => void)[] = [];
    const ray = new THREE.Raycaster();
    const stage: Stage = {
      renderer, scene, camera, bloom, pointer,
      size: { w: 1, h: 1, aspect: 1, tall: false },
      calm: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      shift: { x: 0, y: 0 },
      pick(objects) {
        if (!pointer.over) return null;
        ray.setFromCamera(new THREE.Vector2(pointer.nx, pointer.ny), camera);
        return ray.intersectObjects(objects, false)[0] ?? null;
      },
      onClick: (fn) => clicks.push(fn),
    };

    const resize = () => {
      const w = Math.max(1, box.clientWidth), h = Math.max(1, box.clientHeight);
      const ratio = Math.min(window.devicePixelRatio || 1, w < 760 ? 1.5 : 1.75);
      Object.assign(stage.size, { w, h, aspect: w / h, tall: w / h < 0.9 });
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      composer.setPixelRatio(ratio);
      composer.setSize(w, h);
      camera.aspect = w / h;
    };
    resize();
    const watcher = new ResizeObserver(resize);
    watcher.observe(box);

    const onControl = (el: EventTarget | null) => el instanceof Element && Boolean(el.closest("[data-ui], a, button, input, nav"));
    const move = (event: PointerEvent) => {
      const bounds = box.getBoundingClientRect();
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.nx = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
      pointer.ny = 1 - ((event.clientY - bounds.top) / bounds.height) * 2;
      pointer.over = !onControl(event.target);
    };
    const press = (event: PointerEvent) => { move(event); pointer.down = !onControl(event.target); };
    const lift = () => { pointer.down = false; };
    const away = () => { pointer.over = false; pointer.down = false; };
    const click = (event: MouseEvent) => {
      if (onControl(event.target)) return;
      move(event as PointerEvent);
      clicks.forEach((fn) => fn());
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerdown", press);
    window.addEventListener("pointerup", lift);
    window.addEventListener("pointercancel", away);
    window.addEventListener("scroll", away, { passive: true });
    window.addEventListener("click", click);

    const world = builder.current(stage);
    let frame = 0;
    let last = performance.now();
    const start = last;
    const shift = { x: 0, y: 0 };
    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      world.update((now - start) / 1000, dt);
      shift.x = damp(shift.x, stage.shift.x, dt, 0.03);
      shift.y = damp(shift.y, stage.shift.y, dt, 0.03);
      const { w, h } = stage.size;
      camera.setViewOffset(w, h, (-shift.x * w) / 2, (shift.y * h) / 2, w, h);
      composer.render();
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      watcher.disconnect();
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", press);
      window.removeEventListener("pointerup", lift);
      window.removeEventListener("pointercancel", away);
      window.removeEventListener("scroll", away);
      window.removeEventListener("click", click);
      world.dispose?.();
      release(scene);
      scene.environment?.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
    // The picture is built once; later changes reach it through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { host, failed };
}
