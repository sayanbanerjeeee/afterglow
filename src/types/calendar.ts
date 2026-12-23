import type { Entry } from "./library";
export function localDay(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
export function days(a: string, b: string) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}
export function nextDate(date: string, today: string, anniversary = false) {
  if (date > today || (!anniversary && date === today)) return date;
  function occurrence(year: number) {
    const target = year + date.slice(4);
    return new Date(target).toISOString().startsWith(target)
      ? target
      : year + "-02-28";
  }
  const year = +today.slice(0, 4);
  const next = occurrence(year);
  return next >= today && next > date ? next : occurrence(year + 1);
}
export function occasions(entries: Entry[], today: string, start?: string) {
  const dates = entries
    .filter((x) => x.kind === "special_dates")
    .map((e) => ({ ...e, next: e.yearly ? nextDate(e.date, today) : e.date }));
  if (start)
    dates.push({
      id: "anniversary",
      kind: "special_dates",
      authorId: "",
      date: start,
      next: nextDate(start, today, true),
      title: "Our anniversary",
      body: "",
      yearly: true,
      category: "Anniversary",
    });
  return dates.sort((a, b) => a.next.localeCompare(b.next));
}
export function countdown(n: number) {
  return n === 0 ? "Today" : n === 1 ? "Tomorrow" : n + " days away";
}
