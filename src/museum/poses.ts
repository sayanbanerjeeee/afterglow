export const inner = 12.2,
  outer = 18,
  wallHeight = 6.2,
  eye = 2.28;
export const outerStep = (2 * Math.PI) / 21,
  innerStep = (2 * Math.PI) / 16;
export const capacity = 30;
export type Pose = {
  theta: number;
  radius: number;
  yaw: number;
  height: number;
  pitch: number;
};
export type Mount = {
  theta: number;
  side: number;
  radius: number;
  width: number;
  height: number;
};
export function layout(count: number) {
  let outside = 0,
    inside = 0;
  return Array.from({ length: count }, (_, index): Mount => {
    const a = (1 + outside) * outerStep,
      b = 0.235 + inside * innerStep;
    // Alternate the first pair, then follow the physical bay order.
    const side =
      outside === 0 ||
      (a < b && inside > 0) ||
      (count > 2 && index === count - 1)
        ? 1
        : -1;
    if (side === 1) outside++;
    else inside++;
    return {
      theta: -(side === 1 ? a : b),
      side,
      radius: side === 1 ? outer - 0.15 : inner + 0.05,
      width: 2.8,
      height: 2,
    };
  });
}
export function walk(theta: number, mobile: boolean): Pose {
  return mobile
    ? { theta, radius: 15.4, yaw: -0.42, height: 1.9, pitch: -0.1 }
    : { theta, radius: 15.6, yaw: -0.3, height: 1.92, pitch: -0.12 };
}
export function focus(m: Mount, aspect: number, fov: number): Pose {
  const scale = 2 * Math.tan((fov * Math.PI) / 360);
  const distance = Math.min(
    5.26,
    Math.max(
      2.4,
      (m.width + 0.34) / (scale * aspect * 0.79),
      (m.height + 0.85) / (scale * 0.71),
    ),
  );
  return {
    theta: m.theta,
    radius: m.radius - m.side * distance,
    yaw: (m.side * Math.PI) / 2,
    height: eye,
    pitch: 0,
  };
}
export function glide(from: Pose, to: Pose, t: number): Pose {
  const travel = t * t * (3 - 2 * t),
    yaw = 0.5 - 0.5 * Math.cos(t * Math.PI),
    other = 1 - (1 - t) ** 3 * (1 + 3 * t);
  const mix = (a: number, b: number, k: number) => a + (b - a) * k;
  return {
    theta: mix(from.theta, to.theta, travel),
    radius: mix(from.radius, to.radius, travel),
    yaw: mix(from.yaw, to.yaw, yaw),
    height: mix(from.height, to.height, other),
    pitch: mix(from.pitch, to.pitch, other),
  };
}
