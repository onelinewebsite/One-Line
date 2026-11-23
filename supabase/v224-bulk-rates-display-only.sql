-- One-Line: add a display-only Bulk Rates catalogue mode without touching orders.
-- Run once in Supabase SQL Editor before uploading the site files. Re-runnable.
BEGIN;
ALTER TABLE public.custom_catalog_categories
  DROP CONSTRAINT IF EXISTS custom_catalog_categories_editor_type_check;
ALTER TABLE public.custom_catalog_categories
  ADD CONSTRAINT custom_catalog_categories_editor_type_check
  CHECK (item_editor_type IN ('auto','catalogue','tshirt','jersey','uniform','printable','bulk_rates'));

INSERT INTO public.custom_catalog_categories
  (name, description, image_url, active, shareable, sort_order, item_editor_type)
VALUES
  ('Bulk Rates', 'View quantity-based pricing and calculate totals.', '', true, true,
    COALESCE((SELECT MAX(sort_order) + 10 FROM public.custom_catalog_categories), 10), 'bulk_rates')
ON CONFLICT (name) DO NOTHING;
COMMIT;
