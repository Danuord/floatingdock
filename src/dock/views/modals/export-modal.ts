import { abrirModal } from './modal-base';
import type { Agencia } from '../../../domain/entities/router';

export type ExportTipo =
  | 'general' | 'nuevos' | 'optimos' | 'revisados' | 'retorno' | 'a_revisar' | 'merma'
  | 'cierre_mes';

export type ModoFiltroExport = 'ninguno' | 'entradas' | 'movimientos';

export interface RangoFechasExport {
  desde: string;
  hasta: string;
}

export interface FiltroExport {
  modo: ModoFiltroExport;
  entradas: RangoFechasExport;
  movimientos: RangoFechasExport;
}

interface OpcionExport {
  id: string;
  label: string;
  descripcion: string;
  tipos: ExportTipo[];
  principal?: boolean;
}

const OPCIONES_EXPORT: OpcionExport[] = [
  {
    id: 'cierre_mes',
    label: 'Cierre del mes (solo oficina)',
    descripcion: 'Reporte principal de nuevos y óptimos en oficina.',
    tipos: ['cierre_mes'],
    principal: true,
  },
  {
    id: 'inventario',
    label: 'General, Nuevos y Óptimos',
    descripcion: 'Tres hojas en un mismo Excel.',
    tipos: ['general', 'nuevos', 'optimos'],
  },
  {
    id: 'revisados',
    label: 'Revisados',
    descripcion: 'A revisar, Historial de revisión y Merma.',
    tipos: ['a_revisar', 'revisados', 'merma'],
  },
  {
    id: 'retorno',
    label: 'Retorno',
    descripcion: 'Solo movimientos registrados como retorno.',
    tipos: ['retorno'],
  },
];

export function abrirExportModal(
  _agencia: Agencia,
  onExportar: (tipos: ExportTipo[], filtro: FiltroExport) => Promise<void>,
): void {
  const form = document.createElement('div');
  form.className = 'export-form';

  const opcionesContainer = document.createElement('div');
  opcionesContainer.className = 'export-options';

  const opciones = OPCIONES_EXPORT.map(op => {
    const label = document.createElement('label');
    label.className = `export-option${op.principal ? ' export-option-principal' : ''}`;

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = op.id;

    const text = document.createElement('span');
    text.className = 'export-option-text';

    const title = document.createElement('strong');
    title.textContent = op.label;

    const descripcion = document.createElement('small');
    descripcion.textContent = op.descripcion;

    text.append(title, descripcion);
    label.append(cb, text);
    opcionesContainer.append(label);

    return { op, cb };
  });

  form.append(opcionesContainer);

  const cierre = opciones.find(o => o.op.principal)!;
  const grupos = opciones.filter(o => !o.op.principal);

  cierre.cb.addEventListener('change', () => {
    if (cierre.cb.checked) {
      grupos.forEach(({ cb }) => {
        cb.checked = false;
        cb.disabled = true;
      });
    } else {
      grupos.forEach(({ cb }) => { cb.disabled = false; });
    }
  });

  grupos.forEach(({ cb }) => {
    cb.addEventListener('change', () => {
      if (cb.checked) cierre.cb.checked = false;
    });
  });

  const filtrosContainer = document.createElement('div');
  filtrosContainer.className = 'export-filters';

  const crearBloqueFiltro = (titulo: string) => {
    const bloque = document.createElement('div');
    bloque.className = 'export-filter-block';

    const header = document.createElement('div');
    header.className = 'export-filter-header';

    const title = document.createElement('span');
    title.className = 'export-filter-title';
    title.textContent = titulo;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'export-filter-toggle';
    btn.textContent = 'Activar';

    header.append(title, btn);

    const inputsRow = document.createElement('div');
    inputsRow.className = 'export-date-inputs';

    const crearCampoFecha = (labelText: string): HTMLInputElement => {
      const field = document.createElement('label');
      field.className = 'export-date-field';

      const label = document.createElement('span');
      label.textContent = labelText;

      const input = document.createElement('input');
      input.type = 'date';
      input.disabled = true;

      field.append(label, input);
      inputsRow.append(field);
      return input;
    };

    const desde = crearCampoFecha('Desde');
    const hasta = crearCampoFecha('Hasta');

    bloque.append(header, inputsRow);
    filtrosContainer.append(bloque);

    return { bloque, btn, desde, hasta };
  };

  const filtroEntradas = crearBloqueFiltro('Filtro de entradas');
  const filtroMovimientos = crearBloqueFiltro('Filtro de movimientos');
  form.append(filtrosContainer);

  let modoFiltro: ModoFiltroExport = 'ninguno';

  const actualizarFiltrosUI = () => {
    const entradasActivo = modoFiltro === 'entradas';
    const movimientosActivo = modoFiltro === 'movimientos';

    filtroEntradas.btn.classList.toggle('activo', entradasActivo);
    filtroEntradas.btn.textContent = entradasActivo ? 'Desactivar' : 'Activar';
    filtroEntradas.desde.disabled = !entradasActivo;
    filtroEntradas.hasta.disabled = !entradasActivo;

    filtroMovimientos.btn.classList.toggle('activo', movimientosActivo);
    filtroMovimientos.btn.textContent = movimientosActivo ? 'Desactivar' : 'Activar';
    filtroMovimientos.desde.disabled = !movimientosActivo;
    filtroMovimientos.hasta.disabled = !movimientosActivo;
  };

  actualizarFiltrosUI();

  filtroEntradas.btn.addEventListener('click', () => {
    modoFiltro = modoFiltro === 'entradas' ? 'ninguno' : 'entradas';
    actualizarFiltrosUI();
    if (modoFiltro === 'entradas') filtroEntradas.desde.focus();
  });

  filtroMovimientos.btn.addEventListener('click', () => {
    modoFiltro = modoFiltro === 'movimientos' ? 'ninguno' : 'movimientos';
    actualizarFiltrosUI();
    if (modoFiltro === 'movimientos') filtroMovimientos.desde.focus();
  });

  const cerrar = abrirModal({
    titulo: 'Exportar inventario',
    contenido: form,
    textoAceptar: 'Descargar',
    onAceptar: async () => {
      const seleccionados = opciones.flatMap(({ op, cb }) => (
        cb.checked ? op.tipos : []
      ));

      if (seleccionados.length === 0) {
        alert('Selecciona al menos una opción');
        return;
      }

      if (modoFiltro === 'entradas') {
        if (!filtroEntradas.desde.value && !filtroEntradas.hasta.value) {
          alert('Selecciona al menos una fecha para el filtro de entradas');
          return;
        }
        if (
          filtroEntradas.desde.value
          && filtroEntradas.hasta.value
          && filtroEntradas.desde.value > filtroEntradas.hasta.value
        ) {
          alert('En el filtro de entradas, la fecha "Desde" no puede ser mayor que "Hasta".');
          return;
        }
      }

      if (
        modoFiltro === 'movimientos'
        && filtroMovimientos.desde.value
        && filtroMovimientos.hasta.value
        && filtroMovimientos.desde.value > filtroMovimientos.hasta.value
      ) {
        alert('En el filtro de movimientos, la fecha "Desde" no puede ser mayor que "Hasta".');
        return;
      }

      const filtro: FiltroExport = {
        modo: modoFiltro,
        entradas: {
          desde: filtroEntradas.desde.value,
          hasta: filtroEntradas.hasta.value,
        },
        movimientos: {
          desde: filtroMovimientos.desde.value,
          hasta: filtroMovimientos.hasta.value,
        },
      };

      await onExportar(seleccionados, filtro);
      cerrar();
    },
  });
}
