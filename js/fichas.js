// Aspecto de las fichas: color, iniciales e imagen. Lo usan el tablero, la lista y el formulario.
import { cargarImagen } from './almacenamiento.js';

export const COLORES = [
    ['Azul', '#1f6f8b'], ['Rojo', '#b23a2e'], ['Verde', '#3f7d4e'], ['Violeta', '#7a4a8c'], ['Naranja', '#c96f16'],
    ['Índigo', '#5563c1'], ['Rosa', '#c2447a'], ['Turquesa', '#23877b'], ['Marrón', '#8a5a33'], ['Gris', '#48565e'],
];

const LADO_IMAGEN = 256;
const imagenes = new Map();     // id -> ImageBitmap

export async function prepararImagen(id) {
    if (!id || imagenes.has(id)) return;
    const blob = await cargarImagen(id);
    if (blob) imagenes.set(id, await createImageBitmap(blob));
}

export const imagenDe = id => imagenes.get(id);

// Recorta la imagen elegida en un cuadrado chico. Si es vertical, prioriza la parte de arriba, que
// es donde suele estar la cara.
export async function achicarImagen(archivo) {
    let original;
    try { original = await createImageBitmap(archivo); } catch (e) {
        throw new Error('Ese archivo no es una imagen que el navegador pueda leer.');
    }
    const lado = Math.min(original.width, original.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = LADO_IMAGEN;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(original, (original.width - lado) / 2, (original.height - lado) * 0.15, lado, lado, 0, 0, LADO_IMAGEN, LADO_IMAGEN);
    return new Promise(resolver => canvas.toBlob(resolver, 'image/webp', 0.88));
}

// "Goblin 2" -> "G2", "Kael" -> "K"
export function iniciales(nombre) {
    return nombre.split(/\s+/).slice(0, 2).map(palabra => [...palabra][0] ?? '').join('').toUpperCase();
}

// Disco de radio R con centro en (x, y). "imagen" es un ImageBitmap opcional.
// Sin imagen van las letras elegidas o, si no hay, las iniciales del nombre.
export function dibujarDisco(ctx, x, y, R, { nombre, color, letras }, imagen) {
    const circulo = radio => { ctx.beginPath(); ctx.arc(x, y, radio, 0, Math.PI * 2); };
    circulo(R);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    circulo(R * 0.92);
    ctx.fillStyle = color;
    ctx.fill();
    if (imagen) {
        ctx.save();
        circulo(R * 0.80);
        ctx.clip();
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(imagen, x - R * 0.80, y - R * 0.80, R * 1.6, R * 1.6);
        ctx.restore();
    } else {
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 ${R * 0.95}px 'Alegreya Sans', sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(letras || iniciales(nombre), x, y + R * 0.31);
    }
}

// Para los canvas chicos de la lista y del formulario.
export function dibujarEnCanvas(canvas, lado, ficha, imagen) {
    const escala = window.devicePixelRatio || 1;
    canvas.width = canvas.height = lado * escala;
    const ctx = canvas.getContext('2d');
    ctx.scale(escala, escala);
    dibujarDisco(ctx, lado / 2, lado / 2, lado / 2, ficha, imagen);
}
