import Link from "next/link";
export default function ViewToggle({ view }: { view: "Museum" | "Gallery" }) {
  return (
    <nav className="view-toggle label" aria-label="Collection view">
      {["Museum", "Gallery"].map((name) =>
        name === view ? (
          <span key={name} aria-current="page">
            {name}
          </span>
        ) : (
          <Link key={name} href={"/" + name.toLowerCase()}>
            {name}
          </Link>
        ),
      )}
    </nav>
  );
}
