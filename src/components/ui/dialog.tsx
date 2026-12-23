"use client";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
type Props = { title: string; close: () => void; children: ReactNode };
export function Modal({
  title,
  close,
  children,
  drawer = false,
}: Props & { drawer?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  function dismiss() {
    const el = ref.current;
    if (
      !el ||
      !drawer ||
      matchMedia("(prefers-reduced-motion:reduce)").matches
    ) {
      close();
      return;
    }
    if (el.dataset.closing) return;
    el.dataset.closing = "true";
    const exit = el.animate(
      [
        { transform: getComputedStyle(el).transform },
        { transform: "translateX(100%)" },
      ],
      { duration: 260, easing: "cubic-bezier(.55,0,.8,.3)", fill: "forwards" },
    );
    exit.onfinish = () => {
      if (el.isConnected) close();
    };
  }
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={drawer ? "drawer" : ""}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <div className="p-7 sm:p-10">
        <div className="dialog-head flex items-center justify-between mb-6">
          <h2 className="text-3xl">{title}</h2>
          <button aria-label="Close" onClick={dismiss}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Drawer(props: Props) {
  return <Modal {...props} drawer />;
}
