import { abrirModal } from './modal-base';
import type { Agencia } from '../../../domain/entities/router';

export type ExportTipo =
  | 'general' | 'nuevos' | 'optimos' | 'revisados' | 'retorno' | 'a_revisar' | 'merma'
  | 'cierre_mes';

export type ModoFiltroExport = 'ninguno' | 'entradas' | 'movimientos';

export interface FiltroExport {
  modo: ModoFiltroExport;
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

  const bloqueEntradas = document.createElement('div');
  bloqueEntradas.className = 'export-filter-block';

  const headerEntradas = document.createElement('div');
  headerEntradas.className = 'export-filter-header';

  const tituloEntradas = document.createElement('span');
  tituloEntradas.className = 'export-filter-title';
  tituloEntradas.textContent = 'Filtro de entradas';

  const btnEntradas = document.createElement('button');
  btnEntradas.type = 'button';
  btnEntradas.className = 'export-filter-toggle';
  btnEntradas.textContent = 'Activar filtro de entradas';

  headerEntradas.append(tituloEntradas, btnEntradas);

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

  bloqueEntradas.append(headerEntradas, inputsRow);

  const bloqueMovimientos = document.createElement('div');
  bloqueMovimientos.className = 'export-filter-block';

  const headerMovimientos = document.createElement('div');
  headerMovimientos.className = 'export-filter-header';

  const tituloMovimientos = document.createElement('span');
  tituloMovimientos.className = 'export-filter-title';
  tituloMovimientos.textContent = 'Filtro de movimientos';

  const btnMovimientos = document.createElement('button');
  btnMovimientos.type = 'button';
  btnMovimientos.className = 'export-filter-toggle';
  btnMovimientos.textContent = 'Activar filtro de movimientos';

  headerMovimientos.append(tituloMovimientos, btnMovimientos);

  const ayudaMovimientos = document.createElement('p');
  ayudaMovimientos.className = 'export-filter-hint';
  ayudaMovimientos.textContent = 'Muestra solo routers con técnico o cliente asignado en General, Nuevos y Óptimos.';

  bloqueMovimientos.append(headerMovimientos, ayudaMovimientos);

  filtrosContainer.append(bloqueEntradas, bloqueMovimientos);
  form.append(filtrosContainer);

  let modoFiltro: ModoFiltroExport = 'ninguno';

  const actualizarFiltrosUI = () => {
    const entradasActivo = modoFiltro === 'entradas';
    const movimientosActivo = modoFiltro === 'movimientos';

    btnEntradas.classList.toggle('activo', entradasActivo);
    btnEntradas.textContent = entradasActivo
      ? 'Desactivar filtro de entradas'
      : 'Activar filtro de entradas';

    btnMovimientos.classList.toggle('activo', movimientosActivo);
    btnMovimientos.textContent = movimientosActivo
      ? 'Desactivar filtro de movimientos'
      : 'Activar filtro de movimientos';

    inputDesde.disabled = !entradasActivo;
    inputHasta.disabled = !entradasActivo;
  };

  actualizarFiltrosUI();

  btnEntradas.addEventListener('click', () => {
    modoFiltro = modoFiltro === 'entradas' ? 'ninguno' : 'entradas';
    actualizarFiltrosUI();
    if (modoFiltro === 'entradas') inputDesde.focus();
  });

  btnMovimientos.addEventListener('click', () => {
    modoFiltro = modoFiltro === 'movimientos' ? 'ninguno' : 'movimientos';
    actualizarFiltrosUI();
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
        if (!inputDesde.value && !inputHasta.value) {
          alert('Selecciona al menos una fecha para el filtro de entradas');
          return;
        }
        if (inputDesde.value && inputHasta.value && inputDesde.value > inputHasta.value) {
          alert('La fecha "Desde" no puede ser mayor que "Hasta".');
          return;
        }
      }

      const filtro: FiltroExport = modoFiltro === 'entradas'
        ? { modo: 'entradas', desde: inputDesde.value, hasta: inputHasta.value }
        : { modo: modoFiltro, desde: '', hasta: '' };

      await onExportar(seleccionados, filtro);
      cerrar();
    },
  });
}
