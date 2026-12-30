export const CLINIC_TZ = "Asia/Karachi";

// Intl formatters are expensive to build; create each once and reuse it for every row.
const formatters = {
  time: new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit", timeZone: CLINIC_TZ }),
  dateTime: new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: CLINIC_TZ }),
  date: new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: CLINIC_TZ }),
  weekdayShort: new Intl.DateTimeFormat("en", { weekday: "short", timeZone: CLINIC_TZ }),
  dayMonth: new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone: CLINIC_TZ }),
  longDay: new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric", timeZone: CLINIC_TZ }),
  mediumDay: new Intl.DateTimeFormat("en", { weekday: "long", month: "short", day: "numeric", timeZone: CLINIC_TZ }),
  isoDay: new Intl.DateTimeFormat("en-CA", { timeZone: CLINIC_TZ }),
  dayNumber: new Intl.DateTimeFormat("en", { day: "numeric", timeZone: CLINIC_TZ }),
};

/** A clinic calendar day (YYYY-MM-DD) as a Date at local noon, safe to format in the clinic zone. */
export const clinicNoon = (isoDay: string) => new Date(`${isoDay}T12:00:00+05:00`);

/** The first instant of a clinic calendar day. */
export const clinicMidnight = (isoDay: string) => new Date(`${isoDay}T00:00:00+05:00`);
/** The clinic calendar day (YYYY-MM-DD) an instant falls on. */
export const clinicDayOf = (value: string | Date) => formatters.isoDay.format(new Date(value));
/** Hours since clinic midnight, e.g. 9.5 for 09:30. */
export const clinicHourOf = (value: string | Date) => {
  const shifted = new Date(new Date(value).getTime() + 5 * 3_600_000);
  return shifted.getUTCHours() + shifted.getUTCMinutes() / 60;
};
/** The API accepts bookings up to this many days ahead. */
export const BOOKING_HORIZON_DAYS = 365;

export const formatTime = (value: string | Date) => formatters.time.format(new Date(value));
export const formatDateTime = (value: string | Date) => formatters.dateTime.format(new Date(value));
export const formatDate = (value: string | Date) => formatters.date.format(new Date(value));
export const formatWeekdayShort = (isoDay: string) => formatters.weekdayShort.format(clinicNoon(isoDay));
export const formatDayMonth = (isoDay: string) => formatters.dayMonth.format(clinicNoon(isoDay));
export const formatLongDay = (isoDay: string) => formatters.longDay.format(clinicNoon(isoDay));
export const formatMediumDay = (isoDay: string) => formatters.mediumDay.format(clinicNoon(isoDay));
export const formatDayNumber = (value: string | Date) => formatters.dayNumber.format(new Date(value));
export const formatWeekdayOf = (value: string | Date) => formatters.weekdayShort.format(new Date(value));

/** Today's date in the clinic, as YYYY-MM-DD. */
export const clinicTodayIso = (offsetDays = 0) => formatters.isoDay.format(new Date(Date.now() + offsetDays * 86_400_000));

export const addDaysIso = (isoDay: string, delta: number) =>
  formatters.isoDay.format(new Date(clinicNoon(isoDay).getTime() + delta * 86_400_000));

export const statusLabel = (status: string) => {
  const text = status.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export function initials(name: string): string {
  const parts = name.replace(/^Dr\.?\s+/i, "").trim().split(/\s+/);
  return (
    parts
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "DR"
  );
}

export function newIdempotencyKey(prefix: string) {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Only same-site relative paths are accepted as a post-login destination. */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  return value;
}
