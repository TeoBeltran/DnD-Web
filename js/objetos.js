// Objetos que se ponen sobre el terreno, uno por hexágono.
// En el mapa: objetos["q,r"] = { tipo, frena, tapa }, y en las puertas { tipo, abierta }.
//   frena  true si no se puede entrar al hexágono
//   tapa   'todo'      no deja ver lo que hay detrás
//          'agachado'  solo tapa a quien esté agachado detrás (para sigilo, todavía sin usar)
//          'nada'
import { VECINOS, clave, trazarHex } from './hex.js';
import { TERRENOS } from './terrenos.js';

// Valores con los que se coloca cada uno. En el editor se pueden cambiar.
export const OBJETOS = {
    caja:   { nombre: 'Caja grande', frena: true, tapa: 'todo' },
    barril: { nombre: 'Barril',      frena: true, tapa: 'agachado' },
    arbol:  { nombre: 'Árbol',       frena: true, tapa: 'todo' },
    puerta: { nombre: 'Puerta',      abierta: false },
};
export const TAPAS = ['todo', 'agachado', 'nada'];

// Objeto tal como está ahora, o undefined si no hay. "puertas" son las que se abrieron o cerraron
// jugando ({ "q,r": true si está abierta }): le ganan a cómo quedó la puerta en el editor.
export function objetoEn(mapa, k, puertas = {}) {
    const objeto = mapa.objetos[k];
    if (objeto?.tipo !== 'puerta') return objeto;
    const abierta = puertas[k] ?? objeto.abierta;
    return { tipo: 'puerta', abierta, frena: !abierta, tapa: abierta ? 'nada' : 'todo' };
}

// Movimiento que cuesta entrar a un hexágono, contando el terreno y el objeto. Infinity = no se puede.
// Una puerta abierta siempre cuesta 1, porque lo común es ponerla encima de una pared.
export function costoDeEntrar(mapa, k, puertas) {
    const objeto = objetoEn(mapa, k, puertas);
    if (objeto?.frena) return Infinity;
    if (objeto?.tipo === 'puerta') return 1;
    return TERRENOS[mapa.hexes[k]?.tipo]?.costo ?? 1;
}

// Una puerta se dibuja alineada con las paredes que tiene a los lados.
// Devuelve 0, 1 o 2: el par de lados opuestos con más pared (o puerta).
export function ejeDePuerta(mapa, q, r) {
    const cierra = ([dq, dr]) => {
        const k = clave(q + dq, r + dr);
        return TERRENOS[mapa.hexes[k]?.tipo]?.costo === Infinity || mapa.objetos[k]?.tipo === 'puerta' ? 1 : 0;
    };
    const puntos = [0, 1, 2].map(i => cierra(VECINOS[i]) + cierra(VECINOS[i + 3]));
    return puntos.indexOf(Math.max(...puntos));
}

// ----- Dibujo. Cada función dibuja con centro en 0,0 y el hexágono de radio 1. -----
const MADERA = '#a9743f', MADERA_OSCURA = '#6e4522', MADERA_CLARA = '#c99357', HIERRO = '#4a4f55';

function rectangulo(ctx, x, y, ancho, alto, radio, color, borde) {
    ctx.beginPath();
    ctx.roundRect(x, y, ancho, alto, radio);
    ctx.fillStyle = color;
    ctx.fill();
    if (borde) { ctx.strokeStyle = borde; ctx.lineWidth = 0.05; ctx.stroke(); }
}

function circulo(ctx, x, y, radio, color) {
    ctx.beginPath();
    ctx.arc(x, y, radio, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
}

function conSombra(ctx, escala, dibujar) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 15, 10, 0.5)';
    ctx.shadowBlur = escala * 0.14;
    ctx.shadowOffsetY = escala * 0.07;
    dibujar();
    ctx.restore();
}

