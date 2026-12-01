-- Visitors can read approved events without an account.
-- Posting, editing, and deleting stay limited to the signed-in host.

drop policy if exists "Approved events are public" on public.events;
create policy "Approved events are public" on public.events
  for select to anon, authenticated
  using (status = 'approved' or auth.uid() = user_id);

drop policy if exists "Anyone can read images for approved events" on public.event_images;
create policy "Anyone can read images for approved events" on public.event_images
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.events
      where events.id = event_images.event_id
        and (events.status = 'approved' or events.user_id = auth.uid())
    )
  );

grant select on public.event_images to anon;
