import { DoctorBooking } from "@/components/doctor-booking";

export default async function DoctorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ at?: string | string[] }>;
}) {
  const [{ id }, { at }] = await Promise.all([params, searchParams]);
  return <DoctorBooking id={id} initialSlot={typeof at === "string" ? at : undefined} />;
}
