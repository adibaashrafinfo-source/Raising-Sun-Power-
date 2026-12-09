-- ============================================================================
-- Working delete for purchases, purchase returns and suppliers.
--
-- Deleting a purchase by hand used to fail (returns and supplier payments still
-- pointed at it) or, worse, put stock back before failing. These functions do
-- the whole job in ONE transaction: if anything goes wrong nothing changes.
--
--   fn_delete_purchase_return(id)  gives the returned stock back, removes the return
--   fn_delete_purchase(id)         removes its returns and payments, takes its stock back out,
--                                  lowers the supplier's due, removes the purchase
--   fn_delete_supplier(id)         removes the supplier AND all its purchases, returns, payments, orders
--
-- Admin only. Run once in the Supabase SQL editor. Safe to re-run.
-- ============================================================================

create or replace function fn_delete_purchase_return(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_ret purchase_returns%rowtype;
  v_location uuid;
  it record;
begin
  if auth.uid() is not null and not fn_is_admin() then raise exception 'Only an admin can delete a purchase return.'; end if;
  select * into v_ret from purchase_returns where id = p_id for update;
  if not found then raise exception 'That purchase return no longer exists.'; end if;

  -- A return took stock out of the purchase's location; hand it back.
  select location_id into v_location from purchases where id = v_ret.purchase_id;
  if v_location is not null then
    for it in select product_id, quantity from purchase_return_items where return_id = p_id loop
      insert into product_stock (product_id, location_id, quantity)
      values (it.product_id, v_location, it.quantity)
      on conflict (product_id, location_id)
      do update set quantity = product_stock.quantity + excluded.quantity, updated_at = now();

      insert into stock_movements (product_id, location_id, movement_type, quantity, reference_type, reference_id, created_by)
      values (it.product_id, v_location, 'in', it.quantity, 'purchase_return_deleted', p_id, auth.uid());
    end loop;
  end if;

  delete from purchase_returns where id = p_id;  -- its items cascade
  insert into activity_logs (user_id, action, table_name, record_id, old_data)
  values (auth.uid(), 'delete', 'purchase_returns', p_id, to_jsonb(v_ret));
end;
$$;

create or replace function fn_delete_purchase(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_p purchases%rowtype;
  r record;
  it record;
begin
  if auth.uid() is not null and not fn_is_admin() then raise exception 'Only an admin can delete a purchase.'; end if;
  select * into v_p from purchases where id = p_id for update;
  if not found then raise exception 'That purchase no longer exists.'; end if;

  -- Returns made against this purchase go first (they hand their stock back).
  for r in select id from purchase_returns where purchase_id = p_id loop
    perform fn_delete_purchase_return(r.id);
  end loop;

  -- The stock this purchase brought in comes back out.
  for it in select product_id, quantity from purchase_items where purchase_id = p_id loop
    update product_stock
    set quantity = greatest(quantity - it.quantity, 0), updated_at = now()
    where product_id = it.product_id and location_id = v_p.location_id;

    insert into stock_movements (product_id, location_id, movement_type, quantity, reference_type, reference_id, created_by)
    values (it.product_id, v_p.location_id, 'out', it.quantity, 'purchase_deleted', p_id, auth.uid());
  end loop;

  -- The purchase and the payments made against it leave the supplier's due together:
  -- what is still owed on it is exactly what it contributes now.
  update suppliers set current_due = greatest(current_due - v_p.due_amount, 0) where id = v_p.supplier_id;

  delete from ledger_entries
  where source_type = 'supplier_payment'
    and source_id in (select id from supplier_payments where purchase_id = p_id);
  delete from supplier_payments where purchase_id = p_id;

  delete from purchases where id = p_id;  -- purchase_items cascade

  insert into activity_logs (user_id, action, table_name, record_id, old_data)
  values (auth.uid(), 'delete', 'purchases', p_id, to_jsonb(v_p));
end;
$$;

create or replace function fn_delete_supplier(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_s suppliers%rowtype;
  r record;
begin
  if auth.uid() is not null and not fn_is_admin() then raise exception 'Only an admin can delete a supplier.'; end if;
  select * into v_s from suppliers where id = p_id for update;
  if not found then raise exception 'That supplier no longer exists.'; end if;

  for r in select id from purchase_returns where supplier_id = p_id loop
    perform fn_delete_purchase_return(r.id);
  end loop;
  for r in select id from purchases where supplier_id = p_id loop
    perform fn_delete_purchase(r.id);
  end loop;

  -- Payments not tied to a particular purchase.
  delete from ledger_entries
  where source_type = 'supplier_payment'
    and source_id in (select id from supplier_payments where supplier_id = p_id);
  delete from supplier_payments where supplier_id = p_id;

  delete from purchase_orders where supplier_id = p_id;  -- its items cascade
  delete from suppliers where id = p_id;

  insert into activity_logs (user_id, action, table_name, record_id, old_data)
  values (auth.uid(), 'delete', 'suppliers', p_id, to_jsonb(v_s));
end;
$$;

-- Only signed-in admins can call these from the site; the SQL editor (no signed-in user) may run them too,
-- which is how the one-off purge works. Anonymous visitors cannot call them at all.
revoke execute on function fn_delete_purchase_return(uuid) from public, anon;
revoke execute on function fn_delete_purchase(uuid) from public, anon;
revoke execute on function fn_delete_supplier(uuid) from public, anon;
grant execute on function fn_delete_purchase_return(uuid) to authenticated;
grant execute on function fn_delete_purchase(uuid) to authenticated;
grant execute on function fn_delete_supplier(uuid) to authenticated;

notify pgrst, 'reload schema';
