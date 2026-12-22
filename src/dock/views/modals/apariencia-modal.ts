import { abrirModal } from './modal-base';

const STORAGE_KEY = 'apariencia-fondo';
const COLOR_DEFECTO = '#F5F7F9';
const MAX_ANCHO = 1920;
const MAX_ALTO = 1200;
const MAX_PESO_ARCHIVO = 30 * 1024 * 1024;
const MAX_PESO_DATA_URL = 4_500_000;

export interface AparienciaGuardada {
  color?: string;
  imagen?: string;
}

function normalizarColor(color: unknown): string {
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)
    ? color
    : COLOR_DEFECTO;
}

function normalizarImagen(imagen: unknown): string | undefined {
  return typeof imagen === 'string' && /^data:image\/[a-z0-9.+-]+;base64,/i.test(imagen)
    ? imagen
    : undefined;
}

function normalizarApariencia(valor: unknown): AparienciaGuardada {
  if (!valor || typeof valor !== 'object') return {};
  const datos = valor as Partial<AparienciaGuardada>;
  const color = normalizarColor(datos.color);
  const imagen = normalizarImagen(datos.imagen);
  return imagen ? { color, imagen } : { color };
}

async function cargarApariencia(): Promise<AparienciaGuardada> {
  try {
    const datos = await chrome.storage.local.get(STORAGE_KEY);
    return normalizarApariencia(datos[STORAGE_KEY]);
  } catch {
    return {};
  }
}

async function guardarApariencia(apariencia: AparienciaGuardada): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEY]: apariencia });
}

async function restablecerApariencia(): Promise<void> {
  aplicarApariencia({});
  try {
    await chrome.storage.local.remove(STORAGE_KEY);
  } catch {
    alert('No se pudo restablecer el estilo guardado.');
  }
}

export function aplicarApariencia(apariencia: AparienciaGuardada): void {
  const color = normalizarColor(apariencia.color);
  const imagen = normalizarImagen(apariencia.imagen);
  const root = document.documentElement;

  root.style.setProperty('--fondo-color', color);
  root.style.setProperty('--fondo-imagen', imagen ? `url("${imagen}")` : 'none');
  document.body.classList.toggle('con-fondo-imagen', Boolean(imagen));
}

export async function inicializarApariencia(): Promise<void> {
  const btn = document.getElementById('btn-apariencia-login');
  btn?.addEventListener('click', () => {
    void abrirAparienciaModal();
  });

  aplicarApariencia(await cargarApariencia());
}

function cargarImagen(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    img.src = url;
  });
}

