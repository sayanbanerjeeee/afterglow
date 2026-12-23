import "@fontsource-variable/newsreader";
import "@fontsource-variable/newsreader/wght-italic.css";
import "@fontsource-variable/oswald";
import "@fontsource/dm-mono/latin-400.css";
import "./globals.css";
import "./archive.css";
export const metadata = {
  title: "Afterglow — Sayan & Bhumika",
  description: "Some moments deserve to last forever.",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
