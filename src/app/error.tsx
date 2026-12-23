"use client";
import { Button } from "@/components/ui/button";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="page error-page" role="alert">
      <h1>Collection unavailable</h1>
      <p className="mb-6">
        Check your connection, then try opening the collection again.
      </p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
