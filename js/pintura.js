// Cambios sobre los hexágonos de un mapa, con deshacer y rehacer. No toca la pantalla.
// Todo lo que se hace desde que se aprieta hasta que se suelta es un solo trazo.
import { VECINOS, clave, dentroDelMapa } from './hex.js';
import { VARIANTES } from './modelo-mapa.js';

const MAX_TRAZOS = 200;

export class Pintura {
    #hechos = [];
    #deshechos = [];
    #azar = new Map();  // dibujo que le tocó a cada hexágono en el trazo actual
    #trazo = null;      // Map: clave -> { antes, despues }. undefined = hexágono vacío

    constructor(mapa) { this.mapa = mapa; }

    get enTrazo() { return this.#trazo !== null; }
    get puedeDeshacer() { return this.#hechos.length > 0 && !this.enTrazo; }
    get puedeRehacer() { return this.#deshechos.length > 0 && !this.enTrazo; }

    empezar() {
        this.#trazo = new Map();
        this.#azar.clear();
    }

    // Deshace lo hecho en el trazo actual y lo sigue desde cero. Sirve para las figuras que cambian
    // mientras se arrastra. Los dibujos al azar se conservan, para que no parpadeen.
    reiniciar() {
        this.cancelar();
        this.#trazo = new Map();
    }

    // relleno: { tipo, variante } para pintar (variante null = al azar por hexágono), o null para borrar.
    // Dentro de un mismo trazo, cada hexágono se cambia una sola vez.
    aplicar(q, r, relleno) {
        const { columnas, filas, hexes } = this.mapa;
        const k = clave(q, r);
        if (!dentroDelMapa(q, r, columnas, filas) || this.#trazo.has(k)) return;
        const despues = relleno
            ? { tipo: relleno.tipo, variante: relleno.variante ?? this.#sortear(k) }
            : undefined;
        this.#trazo.set(k, { antes: hexes[k], despues });
        this.#poner(k, despues);
    }

    // Cambia toda la zona conectada que tiene el mismo tipo de terreno (o que está vacía).
    rellenar(q, r, relleno) {
        const { columnas, filas, hexes } = this.mapa;
        if (!dentroDelMapa(q, r, columnas, filas)) return;
        const tipo = hexes[clave(q, r)]?.tipo;
        const vistos = new Set([clave(q, r)]);
        const zona = [[q, r]];
        for (let i = 0; i < zona.length; i++) {
            for (const [dq, dr] of VECINOS) {
                const vq = zona[i][0] + dq, vr = zona[i][1] + dr, k = clave(vq, vr);
                if (vistos.has(k) || !dentroDelMapa(vq, vr, columnas, filas) || hexes[k]?.tipo !== tipo) continue;
                vistos.add(k);
                zona.push([vq, vr]);
            }
        }
        for (const [zq, zr] of zona) this.aplicar(zq, zr, relleno);
    }

    // Cierra el trazo. Devuelve true si algo cambió.
    terminar() {
        const cambios = [...this.#trazo].filter(([, { antes, despues }]) =>
            antes?.tipo !== despues?.tipo || antes?.variante !== despues?.variante);
        this.#trazo = null;
        if (!cambios.length) return false;
        this.#hechos.push(cambios);
        if (this.#hechos.length > MAX_TRAZOS) this.#hechos.shift();
        this.#deshechos = [];
        return true;
    }

    cancelar() {
        for (const [k, { antes }] of this.#trazo) this.#poner(k, antes);
        this.#trazo = null;
    }

    deshacer() {
        const cambios = this.#hechos.pop();
        for (const [k, { antes }] of cambios) this.#poner(k, antes);
        this.#deshechos.push(cambios);
    }

    rehacer() {
        const cambios = this.#deshechos.pop();
        for (const [k, { despues }] of cambios) this.#poner(k, despues);
        this.#hechos.push(cambios);
    }

    #sortear(k) {
        if (!this.#azar.has(k)) this.#azar.set(k, Math.floor(Math.random() * VARIANTES));
        return this.#azar.get(k);
    }

    #poner(k, hex) {
        if (hex) this.mapa.hexes[k] = hex;
        else delete this.mapa.hexes[k];
    }
}
