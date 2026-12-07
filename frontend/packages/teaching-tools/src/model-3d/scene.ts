/**
 * Three.js half of `teaching-tools/model-3d` (A4-T4). Loaded only through `loadThree()` (a
 * dynamic import), so Three.js is a separate chunk that is fetched the first time a 3D model is
 * drawn. Nothing here reads document data except the camera numbers and a built-in model id.
 */
import type * as ThreeNs from 'three';
import { cameraPosition } from './camera';
import type { Model3dCamera } from './data';
import { boundingRadius, type ModelSpec, type Part, type Vec3 } from './models';

export type Three = typeof ThreeNs;

let three: Promise<Three> | null = null;

/** The Three.js module, loaded once, on first use. */
export function loadThree(): Promise<Three> {
  three ??= import('three');
  return three;
}

const place = (obj: ThreeNs.Object3D, at: Vec3 | undefined) => {
  if (at) obj.position.set(at[0], at[1], at[2]);
};

function material(T: Three, color: string): ThreeNs.MeshStandardMaterial {
  return new T.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.05 });
}

function withEdges(T: Three, mesh: ThreeNs.Mesh, on: boolean | undefined): ThreeNs.Object3D {
  if (!on) return mesh;
  const group = new T.Group();
  group.add(mesh);
  const lines = new T.LineSegments(
    new T.EdgesGeometry(mesh.geometry, 1),
    new T.LineBasicMaterial({ color: '#1E3A8A' }),
  );
  group.add(lines);
  return group;
}

function part(T: Three, p: Part): ThreeNs.Object3D {
  switch (p.kind) {
    case 'box': {
      const mesh = new T.Mesh(new T.BoxGeometry(...p.size), material(T, p.color));
      const obj = withEdges(T, mesh, p.edges);
      place(obj, p.at);
      return obj;
    }
    case 'cylinder': {
      const mesh = new T.Mesh(
        new T.CylinderGeometry(p.top, p.bottom, p.height, p.segments),
        material(T, p.color),
      );
      const obj = withEdges(T, mesh, p.edges);
      place(obj, p.at);
      return obj;
    }
    case 'sphere': {
      const portion = p.portion ?? 1;
      const geometry = new T.SphereGeometry(p.radius, 48, 32, 0, Math.PI * 2, 0, Math.PI * portion);
      const mesh = new T.Mesh(geometry, material(T, p.color));
      if (portion < 1) {
        // Close the flat face of a hemisphere.
        const theta = Math.PI * portion;
        const cap = new T.Mesh(
          new T.CircleGeometry(p.radius * Math.sin(theta), 48),
          material(T, p.color),
        );
        cap.rotation.x = Math.PI / 2;
        cap.position.y = p.radius * Math.cos(theta);
        const group = new T.Group();
        group.add(mesh, cap);
        place(group, p.at);
        return group;
      }
      place(mesh, p.at);
      return mesh;
    }
    case 'polyhedron': {
      const geometry =
        p.shape === 'tetrahedron'
          ? new T.TetrahedronGeometry(p.radius)
          : p.shape === 'octahedron'
            ? new T.OctahedronGeometry(p.radius)
            : p.shape === 'dodecahedron'
              ? new T.DodecahedronGeometry(p.radius)
              : new T.IcosahedronGeometry(p.radius);
      return withEdges(T, new T.Mesh(geometry, material(T, p.color)), p.edges);
    }
    case 'rod': {
      const from = new T.Vector3(...p.from);
      const to = new T.Vector3(...p.to);
      const length = from.distanceTo(to);
      const mesh = new T.Mesh(
        new T.CylinderGeometry(p.radius, p.radius, length, 12),
        material(T, p.color),
      );
      mesh.position.copy(from.clone().add(to).multiplyScalar(0.5));
      mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), to.clone().sub(from).normalize());
      return mesh;
    }
    case 'ring': {
      const mesh = new T.Mesh(
        new T.RingGeometry(p.inner, p.outer, 96),
        new T.MeshStandardMaterial({ color: p.color, side: T.DoubleSide, roughness: 0.8 }),
      );
      mesh.rotation.x = Math.PI / 2 + (p.tilt * Math.PI) / 180;
      return mesh;
    }
    case 'graticule': {
      const group = new T.Group();
      const circle = (latitude: number, color: string) => {
        const lat = (latitude * Math.PI) / 180;
        const pts: ThreeNs.Vector3[] = [];
        for (let i = 0; i <= 128; i++) {
          const lon = (i / 128) * Math.PI * 2;
          pts.push(
            new T.Vector3(
              p.radius * Math.cos(lat) * Math.cos(lon),
              p.radius * Math.sin(lat),
              p.radius * Math.cos(lat) * Math.sin(lon),
            ),
          );
        }
        group.add(
          new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color })),
        );
      };
      for (let lat = -90 + p.step; lat < 90; lat += p.step) circle(lat, p.color);
      for (const m of p.marked) circle(m.latitude, m.color);
      for (let lon = 0; lon < 180; lon += p.step) {
        const a = (lon * Math.PI) / 180;
        const pts: ThreeNs.Vector3[] = [];
        for (let i = 0; i <= 128; i++) {
          const t = (i / 128) * Math.PI * 2;
          pts.push(
            new T.Vector3(
              p.radius * Math.cos(t) * Math.cos(a),
              p.radius * Math.sin(t),
              p.radius * Math.cos(t) * Math.sin(a),
            ),
          );
        }
        group.add(
          new T.Line(
            new T.BufferGeometry().setFromPoints(pts),
            new T.LineBasicMaterial({ color: p.color }),
          ),
        );
      }
      return group;
    }
  }
}

/** The model as a Three.js group, lit, centred on the origin. */
export function buildModel(T: Three, spec: ModelSpec): ThreeNs.Group {
  const group = new T.Group();
  group.name = spec.id;
  for (const p of spec.parts) group.add(part(T, p));
  return group;
}

/** A scene with the model, soft ambient light and a key light that follows the camera. */
export function buildScene(
  T: Three,
  spec: ModelSpec,
): { scene: ThreeNs.Scene; camera: ThreeNs.PerspectiveCamera; radius: number } {
  const scene = new T.Scene();
  scene.add(buildModel(T, spec));
  scene.add(new T.AmbientLight('#FFFFFF', 0.9));
  const camera = new T.PerspectiveCamera(35, 1, 0.01, 1000);
  const key = new T.DirectionalLight('#FFFFFF', 1.6);
  key.position.set(1, 1, 1);
  camera.add(key);
  scene.add(camera);
  return { scene, camera, radius: boundingRadius(spec) };
}

/** Points the camera at the origin from the orbit position, for a view of `aspect`. */
export function aimCamera(
  camera: ThreeNs.PerspectiveCamera,
  c: Model3dCamera,
  radius: number,
  aspect: number,
): void {
  const [x, y, z] = cameraPosition(c, radius);
  camera.position.set(x, y, z);
  camera.aspect = aspect > 0 ? aspect : 1;
  camera.near = Math.max(0.01, c.distance * radius - radius * 2);
  camera.far = c.distance * radius + radius * 4;
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
}

/** Frees the GPU memory of everything in `root`. */
export function disposeTree(root: ThreeNs.Object3D): void {
  root.traverse((o) => {
    const mesh = o as Partial<ThreeNs.Mesh>;
    mesh.geometry?.dispose();
    const m = mesh.material;
    if (Array.isArray(m)) m.forEach((x) => x.dispose());
    else m?.dispose();
  });
}
