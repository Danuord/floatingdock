-- WARNING: This schema is for context only and is not meant to be run.
-- Table order and constraints may not be valid for execution.

CREATE TABLE public.usuarios (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  nombre text NOT NULL UNIQUE,
  pin text NOT NULL,
  activo boolean DEFAULT true,
  creado_en bigint NOT NULL,
  CONSTRAINT usuarios_pkey PRIMARY KEY (id)
);
CREATE TABLE public.routers (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  serial text NOT NULL,
  tipo text NOT NULL,
  estado text NOT NULL,
  ubicacion text,
  agencia text NOT NULL,
  fabricante text,
  tecnologia text,
  lote text,
  fecha_ingreso bigint NOT NULL,
  cliente_actual text,
  tecnico_actual text,
  creado_en bigint NOT NULL,
  actualizado_en bigint NOT NULL,
  motivo_uso text,
  fecha_salida bigint,
  CONSTRAINT routers_pkey PRIMARY KEY (id)
);
CREATE TABLE public.movimientos (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  tipo text NOT NULL,
  router_serial text NOT NULL,
  router_tipo text,
  cliente text,
  tecnico text,
  motivo text,
  destino text,
  detalle text,
  resultado text,
  fecha_retorno bigint,
  agencia_origen text,
  caracteristica_perdida text,
  fecha bigint NOT NULL,
  usuario text NOT NULL,
  agencia text NOT NULL,
  CONSTRAINT movimientos_pkey PRIMARY KEY (id)
);