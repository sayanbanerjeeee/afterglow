import type { ReactNode } from "react";
export function Wordmark() {
  return <span className="wordmark">Afterglow</span>;
}
export function Label({ children }: { children: ReactNode }) {
  return <span className="label">{children}</span>;
}
export function Title({ children }: { children: ReactNode }) {
  return <h1 className="heading">{children}</h1>;
}
