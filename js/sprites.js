// Dibujos de los terrenos. Cada tipo tiene img/terreno/<tipo>.png: una cuadrícula de 4x4 con 16
// dibujos, numerados de 0 a 15. Mientras falte la imagen se usa el color del terreno, con un tono
// apenas distinto por dibujo.
import { RAIZ3, trazarHex } from './hex.js';
import { TERRENOS, COLOR_DESCONOCIDO } from './terrenos.js';

const RECORTE = 0.05;       // se descarta de cada borde de la celda, por si quedaron líneas
const MAX_GUARDADOS = 600;

const imagenes = new Map();
const guardados = new Map();

export const tieneImagen = tipo => imagenes.has(tipo);

// Carga las imágenes que existan. Las que faltan se ignoran.
export async function cargarImagenes() {
    await Promise.all(Object.keys(TERRENOS).map(async tipo => {
        const imagen = new Image();
        imagen.src = `img/terreno/${tipo}.png`;
        try { await imagen.decode(); } catch (e) { return; }
        imagenes.set(tipo, imagen);
    }));
    guardados.clear();
}

// Devuelve un <canvas> de lado 2T con el hexágono ya recortado. Recortar es lento, así que se hace
// una vez por tipo, dibujo y tamaño, y después se reutiliza. "T" va en píxeles reales.
export function sprite(tipo, variante, T) {
    const nivel = 2 ** Math.min(8, Math.max(3, Math.ceil(Math.log2(T))));
    const id = `${tipo}|${variante}|${nivel}`;
    let canvas = guardados.get(id);
    if (canvas) return canvas;

    canvas = document.createElement('canvas');
    canvas.width = canvas.height = nivel * 2;
    const ctx = canvas.getContext('2d');
    ctx.beginPath();
    trazarHex(ctx, nivel, nivel, nivel);
    const imagen = imagenes.get(tipo);
    if (imagen) {
        const ancho = imagen.naturalWidth / 4, alto = imagen.naturalHeight / 4;
        ctx.clip();
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(imagen,
            (variante % 4 + RECORTE) * ancho, (Math.floor(variante / 4) + RECORTE) * alto,
            ancho * (1 - RECORTE * 2), alto * (1 - RECORTE * 2),
            0, 0, canvas.width, canvas.height);
    } else {
        ctx.fillStyle = TERRENOS[tipo]?.color ?? COLOR_DESCONOCIDO;
        ctx.fill();
        const tono = (variante * 7 % 16) / 15 - 0.5;
        ctx.fillStyle = `rgba(${tono > 0 ? '255,255,255' : '0,20,30'},${Math.abs(tono) * 0.3})`;
        ctx.fill();
    }
    if (guardados.size >= MAX_GUARDADOS) guardados.clear();
    guardados.set(id, canvas);
    return canvas;
}

// Canvas suelto para los botones del panel. dibujoDe(T) devuelve un canvas de lado 2T.
export function muestra(dibujoDe, T) {
    const escala = window.devicePixelRatio || 1;
    const canvas = document.createElement('canvas');
    const ancho = Math.ceil(T * RAIZ3), alto = Math.ceil(T * 2);
    canvas.width = ancho * escala;
    canvas.height = alto * escala;
    canvas.style.width = ancho + 'px';
    canvas.style.height = alto + 'px';
    const lado = T * 2 * escala;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(dibujoDe(T * escala), (canvas.width - lado) / 2, (canvas.height - lado) / 2, lado, lado);
    return canvas;
}
