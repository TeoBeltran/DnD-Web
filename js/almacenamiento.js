// ÚNICO lugar que lee y guarda datos del tablero. Hoy usa localStorage; al pasar a online se
// cambia solo este archivo. Por eso las funciones son async aunque todavía no haga falta.
// (La única excepción es la preferencia de tema, que es siempre local: ver tema.js.)
//
// El prefijo evita choques con la web de fichas: en GitHub Pages comparten el mismo localStorage.
const PREFIJO = 'tablero_mapa_';
const PREFIJO_PARTIDA = 'tablero_partida_';
const PREFIJO_TIRADAS = 'tablero_tiradas_';
const PREFIJO_SECRETOS = 'tablero_secretos_';

// ----- Avisos entre ventanas (la del DM, la de mesa, el editor). -----
// Cuando una ventana guarda, las demás se enteran y vuelven a leer lo que necesitan. Nunca le llega a
// la que guarda. Online, esto pasa a ser el tiempo real del servidor.
const TIPOS = { [PREFIJO]: 'mapa', [PREFIJO_PARTIDA]: 'partida', [PREFIJO_TIRADAS]: 'tiradas', [PREFIJO_SECRETOS]: 'secretos' };
const canal = new BroadcastChannel('tablero_dnd');

// Avisos que no guardan nada. tipo: 'camara', 'hay-mesa', 'mesa-abierta' o 'mesa-cerrada'
export function emitir(mapaId, tipo, datos) {
    canal.postMessage({ mapaId, tipo, datos });
}

// alRecibir({ tipo, datos }): los tipos de emitir() y los de TIPOS, que llegan al guardarse algo.
// Para los datos guardados se usa el evento "storage" y no el canal, porque avisa cuando esta
// ventana ya tiene el dato nuevo. Con el canal, el aviso puede llegar antes y se leería el viejo.
export function escuchar(mapaId, alRecibir) {
    canal.addEventListener('message', ({ data }) => { if (data.mapaId === mapaId) alRecibir(data); });
    addEventListener('storage', ({ key, newValue }) => {
        const prefijo = Object.keys(TIPOS).find(p => key === p + mapaId);
        if (prefijo && newValue !== null) alRecibir({ tipo: TIPOS[prefijo] });
    });
}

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

// Borra también las fichas, los eventos, las notas y las tiradas de ese mapa, con sus imágenes.
export async function borrarMapa(id) {
    const { fichas } = await cargarPartida(id);
    const { eventos } = await cargarSecretos(id);
    localStorage.removeItem(PREFIJO + id);
    localStorage.removeItem(PREFIJO_PARTIDA + id);
    localStorage.removeItem(PREFIJO_TIRADAS + id);
    localStorage.removeItem(PREFIJO_SECRETOS + id);
    const conImagen = [...fichas, ...eventos.flatMap(e => e.paginas)];
    for (const { imagen } of conImagen) if (imagen) await borrarImagen(imagen);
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
//   eventos: { id de evento: { revelado, hecho } }. Lo que pasó con cada uno jugando
//   resaltar: true si el DM ve todas las marcas
//   sinLimite: true si el DM mueve cualquier ficha, sin importar el turno ni la distancia
// Para la ventana de mesa:
//   mesaVe: 'grupo' o el id de un jugador
//   mesaSigue: true si copia el zoom y la posición de la ventana del DM
//   marcas: marcas que los jugadores pueden ver, ver marcasParaMesa() en eventos.js
//   enMesa: página que se está mostrando, { evento, pagina, titulo, texto, imagen, opciones }, o null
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
        eventos: partida.eventos ?? {},
        resaltar: partida.resaltar ?? false,
        sinLimite: partida.sinLimite ?? false,
        mesaVe: partida.mesaVe ?? 'grupo',
        mesaSigue: partida.mesaSigue ?? false,
        marcas: partida.marcas ?? [],
        enMesa: partida.enMesa ?? null,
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

// ----- Secretos del DM: notas y eventos. Ver eventos.js. Los jugadores no los tienen que recibir. -----
export async function cargarSecretos(mapaId) {
    return leer(PREFIJO_SECRETOS + mapaId) ?? { mapaId, notas: '', eventos: [] };
}

export async function guardarSecretos(secretos) {
    escribir(PREFIJO_SECRETOS + secretos.mapaId, secretos);
}

// Lee, cambia y guarda, para no pisar lo que se haya guardado desde otra ventana.
// cambio(secretos) devuelve los campos que cambian. Devuelve los secretos nuevos.
export async function cambiarSecretos(mapaId, cambio) {
    const secretos = await cargarSecretos(mapaId);
    const nuevos = { ...secretos, ...cambio(secretos) };
    await guardarSecretos(nuevos);
    return nuevos;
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
