"use client";
import {
  Prints,
  usePast,
  useStamp,
  StoryShell,
} from "@/components/story/shared";
import Link from "next/link";
export default function Past() {
  const { month, exact, today } = usePast(),
    stamp = useStamp();
  const others = month.filter((m) => !exact.includes(m));
  return (
    <StoryShell
      title="On This Day"
      action={<time className="label">{stamp(today)}</time>}
    >
      {exact.length ? (
        <Prints items={exact} />
      ) : (
        <p className="quiet-state">
          No memories from this date in earlier years.{" "}
          <Link className="underline" href="/gallery">
            Explore the collection
          </Link>{" "}
          or add an older photograph.
        </p>
      )}
      {others.length > 0 && (
        <>
          <h2 className="mt-16">This month, years ago</h2>
          {[...new Set(others.map((m) => m.date.slice(0, 4)))]
            .sort()
            .reverse()
            .map((year) => (
              <section key={year}>
                <h3>{year}</h3>
                <Prints items={others.filter((m) => m.date.startsWith(year))} />
              </section>
            ))}
        </>
      )}
    </StoryShell>
  );
}
