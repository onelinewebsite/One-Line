-- Run once before deploying v249. No existing rows or Storage files are changed.
begin;
create or replace function public.catalogue_unused_r2_keys(p_keys text[])
returns text[]
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  k text; filename text; tbl text; used boolean; allowed text[] := array[]::text[];
begin
  if not public.has_role(array['admin','management']::text[]) then
    raise exception 'Catalogue cleanup requires an active admin or management account' using errcode='42501';
  end if;
  if p_keys is null or cardinality(p_keys)>25 then
    raise exception 'Maximum 25 keys per check' using errcode='22023';
  end if;
  foreach k in array p_keys loop
    if k is null or k !~* '^(catalog|categories|variants|products|products/card-images|custom-catalog/(categories|items|card-images|variants|kids-uniform|bulk-variants))/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|gif|avif)$' then
      raise exception 'Invalid catalogue image key' using errcode='22023';
    end if;
    filename := split_part(k,'/',array_length(string_to_array(k,'/'),1));
    used := false;
    -- Compare the immutable UUID filename, not the host, to detect old Supabase URLs,
    -- relative /media URLs, and nested variant/order/cart JSON. Conservative: false
    -- positives retain a file rather than risk deleting a referenced image.
    foreach tbl in array array['categories','subcategories','products','product_variants',
      'custom_catalog_categories','custom_catalog_items','custom_catalog_fabrics',
      'custom_sportswear_fabrics','custom_sportswear_types','custom_print_types',
      'store_settings','print_types','delivery_methods','orders','order_items',
      'customer_carts','customer_activity','b2b_item_prices'] loop
      if to_regclass('public.'||tbl) is null then
        if tbl in ('custom_print_types','b2b_item_prices') then continue; end if;
        raise exception 'Missing reference table: %',tbl;
      end if;
      execute format('select exists(select 1 from public.%I t where strpos(lower(to_jsonb(t)::text),lower($1))>0)',tbl)
        into used using filename;
      exit when used;
    end loop;
    if not used then allowed := array_append(allowed,k); end if;
  end loop;
  return allowed;
end;
$$;
revoke all on function public.catalogue_unused_r2_keys(text[]) from public, anon;
grant execute on function public.catalogue_unused_r2_keys(text[]) to authenticated;
commit;
