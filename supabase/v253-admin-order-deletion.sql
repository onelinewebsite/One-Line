-- One-Line v253 — hard delete an order only through the verified Admin Edge Function.
-- Run once in Supabase SQL Editor before deploying supabase/functions/admin-user
-- and the new website files. This migration itself does not delete any orders.
begin;

-- Direct browser deletes are forbidden for every logged-in/anonymous role.
-- Service-role writes remain available to existing checkout/enquiry functions.
revoke delete on public.orders, public.order_items from public, anon, authenticated;
grant delete on public.orders, public.order_items to service_role;
drop policy if exists "orders block direct browser deletion" on public.orders;
create policy "orders block direct browser deletion" on public.orders
  as restrictive for delete to anon, authenticated using (false);
drop policy if exists "order items block direct browser deletion" on public.order_items;
create policy "order items block direct browser deletion" on public.order_items
  as restrictive for delete to anon, authenticated using (false);

-- Durable retry list: only service-role code can see or process these storage paths.
-- Guest ID card photos have a random folder generated specifically for the order.
create table if not exists public.one_line_deleted_order_photo_cleanup (
  order_id uuid not null,
  path text not null,
  created_at timestamptz not null default now(),
  primary key (order_id, path)
);
alter table public.one_line_deleted_order_photo_cleanup enable row level security;
revoke all on public.one_line_deleted_order_photo_cleanup from public, anon, authenticated;
grant select, insert, delete on public.one_line_deleted_order_photo_cleanup to service_role;

create or replace function public.one_line_admin_delete_order(
  p_order_id uuid, p_actor_id uuid
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_guest boolean := false;
  v_paths text[] := array[]::text[];
begin
  -- The Edge Function supplies the verified Auth user ID, never a body-supplied actor.
  -- Lock the active admin profile so a concurrent role change cannot race the delete.
  perform 1 from public.profiles
    where id = p_actor_id and active = true and role = 'admin' for share;
  if not found then
    raise exception 'Admin authorization required.' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('deleted', false, 'alreadyMissing', true);
  end if;

  -- Only clean up the private, per-order uploads produced by guest ID card checkout.
  -- Registered customer photos and artwork can be referenced by other orders/carts.
  -- Do not remove shared or ambiguous objects, or catalogue images.
  v_guest := v_order.customer_id is null
    and coalesce(v_order.customer_name, '') = ''
    and coalesce(v_order.phone, '') = ''
    and exists (select 1 from public.order_items where order_id = p_order_id)
    and not exists (
      select 1 from public.order_items
      where order_id = p_order_id
        and coalesce(design_json->>'kind', '') <> 'id_card_order'
    );
  if v_guest then
    with refs as (
      select distinct substring(photo.ref from 15) as path
      from public.order_items i
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(i.design_json->'idCardFields') = 'array'
          then i.design_json->'idCardFields' else '[]'::jsonb end
      ) as field(value)
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(i.design_json->'idCardEntries') = 'array'
          then i.design_json->'idCardEntries' else '[]'::jsonb end
      ) as entry(value)
      cross join lateral (select entry.value->>(field.value->>'id') as ref) as photo
      where i.order_id = p_order_id and field.value->>'type' = 'image'
        and photo.ref ~* '^id-card-photo:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.]jpg$'
    ), folders as (
      select distinct split_part(path, '/', 1) as folder from refs
    ), exclusive_folders as (
      select f.folder from folders f
      where not exists (select 1 from public.customers c where c.id::text = f.folder)
        and not exists (
          select 1 from public.order_items i
          where i.order_id <> p_order_id
            and position('id-card-photo:' || f.folder || '/' in i.design_json::text) > 0
        )
        and not exists (
          select 1 from public.customer_carts c
          where position('id-card-photo:' || f.folder || '/' in c.items::text) > 0
        )
    )
    select coalesce(array_agg(r.path), array[]::text[]) into v_paths
    from refs r join exclusive_folders f on f.folder = split_part(r.path, '/', 1);

    insert into public.one_line_deleted_order_photo_cleanup(order_id, path)
    select p_order_id, unnest(v_paths) on conflict do nothing;
  end if;

  -- Remove only activity records specifically linked to this order, including
  -- the mirrored team/catalogue enquiry so it cannot reappear in the inbox.
  delete from public.customer_activity a
    where a.event_type in ('order_placed', 'team_design_enquiry', 'team_enquiry',
      'custom_catalog_enquiry', 'custom_catalogue_enquiry', 'catalog_enquiry', 'catalogue_enquiry')
      and (a.payload->>'orderId' = p_order_id::text
        or a.payload->>'order_id' = p_order_id::text
        or (a.customer_id is not distinct from v_order.customer_id
          and (a.payload->>'orderCode' = v_order.order_code
            or a.payload->>'order_code' = v_order.order_code)));

  -- FK cascades delete order_items (including ID card entries) and redemption
  -- links. Stock movement history is retained with a null order_id, per schema.
  -- No cancellation, stock adjustment, refund or redemption counter reset.
  delete from public.orders where id = p_order_id;
  return jsonb_build_object('deleted', true, 'alreadyMissing', false);
end;
$$;

revoke all on function public.one_line_admin_delete_order(uuid, uuid) from public, anon, authenticated;
grant execute on function public.one_line_admin_delete_order(uuid, uuid) to service_role;

commit;
