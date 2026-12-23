import type { Collection } from "./memory";
export const kinds = [
  "letters",
  "journal_entries",
  "special_dates",
  "timeline_events",
] as const;
export type Kind = (typeof kinds)[number];
export type Entry = {
  id: string;
  kind: Kind;
  authorId: string;
  date: string;
  title: string;
  body: string;
  status?: "draft" | "delivered" | "read";
  readAt?: string;
  delivery?: string;
  mood?: string;
  attachments?: string[];
  yearly?: boolean;
  category?: string;
};
export type Person = {
  id: string;
  name: string;
  bio?: string;
  portrait?: string;
  format?: string;
};
export type Profile = Omit<Person, "id"> & { started?: string; cover?: string };
export type VaultOp = "protect" | "unlock" | "remove" | "lock";

export type Library = Collection & {
  demo: boolean;
  started?: string;
  cover?: string;
  pins: { id: string; title: string; unlocked: boolean }[];
  user: Person;
  partner?: Person;
  favourites: string[];
  entries: Entry[];
};
