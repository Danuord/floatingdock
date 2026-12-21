import { abrirModal } from './modal-base';
import type { Agencia } from '../../../domain/entities/router';

export type ExportTipo =
  | 'general' | 'nuevos' | 'optimos' | 'revisados' | 'retorno' | 'a_revisar' | 'merma'
  | 'cierre_mes';

export interface FiltroFechasExport {
  activo: boolean;
  desde: string;
  hasta: string;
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
  onExportar: (tipos: ExportTipo[], filtro: FiltroFechasExport) => Promise<void>,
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

  const filtroBox = document.createElement('div');
  filtroBox.className = 'export-date-filter';

  const filtroHeader = document.createElement('div');
  filtroHeader.className = 'export-date-header';

  const filtroTitle = document.createElement('span');
  filtroTitle.className = 'export-date-title';
  filtroTitle.textContent = 'Rango de fechas';

  const btnFiltro = document.createElement('button');
  btnFiltro.type = 'button';
  btnFiltro.className = 'export-date-toggle';
  btnFiltro.textContent = 'Activar filtro';

  filtroHeader.append(filtroTitle, btnFiltro);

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

  const inputDesde = crearCampoFecha('Desde');
  const inputHasta = crearCampoFecha('Hasta');

  filtroBox.append(filtroHeader, inputsRow);
  form.append(filtroBox);

  let filtroActivo = false;

  btnFiltro.addEventListener('click', () => {
    filtroActivo = !filtroActivo;
    btnFiltro.classList.toggle('activo', filtroActivo);
    btnFiltro.textContent = filtroActivo ? 'Desactivar filtro' : 'Activar filtro';
    inputDesde.disabled = !filtroActivo;
    inputHasta.disabled = !filtroActivo;
    if (filtroActivo) inputDesde.focus();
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

      if (filtroActivo) {
        if (!inputDesde.value && !inputHasta.value) {
          alert('Selecciona al menos una fecha para el filtro');
          return;
        }
        if (inputDesde.value && inputHasta.value && inputDesde.value > inputHasta.value) {
          alert('La fecha "Desde" no puede ser mayor que "Hasta".');
          return;
        }
      }

      const filtro: FiltroFechasExport = filtroActivo
        ? { activo: true, desde: inputDesde.value, hasta: inputHasta.value }
        : { activo: false, desde: '', hasta: '' };

      await onExportar(seleccionados, filtro);
      cerrar();
    },
  });
}
