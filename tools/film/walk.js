import * as T from "three";
const { sin, cos, PI, max } = Math;
const sphere = new T.SphereGeometry(1, 20, 14);
function mesh(parent, g, color, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(
    g,
    new T.MeshStandardMaterial({ color, roughness: 0.78 }),
  );
  parent.add(m);
  m.position.set(x, y, z);
  return m;
}
function oval(parent, c, x, y, z, w, h, d) {
  const m = mesh(parent, sphere, c, x, y, z);
  m.scale.set(w, h, d);
  return m;
}
// Horizontal sections of the garment with elliptical cross sections and pleating.
function loft(parent, color, rows, fold = 0) {
  const points = [],
    idx = [];
  for (const [j, [y, w, d, offset = 0]] of rows.entries()) {
    for (let i = 0; i < 80; i++) {
      const a = (i * PI) / 40,
        k = 1 + fold * (sin(a * 12 + j * 0.19) + 0.45 * sin(a * 19 - j * 0.1));
      points.push(w * k * sin(a), y, d * k * cos(a) + offset);
      const n = j * 80 + i,
        b = j * 80 + ((i + 1) % 80);
      if (j) idx.push(n - 80, b - 80, n, n, b - 80, b);
    }
  }
  const g = new T.BufferGeometry();
  g.setIndex(idx);
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.computeVertexNormals();
  return mesh(parent, g, color);
}
function limb(parent, c, r1, r2, visible = true) {
  const m = mesh(parent, new T.CylinderGeometry(r2, r1, 1, 20), c);
  m.visible = visible;
  return (a, b) => {
    const v = b.clone().sub(a);
    m.scale.y = v.length() + 0.025;
    m.position.lerpVectors(a, b, 0.5);
    m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
  };
}
const v = (...p) => new T.Vector3(...p);
export function walker(pair, lady) {
  const root = new T.Group(),
    body = new T.Group(),
    head = new T.Group();
  pair.add(root);
  root.add(body);
  body.add(head);
  const side = lady ? -1 : 1,
    skin = lady ? 0xc28260 : 0xac6948,
    hair = 0x171218,
    shirt = 0x15151c,
    pants = 0x101117,
    silk = 0xffc429;
  const scale = (lady ? 1.626 + 0.055 : 1.778) / 1.81;
  root.scale.setScalar(scale);
  head.position.y = 1.661;
  head.scale.setScalar(1.13);
  oval(body, skin, 0, 1.527, 0, 0.055, 0.122, 0.055);
  const skull = new T.SphereGeometry(1, 64, 48);
  const pos = skull.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const jaw = max(0, -y - 0.22);
    const nose = Math.exp(-((x / 0.108) ** 2) - ((y + 0.14) / 0.27) ** 2);
    const cheek = Math.exp(
      -(((Math.abs(x) - 0.45) / 0.28) ** 2) - ((y + 0.21) / 0.25) ** 2,
    );
    pos.setXYZ(
      i,
      x * 0.1 * (1 - jaw * (lady ? 0.33 : 0.16)),
      y * 0.135,
      z * 0.108 + max(0, -z) * (-0.013 * nose - 0.006 * cheek) - jaw * 0.053,
    );
  }
  skull.computeVertexNormals();
  mesh(head, skull, skin);
  const ink = 0x211319;
  function line(parent, c, r, pts) {
    return mesh(
      parent,
      new T.TubeGeometry(
        new T.CatmullRomCurve3(pts.map((p) => v(...p))),
        Math.max(10, pts.length * 2),
        r,
        7,
      ),
      c,
    );
  }
  const eyes = [],
    brows = [];
  oval(head, skin, 0, -0.029, -0.116, 0.014, 0.011, 0.013);
  for (const s of [-1, 1]) {
    oval(head, skin, s * 0.098, -0.012, 0.004, 0.015, 0.028, 0.017);
    oval(head, skin, s * 0.011, -0.033, -0.111, 0.009, 0.006, 0.008);
    oval(head, 0x683425, s * 0.009, -0.036, -0.119, 0.003, 0.0018, 0.003);
    if (lady) {
      oval(head, 0xffdf87, s * 0.104, -0.036, -0.006, 0.006, 0.006, 0.006);
      oval(head, 0xfff1d6, s * 0.104, -0.051, -0.005, 0.007, 0.011, 0.007);
    }
    const eye = new T.Group();
    head.add(eye);
    eye.position.set(s * 0.04, -0.006, -0.1);
    eye.rotation.y = -s * 0.39;
    const globe = new T.Group();
    eye.add(globe);
    oval(globe, 0xffead7, 0, 0, 0, 0.023, 0.012, 0.007);
    const iris = oval(globe, 0x492216, 0, 0, -0.005, 0.011, 0.011, 0.004);
    oval(globe, 0x130d12, 0, 0, -0.008, 0.0078, 0.008, 0.002);
    oval(globe, 0xffffff, -0.004, 0.004, -0.01, 0.0028, 0.0028, 0.001);
    const lid = line(eye, ink, lady ? 0.0021 : 0.0016, [
      [-s * 0.022, 0, -0.002],
      [0, 0.011, -0.007],
      [s * 0.019, 0.006, -0.005],
      [s * 0.026, 0.005, -0.002],
    ]);
    eyes.push({ globe, lid, iris });
    brows.push(
      line(eye, hair, lady ? 0.003 : 0.0042, [
        [-s * 0.023, 0.023, 0],
        [0, 0.028, 0.002],
        [s * 0.014, 0.027, 0.002],
        [s * 0.024, 0.023, 0.004],
      ]),
    );
    if (!lady) {
      const rim = mesh(
        head,
        new T.TorusGeometry(0.036, 0.0019, 8, 48),
        0x594035,
        s * 0.044,
        -0.006,
        -0.119,
      );
      rim.scale.y = 0.91;
      line(head, 0xc8a276, 0.0015, [
        [s * 0.08, 0.004, -0.128],
        [s * 0.099, 0.01, -0.087],
        [s * 0.107, 0.012, 0],
      ]);
      line(head, ink, 0.0036, [
        [s * 0.002, -0.046, -0.116],
        [s * 0.018, -0.045, -0.108],
        [s * 0.032, -0.048, -0.103],
        [s * 0.038, -0.053, -0.098],
      ]);
    }
  }
  if (!lady)
    line(head, 0xcbac82, 0.002, [
      [-0.009, 0, -0.128],
      [0, 0.003, -0.13],
      [0.009, 0, -0.128],
    ]);
  const lips = new T.Group();
  head.add(lips);
  lips.position.set(0, -0.061, -0.103);
  line(lips, lady ? 0xa43940 : 0x8b4036, 0.004, [
    [-0.031, 0.005, 0.007],
    [-0.013, 0.001, 0],
    [0, 0, -0.001],
    [0.013, 0.001, 0],
    [0.031, 0.005, 0.007],
  ]);
  line(lips, lady ? 0xe2786a : 0xd17b64, 0.004, [
    [-0.025, 0.001, 0.005],
    [0, -0.006, -0.001],
    [0.025, 0.001, 0.005],
  ]);
  line(lips, 0x632729, 0.0015, [
    [-0.033, 0.009, 0.006],
    [0, -0.002, -0.005],
    [0.033, 0.009, 0.006],
  ]);
  oval(head, hair, 0, 0.061, 0.032, 0.112, 0.096, 0.108);
  oval(head, hair, 0, 0.008, 0.055, 0.108, 0.119, 0.084);
  if (lady) {
    for (let i = -13; i <= 13; i++) {
      const x = i / 13;
      line(head, i % 3 ? hair : 0x291b21, 0.032, [
        [x * 0.07, 0.103, 0.05],
        [x * 0.085, 0.02, 0.093],
        [x * 0.09, -0.117, 0.109],
        [x * 0.11, -0.22, 0.125],
        [
          x * 0.119 + 0.013 * sin(i),
          -0.355 + 0.028 * x * x,
          0.14 + 0.02 * cos(i),
        ],
      ]);
      oval(
        head,
        i % 3 ? hair : 0x291b21,
        x * 0.119 + 0.013 * sin(i),
        -0.355 + 0.028 * x * x,
        0.14 + 0.02 * cos(i),
        0.032,
        0.034,
        0.032,
      );
    }
    for (const s of [-1, 1])
      for (let i = 0; i < 8; i++) {
        const a = i / 7;
        line(head, i % 3 ? hair : 0x271a1b, 0.016, [
          [s * 0.013, 0.114 + a * 0.02, -0.067 + a * 0.065],
          [s * 0.063, 0.099 + a * 0.021, -0.06 + a * 0.06],
          [s * 0.092, 0.063, -0.042 + a * 0.08],
          [s * 0.096, 0.014, -0.014 + a * 0.08],
          [s * 0.09, -0.07, 0.07],
        ]);
      }
  } else {
    for (let i = 0; i < 86; i++) {
      const a = i * 2.4,
        y = 0.064 + 0.068 * sin(i * 4.1),
        r = 0.096 - 0.04 * max(0, (y - 0.087) / 0.05);
      const z = r * cos(a);
      if (z < -0.04 && y < 0.092) continue;
      const x = r * sin(a),
        c = i % 3 ? hair : 0x24191b;
      oval(head, c, x, y, z, 0.028, 0.033, 0.03);
      line(
        head,
        c,
        0.005,
        Array.from({ length: 16 }, (_, j) => [
          x + 0.021 * sin(j * 0.65),
          y + 0.033 * cos(j * 0.65),
          z + 0.029 * sin(a + j * 0.15),
        ]),
      );
    }
  }
  function express(t, kiss, glance) {
    const shut = max(kiss, Math.pow(max(0, cos(t * 1.85 + side)), 180));
    for (const { globe, lid } of eyes) {
      globe.scale.y = max(0.001, 1 - shut);
      globe.visible = shut < 0.93;
      lid.scale.y = 1 - 1.6 * shut;
    }
    for (const b of brows) b.position.y = 0.004 * glance - 0.003 * kiss;
    lips.scale.set(
      1 + 0.12 * glance - (lady ? 0 : 0.59) * kiss,
      1 + 0.46 * glance + (lady ? 0.45 : -0.5) * kiss,
      1,
    );
    lips.position.z = -0.115 - (lady ? 0 : 0.012) * kiss;
  }
  let skirt, rest;
  if (lady) {
    loft(body, skin, [
      [1, 0.12, 0.09],
      [1.16, 0.123, 0.097],
      [1.34, 0.166, 0.108],
      [1.43, 0.19, 0.094],
      [1.47, 0.153, 0.08],
      [1.51, 0.055, 0.057],
    ]);
    loft(
      body,
      silk,
      [
        [0.93, 0.18, 0.132],
        [1.06, 0.133, 0.106],
        [1.12, 0.128, 0.102],
      ],
      0.019,
    );
    for (const s of [-1, 1]) {
      const strip = mesh(
        body,
        new T.PlaneGeometry(0.057, 0.394),
        silk,
        s * 0.077,
        1.29,
        0.102,
      );
      strip.rotation.z = -s * 0.398;
      const strap = oval(body, silk, s * 0.144, 1.445, 0, 0.013, 0.016, 0.1);
      strap.rotation.x = 0.24;
    }
    loft(
      body,
      silk,
      [
        [1.08, 0.134, 0.105],
        [1.17, 0.137, 0.108],
        [1.335, 0.174, 0.119],
        [1.391, 0.183, 0.114],
      ],
      0.014,
    );
    for (const s of [-1, 1])
      line(body, silk, 0.011, [
        [s * 0.141, 1.375, -0.07],
        [s * 0.143, 1.46, -0.03],
        [s * 0.14, 1.46, 0.04],
        [s * 0.14, 1.37, 0.08],
      ]);
    skirt = loft(
      root,
      silk,
      [
        [0.072, 0.316, 0.409, 0.09],
        [0.106, 0.31, 0.397, 0.086],
        [0.22, 0.282, 0.39, 0.07],
        [0.42, 0.249, 0.264, 0.071],
        [0.61, 0.218, 0.195, 0.038],
        [0.83, 0.191, 0.156, 0.018],
        [0.945, 0.18, 0.145, 0.014],
        [1.05, 0.14, 0.111],
        [1.12, 0.127, 0.103],
      ],
      0.056,
    );
    rest = skirt.geometry.attributes.position.array.slice();
  } else {
    loft(
      body,
      shirt,
      [
        [0.97, 0.164, 0.121],
        [1.015, 0.194, 0.136],
        [1.055, 0.179, 0.128],
        [1.08, 0.19, 0.13],
        [1.22, 0.187, 0.119],
        [1.365, 0.222, 0.138],
        [1.466, 0.228, 0.113],
        [1.51, 0.168, 0.095],
        [1.553, 0.068, 0.067],
      ],
      0.019,
    );
    loft(body, 0xfff8ea, [
      [1.503, 0.095, 0.09],
      [1.574, 0.082, 0.078],
    ]);
    function panel(color, points) {
      const geo = new T.BufferGeometry();
      geo.setAttribute(
        "position",
        new T.Float32BufferAttribute(points.flat(), 3),
      );
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      geo.computeVertexNormals();
      mesh(body, geo, color).material.side = T.DoubleSide;
    }
    for (const s of [-1, 1]) {
      panel(0xfff9ed, [
        [0, 1.55, -0.09],
        [s * 0.092, 1.51, -0.096],
        [s * 0.07, 1.39, -0.141],
        [0, 1.204, -0.151],
      ]);
      panel(0x282832, [
        [s * 0.09, 1.53, -0.09],
        [s * 0.134, 1.43, -0.119],
        [s * 0.108, 1.421, -0.144],
        [0, 1.19, -0.155],
      ]);
      panel(0x25252f, [
        [s * 0.087, 1.42, -0.137],
        [s * 0.148, 1.406, -0.122],
        [s * 0.116, 1.36, -0.144],
        [0, 1.19, -0.156],
      ]);
      panel(0xffffff, [
        [0, 1.532, -0.104],
        [s * 0.07, 1.56, -0.081],
        [s * 0.083, 1.49, -0.12],
        [s * 0.057, 1.457, -0.139],
      ]);
    }
    for (let i = 0; i < 3; i++)
      oval(body, 0x392f26, 0, 1.184 - i * 0.076, -0.133, 0.009, 0.009, 0.006);
    loft(body, pants, [
      [0.836, 0.14, 0.088],
      [0.91, 0.18, 0.135],
      [1.004, 0.169, 0.113],
    ]);
    loft(body, 0x13131b, [
      [0.966, 0.183, 0.13],
      [1.001, 0.18, 0.128],
    ]);
  }
  const updates = [];
  for (const s of [-1, 1]) {
    const shoe = new T.Group();
    root.add(shoe);
    if (lady)
      mesh(
        shoe,
        new T.CylinderGeometry(0.013, 0.007, 0.09),
        0xbd8735,
        0,
        0.047,
        0.044,
      );
    oval(
      shoe,
      lady ? 0xe3b964 : 0x171217,
      0,
      0.057,
      -0.053,
      0.058,
      0.057,
      0.137,
    );
    oval(
      shoe,
      0x160f0c,
      0,
      0.022,
      lady ? -0.12 : -0.053,
      0.06,
      0.022,
      lady ? 0.072 : 0.143,
    );
    const thigh = limb(root, lady ? skin : pants, 0.092, 0.066, !lady),
      shin = limb(root, lady ? skin : pants, 0.066, 0.052, !lady);
    oval(shoe, lady ? skin : pants, 0, 0.125, 0, 0.058, 0.067, 0.057);
    const upper = limb(
        root,
        lady ? skin : shirt,
        lady ? 0.044 : 0.069,
        lady ? 0.032 : 0.054,
      ),
      lower = limb(root, lady ? skin : 0xfff9e7, lady ? 0.034 : 0.042, 0.025);
    const hand = oval(root, skin, 0, 0, 0, 0.032, 0.071, 0.038);
    const joint = oval(
      root,
      lady ? skin : shirt,
      0,
      0,
      0,
      lady ? 0.035 : 0.06,
      lady ? 0.035 : 0.065,
      lady ? 0.035 : 0.06,
    );
    const cap = oval(
      body,
      lady ? skin : shirt,
      s * (lady ? 0.161 : 0.207),
      1.409,
      0,
      lady ? 0.05 : 0.069,
      lady ? 0.057 : 0.082,
      lady ? 0.062 : 0.084,
    );
    const cuff = lady ? null : limb(root, shirt, 0.058, 0.055);
    const knee = oval(root, lady ? skin : pants, 0, 0, 0, 0.067, 0.07, 0.067);
    if (lady) {
      knee.visible = false;
    }
    updates.push((phase, bob, sway, t, walk, turn) => {
      const u = (phase / (2 * PI) + (s > 0 ? 0.5 : 0)) % 1,
        swing = max(0, 2 * u - 1);
      const stride = (walk * 0.84) / 1.5 / root.scale.x;
      const z = stride * (u < 0.5 ? 2 * u - 0.5 : 0.5 * cos(PI * swing));
      const lift = walk * 0.145 * sin(PI * swing) ** 2;
      shoe.position.set(s * 0.086, lift, z);
      shoe.rotation.x = -0.56 * walk * sin(PI * swing) ** 2;
      const ankle = v(s * 0.086, 0.105 + lift, z),
        hip = v(s * 0.099 + sway, 0.906 + bob, 0);
      const mid = ankle.clone().lerp(hip, 0.5);
      mid.z -= Math.sqrt(
        max(0, 0.433 ** 2 - 0.25 * ankle.distanceToSquared(hip)),
      );
      knee.position.copy(mid);
      thigh(hip, mid);
      shin(mid, ankle);
      const shoulder = cap.position
        .clone()
        .applyQuaternion(body.quaternion)
        .add(body.position);
      const joined = s !== side;
      const wrist = joined
        ? v(
            (-root.position.x + side * 0.012) / root.scale.x,
            (0.835 + 0.17 * turn + 0.012 * sin(3 * PI * t)) / root.scale.x,
            (-0.212 * turn + 0.044 * walk * sin(t * 4.71)) / root.scale.x,
          )
        : v(
            s * (lady ? 0.264 : 0.278) + sway,
            0.824 + bob + 0.029 * cos(phase) ** 2,
            -0.18 * turn - 0.194 * walk * s * cos(phase),
          );
      const elbow = shoulder.clone().lerp(wrist, 0.54);
      elbow.z += 0.071;
      elbow.x += s * 0.021;
      upper(shoulder, elbow);
      lower(elbow, wrist);
      joint.position.copy(elbow);
      if (cuff) cuff(elbow, elbow.clone().lerp(wrist, 0.93));
      hand.position.copy(wrist);
      hand.position.y -= 0.047;
    });
  }
  return (t, smooth) => {
    const walk = 1 - smooth(9, 11, t),
      turn = smooth(10, 13, t),
      lean = smooth(12.7, 15.15, t) * (1 - smooth(16.8, 18.5, t)),
      glance = smooth(7.4, 9.1, t) * (1 - smooth(10.1, 11.5, t)),
      kiss = smooth(13.7, 14.95, t) * (1 - smooth(16.9, 18, t));
    const phase = t * 1.5 * PI + (lady ? 0.37 : 0),
      bob = -0.021 * cos(2 * phase) * walk + 0.002 * sin(3 * t) * (1 - lean),
      sway = 0.021 * sin(phase) * walk;
    root.position.x = side * (0.34 - 0.098 * turn);
    body.position.set(sway - side * 0.038 * lean, bob, 0);
    body.rotation.y = 0.08 * cos(phase) * walk + side * 1.13 * turn;
    head.rotation.order = "YXZ";
    head.rotation.y = side * (0.61 * glance + 0.441 * turn);
    head.rotation.x =
      (lady ? 0.14 : -0.11) * glance + (lady ? -0.18 : -0.085) * lean;
    head.rotation.z = 0.032 * sin(phase) * walk;
    head.position.set(
      -side * 0.04 * lean,
      1.661 + (lady ? -0.042 : 0.023) * lean,
      -0.083 * lean,
    );
    express(t, kiss, glance);
    updates.forEach((fn) => fn(phase, bob, sway, t, walk, turn));
    if (skirt) {
      const attr = skirt.geometry.attributes.position;
      for (let i = 0; i < attr.count; i++) {
        const [x, y, z] = rest.subarray(i * 3, i * 3 + 3),
          k = (1 - y / 1.12) * (0.12 + 0.88 * walk);
        attr.setXYZ(
          i,
          x + sway + 0.069 * k * sin(phase - 2 * k),
          y + bob * (1 - k) + 0.016 * k * sin(phase * 2 + x * 9),
          z +
            0.087 * k * cos(phase - k) * sin(x * 6) +
            0.026 * k * sin(phase * 2 + x * 5),
        );
      }
      attr.needsUpdate = true;
      skirt.geometry.computeVertexNormals();
    }
  };
}
