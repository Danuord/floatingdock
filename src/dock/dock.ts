// src/dock/dock.ts
import type { Router, TipoRouter, EstadoRouter } from '../domain/entities/router';
import { TECNICOS, USUARIOS } from '../domain/entities/tecnicos';
import { SupabaseRouterRepository } from '../infrastructure/storage/supabase-router-repository';
import { SupabaseMovimientoRepository } from '../infrastructure/storage/supabase-movimiento-repository';
import { RouterService } from '../domain/services/router-service';
import { calcularStockPorTipo, calcularEnRevision, type StockPorTipo } from '../domain/services/stock-calculator';
import { abrirNuevoModal } from './views/modals/nuevo-modal';
import { abrirRetornoModal } from './views/modals/retorno-modal';
import { Movimiento } from '../domain/entities/movimiento';
import { abrirClienteModal } from './views/modals/cliente-modal';
import type { Agencia } from '../domain/entities/router';
import { abrirExportModal } from './views/modals/export-modal';
import { generarExcel } from '../domain/services/export-service';
import { abrirFiltrosModal, type FiltrosAplicados, type OpcionFiltro } from './views/modals/filter-modal';
import { abrirImportModal } from './views/modals/import-modal';
import { inicializarApariencia } from './views/modals/apariencia-modal';
import { loginSupabase, cambiarPinSupabase, getUsuariosActivos } from '../infrastructure/storage/supabase-usuario-repository';
import { supabase } from '../infrastructure/storage/supabase-client';
(window as any).supabase = supabase;
import { suscribirCambios } from '../infrastructure/storage/supabase-realtime';

// ── Instancias ─────────────────────────────────────────
const elBtnSalidaExterna = document.querySelector<HTMLButtonElement>('#btn-salida-externa')!;
const elBtnDevolverParaiso = document.querySelector<HTMLButtonElement>('#btn-devolver-paraiso')!;
let modoDevolucion = false;
const elAccInfo = document.querySelector<HTMLDivElement>('#acc-info')!;
const elBuscarHist = document.querySelector<HTMLInputElement>('#buscar-hist-serial')!;
let histSearch = '';
const elAccSalida = document.querySelector<HTMLDivElement>('#acc-salida')!;
let lastSelectedSerial: string | null = null;
let filtrosActivos: FiltrosAplicados = {};
let desuscribir: (() => void) | null = null;
let agenciaActual: Agencia = 'paraiso';
let routerRepo = new SupabaseRouterRepository(agenciaActual);
let movRepo = new SupabaseMovimientoRepository(agenciaActual);
const service = new RouterService(
  { getAll: () => routerRepo.getAll(), getBySerial: s => routerRepo.getBySerial(s), save: r => routerRepo.save(r), delete: id => routerRepo.delete(id) },
  { getAll: () => movRepo.getAll(), getBySerial: s => movRepo.getBySerial(s), save: m => movRepo.save(m) },
  (a) => new SupabaseRouterRepository(a),
  (a) => new SupabaseMovimientoRepository(a),
);
const elHistorialRevisiones = document.querySelector<HTMLDivElement>('#historial-revisiones')!;
const elHistorialBody = document.querySelector<HTMLTableSectionElement>('#historial-body')!;
const elHistorialDetalle = document.querySelector<HTMLDivElement>('#historial-detalle')!;
let selectedMovId: string | null = null;
const elPerdidaCable = document.querySelector<HTMLInputElement>('#perdida-cable')!;
const elPerdidaInternet = document.querySelector<HTMLInputElement>('#perdida-internet')!;
const elSalidaMotivo = document.querySelector<HTMLSelectElement>('#salida-motivo')!;
const elFormDesasignar = document.querySelector<HTMLDivElement>('#form-desasignar')!;
const elBtnDesasignar = document.querySelector<HTMLButtonElement>('#btn-desasignar')!;
const elAgenciaPill = document.querySelector<HTMLDivElement>('#agencia-pill')!;
const elAgenciaBtns = elAgenciaPill.querySelectorAll<HTMLButtonElement>('button[data-agencia]');
const elBtnFiltros = document.querySelector<HTMLButtonElement>('#btn-filtros')!;
const elBtnFiltrosHist = document.querySelector<HTMLButtonElement>('#btn-filtros-hist')!;
const elChipsFiltrosHist = document.querySelector<HTMLDivElement>('#chips-filtros-hist')!;
const elChipsFiltros = document.querySelector<HTMLDivElement>('#chips-filtros')!;
const elLoginOverlay = document.querySelector<HTMLDivElement>('#login-overlay')!;
const elLoginUsuario = document.querySelector<HTMLSelectElement>('#login-usuario')!;
const elLoginPin = document.querySelector<HTMLInputElement>('#login-pin')!;
const elLoginError = document.querySelector<HTMLParagraphElement>('#login-error')!;
const elLoginBtn = document.querySelector<HTMLButtonElement>('#login-btn')!;
const elBtnLimpiarFechas = document.querySelector<HTMLButtonElement>('#btn-limpiar-fechas')!;

const SESSION_KEY = 'sesion-actual';
const elUsuarioLabel = document.querySelector<HTMLSpanElement>('#usuario-label')!;
const elBtnCerrarSesion = document.querySelector<HTMLButtonElement>('#btn-cerrar-sesion')!;
const elFechaDesde = document.querySelector<HTMLInputElement>('#fecha-desde')!;
const elFechaHasta = document.querySelector<HTMLInputElement>('#fecha-hasta')!;
let rangoDesde = '';
let rangoHasta = '';

const elHistFechaDesde = document.querySelector<HTMLInputElement>('#hist-fecha-desde')!;
const elHistFechaHasta = document.querySelector<HTMLInputElement>('#hist-fecha-hasta')!;
const elBtnLimpiarFechasHist = document.querySelector<HTMLButtonElement>('#btn-limpiar-fechas-hist')!;
let histRangoDesde = '';
let histRangoHasta = '';

interface Sesion {
  usuario: string;
  expira: number;
}

async function getSesionValida(): Promise<Sesion | null> {
  const data = await chrome.storage.local.get(SESSION_KEY);
  const s = data[SESSION_KEY] as Sesion | undefined;
  if (!s) return null;
  if (Date.now() > s.expira) return null;
  return s;
}

