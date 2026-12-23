"use client";
import Script from "next/script";
import Image from "next/image";
import { useState } from "react";
import {
  DRIVE_SCOPE,
  folderType,
  mediaTypes,
  sizeLabel,
  type Candidate,
  type DriveStatus,
} from "@/types/drive";
import { message, post } from "./client";
import { useLibrary } from "../provider";
import { audioTypes } from "@/types/score";
type Page = {
  nextPageToken?: string;
  files: { id: string; mimeType: string }[];
};
export function Importer({
  config,
  email,
  onAudio,
  audioFolder,
}: {
  audioFolder?: string;
  onAudio?: () => Promise<void>;
  config: NonNullable<DriveStatus["picker"]>;
  email: string;
}) {
  const [identity, setIdentity] = useState(false),
    [picker, setPicker] = useState(false);
  const [items, setItems] = useState<Candidate[]>([]),
    [selected, select] = useState<string[]>([]);
  const [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const { refresh } = useLibrary();
  function failed() {
    setBusy(false);
    setNotice(
      "Picker could not open. Check your Google account, popup settings and Picker configuration.",
    );
  }
  async function inspect(ids: string[]) {
    if (onAudio) {
      try {
        await onAudio();
      } catch (e) {
        setNotice(message(e));
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    setItems([]);
    select([]);
    const seen = new Set<string>();
    const candidates: Candidate[] = [];
    const queue = [...ids];
    try {
      while (queue.length) {
        const batch = queue.splice(0, 8).filter((id) => {
          if (seen.has(id)) return false;
          seen.add(id);
          return true;
        });
        if (!batch.length) continue;
        setNotice("Checking " + seen.size + " authorised items…");
        const info = await post<Candidate[]>({ type: "preview", ids: batch });
        for (const item of info) {
          if (item.mimeType !== folderType) {
            candidates.push(item);
            continue;
          }
          let page: string | undefined;
          do {
            const result: Page = await post<Page>({
              type: "children",
              id: item.id,
              page,
            });
            queue.push(...result.files.map((f) => f.id));
            page = result.nextPageToken;
          } while (page);
        }
      }
      setItems(candidates);
      select(
        candidates.filter((x) => !x.duplicate && !x.problem).map((x) => x.id),
      );
      setNotice(
        candidates.length
          ? "Review the selected files before sharing them with your partner."
          : "No accessible media in this selection. Select individual files in Picker to authorise them.",
      );
    } catch (e) {
      setNotice(message(e));
    } finally {
      setBusy(false);
    }
  }
  function open() {
    setBusy(true);
    setNotice("");
    try {
      // The owner obtains a transient Picker grant directly from Google. The
      // server's shared Drive credential is never returned to either browser.
      google.accounts.oauth2
        .initTokenClient({
          client_id: config.clientId,
          scope: DRIVE_SCOPE,
          include_granted_scopes: false,
          login_hint: email,
          error_callback: failed,
          callback: (auth) => {
            if (!auth.access_token) {
              failed();
              return;
            }
            try {
              const p = google.picker;
              const view = new p.DocsView(p.ViewId.DOCS)
                .setMode(p.DocsViewMode.LIST)
                .setIncludeFolders(!onAudio)
                .setSelectFolderEnabled(!onAudio)
                .setMimeTypes(
                  onAudio
                    ? audioTypes.join(",")
                    : [...mediaTypes, folderType].join(","),
                );
              if (onAudio && audioFolder) view.setParent(audioFolder);
              new p.PickerBuilder()
                .setAppId(config.project)
                .setDeveloperKey(config.key)
                .setOAuthToken(auth.access_token)
                .setOrigin(location.origin)
                .addView(view)
                .enableFeature(p.Feature.MULTISELECT_ENABLED)
                .setCallback((data) => {
                  if (data.action === p.Action.CANCEL) setBusy(false);
                  if (data.action === p.Action.PICKED)
                    void inspect(
                      (data.docs || [])
                        .map((doc) => doc.id)
                        .filter((id): id is string => !!id),
                    );
                })
                .build()
                .setVisible(true);
            } catch {
              failed();
            }
          },
        })
        .requestAccessToken({ prompt: "" });
    } catch {
      failed();
    }
  }
  async function save() {
    setBusy(true);
    let count = 0;
    try {
      for (const id of selected) {
        setNotice("Importing " + (count + 1) + " of " + selected.length + "…");
        const { result } = await post<{ result: string }>({
          type: "import",
          id,
        });
        setItems((old) =>
          old.map((item) =>
            item.id === id
              ? {
                  ...item,
                  problem: result === "added" ? "Imported" : "Already saved",
                }
              : item,
          ),
        );
        select((list) => list.filter((x) => x !== id));
        count++;
      }
      setNotice(
        "Import complete. " +
          count +
          " files checked. No originals were copied.",
      );
    } catch (e) {
      setNotice(message(e));
    } finally {
      if (count) await refresh();
      setBusy(false);
    }
  }
  return (
    <section className="drive-section">
      <Script
        src="https://accounts.google.com/gsi/client"
        onReady={() => setIdentity(true)}
        onError={failed}
      />
      <Script
        src="https://apis.google.com/js/api.js"
        onReady={() =>
          gapi.load("picker", {
            callback: () => setPicker(true),
            onerror: failed,
          })
        }
        onError={failed}
      />
      {!onAudio && <h2>Import from Drive</h2>}
      <p>
        {onAudio ? (
          "Select audio already in the Soundtracks folder to grant access."
        ) : (
          <>
            Choose files as {email}. Folders include only files already
            authorised for Afterglow. Select any missing photos or videos
            individually.
          </>
        )}
      </p>
      <button
        className="action"
        disabled={busy || !identity || !picker}
        onClick={open}
      >
        Choose from Drive
      </button>
      {notice && <p role="status">{notice}</p>}
      <div className="candidate-list">
        {items.map((item) => (
          <label key={item.id}>
            <input
              type="checkbox"
              disabled={busy || !!item.problem || item.duplicate}
              checked={selected.includes(item.id)}
              onChange={(e) =>
                select(
                  e.target.checked
                    ? [...selected, item.id]
                    : selected.filter((x) => x !== item.id),
                )
              }
            />
            {!item.problem && (
              <Image
                unoptimized
                width={64}
                height={64}
                className="size-16 shrink-0 object-cover"
                alt=""
                src={"/api/drive/preview/" + encodeURIComponent(item.id)}
                onError={(e) => {
                  e.currentTarget.hidden = true;
                }}
              />
            )}
            <span className="min-w-0 wrap-anywhere">
              {item.name}
              <small>
                {item.problem ||
                  (item.duplicate
                    ? "Already in collection"
                    : [item.mimeType, sizeLabel(item.size), item.date].join(
                        " · ",
                      ))}
              </small>
            </span>
          </label>
        ))}
      </div>
      {!!selected.length && (
        <button disabled={busy} className="action" onClick={save}>
          Import {selected.length} selected
        </button>
      )}
    </section>
  );
}
