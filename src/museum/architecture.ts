import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { inner, outer, outerStep, innerStep, wallHeight } from "./poses";
import { plaster, horizontal } from "./surfaces";

// A revolved line segment forms a wall, horizontal surface or moulding.
export function strip(
  r1: number,
  h1: number,
  r2: number,
  h2: number,
  start: number,
  sweep: number,
  repeats: number,
  finish: T.Texture | string,
  segments = 252,
) {
  const vertices = [],
    uv = [],
    indices = [];
  for (let i = 0; i <= segments; i++) {
    const a = start + (sweep * i) / segments,
      x = Math.cos(a),
      z = Math.sin(a),
      u = (i / segments) * repeats;
    vertices.push(r1 * x, h1, r1 * z, r2 * x, h2, r2 * z);
    uv.push(u, 0, u, 1);
    const k = i * 2;
    if (i) indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  if (typeof finish !== "string" && repeats > 1)
    finish.wrapS = T.RepeatWrapping;
  const surface =
    typeof finish === "string" ? { color: finish } : { map: finish };
  return new T.Mesh(
    geo,
    new T.MeshBasicMaterial({ ...surface, side: T.DoubleSide }),
  );
}
export function buildRoom(scene: T.Scene) {
  const tau = Math.PI * 2;
  const wall = plaster();
  const trim: T.BufferGeometry[] = [];
  for (const [r, step, offset, direction] of [
    [outer, outerStep, 0, -1],
    [inner, innerStep, -0.235, 1],
  ]) {
    scene.add(
      strip(
        r,
        0,
        r,
        wallHeight,
        offset - step / 2,
        tau,
        Math.round(tau / step),
        wall,
      ),
    );
    // Continuous stepped skirting and coved cornice, with brass inlay.
    const profile: [number, number, string][] = [
      [0, 0, "#674735"],
      [0, 0.11, "#86634a"],
      [0.065, 0.11, "#f6d9a1"],
      [0.08, 0.085, "#ac8962"],
      [0.25, 0.085, "#705235"],
      [0.265, 0.11, "#f9dc9c"],
      [0.292, 0.11, "#e9cda6"],
      [0.32, 0, "#fff"],
      [5.62, 0, "#846041"],
      [5.62, 0.06, "#ecc587"],
      [5.65, 0.06, "#bd9c76"],
      [5.68, 0.11, "#e9d1ac"],
      [5.79, 0.13, "#9e7b54"],
      [5.82, 0.17, "#f4d199"],
      [5.86, 0.17, "#fff2c7"],
      [5.99, 0.32, "#b99a74"],
      [6.01, 0.37, "#efdbb8"],
      [6.06, 0.39, "#b59979"],
      [6.2, 0.41, "#fff"],
    ];
    for (let i = 1; i < profile.length; i++) {
      const [a, b, color] = profile[i - 1],
        [c, d] = profile[i];
      if (a === 0.32) continue;
      const band = strip(
        r + direction * b,
        a,
        r + direction * d,
        c,
        0,
        tau,
        1,
        color,
      );
      const colors = new Float32Array(
        band.geometry.attributes.position.count * 3,
      );
      for (let k = 0; k < colors.length; k += 3)
        band.material.color.toArray(colors, k);
      band.geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
      trim.push(band.geometry);
      band.material.dispose();
    }
  }
  // Batch both walls' static mouldings into a single draw call.
  scene.add(
    new T.Mesh(
      mergeGeometries(trim),
      new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
    ),
  );
  trim.forEach((geometry) => geometry.dispose());
  for (const ceiling of [false, true]) {
    const y = ceiling ? wallHeight : 0;
    scene.add(
      strip(inner, y, outer, y, -outerStep / 2, tau, 21, horizontal(ceiling)),
    );
  }
}
