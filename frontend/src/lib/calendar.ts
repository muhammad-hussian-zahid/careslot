import type { Appointment } from "@/lib/types";

const stamp = (value: string | Date) => new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, "");
const escapeText = (value: string) => value.replace(/([\\;,])/g, "\\$1").replace(/\r?\n/g, "\\n");

/** Downloads an .ics file, which phone and desktop calendars open directly. */
export function addToCalendar(appointment: Appointment, doctorName: string) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CareSlot//Appointments//EN",
    "BEGIN:VEVENT",
    `UID:careslot-${appointment.id}@careslot`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(appointment.starts_at)}`,
    `DTEND:${stamp(appointment.ends_at)}`,
    `SUMMARY:${escapeText(`Clinic visit with ${doctorName}`)}`,
    "DESCRIPTION:Change or cancel online up to 2 hours before the visit.",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Clinic visit",
    "TRIGGER:-PT2H",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `careslot-visit-${appointment.id}.ics`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
