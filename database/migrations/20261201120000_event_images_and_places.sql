-- Extra photos live in their own table so each picture can be ordered and deleted
-- without rewriting a JSON blob on the event. poster_url stays the card thumbnail.
alter table public.events
  add column if not exists place_id text,
  add column if not exists place_label text;

create table if not exists public.event_images (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  url text not null,
  storage_path text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists event_images_event_sort_idx
  on public.event_images (event_id, sort_order);

alter table public.event_images enable row level security;

drop policy if exists "Signed-in users read event images" on public.event_images;
create policy "Signed-in users read event images" on public.event_images
  for select to authenticated
  using (
    exists (
      select 1 from public.events
      where events.id = event_id
        and (events.status = 'approved' or events.user_id = auth.uid())
    )
  );

drop policy if exists "Hosts add images to their events" on public.event_images;
create policy "Hosts add images to their events" on public.event_images
  for insert to authenticated
  with check (
    exists (
      select 1 from public.events
      where events.id = event_id
        and events.user_id = auth.uid()
    )
  );

drop policy if exists "Hosts delete images from their events" on public.event_images;
create policy "Hosts delete images from their events" on public.event_images
  for delete to authenticated
  using (
    exists (
      select 1 from public.events
      where events.id = event_id
        and events.user_id = auth.uid()
    )
  );

grant select, insert, delete on public.event_images to authenticated;
grant all on public.event_images to service_role;
