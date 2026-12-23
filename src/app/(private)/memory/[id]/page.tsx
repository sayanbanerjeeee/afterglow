import Detail from "@/components/detail";
export default async function Route({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <Detail key={id} id={id} />;
}
