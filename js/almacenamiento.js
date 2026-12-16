// ÚNICO lugar que lee y guarda datos del tablero. Hoy usa localStorage; al pasar a online se
// cambia solo este archivo. Por eso las funciones son async aunque todavía no haga falta.
// (La única excepción es la preferencia de tema, que es siempre local: ver tema.js.)
//
// El prefijo evita choques con la web de fichas: en GitHub Pages comparten el mismo localStorage.
const PREFIJO = 'tablero_mapa_';
const PREFIJO_PARTIDA = 'tablero_partida_';
const PREFIJO_TIRADAS = 'tablero_tiradas_';

function leer(clave) {
    try { return JSON.parse(localStorage.getItem(clave)); } catch (e) { return null; }
}

// Los mapas guardados antes de que hubiera objetos no tienen esa lista.
const completarMapa = mapa => mapa && { ...mapa, objetos: mapa.objetos ?? {} };

// Devuelve los mapas completos, del modificado más recientemente al más viejo.
export async function listarMapas() {
    return Object.keys(localStorage)
        .filter(clave => clave.startsWith(PREFIJO))
        .map(leer)
        .filter(Boolean)
        .map(completarMapa)
        .sort((a, b) => b.modificado - a.modificado);
}

// Devuelve null si el mapa no existe.
export async function cargarMapa(id) {
    return completarMapa(leer(PREFIJO + id));
}

function escribir(clave, dato) {
    try {
        localStorage.setItem(clave, JSON.stringify(dato));
    } catch (e) {
        throw new Error('No se pudo guardar: el navegador no tiene más espacio o no permite guardar datos.');
    }
}

export async function guardarMapa(mapa) {
    escribir(PREFIJO + mapa.id, { ...mapa, modificado: Date.now() });
}

// Borra también las fichas que había en ese mapa, sus imágenes y las tiradas.
export async function borrarMapa(id) {
    const { fichas } = await cargarPartida(id);
    localStorage.removeItem(PREFIJO + id);
    localStorage.removeItem(PREFIJO_PARTIDA + id);
    localStorage.removeItem(PREFIJO_TIRADAS + id);
    for (const { imagen } of fichas) if (imagen) await borrarImagen(imagen);
}

// ----- Partida: lo que hay sobre el mapa. Va aparte del terreno. -----
// {
//   mapaId,
//   fichas: [{ id, nombre, bando ("jugador" o "enemigo"), velocidad (en pies),
//              ignoraDificil (true si el terreno difícil le cuesta normal),
//              visionNocturna y luzPropia (en pies), ciego, mudo, sordo, color, letras ("" = iniciales),
//              imagen (id o null), hex: "q,r" }],
//   luz: 'claro' u 'oscuro'
//   verComo: 'dm', 'grupo' o el id de un jugador
//   explorado: ver vision.js
//   puertas: { "q,r": true si está abierta }. Solo las que se tocaron jugando
//   combate: ver combate.js. null = no hay combate
// }
export async function cargarPartida(mapaId) {
    const partida = leer(PREFIJO_PARTIDA + mapaId) ?? { mapaId, fichas: [] };
    return {
        ...partida,
        combate: partida.combate ?? null,
        puertas: partida.puertas ?? {},
        luz: partida.luz ?? 'claro',
        verComo: partida.verComo ?? 'dm',
        explorado: partida.explorado ?? {},
        fichas: partida.fichas.map(ficha => ({
            bando: 'jugador', velocidad: 30, ignoraDificil: false,
            visionNocturna: 0, luzPropia: 0, ciego: false, mudo: false, sordo: false,
            ...ficha,
        })),
    };
}

export async function guardarPartida(partida) {
    escribir(PREFIJO_PARTIDA + partida.mapaId, partida);
}

// ----- Historial de dados de cada mapa: lista de resultados de tirar() en dados.js. -----
export async function cargarTiradas(mapaId) {
    return leer(PREFIJO_TIRADAS + mapaId) ?? [];
}

export async function guardarTiradas(mapaId, tiradas) {
    escribir(PREFIJO_TIRADAS + mapaId, tiradas);
}

// ----- Imágenes. Van en IndexedDB porque en localStorage no entran. -----
let base = null;

function abrirBase() {
    base ??= new Promise((resolver, rechazar) => {
        const pedido = indexedDB.open('tablero_dnd', 1);
        pedido.onupgradeneeded = () => pedido.result.createObjectStore('imagenes');
        pedido.onsuccess = () => resolver(pedido.result);
        pedido.onerror = () => { base = null; rechazar(pedido.error); };
    });
    return base;
}

async function enImagenes(modo, accion) {
    const db = await abrirBase();
    return new Promise((resolver, rechazar) => {
        const transaccion = db.transaction('imagenes', modo);
        const pedido = accion(transaccion.objectStore('imagenes'));
        transaccion.oncomplete = () => resolver(pedido.result);
        transaccion.onerror = transaccion.onabort = () => rechazar(transaccion.error);
    });
}

export async function guardarImagen(id, blob) {
    try {
        await enImagenes('readwrite', imagenes => imagenes.put(blob, id));
    } catch (e) {
        throw new Error('No se pudo guardar la imagen: el navegador no tiene más espacio o no permite guardar datos.');
    }
}

// Devuelve un Blob, o undefined si no está.
export async function cargarImagen(id) {
    try { return await enImagenes('readonly', imagenes => imagenes.get(id)); } catch (e) { return undefined; }
}

export async function borrarImagen(id) {
    try { await enImagenes('readwrite', imagenes => imagenes.delete(id)); } catch (e) { /* queda sin usar */ }
}
