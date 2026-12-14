-- Rellena únicamente routers cuyo motivo_uso está vacío o nulo.
-- El motivo se toma del último movimiento de la misma agencia que lo define:
-- salida, asignacion_cliente o retorno. Si después hubo una revisión con
-- resultado 'optimo', el motivo se considera limpiado y no se rellena.
--
-- No modifica routers que ya tienen un motivo visible en la interfaz.

WITH ultimo_movimiento_con_motivo AS (
  SELECT DISTINCT ON (m.router_serial, m.agencia)
    m.router_serial,
    m.agencia,
    NULLIF(btrim(m.motivo), '') AS motivo,
    m.fecha
  FROM public.movimientos AS m
  WHERE m.tipo IN ('salida', 'asignacion_cliente', 'retorno')
  ORDER BY m.router_serial, m.agencia, m.fecha DESC, m.id DESC
),
ultima_limpieza AS (
  SELECT
    m.router_serial,
    m.agencia,
    MAX(m.fecha) AS fecha_limpieza
  FROM public.movimientos AS m
  WHERE m.tipo = 'revision'
    AND m.resultado = 'optimo'
  GROUP BY m.router_serial, m.agencia
),
candidatos AS (
  SELECT
    r.id,
    um.motivo
  FROM public.routers AS r
  JOIN ultimo_movimiento_con_motivo AS um
    ON um.router_serial = r.serial
   AND um.agencia = r.agencia
  LEFT JOIN ultima_limpieza AS ul
    ON ul.router_serial = r.serial
   AND ul.agencia = r.agencia
  WHERE (r.motivo_uso IS NULL OR btrim(r.motivo_uso) = '')
    AND um.motivo IS NOT NULL
    AND (ul.fecha_limpieza IS NULL OR ul.fecha_limpieza < um.fecha)
)
UPDATE public.routers AS r
SET motivo_uso = c.motivo
FROM candidatos AS c
WHERE r.id = c.id;
