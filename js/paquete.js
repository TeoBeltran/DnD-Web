// Copiar, exportar e importar un mapa completo: terreno, objetos, eventos, notas e imágenes.
// Las fichas y lo que pasó jugando no se incluyen.
import { cargarImagen, cargarMapa, cargarSecretos, guardarImagen, guardarMapa, guardarSecretos } from './almacenamiento.js';
import { claveDentroDelMapa, duplicarMapa, mapaATexto, textoAMapa } from './modelo-mapa.js';
import { MAX_TEXTO, conImagenesNuevas, imagenesDe, revisarEvento } from './eventos.js';

async function leerMapa(id) {
    const mapa = await cargarMapa(id);
    if (!mapa) throw new Error('Ese mapa ya no existe.');
    return mapa;
}

// blobDe(id) devuelve el archivo de una imagen, o undefined si falta.
async function guardarTodo(mapa, notas, eventos, blobDe) {
    const { eventos: propios, ids } = conImagenesNuevas(eventos);
    await guardarMapa(mapa);
    for (const [viejo, nuevo] of ids) {
        const blob = await blobDe(viejo);
        if (blob) await guardarImagen(nuevo, blob);
    }
    if (notas || propios.length) await guardarSecretos({ mapaId: mapa.id, notas, eventos: propios });
}

export async function duplicarCompleto(id) {
    const { notas, eventos } = await cargarSecretos(id);
    await guardarTodo(duplicarMapa(await leerMapa(id)), notas, eventos, cargarImagen);
}

const aDireccion = blob => new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => resolver(lector.result);
    lector.onerror = () => rechazar(lector.error);
    lector.readAsDataURL(blob);
});

// Devuelve { nombre, texto } del archivo.
async function exportarCompleto(id) {
    const mapa = await leerMapa(id);
    const { notas, eventos } = await cargarSecretos(id);
    const datos = JSON.parse(mapaATexto(mapa));
    if (notas || eventos.length) {
        const imagenes = {};
        for (const imagen of imagenesDe(eventos)) {
            const blob = await cargarImagen(imagen);
            if (blob) imagenes[imagen] = await aDireccion(blob);
        }
        datos.secretos = { notas, eventos, imagenes };
    }
    return { nombre: mapa.nombre, texto: JSON.stringify(datos, null, 2) };
}

export async function descargarCompleto(id) {
    const { nombre, texto } = await exportarCompleto(id);
    const url = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
    const enlace = document.createElement('a');
    enlace.href = url;
    // Se sacan los caracteres que Windows no permite en nombres de archivo.
    enlace.download = `mapa - ${nombre.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')}.json`;
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function importarCompleto(texto) {
    const mapa = textoAMapa(texto);
    const { notas, eventos = [], imagenes = {} } = JSON.parse(texto).secretos ?? {};
    if (!Array.isArray(eventos)) throw new Error('La lista de eventos del archivo tiene datos incorrectos.');
    const revisados = eventos.map(e => revisarEvento(e, k => claveDentroDelMapa(k, mapa.columnas, mapa.filas)));
    if (new Set(revisados.map(e => e.hex)).size !== revisados.length) throw new Error('El archivo tiene dos eventos en el mismo hexágono.');
    await guardarTodo(mapa, typeof notas === 'string' ? notas.slice(0, MAX_TEXTO * 2) : '', revisados, async id => {
        const direccion = imagenes[id];
        if (typeof direccion !== 'string' || !direccion.startsWith('data:image/')) return undefined;
        return (await fetch(direccion)).blob();
    });
}
