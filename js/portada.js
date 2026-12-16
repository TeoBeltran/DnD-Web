// Mapa decorativo del menú principal: costa generada por código, una ficha y su alcance.
// No usa ni modifica los mapas guardados.
import { RAIZ3, VECINOS, centro, clave, punta, qDeColumna, trazarHex } from './hex.js';

const canvas = document.getElementById('portada');
const sinMovimiento = matchMedia('(prefers-reduced-motion: reduce)');
const PUNTOS = 5;
const DURACION = 1100;

const COLORES = {
    claro: {
        linea: 'rgba(20,50,60,.10)', borde: 'rgba(20,40,40,.16)', luz: 'rgba(255,255,255,.22)',
        hondo: '#c9dcde', mar: '#b5d0d5', costa: '#9dc3ca', arena: '#e6d6a8', pasto: '#adc47e', bosque: '#8fb06c', monte: '#b3b1a1',
        copa: '#5f8a50', copaLuz: '#76a161', roca: '#8a8a80', rocaLuz: '#c9c8bd', nieve: '#ffffff',
    },
    oscuro: {
        linea: 'rgba(190,225,230,.055)', borde: 'rgba(0,10,15,.30)', luz: 'rgba(255,255,255,.07)',
        hondo: '#12262f', mar: '#173440', costa: '#215060', arena: '#a8956a', pasto: '#5d7b4c', bosque: '#486a43', monte: '#666b68',
        copa: '#2c4d33', copaLuz: '#3d6541', roca: '#474d4d', rocaLuz: '#858b89', nieve: '#d5dfe0',
    },
};

// Ruido suave y siempre igual, para que la costa no cambie entre visitas.
function azar(x, y) {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
}
function ruido(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const s = t => t * t * (3 - 2 * t);
    const u = s(x - xi), v = s(y - yi);
    const mezcla = (a, b, t) => a + (b - a) * t;
    return mezcla(mezcla(azar(xi, yi), azar(xi + 1, yi), u), mezcla(azar(xi, yi + 1), azar(xi + 1, yi + 1), u), v);
}
const relieve = (x, y) => ruido(x, y) * 0.6 + ruido(x * 2.1 + 9, y * 2.1) * 0.28 + ruido(x * 4.3, y * 4.3 + 5) * 0.12;
const rampa = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));

function generar(ancho, alto) {
    const angosto = ancho < 800;
    const T = angosto ? 20 : Math.max(27, Math.min(40, ancho / 44));
    // Donde termina el menú empieza la costa.
    const orilla = Math.max(ancho * 0.40, document.querySelector('.menu').getBoundingClientRect().right + T);
    const hexes = new Map();
    const filas = Math.ceil(alto / (T * 1.5)) + 1;
    const columnas = Math.ceil(ancho / (T * RAIZ3)) + 1;
    for (let r = 0; r <= filas; r++) {
        for (let c = -1; c <= columnas; c++) {
            const q = qDeColumna(c, r);
            const { x, y } = centro(q, r, T);
            // El mar queda del lado del menú: a la izquierda, o abajo en pantallas angostas.
            const tierra = angosto ? 1 - rampa(150, 290, y) : rampa(orilla, orilla + ancho * 0.24, x);
            const h = relieve(x / T / 8 + 3.2, y / T / 8 + 1.7) * 0.75 + tierra * 0.55 - 0.28;
            const humedad = ruido(x / T / 5 + 40, y / T / 5 + 12);
            let tipo = 'hondo';
            if (tierra > 0.02) {
                if (h > 0.70) tipo = 'monte';
                else if (h > 0.37) tipo = humedad > 0.56 ? 'bosque' : 'pasto';
                else if (h > 0.31) tipo = 'arena';
                else if (h > 0.23) tipo = 'costa';
                else if (h > 0.14) tipo = 'mar';
            }
            hexes.set(clave(q, r), { q, r, x, y, tipo });
        }
    }
    return { T, hexes, angosto };
}

const costo = tipo => ({ arena: 1, pasto: 1, bosque: 2 })[tipo] ?? Infinity;

