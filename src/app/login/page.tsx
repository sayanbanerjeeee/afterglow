import Image from "next/image";
import Link from "next/link";
import { configuration } from "@/server/config";
import LoginForm from "./form";
import "./login.css";
export const dynamic = "force-dynamic";
export default function Login() {
  const { mode } = configuration();
  return (
    <main className="access">
      <div className="access-art">
        <Image
          src="/hall.webp"
          alt="Sunlit vaulted museum gallery"
          priority
          fill
          unoptimized
        />
        <div>
          <span className="label">Sayan & Bhumika</span>
          <p>
            Some moments deserve
            <br />
            to last forever.
          </p>
        </div>
      </div>
      <section>
        <div className="access-body">
          <h1 className="wordmark">Afterglow</h1>
          <div className="access-rule">
            <i />
          </div>
          {mode === "demo" ? (
            <>
              <h2>Demonstration mode</h2>
              <p>Local sample memories only. Changes reset on refresh.</p>
              <Link className="action" href="/">
                Explore the demo
              </Link>
            </>
          ) : (
            <LoginForm locked={mode === "locked"} />
          )}
        </div>
      </section>
    </main>
  );
}
