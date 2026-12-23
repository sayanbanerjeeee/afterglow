"use client";
import { logout } from "@/app/login/actions";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import Image from "next/image";
import { Search, Upload, Heart, Menu } from "lucide-react";
import { Mode, useLibrary } from "./provider";
import { Drawer, Modal } from "./ui/dialog";
import { Wordmark, Label } from "./ui/typography";
import dynamic from "next/dynamic";
import { SavedList } from "./media";
import { matches } from "@/types/memory";
import Music from "./music";

const UploadPanel = dynamic(
  () => import("./upload").then((m) => m.UploadPanel),
  { loading: () => <p role="status">Preparing upload…</p> },
);
const primary = [
  ["Museum", "/museum"],
  ["Gallery", "/gallery"],
  ["Albums", "/albums"],
];
const story = [
  ["Our Story", "/our-story"],
  ["On This Day", "/on-this-day"],
  ["Timeline", "/timeline"],
  ["Letters", "/letters"],
  ["Journal", "/journal"],
  ["Special dates", "/special-dates"],
];
const profile = [
  ["Favourites", "/favourites"],
  ["Vault", "/vault"],
  ["Settings", "/settings"],
];
type Panel = "Favourites" | "Search" | "Upload" | "Menu" | "Profile";
export default function Navigation() {
  const path = usePathname();
  const { demo, user, partner, memories } = useLibrary();
  const portrait = memories.find((x) => x.id === user.portrait);
  const [panel, setPanel] = useState<Panel | null>(null);
  const close = () => setPanel(null);
  const links = (items: string[][]) =>
    items.map(([name, url]) => (
      <Link
        key={url}
        href={url}
        onClick={close}
        aria-current={path === url ? "page" : undefined}
      >
        {name}
      </Link>
    ));
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className={path === "/" ? "over" : ""}>
        <Link href="/" aria-label="Afterglow home">
          <Wordmark />
        </Link>
        <nav aria-label="Main navigation" className="desktop label">
          {links(primary)}
          {links(story.slice(0, 1))}
        </nav>
        <div className="tools">
          <Music />
          <button aria-label="Search" onClick={() => setPanel("Search")}>
            <Search />
          </button>
          <button aria-label="Upload" onClick={() => setPanel("Upload")}>
            <Upload />
          </button>
          <button
            aria-label="Favourites"
            onClick={() => setPanel("Favourites")}
          >
            <Heart />
          </button>
          <button
            className="avatar desktop"
            aria-label="Profile"
            onClick={() => setPanel("Profile")}
          >
            {portrait ? (
              <Image
                src={portrait.thumbnail || portrait.image}
                alt=""
                unoptimized
                width={36}
                height={36}
                className="size-9 rounded-full object-cover -mt-1"
              />
            ) : (
              user.name[0]
            )}
          </button>
          <button
            className="mobile"
            aria-label="Menu"
            onClick={() => setPanel("Menu")}
          >
            <Menu />
          </button>
        </div>
      </header>
      {panel === "Favourites" ? (
        <Drawer title="Favourites" close={close}>
          <SavedList close={close} />
        </Drawer>
      ) : (
        panel &&
        (panel === "Search" || panel === "Upload" ? (
          <Modal title={panel} close={close}>
            {panel === "Search" ? (
              <SearchPanel close={close} />
            ) : (
              <UploadPanel close={close} />
            )}
          </Modal>
        ) : (
          <Drawer
            title={
              panel === "Profile"
                ? user.name + " & " + (partner?.name || "Partner")
                : panel
            }
            close={close}
          >
            <Label>
              <Mode /> collection
            </Label>
            <nav className="drawer-links">
              {panel === "Menu" && links(primary)}
              {links(story)}
              <>
                {links(profile)}
                {demo ? (
                  <Link href="/login" onClick={close}>
                    Demo access
                  </Link>
                ) : (
                  <form action={logout}>
                    <button className="mt-5">Sign out</button>
                  </form>
                )}
              </>
            </nav>
          </Drawer>
        ))
      )}
    </>
  );
}
function SearchPanel({ close }: { close: () => void }) {
  const [query, setQuery] = useState("");
  const { memories } = useLibrary();
  const results = memories.filter((m) => matches(m, query));
  return (
    <>
      <input
        aria-label="Search memories"
        placeholder="Title, place or date"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="drawer-links">
        {results.map((m) => (
          <Link key={m.id} onClick={close} href={"/memory/" + m.id}>
            {m.title}
          </Link>
        ))}
        {!results.length && <p>No matching memories.</p>}
      </div>
    </>
  );
}
