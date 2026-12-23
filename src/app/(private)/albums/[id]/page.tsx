import { AlbumPage } from "@/components/albums";
export default async function Route({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <AlbumPage id={(await params).id} />;
}
