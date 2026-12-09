-- ============================================================================
-- One-off cleanup. Run each PART separately in the Supabase SQL editor.
-- Both parts DELETE data and cannot be undone: read the preview first.
-- Nothing else (orders, products, billing, invoices, customers' orders…) is touched.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- PART 1 — remove every lead (Admin → Leads page empties out)
-- ---------------------------------------------------------------------------
-- Preview:
--   select count(*) from leads;
delete from leads;

-- ---------------------------------------------------------------------------
-- PART 2 — Staff Management: remove everyone except admins
-- (customers' accounts and their login; their past orders stay, shown as guest orders)
-- ---------------------------------------------------------------------------
-- Preview (who will go):
--   select id, full_name, phone, role from profiles where role <> 'admin';
begin;

update orders         set user_id = null where user_id in (select id from profiles where role <> 'admin');
update reviews        set user_id = null where user_id in (select id from profiles where role <> 'admin');
update activity_logs  set user_id = null where user_id in (select id from profiles where role <> 'admin');

-- Deleting the login removes the profile row with it (profiles.id cascades from auth.users).
delete from auth.users where id in (select id from profiles where role <> 'admin');

commit;
