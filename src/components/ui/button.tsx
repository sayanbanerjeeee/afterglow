import type { ComponentProps } from "react";
import Link from "next/link";
export function Button({ className = "", ...props }: ComponentProps<"button">) {
  return <button className={"action " + className} {...props} />;
}
export function ActionLink({
  className = "",
  ...props
}: ComponentProps<typeof Link>) {
  return <Link className={"action " + className} {...props} />;
}
