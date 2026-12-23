import { LibraryProvider } from "@/components/provider";
import "@/app/story.css";
import Navigation from "@/components/navigation";
import { MusicProvider } from "@/components/music";
import { getCollection } from "@/server/services/collection";
export const dynamic = "force-dynamic";
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const data = await getCollection();
  return (
    <LibraryProvider key={data.user.id} data={data}>
      <MusicProvider>
        <Navigation />
        <main id="main" tabIndex={-1}>
          {children}
        </main>
      </MusicProvider>
    </LibraryProvider>
  );
}
