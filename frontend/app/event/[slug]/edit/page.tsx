import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { EditEventForm, type EditableImage } from "@/components/event/edit-event-form";
import { Container } from "@/components/ui/container";
import { zoned } from "@/lib/format";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Edit event",
  robots: { index: false, follow: false },
};

function localInput(iso: string | null) {
  if (!iso) return "";
  const when = zoned(iso);
  return `${when.key}T${when.time}`;
}

export default async function EditEventPage({ params }: { params: { slug: string } }) {
  const supabase = createSupabaseServerClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect(`/login?next=/event/${params.slug}/edit`);

  const { data: event, error } = await supabase
    .from("events")
    .select("*")
    .eq("slug", params.slug)
    .maybeSingle();
  if (error) throw new Error(`Could not load event: ${error.message}`);
  if (!event || event.user_id !== auth.user.id || event.source !== "host") notFound();

  const { data: photos } = await supabase
    .from("event_images")
    .select("id, url, storage_path, sort_order")
    .eq("event_id", event.id)
    .order("sort_order", { ascending: true });

  const images: EditableImage[] = (photos ?? [])
    .filter((photo) => typeof photo.url === "string")
    .map((photo) => ({
      id: photo.id,
      url: photo.url,
      storagePath: typeof photo.storage_path === "string" ? photo.storage_path : null,
      sortOrder: typeof photo.sort_order === "number" ? photo.sort_order : 0,
    }));

  if (images.length === 0 && typeof event.poster_url === "string" && event.poster_url) {
    images.push({ id: "", url: event.poster_url, storagePath: null, sortOrder: 0 });
  }

  return (
    <Container className="pb-20 pt-[calc(var(--header-h)+36px)]">
      <EditEventForm
        event={{
          id: event.id,
          slug: event.slug,
          title: event.title ?? "",
          description: event.description ?? "",
          category: event.category ?? "Community",
          venue: event.venue ?? "",
          address: event.address ?? "",
          placeName: event.city ?? "",
          placeLabel: event.place_label ?? event.address ?? event.city ?? "",
          lat: Number(event.lat),
          lng: Number(event.lng),
          placeId: event.place_id ?? null,
          startAt: localInput(event.start_at),
          endAt: event.end_at ? localInput(event.end_at) : "",
          price: event.price_info ?? "",
          age: event.age_restriction ?? "",
          ticketUrl: event.external_ticket_url ?? "",
          images,
        }}
      />
    </Container>
  );
}
