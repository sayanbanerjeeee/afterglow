import * as T from "three";
import type { Memory } from "@/types/memory";
import { buildRoom } from "./architecture";
import { frames, release } from "./frames";
import { walk, focus, glide, layout, inner, type Pose } from "./poses";

type Events = {
  ready: (animate: boolean) => void;
  focus: (item: Memory | null) => void;
  open: (
    item: Memory,
    rect: DOMRect,
    theta: number,
    source: HTMLCanvasElement,
  ) => void;
  error: () => void;
  bounds: (first: boolean, last: boolean) => void;
};
export function createMuseum(
  canvas: HTMLCanvasElement,
  items: Memory[],
  events: Events,
  restore?: { id: string; theta: number },
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "low-power",
  });
  const scene = new T.Scene();
  scene.background = new T.Color("#eedbbd");
  scene.fog = new T.FogExp2("#e6cfae", 0.045);
  const camera = new T.PerspectiveCamera(56, 1, 0.04, 42);
  const mounts = layout(items.length);
  let start = 0,
    end = 0;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let enter = !reduced.matches;
  try {
    enter = enter && !sessionStorage.getItem("afterglow:entered");
  } catch {}
  let mobile = false,
    theta = enter ? 0.085 : 0,
    target = 0,
    pose = walk(theta, false);
  let selected = -1,
    transition: { from: Pose; time: number } | null = null;
  let frame = 0,
    previous = 0,
    started = 0,
    disposed = false,
    visible = true,
    pausedAt = 0,
    easedTarget = 0;
  const controller = new AbortController(),
    signal = controller.signal;
  function invalidate() {
    if (!disposed && !frame && visible && !document.hidden)
      frame = requestAnimationFrame(render);
  }
  buildRoom(scene);
  const exhibits = frames(scene, mounts, items, invalidate, events.error);
  function resize() {
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!width || !height) return;
    const wasAtStart = target === start;
    mobile = width < height;
    // Give narrow viewports a longer approach to see the first outer print.
    start = mobile ? 0.44 : 0;
    end = Math.min(
      start,
      ...mounts.map(
        (m) => m.theta + (mobile ? (m.side === 1 ? 0.76 : 0.43) : 0.49),
      ),
    );
    target = wasAtStart ? start : T.MathUtils.clamp(target, end, start);
    theta = easedTarget = target;
    events.bounds(target === start, target === end);
    camera.aspect = width / height;
    camera.fov = mobile ? 70 : 56;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(
      Math.min(
        devicePixelRatio,
        mobile ? 1.6 : 1.8,
        Math.sqrt(3000000 / (width * height)),
      ),
    );
    renderer.setSize(width, height, false);
    invalidate();
  }
  function visibility() {
    if (!visible || document.hidden) {
      if (!pausedAt) pausedAt = performance.now();
      cancelAnimationFrame(frame);
      frame = 0;
      return;
    }
    if (pausedAt) {
      const now = performance.now(),
        gap = now - pausedAt;
      if (started) started += gap;
      if (transition) transition.time += gap;
      previous = now;
      pausedAt = 0;
    }
    invalidate();
  }
  const viewport = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    visibility();
  });
  viewport.observe(canvas);
  document.addEventListener("visibilitychange", visibility, { signal });
  reduced.addEventListener(
    "change",
    () => {
      if (reduced.matches) enter = false;
      invalidate();
    },
    { signal },
  );
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  let resume = items.findIndex((m) => m.id === restore?.id);
  if (restore && resume >= 0) {
    enter = false;
    easedTarget = target = theta = T.MathUtils.clamp(restore.theta, end, start);
    events.bounds(target === start, target === end);
  }
  function render(now: number) {
    frame = 0;
    if (disposed || !visible || document.hidden) return;
    if (!started) {
      started = now;
      events.ready(enter);
      try {
        sessionStorage.setItem("afterglow:entered", "1");
      } catch {}
    }
    const dt = Math.max(0, (now - previous) / 1000);
    previous = now;
    let moving = false;
    if (enter) {
      const t = Math.min(1, (now - started) / 1400);
      theta = start + 0.085 * (1 - t) ** 3 * (1 + 3 * t);
      moving = t < 1;
      enter = moving;
    } else if (selected === -1 && !transition) {
      // Filter abrupt wheel/keyboard impulses before the reference walking damper.
      easedTarget +=
        (target - easedTarget) *
        (reduced.matches ? 1 : 1 - Math.exp(-dt / 0.065));
      theta +=
        (easedTarget - theta) *
        (reduced.matches ? 1 : 1 - Math.exp(-dt / 0.36));
      moving = Math.abs(target - theta) > 0.00008;
      if (!moving) theta = easedTarget = target;
    }
    if (resume >= 0 && exhibits.hits.has(resume)) {
      selected = resume;
      resume = -1;
      events.focus(items[selected]);
    }
    const to =
      selected === -1
        ? walk(theta, mobile)
        : focus(mounts[selected], camera.aspect, camera.fov);
    if (transition) {
      const t = reduced.matches
        ? 1
        : Math.min(1, Math.max(0, (now - transition.time) / 950));
      pose = glide(transition.from, to, t);
      if (t === 1) transition = null;
      moving = true;
    } else pose = to;
    const { theta: a, radius, yaw, height, pitch } = pose;
    const x = radius * Math.cos(a),
      z = radius * Math.sin(a);
    camera.position.set(x, height, z);
    // Tangent*cos(yaw) + outward*sin(yaw), then pitch above the horizontal.
    camera.lookAt(
      x + Math.sin(a + yaw) * Math.cos(pitch),
      height + Math.sin(pitch),
      z - Math.cos(a + yaw) * Math.cos(pitch),
    );
    if (selected === -1) exhibits.update(theta);
    renderer.render(scene, camera);

    if (moving) invalidate();
  }
  function choose(i: number) {
    resume = -1;
    enter = false;
    selected = i;
    easedTarget = target = theta = Math.max(end, Math.min(start, theta));
    transition = { from: pose, time: performance.now() };
    if (document.activeElement?.closest(".room-controls,.look"))
      canvas.focus({ preventScroll: true });
    events.focus(items[i] ?? null);
    events.bounds(target === start, target === end);
    invalidate();
  }
  function move(amount: number) {
    resume = -1;
    if (selected !== -1) {
      choose(-1);
      return;
    }
    enter = false;
    target = T.MathUtils.clamp(target - amount, end, start);
    events.bounds(target === start, target === end);
    if (!frame) previous = performance.now() - 16;
    invalidate();
  }
  function step(direction: number) {
    move(direction * (mobile ? 0.18 : 0.265));
  }
  const ray = new T.Raycaster();
  const column = new T.CylinderGeometry(inner, inner, 6.2, 128, 1, true);
  const occluder = new T.Mesh(column, new T.MeshBasicMaterial());
  occluder.position.y = 3.1;
  occluder.updateMatrixWorld();
  function hit(e: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2(
        ((e.clientX - box.left) / box.width) * 2 - 1,
        1 - ((e.clientY - box.top) / box.height) * 2,
      ),
      camera,
    );
    const first = ray.intersectObjects([...exhibits.hits.values()], false)[0];
    if (!first || ray.intersectObject(occluder)[0]?.distance < first.distance)
      return -1;
    return first.object.userData.index as number;
  }
  let pointer: { id: number; x: number; y: number; drag: boolean } | null =
    null;
  function down(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, drag: false };
  }
  function drag(e: PointerEvent) {
    if (!pointer) {
      if (e.pointerType === "mouse")
        canvas.style.cursor = hit(e) >= 0 ? "pointer" : "grab";
      return;
    }
    if (pointer.id !== e.pointerId) return;
    const dx = pointer.x - e.clientX,
      dy = pointer.y - e.clientY;
    if (!pointer.drag && Math.hypot(dx, dy) < 5) return;
    pointer.drag = true;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    canvas.style.cursor = "grabbing";
    move(
      (Math.abs(dx) > Math.abs(dy) ? dx : dy) *
        (mobile || e.pointerType === "touch" ? 0.0042 : 0.0022),
    );
  }
  function cancel() {
    pointer = null;
    canvas.style.cursor = "grab";
  }
  function open() {
    const print = exhibits.hits.get(selected);
    if (!print) return;
    const box = canvas.getBoundingClientRect();
    const positions = print.geometry.getAttribute("position");
    const corners = Array.from({ length: 4 }, (_, i) =>
      new T.Vector3()
        .fromBufferAttribute(positions, i)
        .applyMatrix4(print.matrixWorld)
        .project(camera),
    );
    const xs = corners.map((v) => box.left + ((v.x + 1) * box.width) / 2),
      ys = corners.map((v) => box.top + ((1 - v.y) * box.height) / 2);
    const x = Math.min(...xs),
      y = Math.min(...ys);
    events.open(
      items[selected],
      new DOMRect(x, y, Math.max(...xs) - x, Math.max(...ys) - y),
      theta,
      (print.material as T.MeshBasicMaterial).map!.image as HTMLCanvasElement,
    );
  }
  function up(e: PointerEvent) {
    if (!pointer || pointer.id !== e.pointerId) return;
    const click = !pointer.drag;
    cancel();
    if (!click) return;
    const i = hit(e);
    if (selected !== -1) {
      if (i === selected && !transition) open();
      else if (i !== selected) choose(-1);
    } else if (i >= 0) choose(i);
  }
  function wheel(e: WheelEvent) {
    if (e.ctrlKey) return;
    e.preventDefault();
    const pixels =
      e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
    move(
      (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) *
        pixels *
        0.0016,
    );
  }
  function key(e: KeyboardEvent) {
    if (
      document.querySelector("dialog[open]") ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey
    )
      return;
    if (e.target === canvas && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      if (e.repeat || transition) return;
      if (selected >= 0) {
        open();
        return;
      }
      // Select a visible print nearest the centre of the viewport.
      let best = Infinity,
        index = -1;
      for (const [i, print] of exhibits.hits) {
        const p = print.getWorldPosition(new T.Vector3()).project(camera);
        if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || Math.abs(p.z) > 1)
          continue;
        ray.setFromCamera(new T.Vector2(p.x, p.y), camera);
        const photo = ray.intersectObject(print)[0];
        if (
          !photo ||
          ray.intersectObject(occluder)[0]?.distance < photo.distance
        )
          continue;
        const score = Math.hypot(p.x, p.y);
        if (score < best) {
          best = score;
          index = i;
        }
      }
      if (index >= 0) choose(index);
      return;
    }
    if (e.key === "Escape" && selected >= 0) choose(-1);
    if (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      step(["ArrowRight", "ArrowDown"].includes(e.key) ? 1 : -1);
    }
  }
  canvas.addEventListener("pointerdown", down, { signal });
  canvas.addEventListener("pointermove", drag, { signal });
  canvas.addEventListener("pointerup", up, { signal });
  canvas.addEventListener("pointercancel", cancel, { signal });
  canvas.addEventListener("wheel", wheel, { passive: false, signal });
  canvas.addEventListener("webglcontextlost", events.error, { signal });
  window.addEventListener("keydown", key, { signal });
  return {
    open,
    rename: exhibits.rename,
    step,
    back: () => choose(-1),
    dispose() {
      disposed = true;
      controller.abort();
      observer.disconnect();
      viewport.disconnect();
      cancelAnimationFrame(frame);
      release(occluder);
      exhibits.dispose();
      release(scene);
      renderer.dispose();
      // A reinitialised room may reuse the same canvas. Release the context
      // only when the canvas has actually left the document.
      if (!canvas.isConnected) renderer.forceContextLoss();
    },
  };
}