function alcance(hexes, inicio) {
    const gasto = new Map([[clave(inicio.q, inicio.r), 0]]);
    const pendientes = [inicio];
    while (pendientes.length) {
        pendientes.sort((a, b) => gasto.get(clave(a.q, a.r)) - gasto.get(clave(b.q, b.r)));
        const actual = pendientes.shift();
        for (const [dq, dr] of VECINOS) {
            const k = clave(actual.q + dq, actual.r + dr);
            const vecino = hexes.get(k);
            if (!vecino) continue;
            const total = gasto.get(clave(actual.q, actual.r)) + costo(vecino.tipo);
            if (total <= PUNTOS && total < (gasto.get(k) ?? Infinity)) {
                gasto.set(k, total);
                pendientes.push(vecino);
            }
        }
    }
    return gasto;
}

function dibujarTerreno(ctx, { T, hexes }, C) {
    for (const { x, y, tipo, q, r } of hexes.values()) {
        ctx.beginPath();
        trazarHex(ctx, x, y, T + 0.4);
        ctx.fillStyle = C[tipo];
        ctx.fill();
        const esTierra = costo(tipo) < Infinity || tipo === 'monte';
        if (esTierra) {
            // Variación leve de tono para que no se vea plano.
            ctx.fillStyle = `rgba(${azar(q, r) > 0.5 ? '255,255,255' : '0,20,20'},${(azar(r, q) * 0.07).toFixed(3)})`;
            ctx.fill();
        }
        ctx.beginPath();
        trazarHex(ctx, x, y, T);
        ctx.strokeStyle = esTierra ? C.borde : C.linea;
        ctx.lineWidth = 1;
        ctx.stroke();
        if (esTierra) {
            ctx.beginPath();
            ctx.moveTo(...punta(x, y, T - 1.5, 3));
            ctx.lineTo(...punta(x, y, T - 1.5, 4));
            ctx.lineTo(...punta(x, y, T - 1.5, 5));
            ctx.lineTo(...punta(x, y, T - 1.5, 0));
            ctx.strokeStyle = C.luz;
            ctx.stroke();
        }
        if (tipo === 'bosque') dibujarArboles(ctx, x, y, T, q, r, C);
        if (tipo === 'monte') dibujarMonte(ctx, x, y, T, azar(q, r), C);
    }
}

