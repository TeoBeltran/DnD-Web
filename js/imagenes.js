// Imágenes de los eventos, para mostrarlas en pantalla.
import { cargarImagen } from './almacenamiento.js';

const LADO_MAXIMO = 1600;
const direcciones = new Map();      // id -> Promise de una dirección blob:

// Dirección para un <img>, o null si la imagen no está.
export function direccionDe(id) {
    if (!direcciones.has(id)) {
        direcciones.set(id, cargarImagen(id).then(blob => {
            if (blob) return URL.createObjectURL(blob);
            direcciones.delete(id);
            return null;
        }));
    }
    return direcciones.get(id);
}

// Achica la imagen elegida, sin recortarla, para que no ocupe de más.
export async function reducirImagen(archivo) {
    let original;
    try { original = await createImageBitmap(archivo); } catch (e) {
        throw new Error('Ese archivo no es una imagen que el navegador pueda leer.');
    }
    const escala = Math.min(1, LADO_MAXIMO / Math.max(original.width, original.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(original.width * escala));
    canvas.height = Math.max(1, Math.round(original.height * escala));
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(original, 0, 0, canvas.width, canvas.height);
    return new Promise(resolver => canvas.toBlob(resolver, 'image/webp', 0.86));
}