async function procesarImagen(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecciona un archivo de imagen válido.');
  }
  if (file.size > MAX_PESO_ARCHIVO) {
    throw new Error('La imagen es demasiado grande (máximo 30 MB).');
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await cargarImagen(url);
    if (!img.naturalWidth || !img.naturalHeight) {
      throw new Error('No se pudo leer la imagen seleccionada.');
    }

    const escala = Math.min(1, MAX_ANCHO / img.naturalWidth, MAX_ALTO / img.naturalHeight);
    const ancho = Math.max(1, Math.round(img.naturalWidth * escala));
    const alto = Math.max(1, Math.round(img.naturalHeight * escala));

    const canvas = document.createElement('canvas');
    canvas.width = ancho;
    canvas.height = alto;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('El navegador no pudo procesar la imagen.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, ancho, alto);

    let dataUrl = canvas.toDataURL('image/webp', 0.82);
    if (!dataUrl.startsWith('data:image/')) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    }
    if (dataUrl.length > MAX_PESO_DATA_URL) {
      dataUrl = canvas.toDataURL('image/webp', 0.62);
    }
    if (dataUrl.length > MAX_PESO_DATA_URL) {
      throw new Error('La imagen sigue siendo demasiado pesada para guardarse localmente.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function abrirAparienciaModal(): Promise<void> {
  const actual = await cargarApariencia();
  const borrador = {
    color: normalizarColor(actual.color),
    imagen: actual.imagen,
    nombre: null as string | null,
  };

  const form = document.createElement('div');
  form.className = 'apariencia-form';

  const preview = document.createElement('div');
  preview.className = 'apariencia-preview';
  preview.setAttribute('aria-label', 'Vista previa del fondo');

  const ayuda = document.createElement('p');
  ayuda.className = 'apariencia-hint';
  ayuda.textContent = 'El fondo se guarda solo en este equipo. Si eliges un color, se quitará la imagen de fondo.';

  const acciones = document.createElement('div');
  acciones.className = 'apariencia-acciones';

  const btnImagen = document.createElement('button');
  btnImagen.type = 'button';
  btnImagen.className = 'apariencia-btn';
  btnImagen.textContent = 'Subir imagen';

  const btnColor = document.createElement('button');
  btnColor.type = 'button';
  btnColor.className = 'apariencia-btn';

  const colorSwatch = document.createElement('span');
  colorSwatch.className = 'apariencia-color-swatch';

  const colorTexto = document.createElement('span');
  colorTexto.textContent = 'Elegir color';
  btnColor.append(colorSwatch, colorTexto);

  acciones.append(btnImagen, btnColor);

  const estado = document.createElement('p');
  estado.className = 'apariencia-estado';

  const inputImagen = document.createElement('input');
  inputImagen.type = 'file';
  inputImagen.accept = 'image/*';
  inputImagen.hidden = true;

  const inputColor = document.createElement('input');
  inputColor.type = 'color';
  inputColor.value = borrador.color;
  inputColor.hidden = true;

  const actualizarVista = () => {
    inputColor.value = borrador.color;
    colorSwatch.style.backgroundColor = borrador.color;
    preview.style.backgroundColor = borrador.color;
    preview.style.backgroundImage = borrador.imagen ? `url("${borrador.imagen}")` : 'none';
    preview.classList.toggle('con-imagen', Boolean(borrador.imagen));
  };

  actualizarVista();

  btnImagen.addEventListener('click', () => inputImagen.click());

  inputImagen.addEventListener('change', async () => {
    const file = inputImagen.files?.[0];
    if (!file) return;

    estado.classList.remove('error');
    estado.textContent = 'Preparando imagen...';
    btnImagen.disabled = true;
    btnColor.disabled = true;

    try {
      const dataUrl = await procesarImagen(file);
      borrador.imagen = dataUrl;
      borrador.nombre = file.name;
      actualizarVista();
      estado.textContent = `Imagen lista: ${file.name}`;
    } catch (e) {
      estado.classList.add('error');
      estado.textContent = e instanceof Error ? e.message : 'No se pudo procesar la imagen.';
    } finally {
      btnImagen.disabled = false;
      btnColor.disabled = false;
      inputImagen.value = '';
    }
  });

  btnColor.addEventListener('click', () => inputColor.click());

  inputColor.addEventListener('input', () => {
    borrador.color = normalizarColor(inputColor.value);
    borrador.imagen = undefined;
    borrador.nombre = null;
    estado.classList.remove('error');
    estado.textContent = 'Color de fondo seleccionado.';
    actualizarVista();
  });

  form.append(preview, ayuda, acciones, estado, inputImagen, inputColor);

  const cerrar = abrirModal({
    titulo: 'Apariencia',
    contenido: form,
    textoAceptar: 'Guardar cambios',
    textoCancelar: 'Restablecer estilo',
    onCancelar: () => {
      void restablecerApariencia();
    },
    onAceptar: async () => {
      const nueva: AparienciaGuardada = borrador.imagen
        ? { color: borrador.color, imagen: borrador.imagen }
        : { color: borrador.color };

      try {
        await guardarApariencia(nueva);
        aplicarApariencia(nueva);
        cerrar();
      } catch {
        estado.classList.add('error');
        estado.textContent = 'No se pudo guardar el fondo. Intenta con una imagen más pequeña.';
      }
    },
  });
}
