// Cambios sobre el terreno y los objetos de un mapa, con deshacer y rehacer. No toca la pantalla.
// Todo lo que se hace desde que se aprieta hasta que se suelta es un solo trazo, y cambia una sola
// capa: 'hexes' (terreno) u 'objetos'.
import { VECINOS, clave, dentroDelMapa } from './hex.js';
import { VARIANTES } from './modelo-mapa.js';

const MAX_TRAZOS = 200;

export class Pintura {
    #capa = 'hexes';
    #hechos = [];       // [{ capa, cambios }]
    #deshechos = [];
    #azar = new Map();  // dibujo que le tocó a cada hexágono en el trazo actual
    #trazo = null;      // Map: clave -> { antes, despues }. undefined = no hay nada

    constructor(mapa) { this.mapa = mapa; }

    get enTrazo() { return this.#trazo !== null; }
    get puedeDeshacer() { return this.#hechos.length > 0 && !this.enTrazo; }
    get puedeRehacer() { return this.#deshechos.length > 0 && !this.enTrazo; }

    empezar(capa) {
        this.#capa = capa;
        this.#trazo = new Map();
        this.#azar.clear();
    }

    // Deshace lo hecho en el trazo actual y lo sigue desde cero. Sirve para las figuras que cambian
    // mientras se arrastra. Los dibujos al azar se conservan, para que no parpadeen.
    reiniciar() {
        this.cancelar();
        this.#trazo = new Map();
    }

    // relleno: lo que se pone en cada hexágono, o null para borrar. En la capa de terreno es
    // { tipo, variante }, con variante null = al azar por hexágono.
    // Dentro de un mismo trazo, cada hexágono se cambia una sola vez.
    aplicar(q, r, relleno) {
        const { columnas, filas } = this.mapa;
        const k = clave(q, r);
        if (!dentroDelMapa(q, r, columnas, filas) || this.#trazo.has(k)) return;
        let despues = relleno ? { ...relleno } : undefined;
        if (despues && this.#capa === 'hexes') despues.variante ??= this.#sortear(k);
        this.#trazo.set(k, { antes: this.mapa[this.#capa][k], despues });
        this.#poner(this.#capa, k, despues);
    }

    // Cambia toda la zona conectada que tiene el mismo tipo de terreno (o que está vacía). En la capa
    // de objetos, además tiene que tener el mismo objeto (o ninguno).
    rellenar(q, r, relleno) {
        const { columnas, filas, hexes, objetos } = this.mapa;
        const tipoDe = k => this.#capa === 'hexes' ? hexes[k]?.tipo : `${hexes[k]?.tipo}|${objetos[k]?.tipo}`;
        if (!dentroDelMapa(q, r, columnas, filas)) return;
        const tipo = tipoDe(clave(q, r));
        const vistos = new Set([clave(q, r)]);
        const zona = [[q, r]];
        for (let i = 0; i < zona.length; i++) {
            for (const [dq, dr] of VECINOS) {
                const vq = zona[i][0] + dq, vr = zona[i][1] + dr, k = clave(vq, vr);
                if (vistos.has(k) || !dentroDelMapa(vq, vr, columnas, filas) || tipoDe(k) !== tipo) continue;
                vistos.add(k);
                zona.push([vq, vr]);
            }
        }
        for (const [zq, zr] of zona) this.aplicar(zq, zr, relleno);
    }

    // Cierra el trazo. Devuelve true si algo cambió.
    terminar() {
        const cambios = [...this.#trazo].filter(([, { antes, despues }]) =>
            JSON.stringify(antes) !== JSON.stringify(despues));
        this.#trazo = null;
        if (!cambios.length) return false;
        this.#hechos.push({ capa: this.#capa, cambios });
        if (this.#hechos.length > MAX_TRAZOS) this.#hechos.shift();
        this.#deshechos = [];
        return true;
    }

    cancelar() {
        for (const [k, { antes }] of this.#trazo) this.#poner(this.#capa, k, antes);
        this.#trazo = null;
    }

    deshacer() {
        const { capa, cambios } = this.#hechos.pop();
        for (const [k, { antes }] of cambios) this.#poner(capa, k, antes);
        this.#deshechos.push({ capa, cambios });
    }

    rehacer() {
        const { capa, cambios } = this.#deshechos.pop();
        for (const [k, { despues }] of cambios) this.#poner(capa, k, despues);
        this.#hechos.push({ capa, cambios });
    }

    #sortear(k) {
        if (!this.#azar.has(k)) this.#azar.set(k, Math.floor(Math.random() * VARIANTES));
        return this.#azar.get(k);
    }

    #poner(capa, k, valor) {
        if (valor) this.mapa[capa][k] = valor;
        else delete this.mapa[capa][k];
    }
}
