import * as T from "three";
import { walker } from "./walk";
const { sin, cos, PI } = Math;
window.setup = async (src) => {
  const renderer = new T.WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setSize(1920, 1080);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(
      (2 * Math.atan(470.5 / 960) * 180) / PI,
      16 / 9,
      0.1,
      80,
    );
  const plate = await new T.TextureLoader().loadAsync(src);
  plate.colorSpace = T.SRGBColorSpace;
  plate.anisotropy = 8;
  // Project the entrance artwork from its original viewpoint onto the vaulted corridor.
  const ring = [
    [-4.85, 0],
    [-4.85, 7.4],
  ];
  for (let i = 0; i <= 48; i++)
    ring.push([-4.85 * cos((i * PI) / 48), 7.4 + 4.85 * sin((i * PI) / 48)]);
  ring.push([4.85, 0]);
  const pts = [],
    tri = [];
  for (const [i, [x, y]] of ring.entries()) {
    pts.push(x, y, 0, x, y, -42);
    const j = i * 2,
      k = (j + 2) % (ring.length * 2);
    tri.push(j, j + 1, k, k, j + 1, k + 1);
    if (i >= 2) tri.push(1, j - 1, j + 1, 0, j - 2, j);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
  geo.setIndex(tri);
  const clock = { value: 0 },
    blur = { value: 0 };
  scene.add(
    new T.Mesh(
      geo,
      new T.ShaderMaterial({
        depthWrite: false,
        side: T.DoubleSide,
        uniforms: { plate: { value: plate }, clock, blur },
        vertexShader: `varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
        fragmentShader: `varying vec3 p;uniform sampler2D plate;uniform float clock,blur;
void main(){
vec2 uv=(vec2(836.,243.)+(p.xy-vec2(0.,1.38))*960./max(6.,mix(-p.z,42.+p.z,smoothstep(6.,8.,clock))))/vec2(1672.,941.);
vec3 c=texture2D(plate,uv,blur).rgb;
vec2 rel=vec2(abs(p.x)-.34,p.z+10.9+.84*min(clock,10.));
float contact=exp(-dot(rel*vec2(3.7,2.1),rel*vec2(3.7,2.1)));
vec2 shadePt=vec2((abs(p.x-.38*rel.y)-.34)*5.,(rel.y-.85)*.9);
c*=1.-.66*contact-.32*exp(-dot(shadePt,shadePt));
float glow=exp(-length((uv-vec2(.495,.31))*vec2(13.,7.)));
gl_FragColor=vec4(c+vec3(.115,.056,.016)*glow*(1.+.1*sin(clock*.8)),1.);
#include <colorspace_fragment>
}`,
      }),
    ),
  );
  const pair = new T.Group();
  scene.add(pair);
  const people = [walker(pair, true), walker(pair, false)];
  const sky = new T.HemisphereLight(0xffe4cb, 0x996644, 1.25);
  const sun = new T.DirectionalLight(0xffddab, 4);
  sun.position.set(-5, 4, -5);
  const rim = new T.DirectionalLight(0xffdca8, 2);
  rim.position.set(3, 1, -4);
  const fill = new T.DirectionalLight(0xffe4da, 1.15);
  fill.position.set(2, 3, 3);
  scene.add(sky, sun, rim, fill);
  // Mirrored geometry under polished wood, with a translucent surface above it.
  const mirror = pair.clone();
  mirror.scale.y = -1;
  mirror.traverse((obj) => {
    if (obj.isMesh) {
      obj.material = obj.material.clone();
      obj.material.transparent = true;
      obj.material.opacity = 0.15;
      obj.material.depthWrite = true;
      obj.renderOrder = -2;
    }
  });
  scene.add(mirror);
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = shadowCanvas.height = 128;
  const ctx = shadowCanvas.getContext("2d"),
    grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "#200d04eb");
  grad.addColorStop(0.45, "#31160470");
  grad.addColorStop(1, "#28140800");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new T.CanvasTexture(shadowCanvas);
  for (const s of [-1, 1]) {
    for (const [w, h, x, z, alpha] of [
      [0.9, 1.35, 0, 0, 0.85],
      [0.64, 4, 0.49, 1.05, 0.46],
    ]) {
      const shadow = new T.Mesh(
        new T.PlaneGeometry(w, h),
        new T.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity: alpha,
          side: T.DoubleSide,
          depthWrite: false,
        }),
      );
      shadow.renderOrder = 3;
      shadow.rotation.order = "YXZ";
      shadow.rotation.x = -PI / 2;
      shadow.rotation.y = 0.44;
      shadow.position.set(0.34 * s + x, 0.005, z);
      pair.add(shadow);
    }
  }
  const srcNodes = [],
    dstNodes = [];
  pair.traverse((o) => srcNodes.push(o));
  mirror.traverse((o) => dstNodes.push(o));
  const smooth = (a, b, t) => {
    const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return x * x * (3 - 2 * x);
  };
  const output = document.createElement("canvas");
  output.width = 1920;
  output.height = 1080;
  const paint = output.getContext("2d");
  window.frame = (t) => {
    clock.value = t;
    const push = smooth(0, 6, t),
      arc = smooth(4, 10, t),
      close = smooth(9.5, 14.8, t),
      pull = smooth(16.6, 20, t);
    const angle =
      0.085 * sin(t * 0.74) + arc * PI + 0.19 * sin((t - 10) * 0.82) * arc;
    const dist = 5.8 - 3.15 * push - 0.54 * arc - 0.82 * close + 3.5 * pull;
    const z =
      -10.9 -
      0.84 * (t < 9 ? t : t < 11 ? 9 + (t - 9) - (t - 9) ** 2 * 0.25 : 10);
    pair.position.z = z;
    camera.position.set(
      dist * sin(angle),
      1.34 - 0.37 * push + 0.54 * arc + 0.12 * close + 0.28 * pull,
      z + dist * cos(angle),
    );
    camera.lookAt(
      0,
      1.42 - 0.38 * push + 0.32 * arc + 0.19 * close - 0.33 * pull,
      z,
    );
    blur.value = 3.5 * push + 2.1 * close - 2.7 * pull;
    people.forEach((fn) => fn(t, smooth));
    dstNodes.forEach((o, i) => {
      o.position.copy(srcNodes[i].position);
      o.quaternion.copy(srcNodes[i].quaternion);
      if (i) o.scale.copy(srcNodes[i].scale);
    });
    sun.intensity = 2.3 + 0.65 * cos(t * 1.6);
    renderer.render(scene, camera);
    paint.setTransform(1.25,0,0,1.25,0,0);
    paint.drawImage(renderer.domElement, 0, 0,1536,864);
    const vignette = paint.createRadialGradient(768, 430, 170, 768, 430, 940);
    vignette.addColorStop(0, "#50250300");
    vignette.addColorStop(1, "#280c01aa");
    paint.fillStyle = vignette;
    paint.fillRect(0, 0, 1536, 864);
    for (let i = 0; i < 145; i++) {
      paint.fillStyle = "rgba(255,233,173," + (0.17 + 0.15 * sin(i + t)) + ")";
      paint.beginPath();
      paint.arc(
        (i * 641 + 14 * t) % 1536,
        (i * 243.33 + 864 - 10 * t + 15 * sin(i + t * 0.4)) % 864,
        1.1 + 0.8 * cos(i),
        0,
        7,
      );
      paint.fill();
    }
    paint.fillStyle =
      "rgba(44,21,12," + (1 - smooth(0, 0.8, t) + smooth(19.2, 20, t)) + ")";
    paint.fillRect(0, 0, 1536, 864);
    return output.toDataURL("image/jpeg", 0.95);
  };
};
