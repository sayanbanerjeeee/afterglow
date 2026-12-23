import * as T from "three";
import type { Memory } from "@/types/memory";
import { eye, type Mount } from "./poses";
import { strip } from "./architecture";
import { texture, shadow, gilding } from "./surfaces";

function label(item: Memory) {
  return texture(768, 174, (c) => {
    c.fillStyle = "#f6e8cc";
    c.fillRect(0, 0, 768, 174);
    c.strokeStyle = "#b89760";
    c.lineWidth = 6;
    c.strokeRect(0, 0, 768, 174);
    c.textAlign = "center";
    c.fillStyle = "#432718";
    c.textBaseline = "middle";
    c.font = '56px "DM Mono", monospace';
    c.fillText(item.date.toUpperCase(), 384, 87, 705);
  });
}
export function release(group: T.Object3D, shared = new Set<T.Texture>()) {
  group.traverse((obj) => {
    if (obj instanceof T.Mesh) {
      obj.geometry.dispose();
      const material = obj.material as T.MeshBasicMaterial;
      if (material.map && !shared.has(material.map)) {
        material.map.dispose();
        shared.add(material.map);
        if (material.map.image instanceof HTMLCanvasElement) {
          material.map.image.width = 0;
          material.map.image.height = 0;
        }
      }
      material.dispose();
    }
  });
  group.removeFromParent();
}
export function frames(
  scene: T.Scene,
  mounts: Mount[],
  items: Memory[],
  invalidate: () => void,
  onError: () => void,
) {
  const gold = gilding(),
    shade = shadow(),
    shared = new Set([gold, shade]);
  const active = new Map<number, T.Group>();
  const hits = new Map<number, T.Mesh>();
  const loading = new Map<number, HTMLImageElement>();
  const limit = matchMedia("(pointer: coarse)").matches ? 704 : 896;
  function unload(i: number, group: T.Group) {
    const image = loading.get(i);
    if (image) {
      image.removeAttribute("src");
      loading.delete(i);
    }
    release(group, new Set(shared));
    hits.delete(i);
    active.delete(i);
  }
  async function load(i: number) {
    const m = mounts[i],
      item = items[i],
      group = new T.Group();
    active.set(i, group);
    try {
      const photo = new Image();
      loading.set(i, photo);
      photo.decoding = "async";
      photo.fetchPriority = active.size < 3 ? "high" : "auto";
      photo.src = item.texture || item.thumbnail || item.image;
      const decoded = await photo.decode().then(
        () => true,
        () => false,
      );
      if (active.get(i) !== group) return;
      loading.delete(i);
      const ratio = decoded
        ? photo.naturalWidth / photo.naturalHeight
        : item.ratio;
      const scale = Math.min(
        1,
        limit / Math.max(photo.naturalWidth, photo.naturalHeight),
      );
      const map = decoded
        ? texture(
            Math.max(1, Math.round(photo.naturalWidth * scale)),
            Math.max(1, Math.round(photo.naturalHeight * scale)),
            (c) => c.drawImage(photo, 0, 0, c.canvas.width, c.canvas.height),
          )
        : texture(640, 440, (c) => {
            c.fillStyle = "#f8e6d6";
            c.fillRect(0, 0, 640, 440);
            c.textAlign = "center";
            c.fillStyle = "#722f37";
            c.font = "italic 38px Georgia";
            c.fillText("Preview unavailable", 320, 212);
            c.font = "22px Georgia";
            c.fillText("Check Drive or try again later", 320, 260);
          });
      m.width = Math.min(2.76, 2.22 * ratio);
      m.height = m.width / ratio;
      const w = m.width + 0.38,
        h = m.height + 0.38;
      const front = new T.Group();
      front.position.set(
        m.radius * Math.cos(m.theta),
        eye,
        m.radius * Math.sin(m.theta),
      );
      front.rotation.y = (-m.side * Math.PI) / 2 - m.theta;
      group.add(front);
      const backing = new T.Mesh(
        new T.BoxGeometry(w, h, 0.082),
        new T.MeshBasicMaterial({ color: "#815223" }),
      );
      backing.position.z = -0.042;
      front.add(backing);
      function plane(
        width: number,
        height: number,
        pattern: T.Texture,
        y: number,
        z: number,
      ) {
        const mesh = new T.Mesh(
          new T.PlaneGeometry(width, height),
          new T.MeshBasicMaterial({ map: pattern }),
        );
        mesh.position.set(0, y, z);
        front.add(mesh);
        return mesh;
      }
      const frame = plane(w, h, gold, 0, 0);
      frame.userData.index = i;
      const print = plane(m.width, m.height, map, 0, 0.004);
      print.userData.index = i;
      hits.set(i, print);
      plane(
        0.72,
        0.163,
        label(item),
        -h / 2 - 0.19,
        m.side === 1 ? -0.125 : -0.025,
      );
      const r = m.radius + m.side * (m.side === 1 ? 0.14 : 0.04);
      const arc = (w * 1.29) / r;
      const shadowMesh = strip(
        r,
        eye - h * 0.645,
        r,
        eye + h * 0.645,
        m.theta - arc / 2,
        arc,
        1,
        shade,
        32,
      );
      shadowMesh.material.transparent = true;
      shadowMesh.material.depthWrite = false;
      shadowMesh.material.opacity = 0.62;
      group.add(shadowMesh);
      scene.add(group);
      invalidate();
    } catch {
      if (active.get(i) === group) onError();
    }
  }
  return {
    hits,
    rename(id: string, title: string) {
      const i = items.findIndex((m) => m.id === id);
      if (i < 0 || items[i].title === title) return;
      items[i].title = title;
    },
    update(theta: number) {
      mounts.forEach((m, i) => {
        const distance = Math.abs(m.theta - theta);
        if (distance > 1.76 || theta < m.theta - 0.55) {
          const group = active.get(i);
          if (group) {
            unload(i, group);
          }
        }
      });
      const nearby = mounts
        .map((m, i) => ({ i, d: theta - m.theta }))
        .filter(({ i, d }) => d > -0.38 && d < 1.58 && !active.has(i))
        .sort((a, b) => Math.abs(a.d) - Math.abs(b.d));
      for (const { i } of nearby.slice(0, Math.max(0, 3 - loading.size)))
        void load(i);
      // Decoding a print invalidates the scene and starts the next batch.
    },
    dispose() {
      for (const [i, group] of active) unload(i, group);
      active.clear();
      hits.clear();
      gold.dispose();
      shade.dispose();
    },
  };
}
