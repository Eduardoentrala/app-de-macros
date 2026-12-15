-- =====================================================================
--  0087 — El pan de dulce, y dos filas que mentían
--
--  Un plan que solo sabe a yogur y almendras se abandona a la tercera
--  semana, y un plan abandonado no adelgaza a nadie. El snack puede ser
--  un pan de dulce con café si se pone EN GRAMOS y se descuenta del
--  día. Pero para eso hay que saber qué pesa una concha, y el catálogo
--  no lo sabía.
--
--  TRES COSAS, Y LA PRIMERA NO LA BUSCÁBAMOS.
--
--  1. DOS FILAS ESTABAN MAL, y mal de la peor manera: sus macros
--     cuadran con sus calorías —desvío 0%—, así que ninguna
--     comprobación interna las ve. Están mal de ESCALA.
--
--       Conchas Tía Rosa        198.4 kcal/100 g   (la etiqueta: 386)
--       Galletas Sponch         57.0 kcal/100 g    (la etiqueta: 380)
--
--     La concha vale casi el DOBLE de lo que decía. Quien apuntaba una
--     concha de 100 g se guardaba 188 calorías sin enterarse. El Sponch
--     es peor en proporción: 57 kcal por cien gramos no lo cumple ni la
--     lechuga, y la harina sola ya son 364.
--
--     De dónde salen los buenos: de la etiqueta del producto, cruzada
--     contra la suma de sus propios macros. Donde la fuente se
--     contradecía —el Sponch aparece con 380 y con 500 y los mismos
--     macros— se toma el que CUADRA con sus macros (6.7·4 + 73.3·4 +
--     6.7·9 = 380), no el otro.
--
--  2. LOS QUE YA ESTABAN NO SABÍAN LO QUE PESAN. Dieciocho productos
--     en el catálogo y casi ninguno con `porcion_g`. Sin eso la IA no
--     puede escribir «una concha de 65 g»: solo sabe lo que valen cien
--     gramos de concha, que no es como se come el pan.
--
--  3. Y VEINTIUNO NUEVOS, los que se compran de verdad en México.
--
--  SOBRE LA PROCEDENCIA. El resto del catálogo viene de USDA SR Legacy
--  y lleva su `fdc_id`. Esto no: son productos comerciales mexicanos y
--  sus números vienen de la tabla nutrimental del empaque. Por eso van
--  con `fdc_id` nulo, que es la forma honesta de decir «esto no es
--  USDA». Cada uno se admitió solo si proteína·4 + carbos·4 + grasas·9
--  queda a menos del 12% de las calorías declaradas; los que no, se
--  quedaron fuera.
--
--  Depende de 0018 (la tabla) y de 0080 (el único por nombre).
-- =====================================================================


-- ---------------------------------------------------------------------
--  1. Las dos que mentían
-- ---------------------------------------------------------------------
update public.alimentos_catalogo
   set kcal = 386.0, proteina = 10.1, carbos = 52.1, grasas = 15.2,
       categoria = 'panes', porcion = '1 concha', porcion_g = 65
 where nombre = 'Conchas Tía Rosa';

update public.alimentos_catalogo
   set kcal = 380.0, proteina = 6.7, carbos = 73.3, grasas = 6.7,
       categoria = 'panes', porcion = '1 galleta', porcion_g = 20
 where nombre = 'Galletas Sponch de marinela';


-- ---------------------------------------------------------------------
--  2. Lo que pesa una pieza
--
--  Solo donde la etiqueta da el peso. Donde no lo da, se queda sin
--  porción: inventarse el peso de la pieza es exactamente el fallo que
--  arregla el apartado 1.
-- ---------------------------------------------------------------------
update public.alimentos_catalogo c
   set porcion = v.p, porcion_g = v.g, categoria = 'panes'
  from (values
    ('Barritas Marinela',              '1 barrita',  34),
    ('Bigotes de chocolate - Tia Rosa','1 pieza',    80),
    ('Dona de chocolate',              '1 dona',     60),
    ('Galleta chokis clásica - Gamesa','1 galleta',  13),
    ('Galletas Orejitas',              '1 oreja',    25),
    ('Gansito - marinela',             '1 gansito',  50),
    ('pinguinos marinela',             '1 pingüino', 40)
  ) as v(n, p, g)
 where c.nombre = v.n;


-- ---------------------------------------------------------------------
--  3. Los nuevos
--
--  `estado` es 'unico': un pan de dulce no se cocina en casa, se compra
--  hecho, así que crudo y cocido no son dos cosas distintas.
--
--  Donde el peso de la pieza no está claro en la etiqueta —Canelitas,
--  Doraditas, que vienen en paquete y la porción declarada son varias—
--  la porción va NULA a propósito. Por cien gramos sigue sirviendo, que
--  es como se apunta.
-- ---------------------------------------------------------------------
insert into public.alimentos_catalogo
  (nombre, categoria, estado, kcal, proteina, carbos, grasas, porcion, porcion_g)