function circulo(ctx, x, y, radio, color) {
    ctx.beginPath();
    ctx.arc(x, y, radio, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
}

function dibujarArboles(ctx, x, y, T, q, r, C) {
    [[-0.38, -0.22], [0.30, -0.34], [0.02, 0.12], [-0.34, 0.42], [0.42, 0.30]].forEach(([dx, dy], i) => {
        if (azar(q + i * 7, r) < 0.18) return;
        const px = x + (dx + (azar(q, r + i) - 0.5) * 0.16) * T;
        const py = y + (dy + (azar(r + i, q) - 0.5) * 0.16) * T;
        const radio = T * (0.17 + azar(i, q + r) * 0.07);
        circulo(ctx, px + radio * 0.25, py + radio * 0.35, radio, C.borde);
        circulo(ctx, px, py, radio, C.copa);
        circulo(ctx, px - radio * 0.28, py - radio * 0.3, radio * 0.55, C.copaLuz);
    });
}

function dibujarMonte(ctx, x, y, T, a, C) {
    const poligono = (color, ...puntos) => {
        ctx.beginPath();
        puntos.forEach(([dx, dy], i) => ctx[i ? 'lineTo' : 'moveTo'](x + dx * T, y + dy * T));
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
    };
    const cima = -0.50 - a * 0.16, cx = (a - 0.5) * 0.24;
    poligono(C.rocaLuz, [-0.62, 0.42], [cx, cima], [cx + 0.08, 0.42]);
    poligono(C.roca, [cx, cima], [0.62, 0.42], [cx + 0.08, 0.42]);
    poligono(C.nieve, [cx, cima], [cx - 0.21, cima + 0.30], [cx - 0.06, cima + 0.24], [cx + 0.04, cima + 0.34], [cx + 0.20, cima + 0.28]);
}

function dibujarFicha(ctx, hex, T, color) {
    const radio = T * 0.56;
    ctx.save();
    ctx.shadowColor = 'rgba(0,15,20,.45)';
    ctx.shadowBlur = T * 0.3;
    ctx.shadowOffsetY = T * 0.12;
    circulo(ctx, hex.x, hex.y, radio, '#ffffff');
    ctx.restore();
    circulo(ctx, hex.x, hex.y, radio * 0.80, color);
}

function dibujarAlcance(ctx, { T, hexes }, gasto, hasta) {
    const dentro = k => (gasto.get(k) ?? Infinity) <= hasta;
    ctx.beginPath();
    for (const k of gasto.keys()) if (dentro(k)) trazarHex(ctx, hexes.get(k).x, hexes.get(k).y, T);
    ctx.fillStyle = 'rgba(255,200,70,.34)';
    ctx.fill();
    ctx.beginPath();
    for (const k of gasto.keys()) {
        if (!dentro(k)) continue;
        const { q, r, x, y } = hexes.get(k);
        VECINOS.forEach(([dq, dr], i) => {
            if (dentro(clave(q + dq, r + dr))) return;
            ctx.moveTo(...punta(x, y, T, i));
            ctx.lineTo(...punta(x, y, T, (i + 1) % 6));
        });
    }
    ctx.strokeStyle = '#f0b232';
    ctx.lineWidth = Math.max(2.5, T * 0.1);
    ctx.lineCap = 'round';
    ctx.stroke();
}

let cuadro = 0;
function dibujar(animar) {
    cancelAnimationFrame(cuadro);
    const { width: ancho, height: alto } = canvas.getBoundingClientRect();
    if (!ancho || !alto) return;
    const escala = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(ancho * escala);
    canvas.height = Math.round(alto * escala);
    const fondo = new OffscreenCanvas(canvas.width, canvas.height);
    const ctxFondo = fondo.getContext('2d');
    ctxFondo.scale(escala, escala);

    const mundo = generar(ancho, alto);
    const oscuro = document.documentElement.dataset.theme === 'dark';
    dibujarTerreno(ctxFondo, mundo, COLORES[oscuro ? 'oscuro' : 'claro']);

    // La ficha va en el hexágono transitable con más alcance, cerca del centro de la tierra.
    const meta = mundo.angosto ? [ancho * 0.5, 95] : [ancho * 0.76, alto * 0.5];
    const lejos = h => Math.hypot(h.x - meta[0], h.y - meta[1]) / mundo.T;
    let mejor = null;
    for (const h of mundo.hexes.values()) {
        if (costo(h.tipo) !== 1 || lejos(h) > 8) continue;
        const gasto = alcance(mundo.hexes, h);
        const puntaje = gasto.size - lejos(h) * 4;
        if (!mejor || puntaje > mejor.puntaje) mejor = { hex: h, gasto, puntaje };
    }

    const ctx = canvas.getContext('2d');
    const pintar = hasta => {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(fondo, 0, 0);
        if (!mejor) return;
        ctx.setTransform(escala, 0, 0, escala, 0, 0);
        dibujarAlcance(ctx, mundo, mejor.gasto, hasta);
        dibujarFicha(ctx, mejor.hex, mundo.T, '#1f6f8b');
        const { q, r } = mejor.hex;
        for (const [dq, dr, color] of [[-2, 1, '#7a4a8c'], [3, -2, '#b23a2e'], [1, 2, '#3f7d4e']]) {
            const otro = mundo.hexes.get(clave(q + dq, r + dr));
            if (otro && costo(otro.tipo) < Infinity) dibujarFicha(ctx, otro, mundo.T, color);
        }
    };
    if (!animar || sinMovimiento.matches) return pintar(PUNTOS);
    const inicio = performance.now();
    const paso = ahora => {
        const avance = Math.min(1, Math.max(0, ahora - inicio) / DURACION);
        pintar(Math.floor(avance * PUNTOS));
        if (avance < 1) cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
}

dibujar(true);
let medida = `${canvas.clientWidth}x${canvas.clientHeight}`;
new ResizeObserver(() => {
    const nueva = `${canvas.clientWidth}x${canvas.clientHeight}`;
    if (nueva !== medida) { medida = nueva; dibujar(false); }
}).observe(canvas);
new MutationObserver(() => dibujar(false)).observe(document.documentElement, { attributeFilter: ['data-theme'] });
