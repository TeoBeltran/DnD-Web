// Dibuja un mapa completo, en chico, dentro de un <canvas> que ya está en la página.
import { RAIZ3, centro, qDeColumna, clave, trazarHex } from './hex.js';
import { TERRENOS, COLOR_DESCONOCIDO } from './terrenos.js';
import { ejeDePuerta, spriteObjeto } from './objetos.js';

const MARGEN = 14;

export function dibujarVistaPrevia(canvas, mapa) {
    const { width: ancho, height: alto } = canvas.getBoundingClientRect();
    const escala = window.devicePixelRatio || 1;
    canvas.width = Math.round(ancho * escala);
    canvas.height = Math.round(alto * escala);
    const ctx = canvas.getContext('2d');
    ctx.scale(escala, escala);

    const { columnas, filas, hexes } = mapa;
    const anchoEnT = RAIZ3 * (columnas + (filas > 1 ? 0.5 : 0));
    const altoEnT = 1.5 * (filas - 1) + 2;
    const T = Math.min((ancho - MARGEN * 2) / anchoEnT, (alto - MARGEN * 2) / altoEnT, 26);
    const x0 = (ancho - anchoEnT * T) / 2 + T * RAIZ3 / 2;
    const y0 = (alto - altoEnT * T) / 2 + T;

    // Un solo trazado por color: con 10.000 hexágonos es mucho más rápido que uno por hexágono.
    const porColor = new Map();
    const vacios = new Path2D();
    const conObjeto = [];
    for (let fila = 0; fila < filas; fila++) {
        for (let columna = 0; columna < columnas; columna++) {
            const q = qDeColumna(columna, fila);
            const { x, y } = centro(q, fila, T);
            const hex = hexes[clave(q, fila)];
            const objeto = mapa.objetos[clave(q, fila)];
            if (objeto) conObjeto.push([spriteObjeto(objeto, ejeDePuerta(mapa, q, fila), T * escala), x0 + x - T, y0 + y - T]);
            let trazado = vacios;
            if (hex) {
                const color = TERRENOS[hex.tipo]?.color ?? COLOR_DESCONOCIDO;
                if (!porColor.has(color)) porColor.set(color, new Path2D());
                trazado = porColor.get(color);
            }
            trazarHex(trazado, x0 + x, y0 + y, T);
        }
    }
    const estilo = getComputedStyle(canvas);
    ctx.fillStyle = estilo.getPropertyValue('--hex-vacio');
    ctx.fill(vacios);
    for (const [color, trazado] of porColor) {
        ctx.fillStyle = color;
        ctx.fill(trazado);
    }
    if (T > 2.5) {
        ctx.strokeStyle = estilo.getPropertyValue('--hex-linea');
        ctx.lineWidth = Math.min(1, T / 8);
        for (const trazado of [vacios, ...porColor.values()]) ctx.stroke(trazado);
    }
    for (const [dibujo, x, y] of conObjeto) ctx.drawImage(dibujo, x, y, T * 2, T * 2);
}
