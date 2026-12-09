-- ============================================================================
-- ONE-OFF: remove ALL purchase returns, then ALL purchases.
-- Needs rsp_purchase_delete.sql to have been run first.
--
-- Uses the same functions as the Delete buttons, so stock and supplier dues are put
-- back in step: stock that those purchases added is taken out again, and the dues
-- they created are removed. It cannot be undone.
--
-- Preview first:
--   select count(*) from purchase_returns;
--   select count(*) from purchases;
-- ============================================================================
select fn_delete_purchase_return(id) from purchase_returns;
select fn_delete_purchase(id) from purchases;
