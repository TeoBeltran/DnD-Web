// Lo que se muestra sobre el mapa al jugar, según quién mira. Lo comparten la ventana del DM
// (jugar.js) y la de mesa (mesa.js), para que las dos apliquen las mismas reglas.
import { clave, deClave, trazarContorno, trazarHex } from './hex.js';
import { alcanceDeFicha } from './movimiento.js';
import { puntosQueQuedan } from './combate.js';
import { NIEBLA, VISIBLE, indiceDe, loQueMuestra } from './vision.js';
import { dibujarDisco, imagenDe } from './fichas.js';
import { dibujarFondoDeMarca, dibujarMarca } from './eventos.js';

// verComo: 'dm', 'grupo' o el id de un jugador. vistas: resultado de calcularVistas().
export function armarEscena(mapa, partida, vistas, verComo) {
    const { fichas, combate, puertas, explorado } = partida;
    const esDM = verComo === 'dm';
    const vision = esDM ? null : loQueMuestra(vistas, explorado, verComo, fichas.find(f => f.id === verComo)?.sordo);

    const estadoDe = ({ q, r }) => esDM ? VISIBLE : vision.estado[indiceDe(mapa, q, r)];
    // Lo que no se mueve (objetos, marcas) se sigue viendo donde ya se vio.
    const seRecuerda = ({ q, r }) => esDM || vision.detalle[indiceDe(mapa, q, r)] === 1;
    // El DM ve todo; el grupo y los jugadores, sus propias fichas y las que estén en un hexágono del
    // todo visible.
    const seVe = ficha => esDM || (verComo === 'grupo' && ficha.bando === 'jugador')
        || ficha.id === verComo || estadoDe(deClave(ficha.hex)) === VISIBLE;

    // A un jugador se le marca el alcance con lo que se ve en pantalla: ni la niebla ni un enemigo
    // oculto se notan. El de un enemigo solo lo ve el DM, aunque siempre se respeta al moverlo.
    const enTurno = combate ? fichas.find(f => f.id === combate.turno) : null;
    const conLoQueSeVe = !esDM && enTurno?.bando === 'jugador';
    const zona = enTurno ? alcanceDeFicha(
        mapa, conLoQueSeVe ? fichas.filter(seVe) : fichas, enTurno, puntosQueQuedan(combate, enTurno), puertas,
        conLoQueSeVe ? (q, r) => estadoDe({ q, r }) !== NIEBLA : undefined,
    ) : null;
    const zonaVisible = zona && (esDM || (conLoQueSeVe && seVe(enTurno))) ? zona : null;

    return { esDM, vision, estadoDe, seRecuerda, seVe, enTurno, zona, zonaVisible };
}

// marcas: [{ hex, clase, hecho, soloDM }]. elegida y arrastrada: ids de fichas, opcionales.
export function dibujarEscena(ctx, tablero, escena, { fichas, marcas, elegida, arrastrada }) {
    if (escena.zonaVisible) dibujarZona(ctx, tablero, escena.zonaVisible);
    const visibles = fichas.filter(escena.seVe);
    const ocupados = new Set(visibles.map(f => f.hex));
    const lugarDe = marca => {
        const { q, r } = deClave(marca.hex);
        return tablero.centroDe(q, r);
    };
    const ponerMarca = marca => {
        const { x, y } = lugarDe(marca);
        dibujarMarca(ctx, x, y, tablero.T, marca, ocupados.has(marca.hex));
    };
    for (const marca of marcas) {
        const { x, y } = lugarDe(marca);
        dibujarFondoDeMarca(ctx, x, y, tablero.T, marca);
    }
    for (const marca of marcas) if (!ocupados.has(marca.hex)) ponerMarca(marca);
    for (const ficha of visibles) {
        const { q, r } = deClave(ficha.hex);
        const { x, y } = tablero.centroDe(q, r);
        ctx.globalAlpha = arrastrada === ficha.id ? 0.35 : 1;
        dibujarFicha(ctx, tablero, ficha, x, y, ficha.id === elegida);
        ctx.globalAlpha = 1;
    }
    for (const marca of marcas) if (ocupados.has(marca.hex)) ponerMarca(marca);
}

function dibujarZona(ctx, tablero, zona) {
    const { T } = tablero;
    const centroDe = (q, r) => tablero.centroDe(q, r);
    ctx.beginPath();
    for (const k of zona.destinos) {
        const { q, r } = deClave(k);
        const { x, y } = centroDe(q, r);
        trazarHex(ctx, x, y, T);
    }
    ctx.fillStyle = 'rgba(255, 205, 80, 0.38)';
    ctx.fill();
    ctx.beginPath();
    trazarContorno(ctx, new Set(zona.costos.keys()), centroDe, T);
    ctx.strokeStyle = tablero.colores.resalte;
    ctx.lineWidth = Math.max(2.5, T * 0.11);
    ctx.lineCap = 'round';
    ctx.stroke();
}

export function dibujarEtiqueta(ctx, texto, x, arriba, letra) {
    ctx.font = `700 ${letra}px 'Alegreya Sans', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const ancho = ctx.measureText(texto).width + letra * 0.8;
    ctx.beginPath();
    ctx.roundRect(x - ancho / 2, arriba, ancho, letra * 1.3, 4);
    ctx.fillStyle = '#132a33';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(texto, x, arriba + letra * 0.96);
}

export function dibujarFicha(ctx, tablero, ficha, x, y, conAro) {
    const { T } = tablero;
    const R = T * 0.74;
    if (conAro) {
        ctx.beginPath();
        ctx.arc(x, y, R + Math.max(2.5, T * 0.09), 0, Math.PI * 2);
        ctx.fillStyle = tablero.colores.resalte;
        ctx.fill();
    }
    dibujarDisco(ctx, x, y, R, ficha, imagenDe(ficha.imagen));
    if (T < 16) return;     // de muy lejos, el nombre no se lee
    const letra = Math.min(17, Math.max(12, T * 0.4));
    const texto = ficha.nombre.length > 18 ? ficha.nombre.slice(0, 17) + '…' : ficha.nombre;
    dibujarEtiqueta(ctx, texto, x, y + R - letra * 0.35, letra);
}
