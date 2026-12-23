import { Couple, Mode } from "./provider";

import { Label, Title } from "./ui/typography";
import Gallery from "./gallery";
export function Page({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="page">
      <Label>
        <Couple /> · <Mode />
      </Label>
      <Title>{title}</Title>
      {children}
    </section>
  );
}
export function Collection({ view = "Gallery" }: { view?: string }) {
  return <Gallery view={view} />;
}
