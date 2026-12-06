/**
 * Small Three.js stage shared by the 3D tools: renderer, camera, lights, drag-to-rotate, pinch/wheel zoom,
 * resize handling and a snapshot for "Place on board". Lazy-loaded with the tools that use it.
 */
import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export interface Stage { scene: THREE.Scene; root: THREE.Group; camera: THREE.PerspectiveCamera; renderer: THREE.WebGLRenderer; snapshot: () => string }

export function useThreeStage(build: (s: Stage) => (() => void) | void, deps: unknown[], opts: { spin?: number; distance?: number } = {}) {
  const host = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const spin = useRef(opts.spin ?? 0.004);
  useEffect(() => {
    const el = host.current; if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    } catch {
      el.innerHTML = '<p style="padding:16px;font-size:14px">3D view needs WebGL, which this device or browser has turned off.</p>';
      return;
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    el.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    camera.position.set(0, 0, opts.distance ?? 6);
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(4, 5, 6); scene.add(key);
    const root = new THREE.Group(); scene.add(root);
    const stage: Stage = { scene, root, camera, renderer, snapshot: () => renderer.domElement.toDataURL('image/png') };
    stageRef.current = stage;
    const cleanupBuild = build(stage);

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight || 280;
      renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = `${h}px`;
      camera.aspect = w / h; camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();

    // Drag to rotate, wheel or two fingers to zoom; dragging pauses the slow auto-spin.
    let dragging = false, lx = 0, ly = 0;
    const pts = new Map<number, [number, number]>(); let pinch0 = 0;
    const down = (e: PointerEvent) => { pts.set(e.pointerId, [e.clientX, e.clientY]); dragging = true; lx = e.clientX; ly = e.clientY; spin.current = 0; renderer.domElement.setPointerCapture?.(e.pointerId); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a![0] - b![0], a![1] - b![1]); } };
    const move = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a![0] - b![0], a![1] - b![1]); camera.position.z = Math.min(20, Math.max(2, camera.position.z * (pinch0 / d))); pinch0 = d; return; }
      if (!dragging) return;
      root.rotation.y += (e.clientX - lx) * 0.01; root.rotation.x += (e.clientY - ly) * 0.01;
      root.rotation.x = Math.max(-1.5, Math.min(1.5, root.rotation.x)); lx = e.clientX; ly = e.clientY;
    };
    const up = (e: PointerEvent) => { pts.delete(e.pointerId); if (!pts.size) dragging = false; };
    const wheel = (e: WheelEvent) => { e.preventDefault(); camera.position.z = Math.min(20, Math.max(2, camera.position.z * Math.exp(e.deltaY * 0.001))); };
    const c = renderer.domElement;
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', wheel, { passive: false });

    let raf = 0;
    const loop = () => { root.rotation.y += spin.current; renderer.render(scene, camera); raf = requestAnimationFrame(loop); };
    loop();
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); cleanupBuild?.();
      c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up); c.removeEventListener('wheel', wheel);
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mat = m.material as THREE.Material | THREE.Material[] | undefined; (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => { (x as THREE.MeshStandardMaterial).map?.dispose(); x.dispose(); }); });
      renderer.dispose(); el.removeChild(c); stageRef.current = null;
    };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return { host, stage: stageRef, resumeSpin: (v = 0.004) => { spin.current = v; } };
}
