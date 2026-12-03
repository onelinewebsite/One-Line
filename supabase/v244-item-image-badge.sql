-- Optional storefront label, shared by all images/variants of each item.
-- Run once in Supabase SQL Editor before uploading the updated website files.
begin;
alter table public.products
  add column if not exists badge_text text not null default '' check (char_length(badge_text) <= 50);
alter table public.custom_catalog_items
  add column if not exists badge_text text not null default '' check (char_length(badge_text) <= 50);
notify pgrst, 'reload schema';
commit;
