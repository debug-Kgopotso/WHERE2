"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { CATEGORIES } from "@/lib/categories";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { MonoLabel } from "@/components/ui/mono-label";

export type EditableImage = { id: string; url: string; storagePath: string | null; sortOrder: number };

type Place = { name: string; label: string; lat: number; lng: number; placeId?: string };

type EditableEvent = {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  venue: string;
  address: string;
  placeName: string;
  placeLabel: string;
  lat: number;
  lng: number;
  placeId: string | null;
  startAt: string;
  endAt: string;
  price: string;
  age: string;
  ticketUrl: string;
  images: EditableImage[];
};

const MAX_SUPPORTING = 12;

async function compressImage(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Choose a JPEG, PNG, or WebP image.");
  }
  if (file.size > 10 * 1024 * 1024) throw new Error("Choose an image smaller than 10 MB.");

  const image = await createImageBitmap(file);
  const scale = Math.min(1, 800 / image.width, 600 / image.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser could not process the image.");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();

  for (const quality of [0.8, 0.68, 0.56, 0.44]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", quality),
    );
    if (blob && blob.size <= 512 * 1024) return blob;
  }
  throw new Error("This image could not be compressed below 512 KB. Choose a simpler image.");
}

export function EditEventForm({ event }: { event: EditableEvent }) {
  const router = useRouter();
  const [title, setTitle] = useState(event.title);
  const [description, setDescription] = useState(event.description);
  const [category, setCategory] = useState(event.category);
  const [venue, setVenue] = useState(event.venue);
  const [address, setAddress] = useState(event.address);
  const [query, setQuery] = useState(event.placeName);
  const [place, setPlace] = useState<Place | null>({
    name: event.placeName,
    label: event.placeLabel,
    lat: event.lat,
    lng: event.lng,
    placeId: event.placeId ?? undefined,
  });
  const [places, setPlaces] = useState<Place[]>([]);
  const [startAt, setStartAt] = useState(event.startAt);
  const [endAt, setEndAt] = useState(event.endAt);
  const [price, setPrice] = useState(event.price);
  const [ageRestriction, setAgeRestriction] = useState(event.age);
  const [ticketUrl, setTicketUrl] = useState(event.ticketUrl);
  const [thumbnail, setThumbnail] = useState<EditableImage | null>(event.images[0] ?? null);
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [kept, setKept] = useState(event.images.slice(1));
  const [additions, setAdditions] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (query.trim().length < 2 || place?.name === query) {
      setPlaces([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const near = place ? `&nearLat=${place.lat}&nearLng=${place.lng}` : "";
        const response = await fetch(`/api/locations?q=${encodeURIComponent(query.trim())}${near}`, {
          signal: controller.signal,
        });
        const body = (await response.json()) as { places?: Place[]; error?: string };
        if (response.status === 404) {
          setPlaces([]);
          return;
        }
        if (!response.ok) throw new Error(body.error ?? "Location search failed.");
        setPlaces(body.places ?? []);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setPlaces([]);
        setErrorMessage(error instanceof Error ? error.message : "Location search failed.");
      }
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, place]);

  async function save(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    setErrorMessage("");
    if (!place) {
      setErrorMessage("Choose a result from the location search.");
      return;
    }
    if (!thumbnail && !thumbnailFile) {
      setErrorMessage("Keep or choose a thumbnail.");
      return;
    }
    if (kept.length + additions.length > MAX_SUPPORTING) {
      setErrorMessage(`An event can have up to ${MAX_SUPPORTING} supporting photos.`);
      return;
    }
    if (endAt && new Date(endAt).getTime() <= new Date(startAt).getTime()) {
      setErrorMessage("The end time must be after the start time.");
      return;
    }
    let safeTicketUrl = "";
    if (ticketUrl.trim()) {
      try {
        const parsed = new URL(ticketUrl);
        if ((parsed.protocol !== "https:" && parsed.protocol !== "http:") || parsed.username || parsed.password) {
          throw new Error("invalid");
        }
        safeTicketUrl = parsed.toString();
      } catch {
        setErrorMessage("Enter a valid public event or ticket-information URL.");
        return;
      }
    }

    setBusy(true);
    const uploadedPaths: string[] = [];
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!userData.user) throw new Error("Sign in before editing an event.");
      const userId = userData.user.id;

      async function storeFile(file: File) {
        const compressed = await compressImage(file);
        const path = `${userId}/${crypto.randomUUID()}.webp`;
        const { error: uploadError } = await supabase.storage.from("event-images").upload(path, compressed, {
          contentType: "image/webp",
          cacheControl: "31536000",
          upsert: false,
        });
        if (uploadError) throw uploadError;
        uploadedPaths.push(path);
        const { data: publicUrl } = supabase.storage.from("event-images").getPublicUrl(path);
        return { url: publicUrl.publicUrl, storage_path: path };
      }

      const uploadedThumb = thumbnailFile ? await storeFile(thumbnailFile) : null;
      const stored = [];
      for (const file of additions) stored.push(await storeFile(file));

      const removed = event.images.slice(1).filter((image) => image.id && !kept.some((photo) => photo.id === image.id));
      if (removed.length > 0) {
        const { error: deleteError } = await supabase
          .from("event_images")
          .delete()
          .in("id", removed.map((image) => image.id));
        if (deleteError) throw deleteError;
        const paths = removed.map((image) => image.storagePath).filter((path): path is string => Boolean(path));
        if (paths.length > 0) {
          const { error: storageError } = await supabase.storage.from("event-images").remove(paths);
          if (storageError) console.error("Could not remove a stored event photo.", storageError.message);
        }
      }

      if (uploadedThumb) {
        const { error: thumbError } = await supabase.from("event_images").insert({
          event_id: event.id,
          url: uploadedThumb.url,
          storage_path: uploadedThumb.storage_path,
          sort_order: 0,
        });
        if (thumbError) throw thumbError;
        const previous = event.images[0];
        if (previous?.id) {
          const { error: deleteThumbError } = await supabase.from("event_images").delete().eq("id", previous.id);
          if (deleteThumbError) throw deleteThumbError;
          if (previous.storagePath) {
            const { error: storageError } = await supabase.storage.from("event-images").remove([previous.storagePath]);
            if (storageError) console.error("Could not remove the previous thumbnail.", storageError.message);
          }
        }
      }

      const nextSort = kept.reduce((max, image) => Math.max(max, image.sortOrder), 0) + 1;
      if (stored.length > 0) {
        const { error: insertError } = await supabase.from("event_images").insert(
          stored.map((photo, index) => ({
            event_id: event.id,
            url: photo.url,
            storage_path: photo.storage_path,
            sort_order: Math.max(nextSort, 1) + index,
          })),
        );
        if (insertError) throw insertError;
      }

      const legacy = kept.find((image) => !image.id);
      if (legacy) {
        const { error: legacyError } = await supabase.from("event_images").insert({
          event_id: event.id,
          url: legacy.url,
          storage_path: legacy.storagePath,
          sort_order: Math.max(nextSort, 1),
        });
        if (legacyError) throw legacyError;
      }
      if (!uploadedThumb && thumbnail && !thumbnail.id) {
        const { error: legacyThumbError } = await supabase.from("event_images").insert({
          event_id: event.id,
          url: thumbnail.url,
          storage_path: thumbnail.storagePath,
          sort_order: 0,
        });
        if (legacyThumbError) throw legacyThumbError;
      }

      const posterUrl = uploadedThumb?.url ?? thumbnail?.url ?? null;
      const { error: updateError } = await supabase
        .from("events")
        .update({
          title: title.trim(),
          description: description.trim(),
          category,
          venue: venue.trim(),
          address: address.trim() || place.label,
          city: place.name,
          lat: place.lat,
          lng: place.lng,
          place_id: place.placeId ?? null,
          place_label: place.label,
          start_at: new Date(startAt).toISOString(),
          end_at: endAt ? new Date(endAt).toISOString() : null,
          price_info: price.trim() || "See event listing",
          age_restriction: ageRestriction.trim() || null,
          external_ticket_url: safeTicketUrl || null,
          poster_url: posterUrl,
        })
        .eq("id", event.id);
      if (updateError) throw updateError;

      router.push(`/event/${event.slug}`);
      router.refresh();
    } catch (error) {
      if (uploadedPaths.length > 0) {
        const supabase = createSupabaseBrowserClient();
        await supabase.storage.from("event-images").remove(uploadedPaths);
      }
      setErrorMessage(error instanceof Error ? error.message : "Could not save the event.");
    } finally {
      setBusy(false);
    }
  }

  async function removeEvent() {
    if (!window.confirm("Delete this event and its photos? This cannot be undone.")) return;
    setBusy(true);
    setErrorMessage("");
    try {
      const supabase = createSupabaseBrowserClient();
      const paths = event.images.map((image) => image.storagePath).filter((path): path is string => Boolean(path));
      if (paths.length > 0) await supabase.storage.from("event-images").remove(paths);
      const { error } = await supabase.from("events").delete().eq("id", event.id);
      if (error) throw error;
      router.push("/");
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not delete the event.");
      setBusy(false);
    }
  }

  const categories = CATEGORIES.filter((item) => item !== "All");

  return (
    <section className="mx-auto max-w-3xl">
      <MonoLabel>Your event</MonoLabel>
      <h1 className="mt-3 font-display text-[clamp(48px,7vw,80px)] font-black leading-[0.95] tracking-[-0.03em]">
        Edit this event.
      </h1>
      <p className="mt-4 max-w-xl text-sm leading-relaxed text-ink-muted">
        Changes show on the event page as soon as you save. The thumbnail is the photo on the board. Supporting photos stay on the event page.
      </p>
      <form className="mt-9 space-y-5" onSubmit={save}>
        <Field label="Event title">
          <input required maxLength={160} value={title} onChange={(input) => setTitle(input.target.value)} />
        </Field>
        <Field label="Description">
          <textarea required maxLength={5000} rows={5} value={description} onChange={(input) => setDescription(input.target.value)} />
        </Field>
        <Field label="Category">
          <select required value={category} onChange={(input) => setCategory(input.target.value)}>
            {categories.map((item) => <option key={item}>{item}</option>)}
          </select>
        </Field>
        <Field label="Venue name">
          <input required maxLength={200} value={venue} onChange={(input) => setVenue(input.target.value)} />
        </Field>
        <div>
          <span id="edit-place-label" className="mb-2 block font-mono text-[11px] uppercase tracking-[0.08em]">
            City, town, or place
          </span>
          <input
            aria-labelledby="edit-place-label"
            required
            autoComplete="off"
            value={query}
            onChange={(input) => {
              setQuery(input.target.value);
              setPlace(null);
            }}
            className="h-12 w-full rounded-2xl border border-line bg-surface px-4 outline-none focus:border-ember"
          />
          {places.length > 0 && (
            <ul className="mt-2 max-h-56 overflow-auto rounded-2xl border border-line bg-surface">
              {places.map((item) => (
                <li key={`${item.lat}-${item.lng}-${item.label}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setPlace(item);
                      setQuery(item.name);
                      setAddress(item.label);
                      setPlaces([]);
                    }}
                    className="w-full px-4 py-3 text-left hover:bg-bg"
                  >
                    <span className="block font-semibold">{item.name}</span>
                    <span className="mt-1 block text-xs text-ink-muted">{item.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {place && <span className="mt-2 block text-xs text-sage">Selected: {place.label}</span>}
        </div>
        <Field label="Street address or venue details">
          <input maxLength={300} value={address} onChange={(input) => setAddress(input.target.value)} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Starts">
            <input required type="datetime-local" value={startAt} onChange={(input) => setStartAt(input.target.value)} />
          </Field>
          <Field label="Ends (optional)">
            <input type="datetime-local" value={endAt} onChange={(input) => setEndAt(input.target.value)} />
          </Field>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Price information">
            <input maxLength={100} value={price} onChange={(input) => setPrice(input.target.value)} />
          </Field>
          <Field label="Age restriction">
            <input maxLength={80} value={ageRestriction} onChange={(input) => setAgeRestriction(input.target.value)} />
          </Field>
        </div>
        <Field label="Third-party event or ticket information URL (optional)">
          <input type="url" maxLength={2000} value={ticketUrl} onChange={(input) => setTicketUrl(input.target.value)} />
        </Field>
        <div>
          <span className="mb-2 block font-mono text-[11px] uppercase tracking-[0.08em]">Thumbnail</span>
          {thumbnail && (
            <div className="relative h-40 w-40 overflow-hidden rounded-2xl border border-line bg-bg">
              <Image src={thumbnail.url} alt="" fill unoptimized sizes="160px" className="object-cover" />
            </div>
          )}
          <label className="mt-4 block">
            <span className="mb-2 block text-sm text-ink-muted">
              {thumbnail ? "Replace the thumbnail." : "Choose a thumbnail."} This photo is the one on the board.
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(input) => setThumbnailFile(input.target.files?.[0] ?? null)}
              className="file:mr-3 file:rounded-full file:border-0 file:bg-sage-soft file:px-4 file:py-2 file:font-semibold file:text-sage"
            />
            {thumbnailFile && <span className="mt-2 block text-xs text-ink-muted">{thumbnailFile.name}</span>}
          </label>
        </div>
        <div>
          <span className="mb-2 block font-mono text-[11px] uppercase tracking-[0.08em]">Supporting photos</span>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
            {kept.map((image) => (
              <div key={image.id || image.url} className="relative aspect-square overflow-hidden rounded-2xl border border-line bg-bg">
                <Image src={image.url} alt="" fill unoptimized sizes="120px" className="object-cover" />
                <button
                  type="button"
                  onClick={() => setKept((current) => current.filter((item) => item !== image))}
                  className="absolute right-1 top-1 rounded-full bg-near-black/80 px-2 py-1 text-[11px] font-semibold text-bone"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
          <label className="mt-4 block">
            <span className="mb-2 block text-sm text-ink-muted">Add supporting photos. Up to {MAX_SUPPORTING} on the event page.</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(input) => {
                const room = MAX_SUPPORTING - kept.length;
                setAdditions(Array.from(input.target.files ?? []).slice(0, Math.max(room, 0)));
              }}
              className="file:mr-3 file:rounded-full file:border-0 file:bg-sage-soft file:px-4 file:py-2 file:font-semibold file:text-sage"
            />
            {additions.length > 0 && <span className="mt-2 block text-xs text-ink-muted">{additions.length} new selected</span>}
          </label>
        </div>
        {errorMessage && <p role="alert" className="text-sm text-error">{errorMessage}</p>}
        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={busy}
            className="h-12 rounded-full bg-ember px-5 font-semibold text-near-black disabled:opacity-60"
          >
            {busy ? "Saving…" : "Save changes"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void removeEvent()}
            className="h-12 rounded-full border border-line px-5 font-semibold text-error disabled:opacity-60"
          >
            Delete event
          </button>
        </div>
      </form>
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block font-mono text-[11px] uppercase tracking-[0.08em]">{label}</span>
      <span className="block [&>input]:h-12 [&>input]:w-full [&>input]:rounded-2xl [&>input]:border [&>input]:border-line [&>input]:bg-surface [&>input]:px-4 [&>input]:outline-none [&>input]:focus:border-ember [&>textarea]:w-full [&>textarea]:rounded-2xl [&>textarea]:border [&>textarea]:border-line [&>textarea]:bg-surface [&>textarea]:p-4 [&>textarea]:outline-none [&>textarea]:focus:border-ember [&>select]:h-12 [&>select]:w-full [&>select]:rounded-2xl [&>select]:border [&>select]:border-line [&>select]:bg-surface [&>select]:px-4">
        {children}
      </span>
    </label>
  );
}
