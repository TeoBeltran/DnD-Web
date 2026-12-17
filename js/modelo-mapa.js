// Cómo es un mapa y cuándo es válido. No toca la pantalla ni el guardado.

import { dentroDelMapa } from './hex.js';
import { OBJETOS, TAPAS } from './objetos.js';

export const MAX_LADO = 100;        // máximo de columnas y de filas
export const MAX_NOMBRE = 60;
export const VARIANTES = 16;        // dibujos por spritesheet (4x4), numerados de 0 a 15

const FORMATO = 'tablero-dnd-mapa';
const VERSION = 1;

export function nuevoId(prefijo) {
    return prefijo + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function crearMapa(nombre, columnas, filas) {
    return { id: nuevoId('mapa'), nombre, columnas, filas, hexes: {}, objetos: {} };
}

export function duplicarMapa(mapa) {
    const sufijo = ' (copia)';
    const copia = structuredClone(mapa);
    copia.id = nuevoId('mapa');
    copia.nombre = mapa.nombre.slice(0, MAX_NOMBRE - sufijo.length) + sufijo;
    return copia;
}

const ladoValido = n => Number.isInteger(n) && n >= 1 && n <= MAX_LADO;

// Las claves son axiales: "q,r".
export function claveDentroDelMapa(clave, columnas, filas) {
    const partes = /^(-?\d+),(\d+)$/.exec(clave);
    return partes !== null && dentroDelMapa(Number(partes[1]), Number(partes[2]), columnas, filas);
}

export function mapaATexto(mapa) {
    const { nombre, columnas, filas, hexes, objetos } = mapa;
    return JSON.stringify({ formato: FORMATO, version: VERSION, mapa: { nombre, columnas, filas, hexes, objetos } }, null, 2);
}

// Lee un archivo exportado y devuelve un mapa con id nuevo. Si algo está mal, lanza un Error
// con un mensaje para mostrarle al usuario.
export function textoAMapa(texto) {
    let datos;
    try { datos = JSON.parse(texto); } catch (e) {
        throw new Error('El archivo no es un JSON válido.');
    }
    if (datos?.formato !== FORMATO || !datos.mapa) {
        throw new Error('El archivo no es un mapa exportado desde esta web.');
    }
    if (datos.version !== VERSION) {
        throw new Error('El mapa es de una versión que esta web no sabe leer.');
    }

    const { columnas, filas, hexes, objetos = {} } = datos.mapa;     // objetos puede faltar en archivos viejos
    const nombre = typeof datos.mapa.nombre === 'string' ? datos.mapa.nombre.trim().slice(0, MAX_NOMBRE) : '';
    if (!nombre) throw new Error('El mapa no tiene nombre.');
    if (!ladoValido(columnas) || !ladoValido(filas)) {
        throw new Error(`Las columnas y las filas tienen que ser números enteros de 1 a ${MAX_LADO}.`);
    }
    if (!hexes || typeof hexes !== 'object' || Array.isArray(hexes)) {
        throw new Error('Al mapa le falta la lista de hexágonos.');
    }
    if (!objetos || typeof objetos !== 'object' || Array.isArray(objetos)) {
        throw new Error('La lista de objetos del mapa tiene datos incorrectos.');
    }

    const mapa = crearMapa(nombre, columnas, filas);
    for (const [clave, hex] of Object.entries(hexes)) {
        const correcto = claveDentroDelMapa(clave, columnas, filas)
            && typeof hex?.tipo === 'string' && hex.tipo !== ''
            && Number.isInteger(hex.variante) && hex.variante >= 0 && hex.variante < VARIANTES;
        if (!correcto) throw new Error(`El hexágono "${clave}" del archivo tiene datos incorrectos.`);
        mapa.hexes[clave] = { tipo: hex.tipo, variante: hex.variante };
    }
    for (const [clave, objeto] of Object.entries(objetos)) {
        const esPuerta = objeto?.tipo === 'puerta';
        const correcto = claveDentroDelMapa(clave, columnas, filas) && Object.hasOwn(OBJETOS, objeto?.tipo ?? '')
            && (esPuerta ? typeof objeto.abierta === 'boolean' : typeof objeto.frena === 'boolean' && TAPAS.includes(objeto.tapa));
        if (!correcto) throw new Error(`El objeto del hexágono "${clave}" del archivo tiene datos incorrectos.`);
        const { tipo, abierta, frena, tapa } = objeto;
        mapa.objetos[clave] = esPuerta ? { tipo, abierta } : { tipo, frena, tapa };
    }
    return mapa;
}
