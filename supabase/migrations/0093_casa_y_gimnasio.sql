-- =====================================================================
--  0093 - Una rutina para casa y otra para el gimnasio
-- =====================================================================
--
--  Quien se cambia de lugar por unos meses tenia que deshacer su rutina
--  para armar la otra. Cada dia dice ahora de donde es, y la app ensena
--  solo los del lugar elegido.
--
--  `lugar` vacio = la de siempre. No se rellena nada: cual de los dos
--  sitios era se sabe cuando la persona arma la otra.
--
--  `unidad` es solo como se ESCRIBE en ese dia. `exercise_sets.weight_kg`
--  y `workout_sessions` siguen en kilos: el historial es uno solo.

alter table public.routine_days
  add column if not exists lugar  text check (lugar in ('casa', 'gimnasio')),
  add column if not exists unidad text not null default 'kg' check (unidad in ('kg', 'lb'));
