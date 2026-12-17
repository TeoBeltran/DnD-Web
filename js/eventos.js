// Eventos de un mapa: trampas, cofres, diálogos y demás. Son secretos del DM y se guardan aparte del
// mapa y de la partida. No toca la pantalla, salvo por el dibujo de las marcas.
//
// Secretos de un mapa: { mapaId, notas, eventos: [evento] }
// Evento: { id, hex: "q,r", clase, nombre, notaDM, seVe, paginas: [pagina] }
//   seVe     true si los jugadores ven la marca cuando ven el hexágono, sin que el DM la revele
//   paginas  lo que se les muestra. La primera es la que se abre
// Página: { id, titulo, texto, imagen (id o null), opciones: [{ texto, irA }] }
//   irA      id de otra página, o null para cerrar
//
// Lo que pasa jugando va en la partida: eventos[id] = { revelado, hecho }.
import { trazarHex } from './hex.js';
import { nuevoId, MAX_NOMBRE } from './modelo-mapa.js';

export const CLASES = {
    trampa:  { nombre: 'Trampa',  color: '#c0392b', seVe: false },
    cofre:   { nombre: 'Cofre',   color: '#b87a0d', seVe: true },
    dialogo: { nombre: 'Diálogo', color: '#2a6f9e', seVe: false },
    evento:  { nombre: 'Evento',  color: '#7a4a8c', seVe: false },
};

export const nuevaPagina = () => ({ id: nuevoId('p'), titulo: '', texto: '', imagen: null, opciones: [] });

export function nuevoEvento(hex) {
    return { id: nuevoId('ev'), hex, clase: 'trampa', nombre: '', notaDM: '', seVe: CLASES.trampa.seVe, paginas: [nuevaPagina()] };
}

export const paginaVacia = ({ titulo, texto, imagen, opciones }) => !titulo && !texto && !imagen && !opciones.length;

export const imagenesDe = eventos => eventos.flatMap(e => e.paginas.map(p => p.imagen)).filter(Boolean);

// Cambia los ids de las imágenes, para que dos mapas nunca compartan una. Devuelve los eventos y el
// Map (id viejo -> id nuevo) para copiar los archivos.
export function conImagenesNuevas(eventos) {
    const ids = new Map(imagenesDe(eventos).map(id => [id, nuevoId('img')]));
    const copia = structuredClone(eventos);
    for (const evento of copia) for (const pagina of evento.paginas) pagina.imagen = ids.get(pagina.imagen) ?? null;
    return { eventos: copia, ids };
}

// Deja un evento de un archivo con los campos y tipos correctos. Lanza un Error si no tiene arreglo.
export function revisarEvento(datos, hexValido) {
    const texto = (valor, largo) => typeof valor === 'string' ? valor.slice(0, largo) : '';
    if (!datos || typeof datos.hex !== 'string' || !hexValido(datos.hex) || !Object.hasOwn(CLASES, datos.clase ?? '') || !Array.isArray(datos.paginas)) {
        throw new Error('Uno de los eventos del archivo tiene datos incorrectos.');
    }
    const paginas = datos.paginas.filter(p => typeof p?.id === 'string').map(p => ({
        id: p.id,
        titulo: texto(p.titulo, MAX_TITULO),
        texto: texto(p.texto, MAX_TEXTO),
        imagen: typeof p.imagen === 'string' ? p.imagen : null,
        opciones: (Array.isArray(p.opciones) ? p.opciones : []).map(o => ({
            texto: texto(o?.texto, MAX_TITULO),
            irA: datos.paginas.some(otra => otra?.id === o?.irA) ? o.irA : null,
        })),
    }));
    return {
        id: nuevoId('ev'), hex: datos.hex, clase: datos.clase,
        nombre: texto(datos.nombre, MAX_NOMBRE) || CLASES[datos.clase].nombre,
        notaDM: texto(datos.notaDM, MAX_TEXTO), seVe: datos.seVe === true,
        paginas: paginas.length ? paginas : [nuevaPagina()],
    };
}

export const MAX_TITULO = 120;
export const MAX_TEXTO = 10000;

// Marcas que los jugadores pueden llegar a ver. Es lo único de los eventos que sale a la mesa, junto
// con la página que el DM decide mostrar.
export function marcasParaMesa(eventos, estados) {
    return eventos.filter(e => e.seVe || estados[e.id]?.revelado)
        .map(e => ({ hex: e.hex, clase: e.clase, hecho: Boolean(estados[e.id]?.hecho) }));
}

// Dibujo de cada clase, con centro en 0,0 y radio 1.
const ICONOS = {
    trampa(ctx) {
        ctx.beginPath();
        for (const x of [-0.42, 0, 0.42]) { ctx.moveTo(x - 0.2, 0.36); ctx.lineTo(x, -0.46); ctx.lineTo(x + 0.2, 0.36); ctx.closePath(); }
        ctx.fill();
    },
    cofre(ctx, hecho) {
        ctx.beginPath();
        ctx.roundRect(-0.52, -0.02, 1.04, 0.46, 0.06);
        if (hecho) ctx.roundRect(-0.52, -0.62, 1.04, 0.22, 0.1);
        else ctx.roundRect(-0.52, -0.40, 1.04, 0.32, [0.2, 0.2, 0, 0]);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0.12, 0.11, 0, Math.PI * 2);
        ctx.fillStyle = CLASES.cofre.color;
        ctx.fill();
    },
    dialogo(ctx) {
        ctx.beginPath();
        ctx.roundRect(-0.54, -0.46, 1.08, 0.70, 0.2);
        ctx.moveTo(-0.3, 0.15); ctx.lineTo(-0.34, 0.56); ctx.lineTo(0.1, 0.2);
        ctx.fill();
    },
    evento(ctx) {
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
            const a = Math.PI * (i / 5 - 0.5), radio = i % 2 ? 0.27 : 0.62;
            ctx.lineTo(Math.cos(a) * radio, Math.sin(a) * radio);
        }
        ctx.closePath();
        ctx.fill();
    },
};

// Tiñe el hexágono de una marca que solo ve el DM, para distinguirla de las que ven los jugadores.
export function dibujarFondoDeMarca(ctx, x, y, T, { clase, soloDM }) {
    if (!soloDM) return;
    const { color } = CLASES[clase];
    ctx.save();
    ctx.beginPath();
    trazarHex(ctx, x, y, T * 0.94);
    ctx.fillStyle = color + '55';
    ctx.fill();
    ctx.setLineDash([T * 0.22, T * 0.14]);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, T * 0.09);
    ctx.stroke();
    ctx.restore();
}

// marca: { clase, hecho }. "chica": arriba a la derecha, porque hay una ficha en el hexágono.
export function dibujarMarca(ctx, x, y, T, { clase, hecho }, chica) {
    const { color } = CLASES[clase];
    ctx.save();
    const R = T * (chica ? 0.36 : 0.54);
    ctx.translate(x + (chica ? T * 0.52 : 0), y - (chica ? T * 0.56 : 0));
    ctx.globalAlpha = hecho ? 0.6 : 1;
    ctx.scale(R, R);
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, 0.88, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ICONOS[clase](ctx, hecho);
    ctx.restore();
}
