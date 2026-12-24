"use client";

import { cn } from "@/lib/utils";

export const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export type WeeklyHour = { weekday: number; enabled: boolean; start_time: string; end_time: string };
export type AvailabilityRule = { weekday: number; start_time: string; end_time: string };

export function defaultWeeklyHours(weekdaysOpen: boolean): WeeklyHour[] {
  return WEEKDAY_NAMES.map((_, weekday) => ({
    weekday,
    enabled: weekdaysOpen && weekday < 5,
    start_time: "09:00",
    end_time: "17:00",
  }));
}

/** Merges saved rules from the API into a full Monday–Sunday list. */
export function hoursFromRules(rules: AvailabilityRule[]): WeeklyHour[] {
  return defaultWeeklyHours(false).map((day) => {
    const saved = rules.find((rule) => rule.weekday === day.weekday);
    return saved ? { ...day, enabled: true, start_time: saved.start_time.slice(0, 5), end_time: saved.end_time.slice(0, 5) } : day;
  });
}

export function rulesFromHours(hours: WeeklyHour[]): AvailabilityRule[] {
  return hours.filter((day) => day.enabled).map(({ weekday, start_time, end_time }) => ({ weekday, start_time, end_time }));
}

/** Returns a message for the first problem, or null when the hours can be saved. */
export function validateWeeklyHours(hours: WeeklyHour[]): string | null {
  const open = hours.filter((day) => day.enabled);
  if (!open.length) return "Open at least one day of the week.";
  const bad = open.find((day) => !day.start_time || !day.end_time || day.end_time <= day.start_time);
  return bad ? `${WEEKDAY_NAMES[bad.weekday]} closes before it opens. Set a later end time.` : null;
}

export function WeeklyHoursEditor({
  value,
  onChange,
  idPrefix,
  disabled = false,
}: {
  value: WeeklyHour[];
  onChange: (next: WeeklyHour[]) => void;
  idPrefix: string;
  disabled?: boolean;
}) {
  const update = (weekday: number, changes: Partial<WeeklyHour>) =>
    onChange(value.map((day) => (day.weekday === weekday ? { ...day, ...changes } : day)));

  return (
    <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl bg-card">
      {value.map((day) => {
        const name = WEEKDAY_NAMES[day.weekday];
        const invalid = day.enabled && Boolean(day.start_time && day.end_time) && day.end_time <= day.start_time;
        const errorId = `${idPrefix}-${day.weekday}-error`;
        return (
          <li key={day.weekday} className="px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
              <label className="flex min-h-11 shrink-0 grow basis-36 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={day.enabled}
                  disabled={disabled}
                  onChange={(event) => update(day.weekday, { enabled: event.target.checked })}
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className="relative h-6 w-10 shrink-0 rounded-full bg-secondary transition-colors duration-200 ease-smooth after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform after:duration-300 after:ease-expo peer-checked:bg-primary peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-disabled:opacity-50"
                />
                <span className="text-sm font-semibold text-foreground">{name}</span>
                <span className="text-sm text-muted-foreground sm:hidden">{day.enabled ? "" : "Closed"}</span>
              </label>

              <div className={cn("flex min-w-0 grow basis-60 items-center gap-2", !day.enabled && "opacity-45")}>
                <TimeField
                  label={`${name} opens`}
                  value={day.start_time}
                  disabled={disabled || !day.enabled}
                  invalid={invalid}
                  describedBy={invalid ? errorId : undefined}
                  onChange={(start_time) => update(day.weekday, { start_time })}
                />
                <span aria-hidden="true" className="text-sm text-muted-foreground">
                  to
                </span>
                <TimeField
                  label={`${name} closes`}
                  value={day.end_time}
                  disabled={disabled || !day.enabled}
                  invalid={invalid}
                  describedBy={invalid ? errorId : undefined}
                  onChange={(end_time) => update(day.weekday, { end_time })}
                />
              </div>
            </div>
            {invalid && (
              <p id={errorId} className="mt-1.5 text-sm font-medium text-destructive">
                Closing time must be after opening time.
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function TimeField({
  label,
  value,
  disabled,
  invalid,
  describedBy,
  onChange,
}: {
  label: string;
  value: string;
  disabled: boolean;
  invalid: boolean;
  describedBy?: string;
  onChange: (value: string) => void;
}) {
  return (
    <input
      type="time"
      aria-label={label}
      value={value}
      disabled={disabled}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      onChange={(event) => onChange(event.target.value)}
      className={cn(
        "h-11 min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 text-sm tabular-nums text-foreground transition-colors focus-visible:border-primary focus-visible:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25 disabled:cursor-not-allowed",
        invalid && "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/25",
      )}
    />
  );
}
