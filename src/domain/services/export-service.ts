import * as XLSX from 'xlsx';
import type { Router, Agencia, TipoRouter } from '../entities/router';
import type { Movimiento } from '../entities/movimiento';
import type { ExportTipo, FiltroExport, RangoFechasExport } from '../../dock/views/modals/export-modal';

const TIPO_LABEL: Record<TipoRouter, string> = {
  duo: 'Duo',
  internet: 'Internet',
  cable: 'Cable',
};

const AGENCIA_LABEL: Record<Agencia, string> = {
  paraiso: 'Paraíso',
  lomas: 'Lomas',
};

const UBIC_LABEL: Record<string, string> = {
  oficina: 'Oficina',
  campo: 'Campo',
  lomas: 'Lomas',
};

function fmt(ts?: number): Date | string {
  if (!ts) return '';
  return new Date(ts);
}

function fmtMes(ts?: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function ultimoMov(movs: Movimiento[], serial: string, tipos: string[]): Movimiento | undefined {
  return movs
    .filter(m => m.routerSerial === serial && tipos.includes(m.tipo))
    .sort((a, b) => b.fecha - a.fecha)[0];
}

function enRangoFecha(fecha: number | undefined, rango: RangoFechasExport): boolean {
  if (fecha == null) return false;

  const d = new Date(fecha);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  if (rango.desde && iso < rango.desde) return false;
  if (rango.hasta && iso > rango.hasta) return false;
  return true;
}

function enRangoEntradas(fecha: number | undefined, filtro?: FiltroExport): boolean {
  if (filtro?.modo !== 'entradas') return true;
  return enRangoFecha(fecha, filtro.entradas);
}

function tieneTecnicoOCliente(router: Router): boolean {
  return Boolean(
    (router.tecnicoActual && router.tecnicoActual.trim())
    || (router.clienteActual && router.clienteActual.trim()),
  );
}

function tieneMovimientoEnRango(
  router: Router,
  movs: Movimiento[],
  filtro: FiltroExport,
): boolean {
  return movs.some(m =>
    m.routerSerial === router.serial
    && m.agencia === router.agencia
    && enRangoFecha(m.fecha, filtro.movimientos),
  );
}

function cumpleFiltroInventario(
  router: Router,
  movs: Movimiento[],
  filtro?: FiltroExport,
): boolean {
  if (filtro?.modo === 'movimientos') {
    return tieneTecnicoOCliente(router) && tieneMovimientoEnRango(router, movs, filtro);
  }
  return enRangoEntradas(router.fechaIngreso, filtro);
}

function serialesEnLomas(routers: Router[]): Set<string> {
  return new Set(
    routers
      .filter(r => r.agencia === 'lomas')
      .map(r => r.serial),
  );
}

function ubicacionParaExportar(
  router: Router,
  agencia: Agencia,
  serialesLomas: Set<string>,
): string {
  if (router.ubicacion) return UBIC_LABEL[router.ubicacion] ?? '';
  if (
    agencia === 'paraiso'
    && router.agencia === 'paraiso'
    && serialesLomas.has(router.serial)
  ) {
    return 'Lomas';
  }
  return '';
}

function hojaGeneral(routers: Router[], movs: Movimiento[], filtro?: FiltroExport): any[] {
  return routers
    .filter(r => cumpleFiltroInventario(r, movs, filtro))
    .map(r => ({
      SERIAL: r.serial,
      LOTE: r.lote ?? '',
      TIPO: TIPO_LABEL[r.tipo],
      ESTADO: r.estado === 'salida_externa' ? 'Salida Externa' : r.estado,
      AGENCIA: AGENCIA_LABEL[r.agencia],
      UBICACION: r.ubicacion ? UBIC_LABEL[r.ubicacion] : '',
      MOTIVO_USO: r.motivoUso ?? '',
      TECNOLOGIA: r.tecnologia ?? '',
      MES_INGRESO: fmtMes(r.fechaIngreso),
      CLIENTE_ACTUAL: r.clienteActual ?? '',
    }));
}

function hojaNuevos(
  routers: Router[],
  movs: Movimiento[],
  agencia: Agencia,
  filtro?: FiltroExport,
): any[] {
  const serialesLomas = serialesEnLomas(routers);
  return routers
    .filter(r => r.estado === 'nuevo' && cumpleFiltroInventario(r, movs, filtro))
    .map(r => {
      const reg = ultimoMov(movs, r.serial, ['registro_nuevo']);
      return {
        SERIAL: r.serial,
        LOTE: r.lote ?? '',
        TIPO: TIPO_LABEL[r.tipo],
        ESTADO: r.estado,
        AGENCIA: AGENCIA_LABEL[r.agencia],
        UBICACION: ubicacionParaExportar(r, agencia, serialesLomas),
        MOTIVO_USO: r.motivoUso ?? '',
        FABRICANTE: r.fabricante ?? '',
        TECNOLOGIA: r.tecnologia ?? '',
        TECNICO: r.tecnicoActual ?? '',
        SERVICIO: r.motivoUso ?? '',
        FECHA_INGRESO: fmt(r.fechaIngreso),
        FECHA_SALIDA: r.fechaSalida ? fmt(r.fechaSalida) : '',
        CLIENTE_ACTUAL: r.clienteActual ?? '',
        AGENTE_SALIDA: reg?.usuario ?? '',
      };
    });
}

function hojaOptimos(
  routers: Router[],
  movs: Movimiento[],
  agencia: Agencia,
  filtro?: FiltroExport,
): any[] {
  const serialesLomas = serialesEnLomas(routers);
  return routers
    .filter(r => r.estado === 'optimo' && cumpleFiltroInventario(r, movs, filtro))
    .map(r => {
      const retorno = ultimoMov(movs, r.serial, ['retorno']);
      const revision = ultimoMov(movs, r.serial, ['revision']);
      const candidatos = [retorno, revision].filter(Boolean) as Movimiento[];
      const ultimo = candidatos.sort((a, b) => b.fecha - a.fecha)[0];
      const tecnico = r.tecnicoActual ?? ultimo?.tecnico ?? '';
      return {
        SERIAL: r.serial,
        LOTE: r.lote ?? '',
        TIPO: TIPO_LABEL[r.tipo],
        ESTADO: r.estado,
        AGENCIA: AGENCIA_LABEL[r.agencia],
        UBICACION: ubicacionParaExportar(r, agencia, serialesLomas),
        FABRICANTE: r.fabricante ?? '',
        TECNOLOGIA: r.tecnologia ?? '',
        FECHA_REGISTRO: fmt(r.fechaIngreso),
        FECHA_SALIDA: r.fechaSalida ? fmt(r.fechaSalida) : '',
        CLIENTE_ACTUAL: r.clienteActual ?? '',
        MOTIVO_USO: r.motivoUso ?? '',
        SERVICIO: r.motivoUso ?? '',
        AGENTE_SALIDA: ultimo?.usuario ?? '',
        TECNICO: tecnico,
      };
    });
}

function hojaRevisados(
  routers: Router[],
  movs: Movimiento[],
  filtro?: FiltroExport,
): any[] {
  const revs = movs.filter(m =>
    (m.tipo === 'revision' || m.tipo === 'merma')
    && enRangoEntradas(m.fecha, filtro),
  );
  return revs.map(m => {
    const r = routers.find(x => x.serial === m.routerSerial);
    const retorno = ultimoMov(movs, m.routerSerial, ['retorno']);
    return {
      SERIAL: m.routerSerial,
      TIPO: m.routerTipo ? TIPO_LABEL[m.routerTipo] : '',
      ESTADO: m.resultado === 'optimo' ? 'Óptimo' : 'Merma',
      AGENCIA: r ? AGENCIA_LABEL[r.agencia] : '',
      UBICACION: r && r.ubicacion ? UBIC_LABEL[r.ubicacion] : '',
      FABRICANTE: r?.fabricante ?? '',
      LOTE: r?.lote ?? '',
      TECNOLOGIA: r?.tecnologia ?? '',
      TECNICO: m.tecnico ?? r?.tecnicoActual ?? '',
      FECHA_RETORNO: retorno ? fmt(retorno.fecha) : '',
      MOTIVO_RETORNO: retorno?.motivo ?? '',
      FECHA_REVISION: fmt(m.fecha),
      CLIENTE_ACTUAL: r?.clienteActual ?? m.cliente ?? '',
      DETALLE: m.detalle ?? '',
      CARACTERISTICA_PERDIDA: m.caracteristicaPerdida ?? '',
      AGENTE_REGISTRO: retorno?.usuario ?? '',
      AGENTE: m.usuario,
    };
  });
}

function hojaRetorno(movs: Movimiento[], filtro?: FiltroExport): any[] {
  return movs
    .filter(m =>
      m.tipo === 'retorno'
      && m.destino != null
      && m.destino !== 'segunda'
      && enRangoEntradas(m.fecha, filtro),
    )
    .map(m => ({
      SERIAL: m.routerSerial,
      TIPO: m.routerTipo ? TIPO_LABEL[m.routerTipo] : '',
      ESTADO: m.destino === 'optimo' ? 'Óptimo' : 'En revisión',
      ULTIMA_AGENCIA: m.agenciaOrigen ? AGENCIA_LABEL[m.agenciaOrigen] : '',
      FECHA_RETORNO: fmt(m.fecha),
      ULTIMO_CLIENTE: m.cliente ?? '',
      MOTIVO: m.motivo ?? '',
      AGENTE: m.usuario,
      TECNICO: m.tecnico ?? '',
    }));
}

function hojaMerma(
  routers: Router[],
  movs: Movimiento[],
  filtro?: FiltroExport,
): any[] {
  const mermas = movs.filter(m =>
    m.tipo === 'merma' && enRangoEntradas(m.fecha, filtro),
  );
  return mermas.map(m => {
    const r = routers.find(x => x.serial === m.routerSerial);
    return {
      SERIAL: m.routerSerial,
      TIPO: m.routerTipo ? TIPO_LABEL[m.routerTipo] : '',
      ESTADO: 'Merma',
      AGENCIA: r ? AGENCIA_LABEL[r.agencia] : '',
      TECNOLOGIA: r?.tecnologia ?? '',
      FECHA_REVISION: fmt(m.fecha),
      ULTIMO_CLIENTE: r?.clienteActual ?? m.cliente ?? '',
      AGENTE: m.usuario,
      TECNICO: m.tecnico ?? '',
    };
  });
}

function hojaARevisar(
  routers: Router[],
  movs: Movimiento[],
  filtro?: FiltroExport,
): any[] {
  return routers
    .filter(r => r.estado === 'en_revision' && enRangoEntradas(r.fechaIngreso, filtro))
    .map(r => {
      const retorno = ultimoMov(movs, r.serial, ['retorno']);
      return {
        SERIAL: r.serial,
        TIPO: TIPO_LABEL[r.tipo],
        ESTADO: 'En revisión',
        AGENCIA: AGENCIA_LABEL[r.agencia],
        FABRICANTE: r.fabricante ?? '',
        TECNOLOGIA: r.tecnologia ?? '',
        FECHA_INGRESO: fmt(r.fechaIngreso),
        MOTIVO: retorno?.motivo ?? '',
        CLIENTE_ANTERIOR: retorno?.cliente ?? '',
        TECNICO: retorno?.tecnico ?? '',
      };
    });
}

function aplicarFormatoFecha(ws: XLSX.WorkSheet) {
  const rangoCeldas = XLSX.utils.decode_range(ws['!ref'] ?? 'A1');
  for (let R = rangoCeldas.s.r; R <= rangoCeldas.e.r; ++R) {
    for (let C = rangoCeldas.s.c; C <= rangoCeldas.e.c; ++C) {
      const cellAddress = XLSX.utils.encode_cell({ r: R, c: C });
      const cell = ws[cellAddress];
      if (cell && cell.t === 'd') {
        cell.z = 'dd/mm/yyyy'; // Fuerza el formato visual
      }
    }
  }
}

export function generarExcel(
  tipos: ExportTipo[],
  routers: Router[],
  movs: Movimiento[],
  agencia: Agencia,
  filtro?: FiltroExport,
): void {
  const wb = XLSX.utils.book_new();

  const construcciones: Record<ExportTipo, () => { nombre: string; data: any[] }> = {
    general: () => ({ nombre: 'General', data: hojaGeneral(routers, movs, filtro) }),
    nuevos: () => ({ nombre: 'Nuevos', data: hojaNuevos(routers, movs, agencia, filtro) }),
    optimos: () => ({ nombre: 'Óptimos', data: hojaOptimos(routers, movs, agencia, filtro) }),
    revisados: () => ({ nombre: 'Historial de revisión', data: hojaRevisados(routers, movs, filtro) }),
    retorno: () => ({ nombre: 'Retorno', data: hojaRetorno(movs, filtro) }),
    merma: () => ({ nombre: 'Merma', data: hojaMerma(routers, movs, filtro) }),
    cierre_mes: () => ({ nombre: 'Cierre del mes', data: [] }),
    a_revisar: () => ({ nombre: 'A revisar', data: hojaARevisar(routers, movs, filtro) }),
  };

  tipos.forEach(t => {
    if (t === 'cierre_mes') {
      // Hoja 1: Nuevos en oficina
      const nuevos = routers.filter(r =>
        r.estado === 'nuevo'
        && r.ubicacion === 'oficina'
        && r.agencia === agencia
        && enRangoEntradas(r.fechaIngreso, filtro)
      );
      const wsNuevos = XLSX.utils.json_to_sheet(nuevos.map(r => ({
        SERIAL: r.serial,
        LOTE: r.lote ?? '',
        TIPO: TIPO_LABEL[r.tipo],
        FABRICANTE: r.fabricante ?? '',
        TECNOLOGIA: r.tecnologia ?? '',
        FECHA_INGRESO: fmt(r.fechaIngreso),
        AGENCIA: AGENCIA_LABEL[r.agencia],
      })), { cellDates: true });
      
      aplicarFormatoFecha(wsNuevos);
      const rangoN = XLSX.utils.decode_range(wsNuevos['!ref'] ?? 'A1');
      wsNuevos['!autofilter'] = { ref: XLSX.utils.encode_range(rangoN) };
      XLSX.utils.book_append_sheet(wb, wsNuevos, 'Nuevos en oficina');

      // Hoja 2: Óptimos en oficina
      const optimos = routers.filter(r =>
        r.estado === 'optimo'
        && r.ubicacion === 'oficina'
        && r.agencia === agencia
        && enRangoEntradas(r.fechaIngreso, filtro)
      );
      const wsOptimos = XLSX.utils.json_to_sheet(optimos.map(r => ({
        SERIAL: r.serial,
        TIPO: TIPO_LABEL[r.tipo],
        FABRICANTE: r.fabricante ?? '',
        TECNOLOGIA: r.tecnologia ?? '',
        FECHA_REGISTRO: fmt(r.actualizadoEn),
        AGENCIA: AGENCIA_LABEL[r.agencia],
      })), { cellDates: true });

      aplicarFormatoFecha(wsOptimos);
      const rangoO = XLSX.utils.decode_range(wsOptimos['!ref'] ?? 'A1');
      wsOptimos['!autofilter'] = { ref: XLSX.utils.encode_range(rangoO) };
      XLSX.utils.book_append_sheet(wb, wsOptimos, 'Óptimos en oficina');
      return;
    }

    const { nombre, data } = construcciones[t]();
    const ws = XLSX.utils.json_to_sheet(data, { cellDates: true });
    
    aplicarFormatoFecha(ws);
    const rango = XLSX.utils.decode_range(ws['!ref'] ?? 'A1');
    ws['!autofilter'] = { ref: XLSX.utils.encode_range(rango) };
    XLSX.utils.book_append_sheet(wb, ws, nombre);
  });

  const fecha = new Date().toISOString().slice(0, 10);
  const nombreArchivo = `Inventario_${AGENCIA_LABEL[agencia]}_${fecha}.xlsx`;
  XLSX.writeFile(wb, nombreArchivo);
}
