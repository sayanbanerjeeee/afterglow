import type { Memory } from "@/types/memory";
export type Visit = { section: number; theta: number; id: string };
let visit: Visit | undefined;
type Snapshot = HTMLImageElement | HTMLCanvasElement;
let pending:
  | {
      id: string;
      image: Snapshot;
      start: number;
      museum: boolean;
      timer: number;
    }
  | undefined;
export function previousVisit() {
  return visit;
}
function clear() {
  if (pending) {
    clearTimeout(pending.timer);
    pending.image.remove();
    pending = undefined;
  }
  document.documentElement.classList.remove("museum-transfer");
}
export function depart(
  memory: Memory,
  rect: DOMRect,
  state?: Visit,
  source?: Snapshot,
) {
  if (state) visit = state;
  clear();
  if (
    !rect.width ||
    !rect.height ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  let image: Snapshot;
  if (source) {
    const copy = document.createElement("canvas");
    const w =
      source instanceof HTMLImageElement ? source.naturalWidth : source.width;
    const h =
      source instanceof HTMLImageElement ? source.naturalHeight : source.height;
    if (!w || !h) return;
    const scale = Math.min(1, 1280 / Math.max(w, h));
    copy.width = Math.max(1, Math.round(w * scale));
    copy.height = Math.max(1, Math.round(h * scale));
    const context = copy.getContext("2d");
    if (!context) return;
    context.drawImage(source, 0, 0, copy.width, copy.height);
    image = copy;
  } else {
    const photo = new Image();
    photo.src = memory.texture || memory.thumbnail || memory.image;
    image = photo;
  }
  image.setAttribute("aria-hidden", "true");
  Object.assign(image.style, {
    position: "fixed",
    zIndex: "100",
    pointerEvents: "none",
    left: rect.left + "px",
    top: rect.top + "px",
    width: rect.width + "px",
    height: rect.height + "px",
    maxWidth: "none",
    objectFit: "cover",
    transformOrigin: "top left",
  });
  document.body.append(image);
  document.documentElement.classList.add("museum-transfer");
  pending = {
    id: memory.id,
    image,
    start: performance.now(),
    museum: !!state,
    timer: window.setTimeout(clear, 4000),
  };
}
export function arrive(id: string, media: HTMLElement, details: HTMLElement) {
  if (!pending) return;
  if (
    pending.id !== id ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    clear();
    return;
  }
  const { image, start, museum } = pending;
  media.style.visibility = "hidden";
  details.style.opacity = "0";
  const frame = requestAnimationFrame(() => {
    details.style.opacity = "";
    if (!media.isConnected || pending?.image !== image) {
      media.style.visibility = "";
      return;
    }
    const from = image.getBoundingClientRect(),
      to = media.getBoundingClientRect();
    const transform =
      "translate(" +
      (to.left - from.left) +
      "px," +
      (to.top - from.top) +
      "px) scale(" +
      to.width / from.width +
      "," +
      to.height / from.height +
      ")";
    // Square and panoramic crops need a changing crop window. Scaling a
    // fixed crop to the uncropped destination would stretch the photograph.
    const cropped =
      Math.abs(from.width / from.height - to.width / to.height) > 0.01;
    const keyframes = cropped
      ? [
          {
            width: from.width + "px",
            height: from.height + "px",
            transform: "none",
          },
          {
            width: to.width + "px",
            height: to.height + "px",
            transform:
              "translate(" +
              (to.left - from.left) +
              "px," +
              (to.top - from.top) +
              "px)",
          },
        ]
      : [{ transform: "none" }, { transform }];
    const animation = image.animate(keyframes, {
      duration: 300,
      easing: "cubic-bezier(.22,.7,.33,1)",
      fill: "forwards",
    });
    function finish() {
      media.style.visibility = "";
      if (pending?.image !== image) return;
      // Keep a decoded preview under the original on slow connections.
      const original = media.querySelector("img");
      if (original && !original.complete) {
        image.removeAttribute("style");
        image.className = "transfer-preview";
        media.prepend(image);
        const remove = () => {
          image.remove();
          original.removeEventListener("load", remove);
          original.removeEventListener("error", remove);
        };
        original.addEventListener("load", remove);
        original.addEventListener("error", remove);
        animation.cancel();
        clearTimeout(pending.timer);
        pending = undefined;
      }
      clear();
    }
    animation.onfinish = finish;
    details.animate(
      [
        { opacity: 0, transform: "translateY(8px)" },
        { opacity: 1, transform: "none" },
      ],
      {
        duration: 360,
        delay: Math.max(0, (museum ? 1000 : 180) - performance.now() + start),
        fill: "backwards",
      },
    );
  });
  return () => {
    cancelAnimationFrame(frame);
    media.style.visibility = "";
    details.style.opacity = "";
    queueMicrotask(() => {
      if (!media.isConnected && pending?.image === image) clear();
    });
  };
}
