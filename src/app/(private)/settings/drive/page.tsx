import DriveSettings from "@/components/drive/settings";
export default async function DrivePage({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  return <DriveSettings result={(await searchParams).result} />;
}
