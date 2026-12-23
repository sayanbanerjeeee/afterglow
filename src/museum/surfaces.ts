import * as T from "three";
// Bake light falloff and fine plaster/carpet grain once per repeating architectural bay.
export type Paint = CanvasRenderingContext2D;
export function texture(w: number, h: number, paint: (ctx: Paint) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d")!;
  paint(c);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
function grain(c: Paint, strength: number) {
  const { width, height } = c.canvas;
  const pixels = c.getImageData(0, 0, width, height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const noise = (Math.random() - 0.5) * strength;
    for (let k = 0; k < 3; k++) pixels.data[i + k] += noise;
  }
  c.putImageData(pixels, 0, 0);
}
function glow(
  c: Paint,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) {
  c.save();
  c.translate(x, y);
  c.scale(w, h);
  const gradient = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, "rgba(255,218,157,0)");
  c.fillStyle = gradient;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}
function bands(c: Paint, colors: string[]) {
  const gradient = c.createLinearGradient(0, 0, 0, c.canvas.height);
  colors.forEach((color, i) =>
    gradient.addColorStop(i / (colors.length - 1), color),
  );
  c.fillStyle = gradient;
  c.fillRect(0, 0, c.canvas.width, c.canvas.height);
}
export function plaster() {
  return texture(768, 1024, (c) => {
    bands(c, [
      "#907052",
      "#cfb590",
      "#ddc7a9",
      "#ead6b7",
      "#dbc5a8",
      "#ceba9e",
      "#ae9275",
    ]);
    glow(c, 384, 332, 355, 595, "#ffedc1");
    glow(c, 384, 404, 264, 340, "#fffce7");
    glow(c, 384, 540, 386, 431, "#fff7dfab");
    // Profiled edges around each recessed wall panel.
    for (const [offset, color] of [
      [30, "#81603f55"],
      [32, "#fff4db80"],
      [38, "#99714c66"],
      [40, "#fff6da88"],
    ] as const) {
      c.strokeStyle = color;
      c.lineWidth = 2;
      c.strokeRect(offset, 122 + offset, 768 - offset * 2, 830 - offset * 0.9);
    }
    grain(c, 7);
  });
}
export function horizontal(ceiling: boolean) {
  return texture(768, 768, (c) => {
    if (ceiling) {
      bands(c, [
        "#967653",
        "#f1dabc",
        "#ebd4b5",
        "#dfc7a5",
        "#edd5b8",
        "#f1dabc",
        "#967653",
      ]);
      for (const y of [138, 630]) {
        glow(c, 384, y, 300, 250, "#fff9d0");
        for (const [r, color] of [
          [23, "#aa8758"],
          [19, "#65513a"],
          [16, "#ffffee"],
        ] as const) {
          c.fillStyle = color;
          c.beginPath();
          c.arc(384, y, r, 0, Math.PI * 2);
          c.fill();
        }
      }
      grain(c, 6);
    } else {
      bands(c, [
        "#290e11",
        "#601722",
        "#792334",
        "#822835",
        "#78212d",
        "#671b26",
        "#2c0e13",
      ]);
      glow(c, 384, 155, 348, 245, "#ffb46332");
      glow(c, 384, 613, 348, 245, "#ffb46332");
      for (const y of [68, 77, 691, 700]) {
        c.fillStyle = "#c49b60";
        c.fillRect(0, y, 768, 2);
      }
      grain(c, 24);
    }
  });
}
export function shadow() {
  return texture(512, 512, (c) => {
    c.shadowColor = "#260b01cc";
    c.shadowBlur = 24;
    c.shadowOffsetY = 15;
    c.fillRect(57, 57, 398, 398);
    c.shadowBlur = 9;
    c.shadowOffsetY = 7;
    c.fillRect(57, 57, 398, 398);
  });
}
export function gilding() {
  return texture(512, 512, (c) => {
    const stops = [
      "#543013",
      "#ead18a",
      "#a57434",
      "#f9e4a5",
      "#bd8a42",
      "#8f5723",
      "#e9c87f",
      "#ffe3a0",
      "#a3733c",
      "#543016",
      "#d7ac5c",
      "#94622a",
      "#ffdd8e",
      "#563513",
    ];
    stops.forEach((color, i) => {
      c.fillStyle = color;
      c.fillRect(i * 1.6, i * 1.6, 512 - i * 3.2, 512 - i * 3.2);
    });
    c.fillStyle = "#f8ead4";
    c.fillRect(22, 22, 468, 468);
    grain(c, 10);
  });
}
