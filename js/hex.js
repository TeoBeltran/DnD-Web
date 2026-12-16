// Cuentas de hexágonos con la punta hacia arriba. No toca la pantalla.
// Coordenadas axiales (q, r). "T" es el radio: del centro a una punta.
export const RAIZ3 = Math.sqrt(3);

export const clave = (q, r) => `${q},${r}`;
export function deClave(k) {
    const [q, r] = k.split(',').map(Number);
    return { q, r };
}
export const qDeColumna = (columna, fila) => columna - (fila - (fila & 1)) / 2;
export const centro = (q, r, T) => ({ x: T * RAIZ3 * (q + r / 2), y: T * 1.5 * r });

// Punta i (0 a 5) alrededor de un centro. El lado i va de la punta i a la i+1.
export function punta(x, y, T, i) {
    const angulo = Math.PI / 180 * (60 * i - 30);
    return [x + T * Math.cos(angulo), y + T * Math.sin(angulo)];
}

// VECINOS[i] es el hexágono que está del otro lado del lado i.
export const VECINOS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];

export function trazarHex(ctx, x, y, T) {
    for (let i = 0; i < 6; i++) {
        const [px, py] = punta(x, y, T, i);
        if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath();
}

// Borde exterior de una zona. "claves" es un Set y centroDe(q, r) devuelve { x, y } en pantalla.
export function trazarContorno(ctx, claves, centroDe, T) {
    for (const k of claves) {
        const { q, r } = deClave(k);
        const { x, y } = centroDe(q, r);
        VECINOS.forEach(([dq, dr], i) => {
            if (claves.has(clave(q + dq, r + dr))) return;
            ctx.moveTo(...punta(x, y, T, i));
            ctx.lineTo(...punta(x, y, T, (i + 1) % 6));
        });
    }
}

export const columnaDeQ = (q, fila) => q + (fila - (fila & 1)) / 2;

export function dentroDelMapa(q, r, columnas, filas) {
    const columna = columnaDeQ(q, r);
    return r >= 0 && r < filas && columna >= 0 && columna < columnas;
}

// Redondea coordenadas con decimales al hexágono que las contiene. Se redondean los tres ejes y se
// corrige el que más se alejó, para que sigan sumando 0.
export function redondear(q, r) {
    const s = -q - r;
    let rq = Math.round(q), rr = Math.round(r);
    const rs = Math.round(s);
    const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
    if (dq > dr && dq > ds) rq = -rr - rs;
    else if (dr > ds) rr = -rq - rs;
    return { q: rq + 0, r: rr + 0 };    // "+ 0" convierte -0 en 0
}

export const pixelAHex = (x, y, T) => redondear((RAIZ3 / 3 * x - y / 3) / T, (2 / 3 * y) / T);

export const distancia = (a, b) =>
    (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q - b.q + a.r - b.r)) / 2;

// Hexágonos que se cruzan al ir de a hasta b, incluidos los dos.
export function linea(a, b) {
    const pasos = distancia(a, b);
    const salida = [];
    for (let i = 0; i <= pasos; i++) {
        const t = pasos ? i / pasos : 0;
        salida.push(redondear(a.q + (b.q - a.q) * t + 1e-6, a.r + (b.r - a.r) * t + 1e-6));
    }
    return salida;
}

// Zona rectangular con a y b como esquinas opuestas, contando columnas y filas.
export function rectangulo(a, b) {
    const ca = columnaDeQ(a.q, a.r), cb = columnaDeQ(b.q, b.r);
    const salida = [];
    for (let r = Math.min(a.r, b.r); r <= Math.max(a.r, b.r); r++) {
        for (let c = Math.min(ca, cb); c <= Math.max(ca, cb); c++) salida.push({ q: qDeColumna(c, r), r });
    }
    return salida;
}