const DIBUJOS = {
    caja(ctx, escala) {
        conSombra(ctx, escala, () => rectangulo(ctx, -0.6, -0.6, 1.2, 1.2, 0.06, MADERA_OSCURA));
        for (let i = 0; i < 4; i++) rectangulo(ctx, -0.55, -0.55 + i * 0.28, 1.1, 0.25, 0.02, i % 2 ? MADERA : '#b57f48');
        ctx.strokeStyle = MADERA_OSCURA;
        ctx.lineWidth = 0.24;
        ctx.beginPath(); ctx.moveTo(-0.45, 0.45); ctx.lineTo(0.45, -0.45); ctx.stroke();
        ctx.strokeStyle = MADERA_CLARA;
        ctx.lineWidth = 0.17;
        ctx.stroke();
        for (const [x, y, w, h] of [[-0.6, -0.6, 1.2, 0.17], [-0.6, 0.43, 1.2, 0.17], [-0.6, -0.43, 0.17, 0.86], [0.43, -0.43, 0.17, 0.86]]) {
            rectangulo(ctx, x, y, w, h, 0.03, MADERA_CLARA, MADERA_OSCURA);
        }
    },
    barril(ctx, escala) {
        conSombra(ctx, escala, () => circulo(ctx, 0, 0, 0.52, MADERA_OSCURA));
        circulo(ctx, 0, 0, 0.47, HIERRO);
        circulo(ctx, 0, 0, 0.40, MADERA);
        ctx.strokeStyle = MADERA_OSCURA;
        ctx.lineWidth = 0.035;
        for (const x of [-0.24, -0.08, 0.08, 0.24]) {
            const y = Math.sqrt(0.16 - x * x);
            ctx.beginPath(); ctx.moveTo(x, -y); ctx.lineTo(x, y); ctx.stroke();
        }
        circulo(ctx, 0.16, 0.12, 0.06, '#2f1d0e');
    },
    arbol(ctx, escala) {
        const copas = [[-0.34, -0.22, 0.36], [0.30, -0.30, 0.36], [0.40, 0.20, 0.33], [-0.06, 0.40, 0.36], [-0.42, 0.22, 0.31], [0, 0, 0.42]];
        conSombra(ctx, escala, () => { for (const [x, y, r] of copas) circulo(ctx, x, y, r, '#2c5a30'); });
        for (const [x, y, r] of copas) circulo(ctx, x, y, r * 0.9, '#3a7140');
        for (const [x, y, r] of copas) circulo(ctx, x - r * 0.22, y - r * 0.26, r * 0.5, '#57935a');
    },
    puerta(ctx, escala, { abierta, eje }) {
        ctx.rotate(eje * Math.PI / 3);
        for (const lado of [-1, 1]) rectangulo(ctx, lado * 0.78 - 0.11, -0.17, 0.22, 0.34, 0.03, HIERRO);
        ctx.translate(-0.67, 0);
        if (abierta) ctx.rotate(-Math.PI * 0.42);
        conSombra(ctx, escala, () => rectangulo(ctx, 0, -0.12, 1.34, 0.24, 0.03, MADERA, MADERA_OSCURA));
        for (const x of [0.28, 0.98]) rectangulo(ctx, x, -0.12, 0.09, 0.24, 0, HIERRO);
        circulo(ctx, 1.18, 0, 0.055, '#f0c75a');
    },
};

const guardados = new Map();

// Canvas de lado 2T con el objeto ya dibujado. Se hace uno por aspecto y tamaño, y se reutiliza.
export function spriteObjeto({ tipo, abierta = false }, eje, T) {
    const nivel = 2 ** Math.min(8, Math.max(3, Math.ceil(Math.log2(T))));
    const id = [tipo, abierta, eje, nivel].join('|');
    if (!guardados.has(id)) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = nivel * 2;
        const ctx = canvas.getContext('2d');
        ctx.setTransform(nivel, 0, 0, nivel, nivel, nivel);
        if (DIBUJOS[tipo]) DIBUJOS[tipo](ctx, nivel, { abierta, eje });
        else { ctx.beginPath(); trazarHex(ctx, 0, 0, 0.5); ctx.fillStyle = HIERRO; ctx.fill(); }
        guardados.set(id, canvas);
    }
    return guardados.get(id);
}
