"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { Cloud, ArrowLeft, RefreshCw, FolderOpen } from "lucide-react";
import { type DriveStatus, sizeLabel } from "@/types/drive";
import { useLibrary } from "../provider";
import { Confirm } from "../ui/confirm";
import { Importer } from "./picker";
import { message, post, request } from "./client";
const results: Record<string, string> = {
  connected: "Your Google account is connected.",
  failed: "Connection failed. Check OAuth configuration and try again.",
  account:
    "Reconnect the original Google account to keep the collection intact.",
  cancelled: "Connection cancelled.",
  consent: "Grant offline access to connect.",
  invalid: "The connection request expired. Start again.",
};
export default function DriveSettings({ result }: { result?: string }) {
  const { demo, refresh } = useLibrary();
  const [info, setInfo] = useState<DriveStatus>();
  const [notice, setNotice] = useState(
    result && Object.hasOwn(results, result) ? results[result] : "",
  );
  const [busy, setBusy] = useState(false),
    [confirm, ask] = useState(false);
  useEffect(() => {
    if (demo) return;
    const ctrl = new AbortController();
    request<DriveStatus>("", { signal: ctrl.signal })
      .then(setInfo)
      .catch((e) => {
        if (!ctrl.signal.aborted) setNotice(message(e));
      });
    return () => ctrl.abort();
  }, [demo]);
  async function disconnect() {
    ask(false);
    setBusy(true);
    try {
      const { revoked } = await post<{ revoked: boolean }>({
        type: "disconnect",
      });
      setInfo(await request<DriveStatus>(""));
      setNotice(
        revoked
          ? "Disconnected. Your files remain in Drive."
          : "Disconnected locally. Remove Afterglow access in your Google account as well.",
      );
    } catch (e) {
      setNotice(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function sync(full: boolean) {
    setBusy(true);
    let count = 0;
    try {
      let after: string | null = "";
      while (full && after !== null) {
        const result: { after: string | null; updated: number } = await post({
          type: "sync",
          after,
        });
        after = result.after;
        count += result.updated;
        setNotice("Checked " + count + " records…");
      }
      let more = true;
      while (more) {
        const page = await post<{ more: boolean; updated: number }>({
          type: "sync",
        });
        more = page.more;
        count += page.updated;
        setNotice("Applying changes…");
      }
      await refresh();
      setInfo(await request<DriveStatus>(""));
      setNotice("Synchronisation complete. " + count + " updates checked.");
    } catch (e) {
      setNotice(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="drive-page">
      <Link className="label inline-flex gap-2 items-center" href="/settings">
        <ArrowLeft size={16} /> Settings
      </Link>
      <h1 className="heading">Google Drive</h1>
      <section className="drive-section">
        <span className="label flex items-center gap-3">
          <Cloud />
          {demo
            ? "Demo · disconnected"
            : !info
              ? "Checking connection"
              : !info.configured
                ? "Setup required"
                : info.error
                  ? "Connection needs attention"
                  : info.connected
                    ? "Connected"
                    : "Disconnected"}
        </span>
        <h2>Shared storage</h2>
        {demo ? (
          <p>
            Demo media stays in this tab. Connect Supabase and sign in before
            linking Drive.
          </p>
        ) : info && !info.configured ? (
          <p>
            Add the server credentials and run the Drive migration described in
            the setup guide.
          </p>
        ) : (
          <p>
            One account holds the originals for both of you. Albums share
            references to the same files.
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {!info && notice && !demo && (
          <button onClick={() => location.reload()}>Retry</button>
        )}
        {info?.error && <p role="alert">{info.error}</p>}
        {info?.configured && (
          <>
            <dl>
              <dt>Account</dt>
              <dd>{info.email || "Not linked"}</dd>
              <dt>Storage used</dt>
              <dd>
                {sizeLabel(info.usage)}
                {info.limit && " of " + sizeLabel(info.limit)}
              </dd>
              <dt>Last sync</dt>
              <dd>
                {info.lastSync
                  ? new Date(info.lastSync).toLocaleString()
                  : "Not yet synced"}
              </dd>
              <dt>Root folder</dt>
              <dd>
                {info.root && info.connected ? (
                  info.owner ? (
                    <a
                      target="_blank"
                      rel="noreferrer"
                      href={
                        "https://drive.google.com/drive/folders/" +
                        encodeURIComponent(info.root)
                      }
                      className="inline-flex gap-2"
                    >
                      <FolderOpen size={19} />
                      Afterglow
                    </a>
                  ) : (
                    "Afterglow"
                  )
                ) : (
                  "—"
                )}
              </dd>
            </dl>
            {info.connected && (
              <div className="drive-actions">
                <button
                  className="action"
                  disabled={busy}
                  onClick={() => sync(false)}
                >
                  <RefreshCw size={16} />
                  Sync changes
                </button>
                <button disabled={busy} onClick={() => sync(true)}>
                  Check all files
                </button>
              </div>
            )}
            {info.owner ? (
              <div className="drive-actions">
                <form method="post" action="/api/drive/connect">
                  <button
                    className={info.connected ? "" : "action"}
                    disabled={busy}
                  >
                    {info.connected ? "Reconnect" : "Connect Google Drive"}
                  </button>
                </form>
                {info.connected && (
                  <button disabled={busy} onClick={() => ask(true)}>
                    Disconnect
                  </button>
                )}
              </div>
            ) : (
              <p>
                The designated owner manages the Google account and imports.
                Both partners can upload and sync.
              </p>
            )}
          </>
        )}
      </section>
      {info?.connected &&
        info.owner &&
        !info.error &&
        (info.picker && info.email ? (
          <Importer config={info.picker} email={info.email} />
        ) : (
          <p>
            Configure the Google Picker key and project number to import
            existing files.
          </p>
        ))}
      {confirm && (
        <Confirm
          title="Disconnect Drive"
          message="Both partners will lose media access until you reconnect the same account. Drive originals and Afterglow records will stay in place."
          close={() => ask(false)}
          confirm={disconnect}
        />
      )}
    </div>
  );
}