values
  -- Pan de panadería y de caja
  ('Mantecada',                     'panes', 'unico', 398.0,  5.8, 46.2, 21.2, '1 mantecada', 52),
  ('Cuernito',                      'panes', 'unico', 347.0,  6.9, 39.3, 18.0, '1 cuernito',  75),
  ('Croissant de mantequilla',      'panes', 'unico', 402.0,  8.7, 42.9, 21.6, '1 pieza',     55),
  ('Donita espolvoreada',           'panes', 'unico', 411.0,  5.4, 54.1, 19.2, '1 donita',    18),
  ('Rol de canela',                 'panes', 'unico', 309.0,  5.9, 55.6,  7.3, '1 rol',       68),
  ('Panqué de chocolate',           'panes', 'unico', 381.0,  6.2, 46.9, 18.8, '1 rebanada',  32),
  ('Nito',                          'panes', 'unico', 403.0,  6.5, 58.1, 16.1, '1 nito',      62),
  ('Pastitas con mantequilla',      'panes', 'unico', 503.0,  4.8, 62.1, 26.2, '1 pieza',     54),

  -- Pastelitos
  ('Submarinos',                    'panes', 'unico', 370.0,  6.2, 53.0, 14.8, '1 submarino', 35),
  ('Choco Roles',                   'panes', 'unico', 358.0,  5.0, 57.5, 12.5, '1 pieza',     40),
  ('Pastelito de canela',           'panes', 'unico', 439.0,  5.0, 58.3, 20.6, '1 pastelito', 58),
  ('Mobi',                          'panes', 'unico', 419.0,  3.9, 68.0, 14.6, '1 pieza',     45),
  ('Rocko',                         'panes', 'unico', 417.0,  4.1, 68.9, 13.9, '1 pieza',     44),
  ('Tartinas',                      'panes', 'unico', 408.0,  3.9, 67.5, 13.6, '1 tartina',   33),

  -- Galletas
  ('Polvorones',                    'panes', 'unico', 498.0,  5.5, 67.6, 22.8, '1 polvorón',  19),
  ('Suavicremas',                   'panes', 'unico', 576.0,  8.0, 64.0, 32.0, '1 galleta',   13),
  ('Galletas Príncipe',             'panes', 'unico', 479.0,  5.3, 68.2, 20.6, '1 galleta',   11),
  ('Triki Trakes',                  'panes', 'unico', 504.0,  4.5, 70.0, 22.9, '1 galleta',   10),
  ('Galletas Emperador chocolate',  'panes', 'unico', 473.0,  6.7, 66.7, 20.0, '1 galleta',   15),
  ('Canelitas',                     'panes', 'unico', 466.0,  5.9, 72.6, 16.9, null,        null),
  ('Doraditas Tía Rosa',            'panes', 'unico', 509.0,  5.1, 63.3, 26.2, null,        null),

  -- Y el gusto que pidió por su nombre: la barra de 70 g, 24 cuadritos.
  -- Cuatro cuadritos son 12 g y unas 63 calorías: eso entra en
  -- cualquier día sin despeinarlo.
  ('Chocolate amargo 70% cacao',    'azucares', 'unico', 523.0, 9.0, 35.0, 39.0, '4 cuadritos', 12)
on conflict (nombre, estado) do update
   set kcal      = excluded.kcal,
       proteina  = excluded.proteina,
       carbos    = excluded.carbos,
       grasas    = excluded.grasas,
       categoria = excluded.categoria,
       porcion   = excluded.porcion,
       porcion_g = excluded.porcion_g,
       activo    = true;


-- ---------------------------------------------------------------------
--  4. Que se encuentren como se llaman en la calle
-- ---------------------------------------------------------------------
insert into public.alimentos_sinonimos (alimento_id, termino)
select c.id, v.s
  from (values
    ('Conchas Tía Rosa',           'concha'),
    ('Conchas Tía Rosa',           'pan de dulce'),
    ('Donita espolvoreada',        'dona'),
    ('Cuernito',                   'cuerno'),
    ('Rol de canela',              'rol'),
    ('Chocolate amargo 70% cacao', 'chocolate oscuro'),
    ('Chocolate amargo 70% cacao', 'lancelot'),
    ('Galletas Emperador chocolate','emperador'),
    ('Galletas Príncipe',          'principe'),
    ('Nito',                       'bizcocho de chocolate')
  ) as v(n, s)
  join public.alimentos_catalogo c on c.nombre = v.n
 where not exists (
   select 1 from public.alimentos_sinonimos s2
    where s2.alimento_id = c.id and s2.termino = v.s);


-- ---------------------------------------------------------------------
--  5. Que se vea que quedó
-- ---------------------------------------------------------------------
select
  (select count(*) from public.alimentos_catalogo
    where categoria = 'panes' and activo)                           as panes_ahora,
  (select count(*) from public.alimentos_catalogo
    where categoria = 'panes' and activo and porcion_g is not null) as con_peso_de_pieza,
  (select kcal from public.alimentos_catalogo
    where nombre = 'Conchas Tía Rosa')                              as concha_arreglada,
  (select kcal from public.alimentos_catalogo
    where nombre = 'Galletas Sponch de marinela')                   as sponch_arreglado,
  -- NINGUNO CON LOS MACROS PELEADOS CON SUS CALORÍAS, pero la cuenta
  -- hay que hacerla bien o acusa a quien no debe:
  --
  --   EL ALCOHOL son 7 kcal/g y no es proteína, carbo ni grasa. Un
  --   caballito de mezcal son 231 kcal con los tres macros a cero, y
  --   eso es CORRECTO: lleva su columna `alcohol` desde la 0075.
  --
  --   LA FIBRA. En verdura, fruta y legumbre los carbos declarados la
  --   llevan dentro y las calorías no, así que la suma siempre sale
  --   alta. La espinaca dice 23 y suma 30, y las dos cosas están bien.
  --
  -- Sin estas dos salvedades salían 55 acusados y ninguno culpable, y
  -- una lista así se mira una vez y no se vuelve a mirar.
  (select count(*) from public.alimentos_catalogo
    where activo and kcal > 0
      and categoria not in ('verduras','frutas','legumbres','bebidas','condimentos')
      and abs((proteina*4 + carbos*4 + grasas*9 + coalesce(alcohol,0)*7) - kcal)
          / kcal > 0.12) as siguen_sin_cuadrar;
