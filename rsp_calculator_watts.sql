-- Solar Calculator now sizes the inverter in WATTS (not VA).
-- Run once. It replaces the old VA size list with watt sizes and sets the safety margin to 1.3 (30%).
-- You can edit both later in Admin → Solar Calculator.
update calculator_settings
set inverter_sizes_va = array[500, 1000, 1500, 2000, 3000, 4000, 5000, 6000, 8000, 10000, 12000, 15000, 20000],
    inverter_headroom = 1.3
where id = 1;