function proximaMedianoche(): number {
  const d = new Date();
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

async function guardarSesion(usuario: string): Promise<void> {
  const s: Sesion = { usuario, expira: proximaMedianoche() };
  await chrome.storage.local.set({ [SESSION_KEY]: s });
}

async function cerrarSesion(): Promise<void> {
  await chrome.storage.local.remove(SESSION_KEY);
  location.reload();
}

// ── Estado ─────────────────────────────────────────────
type SortDir = 'asc' | 'desc';

interface SortState {
  key: string;
  dir: SortDir;
}

interface TableColumn<T> {
  key: string;
  label: string;
  prioridad: 1 | 2 | 3;
  value: (row: T) => string;
  sortValue?: (row: T) => string | number | null | undefined;
  defaultDir?: SortDir;
}

let routers: Router[] = [];
let movimientos: Movimiento[] = [];
let serialesEnLomas = new Set<string>();
let selectedSerial: string | null = null;
let currentFilter: EstadoRouter = 'nuevo';
let currentSearch = '';
let currentPage = 1;
let pageSize = 10;
let usuarioActual = USUARIOS[0] ?? 'Usuario';
let tablaSort: SortState = { key: 'fechaIngreso', dir: 'desc' };
let historialSort: SortState = { key: 'fechaRevision', dir: 'desc' };

// ── Helpers ────────────────────────────────────────────
function formatDate(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function isoFechaLocal(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function routerEstaEnLomas(router: Router): boolean {
  if (agenciaActual === 'lomas') return router.agencia === 'lomas';
  return router.agencia === 'paraiso' && serialesEnLomas.has(router.serial);
}

function routerSalioEnFecha(router: Router, fecha: string): boolean {
  if (typeof router.fechaSalida === 'number' && isoFechaLocal(router.fechaSalida) === fecha) {
    return true;
  }

  return movimientos.some(m =>
    m.routerSerial === router.serial
    && m.agencia === router.agencia
    && (m.tipo === 'salida' || m.tipo === 'transferencia_lomas' || m.tipo === 'entrada_lomas')
    && isoFechaLocal(m.fecha) === fecha,
  );
}

function fechaSalidaRouter(router: Router): number | undefined {
  if (typeof router.fechaSalida === 'number') return router.fechaSalida;

  let ultima: number | undefined;
  for (const m of movimientos) {
    if (
      m.routerSerial === router.serial
      && m.agencia === router.agencia
      && (m.tipo === 'salida' || m.tipo === 'transferencia_lomas' || m.tipo === 'entrada_lomas')
      && (ultima == null || m.fecha > ultima)
    ) {
      ultima = m.fecha;
    }
  }
  return ultima;
}

function cumpleFiltroUbicacion(router: Router, ubicacion: string): boolean {
  switch (ubicacion) {
    case 'Oficina':
      return router.ubicacion === 'oficina';
    case 'Campo':
      return router.ubicacion === 'campo';
    case 'Campo sin cliente':
      return (
        router.ubicacion === 'campo'
        && Boolean(router.tecnicoActual && router.tecnicoActual.trim())
        && !(router.clienteActual && router.clienteActual.trim())
      );
    case 'Lomas':
      return routerEstaEnLomas(router);
    default:
      return true;
  }
}

function getTipoLabel(t: TipoRouter): string {
  return { duo: 'Duo', internet: 'Internet', cable: 'Cable' }[t];
}

function getEstadoLabel(e: EstadoRouter): string {
  return {
    nuevo: 'Nuevo',
    optimo: 'Óptimo',
    en_revision: 'En revisión',
    dañado: 'Dañado',
    salida_externa: 'Salida Externa', // 👈 Agrega esta línea
  }[e];
}

function getUbicacionLabel(u: 'oficina' | 'campo' | null): string {
  if (u === 'oficina') return 'Oficina';
  if (u === 'campo') return 'Campo';
  return '—';
}

function setToday(input: HTMLInputElement) {
  const d = new Date();
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  input.value = iso;
}

// ── Elementos ──────────────────────────────────────────
const elPageSize = document.querySelector<HTMLSelectElement>('#page-size')!;
const elHistPageSize = document.querySelector<HTMLSelectElement>('#hist-page-size')!;
const elFiltro = document.querySelector<HTMLSelectElement>('#filtro-estado')!;
const elBtnAgregar = document.querySelector<HTMLButtonElement>('#btn-agregar')!;
const elBuscar = document.querySelector<HTMLInputElement>('#buscar-serial')!;
const elTablaBody = document.querySelector<HTMLTableSectionElement>('#tabla-body')!;
const elContador = document.querySelector<HTMLSpanElement>('#contador')!;
const elPagInfo = document.querySelector<HTMLSpanElement>('#pag-info')!;
const elPagPrev = document.querySelector<HTMLButtonElement>('#pag-prev')!;
const elPagNext = document.querySelector<HTMLButtonElement>('#pag-next')!;
const elDetalleInfo = document.querySelector<HTMLDivElement>('#detalle-info')!;
const elBtnAsignarCliente = document.querySelector<HTMLButtonElement>('#btn-asignar-cliente')!;
const elFormSalida = document.querySelector<HTMLDivElement>('#acc-salida .form-salida')!;
const elSalidaSerial = document.querySelector<HTMLInputElement>('#salida-serial')!;
const elSalidaFecha = document.querySelector<HTMLInputElement>('#salida-fecha')!;
const elSalidaTecnico = document.querySelector<HTMLSelectElement>('#salida-tecnico')!;
const elBtnRegistrarSalida = document.querySelector<HTMLButtonElement>('#btn-registrar-salida')!;
const elFormRevision = document.querySelector<HTMLDivElement>('#detalle-revision')!;
const elRevisionSerial = document.querySelector<HTMLInputElement>('#revision-serial')!;
const elRevisionFecha = document.querySelector<HTMLInputElement>('#revision-fecha')!;
const elRevisionDetalle = document.querySelector<HTMLTextAreaElement>('#revision-detalle')!;
const elBtnRegistrarRevision = document.querySelector<HTMLButtonElement>('#btn-registrar-revision')!;
const elBtnRegistrarMerma = document.querySelector<HTMLButtonElement>('#btn-registrar-merma')!;
const elStockLista = document.querySelector<HTMLDivElement>('#stock-lista')!;
const elBtnExportar = document.querySelector<HTMLButtonElement>('#btn-exportar')!;
const elBtnImportar = document.querySelector<HTMLButtonElement>('#btn-importar')!;
const elHistContador = document.querySelector<HTMLSpanElement>('#hist-contador')!;
const elHistPagInfo = document.querySelector<HTMLSpanElement>('#hist-pag-info')!;
const elHistPagPrev = document.querySelector<HTMLButtonElement>('#hist-pag-prev')!;
const elHistPagNext = document.querySelector<HTMLButtonElement>('#hist-pag-next')!;
let histPage = 1;
let histTotal = 0;
let histPageSize = 10;
const elBarraMultiple = document.querySelector<HTMLDivElement>('#barra-multiple')!;
const elMultiContador = document.querySelector<HTMLSpanElement>('#multi-contador')!;
const elBtnEnviarLomasMulti = document.querySelector<HTMLButtonElement>('#btn-enviar-lomas-multi')!;
const elBtnLimpiarMulti = document.querySelector<HTMLButtonElement>('#btn-limpiar-multi')!;
const elCheckAll = document.querySelector<HTMLInputElement>('#check-all')!;
let seleccionMultiple = new Set<string>();
let filtrosHist: FiltrosAplicados = {};
const elBtnIrCambiarPin = document.querySelector<HTMLButtonElement>('#btn-ir-cambiar-pin')!;
const elCambiarPinBox = document.querySelector<HTMLDivElement>('#cambiar-pin-box')!;
const elLoginBox = document.querySelector<HTMLDivElement>('.login-box')!;
const elCpUsuario = document.querySelector<HTMLSelectElement>('#cp-usuario')!;
const elCpPinViejo = document.querySelector<HTMLInputElement>('#cp-pin-viejo')!;
const elCpPinNuevo = document.querySelector<HTMLInputElement>('#cp-pin-nuevo')!;
const elCpPinConfirmar = document.querySelector<HTMLInputElement>('#cp-pin-confirmar')!;
const elCpError = document.querySelector<HTMLParagraphElement>('#cp-error')!;
const elCpGuardar = document.querySelector<HTMLButtonElement>('#cp-guardar')!;
const elCpVolver = document.querySelector<HTMLButtonElement>('#cp-volver')!;
const elAccHistorial = document.querySelector<HTMLDivElement>('#acc-historial')!;

// ── Inicialización ─────────────────────────────────────
async function init() {
  await inicializarApariencia();
  // 1. Verificar sesión
  const sesion = await getSesionValida();
  if (!sesion) {
    mostrarLogin();
    return;
  }
  usuarioActual = sesion.usuario;
  elUsuarioLabel.textContent = usuarioActual;
  elBtnCerrarSesion.addEventListener('click', () => {
    if (confirm('¿Cerrar sesión?')) void cerrarSesion();
  });
  elLoginOverlay.hidden = true;

  function setAgenciaUI() {
    elAgenciaBtns.forEach(b => {
      b.classList.toggle('active', b.dataset.agencia === agenciaActual);
    });
  }
  setAgenciaUI();

  elBtnSalidaExterna.addEventListener('click', async () => {
    if (!selectedSerial) return;
    if (!confirm('¿Marcar este router como salida externa? Dejará de estar en el inventario.')) return;
    try {
      await service.registrarSalidaExterna({ serial: selectedSerial, usuario: usuarioActual });
      selectedSerial = null;
      await refresh();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error al registrar salida externa');
    }
  });

  elAgenciaBtns.forEach(btn => {
    btn.addEventListener('click', async () => {
      const nueva = btn.dataset.agencia as Agencia;
      if (nueva === agenciaActual) return;
      agenciaActual = nueva;
      setAgenciaUI();
      routerRepo = new SupabaseRouterRepository(agenciaActual);
      movRepo = new SupabaseMovimientoRepository(agenciaActual);
      selectedSerial = null;
      selectedMovId = null;
      seleccionMultiple.clear();
      elFechaDesde.value = '';      // ← nueva
      elFechaHasta.value = '';      // ← nueva
      rangoDesde = '';              // ← nueva
      rangoHasta = '';              // ← nueva
      actualizarOpcionesFiltro();
      actualizarBotonAgregar();
      await refresh();
      if (desuscribir) desuscribir();
      desuscribir = suscribirCambios(agenciaActual, () => {
        void refresh();
      });
      modoDevolucion = false;
      actualizarModoDevolucion();
    });
  });
    
  elBuscarHist.addEventListener('input', () => {
    histSearch = elBuscarHist.value.trim().toLowerCase();
    histPage = 1;
    void renderHistorialRevisiones();
  });

  document.querySelectorAll<HTMLButtonElement>('.accordion-header').forEach(btn => {
    btn.addEventListener('click', () => {
      const acc = btn.closest('.accordion');
      acc?.classList.toggle('abierto');
    });
  });

  elFechaDesde.addEventListener('change', () => {
    rangoDesde = elFechaDesde.value;
    currentPage = 1;
    renderTabla();
  });
  elFechaHasta.addEventListener('change', () => {
    rangoHasta = elFechaHasta.value;
    currentPage = 1;
    renderTabla();
  });
  elBtnLimpiarFechas.addEventListener('click', () => {
    elFechaDesde.value = '';
    elFechaHasta.value = '';
    rangoDesde = '';
    rangoHasta = '';
    currentPage = 1;
    renderTabla();
  });

  elHistFechaDesde.addEventListener('change', () => {
    histRangoDesde = elHistFechaDesde.value;
    histPage = 1;
    void renderHistorialRevisiones();
  });
  elHistFechaHasta.addEventListener('change', () => {
    histRangoHasta = elHistFechaHasta.value;
    histPage = 1;
    void renderHistorialRevisiones();
  });
  elBtnLimpiarFechasHist.addEventListener('click', () => {
    elHistFechaDesde.value = '';
    elHistFechaHasta.value = '';
    histRangoDesde = '';
    histRangoHasta = '';
    histPage = 1;
    void renderHistorialRevisiones();
  });

  elSalidaTecnico.replaceChildren(...TECNICOS.map(t => new Option(t, t)));
  setToday(elSalidaFecha);
  setToday(elRevisionFecha);

  elFiltro.addEventListener('change', () => {
    currentFilter = elFiltro.value as EstadoRouter;
    currentPage = 1;
    selectedSerial = null;
    histPage = 1;
    selectedMovId = null;
    actualizarBotonAgregar();
    refresh();
    seleccionMultiple.clear();
    histSearch = '';
    elBuscarHist.value = '';
  });

  elBuscar.addEventListener('input', () => {
    currentSearch = elBuscar.value.trim().toLowerCase();
    currentPage = 1;
    renderTabla();
  });

  elPagPrev.addEventListener('click', () => {
    if (currentPage > 1) { currentPage--; renderTabla(); }
  });
  elPagNext.addEventListener('click', () => {
    const total = filteredRouters().length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    if (currentPage < totalPages) { currentPage++; renderTabla(); }
  });

  elPageSize.value = String(pageSize);
  elPageSize.addEventListener('change', () => {
    pageSize = Number(elPageSize.value);
    currentPage = 1;
    renderTabla();
  });

  elHistPageSize.value = String(histPageSize);
  elHistPageSize.addEventListener('change', () => {
    histPageSize = Number(elHistPageSize.value);
    histPage = 1;
    void renderHistorialRevisiones();
  });

  elHistPagPrev.addEventListener('click', () => {
    if (histPage > 1) { histPage--; void renderHistorialRevisiones(); }
  });
  elHistPagNext.addEventListener('click', () => {
    const total = Math.max(1, Math.ceil(histTotal / histPageSize));
    if (histPage < total) { histPage++; void renderHistorialRevisiones(); }
  });

  elBtnLimpiarMulti.addEventListener('click', () => {
    seleccionMultiple.clear();
    renderTabla();
  });

  elBtnDevolverParaiso.addEventListener('click', () => {
    modoDevolucion = !modoDevolucion;
    actualizarModoDevolucion();
  });

  elBtnRegistrarSalida.addEventListener('click', () => {
    if (modoDevolucion) {
      void ejecutarDevolucion();
    } else {
      void registrarSalida();
    }
  });

  elBtnImportar.addEventListener('click', importarExcel);

  elBtnEnviarLomasMulti.addEventListener('click', enviarLomasMasivo);

  elBtnFiltros.addEventListener('click', () => {
    const campos: OpcionFiltro[] = [
      { campo: 'tipo', label: 'Tipo', tipo: 'select', opciones: ['Duo', 'Internet', 'Cable'] },
      { campo: 'tecnico', label: 'Técnico', tipo: 'select', opciones: TECNICOS },
      { campo: 'tecnologia', label: 'Tecnología', tipo: 'select', opciones: ['WiFi 5', 'WiFi 6'] },
      { campo: 'ubicacion', label: 'Ubicación', tipo: 'select', opciones: ['Oficina', 'Lomas', 'Campo', 'Campo sin cliente'] },
      { campo: 'fechaSalida', label: 'Fecha de salida', tipo: 'fecha' },
      { campo: 'fechaIngreso', label: 'Fecha de ingreso', tipo: 'fecha' },
    ];

    abrirFiltrosModal(campos, filtrosActivos, (nuevos) => {
      filtrosActivos = nuevos;
      actualizarChips();
      renderTabla();
    });
  });

  elBtnFiltrosHist.addEventListener('click', () => {
    const campos: OpcionFiltro[] = [
      { campo: 'tipo', label: 'Tipo', tipo: 'select', opciones: ['Duo', 'Internet', 'Cable'] },
      { campo: 'resultado', label: 'Resultado', tipo: 'select', opciones: ['Revisado', 'Merma'] },
      { campo: 'fechaRevision', label: 'Fecha revisión', tipo: 'fecha' },
    ];

    abrirFiltrosModal(campos, filtrosHist, (nuevos) => {
      filtrosHist = nuevos;
      actualizarChipsHist();
      void renderHistorialRevisiones();
    });
  });

  const LABELS: Record<string, string> = {
    lote: 'Lote',
    tipo: 'Tipo',
    tecnico: 'Técnico',
    agencia: 'Agencia',
    tecnologia: 'Tecnología',
    ubicacion: 'Ubicación',
    fechaIngreso: 'Fecha ingreso',
    fechaSalida: 'Fecha salida',
  };

  function actualizarChips() {
    const entradas = Object.entries(filtrosActivos).filter(([, v]) => v);
    if (entradas.length === 0) {
      elChipsFiltros.hidden = true;
      elBtnFiltros.classList.remove('activo');
      return;
    }

    elChipsFiltros.hidden = false;
    elBtnFiltros.classList.add('activo');

    const chips = entradas.map(([k, v]) => {
      const div = document.createElement('div');
      div.className = 'chip';
      div.innerHTML = `${LABELS[k] ?? k}: ${v} <span class="x">×</span>`;
      div.addEventListener('click', () => {
        delete filtrosActivos[k as keyof typeof filtrosActivos];
        actualizarChips();
        renderTabla();
      });
      return div;
    });

    const limpiar = document.createElement('div');
    limpiar.className = 'chip chip-limpiar';
    limpiar.textContent = 'Limpiar todo';
    limpiar.addEventListener('click', () => {
      filtrosActivos = {};
      actualizarChips();
      renderTabla();
    });
    chips.push(limpiar);

    elChipsFiltros.replaceChildren(...chips);
  }

  function actualizarChipsHist() {
    const entradas = Object.entries(filtrosHist).filter(([, v]) => v);
    if (entradas.length === 0) {
      elChipsFiltrosHist.hidden = true;
      elBtnFiltrosHist.classList.remove('activo');
      return;
    }

    elChipsFiltrosHist.hidden = false;
    elBtnFiltrosHist.classList.add('activo');

    const labels: Record<string, string> = {
      tipo: 'Tipo',
      resultado: 'Resultado',
      fechaRevision: 'Fecha',
    };

    const chips = entradas.map(([k, v]) => {
      const div = document.createElement('div');
      div.className = 'chip';
      div.innerHTML = `${labels[k] ?? k}: ${v} <span class="x">×</span>`;
      div.addEventListener('click', () => {
        delete filtrosHist[k as keyof typeof filtrosHist];
        actualizarChipsHist();
        void renderHistorialRevisiones();
      });
      return div;
    });

    const limpiar = document.createElement('div');
    limpiar.className = 'chip chip-limpiar';
    limpiar.textContent = 'Limpiar todo';
    limpiar.addEventListener('click', () => {
      filtrosHist = {};
      actualizarChipsHist();
      void renderHistorialRevisiones();
    });
    chips.push(limpiar);

    elChipsFiltrosHist.replaceChildren(...chips);
  }

  elBtnAgregar.addEventListener('click', agregarRouter);
  elBtnAsignarCliente.addEventListener('click', asignarCliente);
  elBtnDesasignar.addEventListener('click', desasignarTecnico);
  elBtnRegistrarRevision.addEventListener('click', () => registrarRevision('optimo'));
  elBtnRegistrarMerma.addEventListener('click', () => registrarRevision('merma'));
  elBtnExportar.addEventListener('click', () => {
    abrirExportModal(agenciaActual, async (tipos, filtro) => {
      const necesitaAmbas = agenciaActual === 'paraiso' && tipos.some(t =>
        t === 'general' || t === 'nuevos' || t === 'optimos'
      );

      let routersParaExport = routers;
      let movsParaExport = await movRepo.getAll();

      if (necesitaAmbas) {
        const otra: Agencia = agenciaActual === 'paraiso' ? 'lomas' : 'paraiso';
        const routerOtra = new SupabaseRouterRepository(otra);
        const movOtra = new SupabaseMovimientoRepository(otra);
        const routersOtra = await routerOtra.getAll();
        const movsOtra = await movOtra.getAll();
        routersParaExport = [...routers, ...routersOtra];
        movsParaExport = [...movsParaExport, ...movsOtra];
      }

      generarExcel(tipos, routersParaExport, movsParaExport, agenciaActual, filtro);
    });
  });

  actualizarOpcionesFiltro();

  // 2. Render inmediato con caché local
  await refresh();

  desuscribir = suscribirCambios(agenciaActual, () => {
    void refresh();
  });

  function actualizarAnchoLayout() {
    const w = document.documentElement.clientWidth;
    document.body.classList.toggle('layout-sm', w < 480);
    document.body.classList.toggle('layout-md', w >= 480 && w < 620);
    document.body.classList.toggle('layout-lg', w >= 620);
  }
  actualizarAnchoLayout();

  const ro = new ResizeObserver(actualizarAnchoLayout);
  ro.observe(document.documentElement);
}



function mostrarLogin() {
  elLoginOverlay.hidden = false;

  void getUsuariosActivos().then(usuarios => {
    elLoginUsuario.replaceChildren(...usuarios.map(u => new Option(u, u)));
  });

  const intentar = async () => {
    const nombre = elLoginUsuario.value;
    const pin = elLoginPin.value.trim();
    elLoginError.textContent = '';

    if (!nombre || !pin) {
      elLoginError.textContent = 'Completa todos los campos';
      return;
    }

    elLoginBtn.disabled = true;
    elLoginBtn.textContent = 'Verificando...';

    try {
      const res = await loginSupabase(nombre, pin);

      if (!res.ok) {
        elLoginError.textContent = res.error ?? 'Error';
        elLoginBtn.disabled = false;
        elLoginBtn.textContent = 'Entrar';
        return;
      }

      await guardarSesion(nombre);
      location.reload();
    } catch (e) {
      elLoginError.textContent = 'Error de conexión';
      elLoginBtn.disabled = false;
      elLoginBtn.textContent = 'Entrar';
    }
  };

  elLoginBtn.addEventListener('click', intentar);
  elLoginPin.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') void intentar();
  });
  elLoginPin.focus();

  elBtnIrCambiarPin.addEventListener('click', () => {
    elLoginBox.hidden = true;
    elCambiarPinBox.hidden = false;
    void getUsuariosActivos().then(usuarios => {
      elCpUsuario.replaceChildren(...usuarios.map(u => new Option(u, u)));
    });
    elCpPinViejo.value = '';
    elCpPinNuevo.value = '';
    elCpPinConfirmar.value = '';
    elCpError.textContent = '';
    elCpPinViejo.focus();
  });

  elCpVolver.addEventListener('click', () => {
    elCambiarPinBox.hidden = true;
    elLoginBox.hidden = false;
  });

  elCpGuardar.addEventListener('click', async () => {
    const nombre = elCpUsuario.value;
    const pinViejo = elCpPinViejo.value.trim();
    const pinNuevo = elCpPinNuevo.value.trim();
    const pinConfirmar = elCpPinConfirmar.value.trim();

    elCpError.textContent = '';

    if (!pinViejo || !pinNuevo || !pinConfirmar) {
      elCpError.textContent = 'Completa todos los campos';
      return;
    }
    if (pinNuevo !== pinConfirmar) {
      elCpError.textContent = 'Los PIN nuevos no coinciden';
      return;
    }
    if (pinNuevo.length < 4) {
      elCpError.textContent = 'El PIN debe tener al menos 4 dígitos';
      return;
    }

    elCpGuardar.disabled = true;
    elCpGuardar.textContent = 'Guardando...';

    try {
      const res = await cambiarPinSupabase(nombre, pinViejo, pinNuevo);

      if (!res.ok) {
        elCpError.textContent = res.error ?? 'Error';
        elCpGuardar.disabled = false;
        elCpGuardar.textContent = 'Guardar';
        return;
      }

      elCpError.textContent = '';
      alert('PIN actualizado correctamente');
      elCambiarPinBox.hidden = true;
      elLoginBox.hidden = false;
    } catch (e) {
      elCpError.textContent = 'Error de conexión';
      elCpGuardar.disabled = false;
      elCpGuardar.textContent = 'Guardar';
    }
  });
}

async function enviarLomasMasivo() {
  if (seleccionMultiple.size === 0) return;
  const seriales = Array.from(seleccionMultiple);
  if (!confirm(`¿Enviar ${seriales.length} router(s) a Lomas?`)) return;

  try {
    await service.transferirALomasMasivo({ seriales, usuario: usuarioActual });
    seleccionMultiple.clear();
    await refresh();
  } catch (e) {
    alert(e instanceof Error ? e.message : 'Error');
  }
}

function actualizarModoDevolucion() {
  const activo = modoDevolucion;
  elBtnDevolverParaiso.classList.toggle('activo', activo);
  elBtnRegistrarSalida.textContent = activo ? 'Confirmar devolución' : 'Registrar salida';
  elSalidaTecnico.disabled = activo;
  elSalidaFecha.disabled = activo;
  elSalidaMotivo.disabled = activo;
}

async function ejecutarDevolucion() {
  if (!selectedSerial) return;
  if (!confirm('¿Confirmar devolución a Paraíso? El router saldrá de Lomas.')) return;
  try {
    await service.devolverAParaiso({ serial: selectedSerial, usuario: usuarioActual });
    modoDevolucion = false;
    actualizarModoDevolucion();
    selectedSerial = null;
    await refresh();
  } catch (e) {
    alert(e instanceof Error ? e.message : 'Error al devolver');
  }
}

async function importarExcel() {
  abrirImportModal(async (file) => {
    try {
      const { parseExcel } = await import('../domain/services/import-service');

      const payload = await parseExcel(file, agenciaActual);

      // Filtrar seriales que ya existen
      const actuales = await routerRepo.getAll();
      const mapaActual = new Map(actuales.map(r => [r.serial, r]));

      const routersNuevos: Router[] = [];
      const routersActualizados: Router[] = [];

      payload.routers.forEach(r => {
        const ex = mapaActual.get(r.serial);
        if (ex) {
          ex.estado = r.estado;
          ex.ubicacion = r.ubicacion;
          ex.tecnicoActual = r.tecnicoActual;
          ex.clienteActual = r.clienteActual;
          ex.actualizadoEn = Date.now();
          routersActualizados.push(ex);
        } else {
          routersNuevos.push(r);
        }
      });

      const tiposRelevantes = new Set(['retorno', 'revision', 'merma']);
      const movsNuevos = payload.movimientos.filter(m => {
        if (mapaActual.has(m.routerSerial)) {
          return tiposRelevantes.has(m.tipo);
        }
        return true;
      });

      if (routersNuevos.length === 0 && routersActualizados.length === 0) {
        alert(
          `Nada que importar.\n` +
          `Duplicados en Excel: ${payload.duplicados.length}\n` +
          `Errores: ${payload.errores.length}`
        );
        return;
      }

      // Guardar routers en Supabase
      for (const r of [...routersActualizados, ...routersNuevos]) {
        await routerRepo.save(r);
      }

      // Guardar movimientos en Supabase
      const movRepoLocal = movRepo;
      for (const m of movsNuevos) {
        await movRepoLocal.save(m);
      }

      alert(
        `Importación completa.\n` +
        `Routers creados: ${routersNuevos.length}\n` +
        `Routers actualizados: ${routersActualizados.length}\n` +
        `Movimientos: ${movsNuevos.length}\n` +
        `Duplicados en Excel: ${payload.duplicados.length}\n` +
        `Errores: ${payload.errores.length}`
      );
      await refresh();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error al importar');
    }
  });
}

// ── Datos ──────────────────────────────────────────────

function actualizarBotonAgregar() {
  const enParaiso = agenciaActual === 'paraiso';
  const mostrar = enParaiso
    ? currentFilter !== 'optimo'      // Paraíso: no en óptimos
    : currentFilter === 'optimo';     // Lomas: solo en óptimos
  elBtnAgregar.hidden = !mostrar;

  const textos: Record<EstadoRouter, string> = {
    nuevo: 'Agregar nuevo',
    optimo: 'Agregar optimo',
    en_revision: 'Agregar retorno',
    dañado: 'Agregar',
    salida_externa: 'Agregar', // 👈 Agrega esta línea para quitar el error
  };
  elBtnAgregar.textContent = textos[currentFilter];
}

function actualizarOpcionesFiltro() {
  const opcionRevision = elFiltro.querySelector<HTMLOptionElement>('[data-opcion="en_revision"]');
  if (!opcionRevision) return;

  if (agenciaActual === 'lomas') {
    opcionRevision.hidden = true;
    // Si estaba seleccionada, mover a nuevo
    if (currentFilter === 'en_revision') {
      currentFilter = 'nuevo';
      elFiltro.value = 'nuevo';
    }
  } else {
    opcionRevision.hidden = false;
  }
}

async function refresh() {
  const lomasRequest = agenciaActual === 'paraiso'
    ? new SupabaseRouterRepository('lomas').getAll()
    : Promise.resolve<Router[]>([]);

  const [routersData, movsData, routersLomas] = await Promise.all([
    routerRepo.getAll(),
    movRepo.getAll(),
    lomasRequest,
  ]);
  routers = routersData;
  movimientos = movsData;
  serialesEnLomas = new Set(routersLomas.map(r => r.serial));
  // Si el seleccionado ya no está en el filtro actual, limpiar selección
  if (selectedSerial) {
    const still = filteredRouters().some(r => r.serial === selectedSerial);
    if (!still) selectedSerial = null;
  }
  renderTabla();
    await renderDetalle();
    renderStock();
    renderHistorialRevisiones();
    if (currentFilter !== 'en_revision') {
    selectedMovId = null;
    elHistorialDetalle.hidden = true;
    elPerdidaCable.checked = false;
    elPerdidaInternet.checked = false;
  }
}


const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

function filteredRouters(): Router[] {
  return routers
    .filter(r => r.estado === currentFilter)
    .filter(r => currentSearch === '' || r.serial.toLowerCase().includes(currentSearch))
    .filter(r => {
      const f = filtrosActivos;
      if (f.tipo && getTipoLabel(r.tipo) !== f.tipo) return false;
      if (f.tecnico && r.tecnicoActual !== f.tecnico) return false;
      if (f.tecnologia && r.tecnologia !== f.tecnologia) return false;
      if (f.ubicacion && !cumpleFiltroUbicacion(r, f.ubicacion)) return false;
      if (f.agencia) {
        const ag = r.agencia === 'paraiso' ? 'Paraíso' : 'Lomas';
        if (ag !== f.agencia) return false;
      }
      if (f.lote && String(r.lote ?? '') !== f.lote) return false;
      if (f.fechaIngreso) {
        const d = new Date(r.fechaIngreso);
        const iso = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
        if (iso !== f.fechaIngreso) return false;
      }
      if (f.fechaSalida && !routerSalioEnFecha(r, f.fechaSalida)) return false;
      if (rangoDesde) {
        const d = new Date(r.fechaIngreso);
        const iso = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
        if (iso < rangoDesde) return false;
      }
      if (rangoHasta) {
        const d = new Date(r.fechaIngreso);
        const iso = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
        if (iso > rangoHasta) return false;
      }
      return true;
    });
}

function sortRows<T>(rows: T[], cols: TableColumn<T>[], state: SortState): T[] {
  const column = cols.find(c => c.key === state.key) ?? cols[0];
  if (!column) return rows;

  const getValue = column.sortValue ?? column.value;
  const direction = state.dir === 'asc' ? 1 : -1;

  return [...rows].sort((a, b) => {
    const aValue = getValue(a);
    const bValue = getValue(b);
    const aEmpty = aValue == null || aValue === '';
    const bEmpty = bValue == null || bValue === '';

    // Los valores vacíos quedan siempre al final, sin importar la dirección.
    if (aEmpty || bEmpty) {
      if (aEmpty && bEmpty) return 0;
      return aEmpty ? 1 : -1;
    }

    if (typeof aValue === 'number' && typeof bValue === 'number') {
      return (aValue - bValue) * direction;
    }

    return collator.compare(String(aValue), String(bValue)) * direction;
  });
}

function nextSort<T>(state: SortState, column: TableColumn<T>): SortState {
  if (state.key === column.key) {
    return { key: column.key, dir: state.dir === 'asc' ? 'desc' : 'asc' };
  }
  return { key: column.key, dir: column.defaultDir ?? 'asc' };
}

function sortStateFor<T>(
  state: SortState,
  cols: TableColumn<T>[],
  fallback: SortState,
): SortState {
  return cols.some(c => c.key === state.key) ? state : fallback;
}

// ── Render ─────────────────────────────────────────────
const COLUMNAS_NUEVO: TableColumn<Router>[] = [
  { key: 'serial', label: 'Serial', value: r => r.serial, prioridad: 1 },
  { key: 'tipo', label: 'Tipo', value: r => getTipoLabel(r.tipo), prioridad: 1 },
  { key: 'fechaIngreso', label: 'Fecha ingreso', value: r => formatDate(r.fechaIngreso), sortValue: r => r.fechaIngreso, prioridad: 2, defaultDir: 'desc' },
  { key: 'ubicacion', label: 'Ubicación', value: r => getUbicacionLabel(r.ubicacion), sortValue: r => r.ubicacion ?? undefined, prioridad: 2 },
  { key: 'lote', label: 'Lote', value: r => String(r.lote ?? '—'), sortValue: r => r.lote ?? undefined, prioridad: 3 },
  { key: 'cliente', label: 'Cliente', value: r => r.clienteActual ?? '—', sortValue: r => r.clienteActual ?? undefined, prioridad: 3 },
  { key: 'motivo', label: 'Motivo', value: r => r.motivoUso ?? '—', sortValue: r => r.motivoUso ?? undefined, prioridad: 3 },
  { key: 'tecnologia', label: 'Tecnología', value: r => r.tecnologia ?? '—', sortValue: r => r.tecnologia ?? undefined, prioridad: 3 },
  { key: 'tecnico', label: 'Técnico', value: r => r.tecnicoActual ?? '—', sortValue: r => r.tecnicoActual ?? undefined, prioridad: 3 },
];

const COLUMNAS_OPTIMO: TableColumn<Router>[] = [
  { key: 'serial', label: 'Serial', value: r => r.serial, prioridad: 1 },
  { key: 'tipo', label: 'Tipo', value: r => getTipoLabel(r.tipo), prioridad: 1 },
  { key: 'fechaIngreso', label: 'Fecha ingreso', value: r => formatDate(r.fechaIngreso), sortValue: r => r.fechaIngreso, prioridad: 2, defaultDir: 'desc' },
  { key: 'ubicacion', label: 'Ubicación', value: r => getUbicacionLabel(r.ubicacion), sortValue: r => r.ubicacion ?? undefined, prioridad: 2 },
  { key: 'cliente', label: 'Cliente', value: r => r.clienteActual ?? '—', sortValue: r => r.clienteActual ?? undefined, prioridad: 3 },
  { key: 'motivo', label: 'Motivo', value: r => r.motivoUso ?? '—', sortValue: r => r.motivoUso ?? undefined, prioridad: 3 },
  { key: 'tecnologia', label: 'Tecnología', value: r => r.tecnologia ?? '—', sortValue: r => r.tecnologia ?? undefined, prioridad: 3 },
  { key: 'tecnico', label: 'Técnico', value: r => r.tecnicoActual ?? '—', sortValue: r => r.tecnicoActual ?? undefined, prioridad: 3 },
];

const COLUMNAS_REVISION: TableColumn<Router>[] = [
  { key: 'serial', label: 'Serial', value: r => r.serial, prioridad: 1 },
  { key: 'tipo', label: 'Tipo', value: r => getTipoLabel(r.tipo), prioridad: 1 },
  { key: 'fechaIngreso', label: 'Fecha ingreso', value: r => formatDate(r.fechaIngreso), sortValue: r => r.fechaIngreso, prioridad: 2, defaultDir: 'desc' },
  { key: 'motivo', label: 'Motivo', value: r => r.motivoUso ?? '—', sortValue: r => r.motivoUso ?? undefined, prioridad: 2 },
  { key: 'cliente', label: 'Cliente', value: r => r.clienteActual ?? '—', sortValue: r => r.clienteActual ?? undefined, prioridad: 3 },
];

const COLUMNAS_HISTORIAL: TableColumn<Movimiento>[] = [
  { key: 'serial', label: 'Serial', value: m => m.routerSerial, prioridad: 1 },
  { key: 'tipo', label: 'Tipo', value: m => m.routerTipo ? getTipoLabel(m.routerTipo) : '—', sortValue: m => m.routerTipo ? getTipoLabel(m.routerTipo) : undefined, prioridad: 1 },
  { key: 'resultado', label: 'Estado', value: m => m.resultado === 'optimo' ? 'Revisado' : 'Merma', prioridad: 1 },
  { key: 'fechaRevision', label: 'Revisado el', value: m => formatDate(m.fecha), sortValue: m => m.fecha, prioridad: 2, defaultDir: 'desc' },
  { key: 'fechaRetorno', label: 'Ingresado el', value: m => m.fechaRetorno ? formatDate(m.fechaRetorno) : '—', sortValue: m => m.fechaRetorno, prioridad: 3, defaultDir: 'desc' },
];

function getColumnas(): TableColumn<Router>[] {
  switch (currentFilter) {
    case 'nuevo':
      return COLUMNAS_NUEVO;
    case 'optimo':
      return COLUMNAS_OPTIMO;
    case 'en_revision':
      return COLUMNAS_REVISION;
    default:
      return [];
  }
}

function crearThOrdenable<T>(
  column: TableColumn<T>,
  state: SortState,
  onSort: (column: TableColumn<T>) => void,
): HTMLTableCellElement {
  const th = document.createElement('th');
  th.classList.add('th-sortable', `col-p${column.prioridad}`);

  const activo = state.key === column.key;
  th.setAttribute(
    'aria-sort',
    activo ? (state.dir === 'asc' ? 'ascending' : 'descending') : 'none',
  );

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'th-sort';
  btn.classList.toggle('activo', activo);
  btn.title = `Ordenar por ${column.label}`;

  const label = document.createElement('span');
  label.className = 'th-sort-label';
  label.textContent = column.label;

  const indicator = document.createElement('span');
  indicator.className = 'sort-indicator';
  indicator.setAttribute('aria-hidden', 'true');
  indicator.textContent = activo ? (state.dir === 'asc' ? '▲' : '▼') : '↕';

  btn.append(label, indicator);
  btn.addEventListener('click', () => onSort(column));
  th.append(btn);
  return th;
}

function crearFilaCabecera<T>(
  cols: TableColumn<T>[],
  state: SortState,
  onSort: (column: TableColumn<T>) => void,
): HTMLTableRowElement {
  const tr = document.createElement('tr');
  cols.forEach(c => tr.append(crearThOrdenable(c, state, onSort)));
  return tr;
}

function renderTablaHead(cols: TableColumn<Router>[], page: Router[]) {
  const head = document.querySelector<HTMLTableSectionElement>('#tabla-head')!;
  const puedeSeleccionarMultiple = currentFilter === 'nuevo' && agenciaActual === 'paraiso';

  const tr = crearFilaCabecera(cols, tablaSort, (column) => {
    tablaSort = nextSort(tablaSort, column);
    currentPage = 1;
    renderTabla();
  });

  if (puedeSeleccionarMultiple) {
    const th = document.createElement('th');
    th.className = 'col-check';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.id = 'check-all';
    th.append(cb);
    tr.prepend(th);
  }

  head.replaceChildren(tr);

  const checkAll = document.getElementById('check-all') as HTMLInputElement | null;
  if (checkAll) {
    checkAll.addEventListener('change', () => {
      if (checkAll.checked) page.forEach(r => seleccionMultiple.add(r.serial));
      else page.forEach(r => seleccionMultiple.delete(r.serial));
      renderTabla();
    });
  }
}

function renderTabla() {
  const cols = getColumnas();
  const fallbackSort: SortState = { key: 'fechaIngreso', dir: 'desc' };
  tablaSort = sortStateFor(tablaSort, cols, fallbackSort);

  const list = sortRows(filteredRouters(), cols, tablaSort);
  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (currentPage > totalPages) currentPage = totalPages;

  const start = (currentPage - 1) * pageSize;
  const page = list.slice(start, start + pageSize);

  renderTablaHead(cols, page);

  elContador.textContent = `Mostrando ${page.length} de ${total}`;
  elPagInfo.textContent = String(currentPage);
  elPagPrev.disabled = currentPage <= 1;
  elPagNext.disabled = currentPage >= totalPages;

  const puedeSeleccionarMultiple = currentFilter === 'nuevo' && agenciaActual === 'paraiso';

  elTablaBody.replaceChildren(
    ...page.map(r => {
      const tr = document.createElement('tr');
      if (r.serial === selectedSerial) tr.classList.add('selected');

      if (puedeSeleccionarMultiple) {
        const tdCheck = document.createElement('td');
        tdCheck.className = 'col-check';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = seleccionMultiple.has(r.serial);
        cb.addEventListener('click', (e) => e.stopPropagation());
        cb.addEventListener('change', () => {
          if (cb.checked) seleccionMultiple.add(r.serial);
          else seleccionMultiple.delete(r.serial);
          renderTabla();
          renderDetalle();
        });
        tdCheck.append(cb);
        tr.append(tdCheck);
      }

      cols.forEach(c => {
        const td = document.createElement('td');
        td.textContent = c.value(r);
        td.classList.add(`col-p${c.prioridad}`);
        tr.append(td);
      });

      tr.addEventListener('click', () => {
        selectedSerial = (selectedSerial === r.serial) ? null : r.serial;
        renderTabla();
        renderDetalle();
      });
      return tr;
    }),
  );

  const n = seleccionMultiple.size;
  if (n > 0) {
    elBarraMultiple.hidden = false;
    elMultiContador.textContent = `${n} seleccionado${n > 1 ? 's' : ''}`;
  } else {
    elBarraMultiple.hidden = true;
  }

  const checkAll = document.getElementById('check-all') as HTMLInputElement | null;
  if (checkAll) {
    checkAll.disabled = !puedeSeleccionarMultiple || page.length === 0;
    checkAll.checked = page.length > 0 && page.every(r => seleccionMultiple.has(r.serial));
  }
}

async function renderDetalle() {
  // Cerrar acordeones si cambió el router
  if (selectedSerial !== lastSelectedSerial) {
    elAccInfo.classList.remove('abierto');
    elAccSalida.classList.remove('abierto');
    lastSelectedSerial = selectedSerial;
  }

  if (seleccionMultiple.size > 0) {
    elDetalleInfo.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center;">
        <strong>${seleccionMultiple.size} router${seleccionMultiple.size > 1 ? 's' : ''} seleccionado${seleccionMultiple.size > 1 ? 's' : ''}</strong><br>
        <span style="font-size:10px;color:#666;">Usa los botones de arriba para enviarlos a Lomas</span>
      </div>
    `;
    elAccInfo.hidden = false;
    elAccSalida.hidden = false;
    elFormSalida.hidden = true;
    elFormRevision.hidden = true;
    elBtnAsignarCliente.hidden = true;
    elFormDesasignar.hidden = true;
    return;
  }

  const router = selectedSerial ? routers.find(r => r.serial === selectedSerial) : null;

  if (!router) {
    elDetalleInfo.innerHTML = `
      <div><strong>Serial:</strong> —</div>
      <div><strong>Técnico:</strong> —</div>
      <div><strong>Fecha de ingreso:</strong> —</div>
      <div><strong>Cliente:</strong> —</div>
      <div><strong>Tipo:</strong> —</div>
      <div><strong>Ubicación:</strong> —</div>
      <div><strong>Agencia:</strong> —</div>
      <div><strong>Tecnología:</strong> —</div>
    `;
    elFormSalida.hidden = true;
    elFormRevision.hidden = true;
    elBtnAsignarCliente.hidden = true;
    elAccInfo.hidden = true;
    elAccSalida.hidden = true;
    elFormDesasignar.hidden = true;
    elBtnDevolverParaiso.hidden = true;
    return;
  }

  const mostrarFechaSalida = router.ubicacion === 'campo'
    || (agenciaActual === 'paraiso' && routerEstaEnLomas(router));
  const fechaSalida = fechaSalidaRouter(router);
  const fechaSalidaInfo = mostrarFechaSalida
    ? `<div><strong>Fecha de salida:</strong> ${fechaSalida != null ? formatDate(fechaSalida) : '—'}</div>`
    : '';

  elDetalleInfo.innerHTML = `
    <div><strong>Serial:</strong> ${router.serial} <button class="btn-copy" data-copy="${router.serial}" title="Copiar serial"><svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg></button></div>
    <div><strong>Técnico:</strong> ${router.tecnicoActual ?? '—'}</div>
    <div><strong>Fecha de ingreso:</strong> ${formatDate(router.fechaIngreso)}</div>
    <div><strong>Cliente:</strong> ${router.clienteActual ?? '—'}</div>
    ${fechaSalidaInfo}
    <div><strong>Tipo:</strong> ${getTipoLabel(router.tipo)}</div>
    <div><strong>Ubicación:</strong> ${getUbicacionLabel(router.ubicacion)}</div>
    <div><strong>Agencia:</strong> ${router.agencia === 'paraiso' ? 'Paraíso' : 'Lomas'}</div>
    <div><strong>Tecnología:</strong> ${router.tecnologia ?? '—'}</div>
    ${currentFilter === 'en_revision' ? `<div style="grid-column: 1 / -1;"><strong>Motivo:</strong> ${router.motivoUso ?? '—'}</div>` : ''}
  `;

  const tieneTecnico = Boolean(router.tecnicoActual && router.tecnicoActual.trim());
  const tieneCliente = Boolean(router.clienteActual && router.clienteActual.trim());

  const puedeAsignarCliente =
    router.estado !== 'en_revision'
    && router.ubicacion === 'campo'
    && tieneTecnico
    && !tieneCliente;

  elBtnAsignarCliente.hidden = !puedeAsignarCliente;
  elFormDesasignar.hidden = router.ubicacion !== 'campo' || tieneCliente;
  elAccInfo.hidden = false;
  elAccSalida.hidden = true;

  const esLomas = agenciaActual === 'lomas';
  const enOficina = router.ubicacion === 'oficina';
  const puedeDevolver = esLomas && enOficina;
  elBtnDevolverParaiso.hidden = !puedeDevolver;

  if (!puedeDevolver && modoDevolucion) {
    modoDevolucion = false;
    actualizarModoDevolucion();
  }

  const btnCopy = elDetalleInfo.querySelector<HTMLButtonElement>('.btn-copy');
  btnCopy?.addEventListener('click', async () => {
    const texto = btnCopy.dataset.copy ?? '';
    await navigator.clipboard.writeText(texto);
    btnCopy.classList.add('copiado');
    setTimeout(() => btnCopy.classList.remove('copiado'), 1000);
  });

  if (router.estado === 'en_revision') {
    elAccSalida.hidden = true;
    elFormSalida.hidden = true;
    elFormRevision.hidden = false;
    elRevisionSerial.value = router.serial;
    elRevisionDetalle.value = '';
    setToday(elRevisionFecha);
  } else {
    const puedeRegistrarSalida = router.ubicacion === 'oficina' && !tieneCliente;
    elAccSalida.hidden = !puedeRegistrarSalida;
    elFormSalida.hidden = !puedeRegistrarSalida;
    elFormRevision.hidden = true;
    elSalidaSerial.value = router.serial;
    setToday(elSalidaFecha);
  }
}

function renderStock() {
  const enRevision = currentFilter === 'en_revision';
  const stock: StockPorTipo[] = enRevision
    ? calcularEnRevision(routers)
    : calcularStockPorTipo(
        routers,
        currentFilter as 'nuevo' | 'optimo',
        agenciaActual,
      );

  elStockLista.replaceChildren(
    ...stock.map(s => {
      const div = document.createElement('div');
      div.className = 'stock-item';
      const alertaClass = s.alerta === 'ok' ? 'ok' : s.alerta === 'bajo' ? 'bajo' : 'agotado';
      div.innerHTML = `
        ${enRevision ? '<span></span>' : `<span class="dot ${alertaClass}"></span>`}
        <span class="nombre">${getTipoLabel(s.tipo)}</span>
        <span class="num">${s.cantidad}</span>
      `;
      return div;
    }),
  );

  const total = stock.reduce((acc, s) => acc + s.cantidad, 0);
  document.getElementById('stock-total-num')!.textContent = String(total);
}

function renderHistorialRevisiones() {
  if (currentFilter !== 'en_revision') {
    elAccHistorial.hidden = true;
    elHistorialDetalle.hidden = true;
    return;
  }

  const fallbackSort: SortState = { key: 'fechaRevision', dir: 'desc' };
  historialSort = sortStateFor(historialSort, COLUMNAS_HISTORIAL, fallbackSort);

  const revisiones = sortRows(
    movimientos
      .filter(m => m.tipo === 'revision' || m.tipo === 'merma')
      .filter(m => histSearch === '' || m.routerSerial.toLowerCase().includes(histSearch))
      .filter(m => {
        const f = filtrosHist;
        if (f.tipo && m.routerTipo && getTipoLabel(m.routerTipo) !== f.tipo) return false;
        if (f.resultado) {
          const r = m.resultado === 'optimo' ? 'Revisado' : 'Merma';
          if (r !== f.resultado) return false;
        }
        if (f.fechaRevision) {
          const d = new Date(m.fecha);
          const iso = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
          if (iso !== f.fechaRevision) return false;
        }
        if (histRangoDesde) {
          const d = new Date(m.fecha);
          const iso = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
          if (iso < histRangoDesde) return false;
        }
        if (histRangoHasta) {
          const d = new Date(m.fecha);
          const iso = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
          if (iso > histRangoHasta) return false;
        }
        return true;
      }),
    COLUMNAS_HISTORIAL,
    historialSort,
  );

  elAccHistorial.hidden = false;

  histTotal = revisiones.length;
  const totalPages = Math.max(1, Math.ceil(histTotal / histPageSize));
  if (histPage > totalPages) histPage = totalPages;

  const start = (histPage - 1) * histPageSize;
  const page = revisiones.slice(start, start + histPageSize);

  elHistContador.textContent = `Mostrando ${page.length} de ${histTotal}`;
  elHistPagInfo.textContent = String(histPage);
  elHistPagPrev.disabled = histPage <= 1;
  elHistPagNext.disabled = histPage >= totalPages;

  const head = document.querySelector<HTMLTableSectionElement>('#historial-head')!;
  head.replaceChildren(crearFilaCabecera(COLUMNAS_HISTORIAL, historialSort, (column) => {
    historialSort = nextSort(historialSort, column);
    histPage = 1;
    renderHistorialRevisiones();
  }));

  const mkTd = (texto: string, prioridad: 1 | 2 | 3) => {
    const td = document.createElement('td');
    td.textContent = texto;
    td.classList.add(`col-p${prioridad}`);
    return td;
  };

  elHistorialBody.replaceChildren(
    ...page.map(m => {
      const tr = document.createElement('tr');
      if (m.id === selectedMovId) tr.classList.add('selected');

      tr.append(...COLUMNAS_HISTORIAL.map(c => mkTd(c.value(m), c.prioridad)));

      tr.addEventListener('click', () => {
        if (selectedMovId === m.id) {
          selectedMovId = null;
          elHistorialDetalle.hidden = true;
        } else {
          selectedMovId = m.id;
          renderHistorialDetalle(m);
        }
        renderHistorialRevisiones();
      });
      return tr;
    }),
  );
}

function renderHistorialDetalle(m: Movimiento) {
  const router = routers.find(r => r.serial === m.routerSerial);
  elHistorialDetalle.hidden = false;
  elHistorialDetalle.innerHTML = `
    <div class="detalle-info">
      <div><strong>${m.routerSerial}</strong></div>
      <div><strong>Técnico:</strong> ${m.tecnico ?? '—'}</div>
      <div><strong>Fabricante:</strong> ${router?.fabricante ?? '—'}</div>
      <div><strong>Cliente:</strong> ${m.cliente ?? '—'}</div>
      <div><strong>Fecha de retorno:</strong> ${m.fechaRetorno ? formatDate(m.fechaRetorno) : '—'}</div>
      <div><strong>Fecha de revisión:</strong> ${formatDate(m.fecha)}</div>
      <div><strong>Tipo:</strong> ${m.routerTipo ? getTipoLabel(m.routerTipo) : '—'}</div>
      <div><strong>Detalle:</strong> ${m.detalle ?? '—'}</div>
    </div>
  `;
}

// ── Acciones ───────────────────────────────────────────
async function agregarRouter() {
  if (currentFilter === 'nuevo') {
    abrirNuevoModal(async (data) => {
      try {
        await service.registrarNuevo({ ...data, usuario: usuarioActual, agencia: agenciaActual });
        await refresh();
      } catch (e) {
        alert(e instanceof Error ? e.message : 'Error al registrar');
      }
    });
  } else {
    // 'optimo' o 'en_revision' → modal de retorno
    const destino = currentFilter === 'optimo' ? 'optimo' : 'a_revisar';
    abrirRetornoModal(destino, async (data) => {
      try {
        await service.registrarRetorno({ ...data, usuario: usuarioActual, agencia: agenciaActual });
        await refresh();
      } catch (e) {
        alert(e instanceof Error ? e.message : 'Error al registrar retorno');
      }
    });
  }
}

async function asignarCliente() {
  if (!selectedSerial) return;
  const router = routers.find(r => r.serial === selectedSerial);
  if (!router) return;
  elFormDesasignar.hidden = true;

  const esLomas = agenciaActual === 'lomas';
  const enOficina = router.ubicacion === 'oficina';
  const puedeDevolver = esLomas && enOficina;

  elBtnDevolverParaiso.hidden = !puedeDevolver;
  if (!puedeDevolver && modoDevolucion) {
    modoDevolucion = false;
    actualizarModoDevolucion();
  }

  abrirClienteModal(router.clienteActual, async (data) => {
    try {
      await service.asignarCliente({
        serial: selectedSerial!,
        cliente: data.cliente,
        motivo: data.motivo,
        usuario: usuarioActual,
      });
      await refresh();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error al asignar');
    }
  });
}

async function registrarSalida() {
  if (!selectedSerial) return;
  const tecnico = elSalidaTecnico.value;
  const motivo = elSalidaMotivo.value;
  if (!tecnico) { alert('Selecciona un técnico'); return; }
  try {
    if (motivo === 'Lomas') {
      await service.transferirALomas({
        serial: selectedSerial,
        usuario: usuarioActual,
        tecnico,
      });
    } else {
      const fechaInput = elSalidaFecha.value; // "YYYY-MM-DD"
      const fechaMs = fechaInput ? new Date(fechaInput + 'T12:00:00').getTime() : Date.now();
      await service.registrarSalida({ serial: selectedSerial, tecnico, motivo, usuario: usuarioActual, fecha: fechaMs });
    }
    selectedSerial = null;
    await refresh();
  } catch (e) {
    alert(e instanceof Error ? e.message : 'Error');
  }
}

async function desasignarTecnico() {
  if (!selectedSerial) return;
  if (!confirm('¿Devolver este router a oficina y quitarle el técnico?')) return;
  try {
    await service.desasignarTecnico({ serial: selectedSerial, usuario: usuarioActual });
    await refresh();
  } catch (e) {
    alert(e instanceof Error ? e.message : 'Error al desasignar');
  }
}

async function registrarRevision(resultado: 'optimo' | 'merma') {
  if (!selectedSerial) return;
  const detalle = elRevisionDetalle.value.trim() || undefined;
  const fechaInput = elRevisionFecha.value;
  const fecha = fechaInput ? new Date(fechaInput + 'T12:00:00').getTime() : Date.now();
  const router = routers.find(r => r.serial === selectedSerial);
  if (!router) return;

  let nuevoTipo: TipoRouter | undefined;

  if (resultado === 'optimo') {
    const pierdeCable = elPerdidaCable.checked;
    const pierdeInternet = elPerdidaInternet.checked;

    if (pierdeCable && pierdeInternet) {
      alert('No puedes marcar ambas características como perdidas');
      return;
    }

    if (router.tipo === 'duo') {
      if (pierdeCable) nuevoTipo = 'internet';
      if (pierdeInternet) nuevoTipo = 'cable';
    }
  }

  try {
    await service.registrarRevision({
      serial: selectedSerial,
      resultado,
      detalle,
      nuevoTipo,
      fecha,
      usuario: usuarioActual,
    });
    selectedSerial = null;
    await refresh();
  } catch (e) {
    alert(e instanceof Error ? e.message : 'Error al registrar revisión');
  }
}


// ── Arranque ───────────────────────────────────────────
void init();
