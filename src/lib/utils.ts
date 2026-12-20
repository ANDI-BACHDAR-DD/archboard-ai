import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const dateTime = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
export const formatDateTime = (d: Date | string) => dateTime.format(new Date(d));

const relative = new Intl.RelativeTimeFormat("id-ID", { numeric: "auto" });
/** "5 menit yang lalu", "kemarin". Falls back to a date after a week. */
export function formatAgo(d: Date | string, now = new Date()): string {
  const seconds = Math.round((new Date(d).getTime() - now.getTime()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return "baru saja";
  if (abs < 3600) return relative.format(Math.round(seconds / 60), "minute");
  if (abs < 86_400) return relative.format(Math.round(seconds / 3600), "hour");
  if (abs < 7 * 86_400) return relative.format(Math.round(seconds / 86_400), "day");
  return dateTime.format(new Date(d));
}
