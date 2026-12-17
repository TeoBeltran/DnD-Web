// Ventana de mesa: lo que ven los jugadores, sin controles ni secretos. Es la que se comparte por
// Discord. Se abre desde "Jugar" y se actualiza sola con cada cambio que hace el DM ahí.
//
// Nunca lee los secretos del mapa: las marcas y la página que se muestran vienen en la partida.
import { cargarMapa, cargarPartida, cargarTiradas, emitir, escuchar } from './almacenamiento.js';
import { armarEscena, dibujarEscena } from './escena.js';
import { calcularVistas } from './vision.js';
import { deClave } from './hex.js';
import { PIES_POR_HEX } from './movimiento.js';
import { puntosDelTurno, puntosQueQuedan } from './combate.js';
import { dibujarEnCanvas, imagenDe, prepararImagen } from './fichas.js';
import { cargarImagenes } from './sprites.js';
import { Tablero } from './tablero.js';
import { crearPagina } from './pagina-evento.js';
import { natural } from './dados.js';
import { conMenos, detalleDe, tituloDe } from './dados-vista.js';

const $ = id => document.getElementById(id);
const SEGUNDOS_DE_TIRADA = 8;
const BORDE = 80;       // si la ficha en turno está más cerca del borde que esto, se centra

const id = new URLSearchParams(location.search).get('id');
const mapa = id ? await cargarMapa(id) : null;
if (mapa) await iniciar();
else $('mesa-mensaje').textContent = 'Abrí esta ventana desde Jugar, con el botón DM.';

async function iniciar() {
    await document.fonts.load("800 20px 'Alegreya Sans'");
    $('mesa-mensaje').hidden = true;
    $('mesa').hidden = false;
    document.title = 'Mesa';

    const tablero = new Tablero($('tablero'), mapa);
    tablero.resaltarSobre = false;
    tablero.cursor = 'grab';
    let partida = null;
    let escena = null;

    tablero.alDibujar = ctx => {
        if (!escena) return;
        dibujarEscena(ctx, tablero, escena, {
            fichas: partida.fichas,
            marcas: partida.marcas.filter(m => escena.seRecuerda(deClave(m.hex))),
            elegida: escena.enTurno?.id,
        });
    };

    async function traer() {
        const antes = partida;
        const nueva = await cargarPartida(id);
        await Promise.all(nueva.fichas.map(f => prepararImagen(f.imagen)));
        partida = nueva;
        const esJugador = nueva.fichas.some(f => f.id === nueva.mesaVe && f.bando === 'jugador');
        const verComo = esJugador ? nueva.mesaVe : 'grupo';
        escena = armarEscena(mapa, nueva, calcularVistas(mapa, nueva), verComo);
        tablero.puertas = nueva.puertas;
        tablero.vision = escena.vision;
        mostrarTurno();
        $('mesa-quien').hidden = !esJugador;
        $('mesa-quien').textContent = esJugador ? `Lo que ve ${nueva.fichas.find(f => f.id === verComo).nombre}` : '';
        if (JSON.stringify(antes?.enMesa) !== JSON.stringify(nueva.enMesa)) mostrarPagina();
        const cambioTurno = antes && (antes.combate?.turno !== nueva.combate?.turno || antes.combate?.ronda !== nueva.combate?.ronda);
        if (cambioTurno && !nueva.mesaSigue) centrarEnTurno();
        tablero.dibujar();
    }

    // Si llegan varios avisos juntos, se vuelve a leer una sola vez más al terminar.
    let leyendo = false, hayOtro = false;
    async function refrescar() {
        hayOtro = true;
        if (leyendo) return;
        leyendo = true;
        while (hayOtro) { hayOtro = false; await traer(); }
        leyendo = false;
    }

    function centrarEnTurno() {
        const ficha = escena.enTurno;
        if (!ficha || !escena.seVe(ficha)) return;
        const { q, r } = deClave(ficha.hex);
        const { x, y } = tablero.centroDe(q, r);
        if (x < BORDE || y < BORDE || x > tablero.ancho - BORDE || y > tablero.alto - BORDE) {
            tablero.mover(tablero.ancho / 2 - x, tablero.alto / 2 - y);
        }
    }

    function mostrarTurno() {
        const { combate, fichas } = partida;
        $('mesa-turno').hidden = !combate;
        if (!combate) return;
        const ficha = escena.enTurno;
        const visible = escena.seVe(ficha);
        $('mesa-ronda').textContent = `Ronda ${combate.ronda}`;
        $('mesa-nombre').textContent = visible ? `Turno de ${ficha.nombre}` : 'Turno de alguien oculto';
        $('mesa-movimiento').hidden = !visible || ficha.bando !== 'jugador';
        $('mesa-movimiento').textContent =
            `Le quedan ${puntosQueQuedan(combate, ficha) * PIES_POR_HEX} de ${puntosDelTurno(combate, ficha) * PIES_POR_HEX} pies`;
        const orden = combate.orden.map(p => fichas.find(f => f.id === p.id)).filter(escena.seVe);
        $('mesa-orden').replaceChildren(...orden.map(f => {
            const fila = document.createElement('li');
            fila.classList.toggle('en-turno', f.id === ficha.id);
            const disco = document.createElement('canvas');
            dibujarEnCanvas(disco, 40, f, imagenDe(f.imagen));
            const nombre = document.createElement('span');
            nombre.textContent = f.nombre;
            fila.append(disco, nombre);
            return fila;
        }));
    }

    function mostrarPagina() {
        $('mesa-pagina').hidden = !partida.enMesa;
        $('mesa-pagina').replaceChildren(...(partida.enMesa ? [crearPagina(partida.enMesa)] : []));
    }

    let esperaTirada = 0;
    async function mostrarTirada() {
        const [tirada] = await cargarTiradas(id);
        if (!tirada || tirada.secreta) return;
        $('mesa-tirada').dataset.natural = natural(tirada) ?? '';
        $('mesa-tirada-titulo').textContent = tituloDe(tirada);
        $('mesa-tirada-total').textContent = conMenos(tirada.total);
        $('mesa-tirada-detalle').replaceChildren(detalleDe(tirada));
        // Se saca y se vuelve a poner para que la animación arranque de nuevo en cada tirada.
        $('mesa-tirada').hidden = true;
        void $('mesa-tirada').offsetWidth;
        $('mesa-tirada').hidden = false;
        clearTimeout(esperaTirada);
        esperaTirada = setTimeout(() => { $('mesa-tirada').hidden = true; }, SEGUNDOS_DE_TIRADA * 1000);
    }

    escuchar(id, async ({ tipo, datos }) => {
        if (tipo === 'partida') await refrescar();
        if (tipo === 'mapa') {
            Object.assign(mapa, await cargarMapa(id) ?? {});
            await refrescar();
        }
        if (tipo === 'tiradas') await mostrarTirada();
        if (tipo === 'camara' && partida?.mesaSigue) tablero.camara = datos;
        if (tipo === 'hay-mesa') emitir(id, 'mesa-abierta');
    });
    addEventListener('pagehide', () => emitir(id, 'mesa-cerrada'));
    addEventListener('pageshow', evento => { if (evento.persisted) location.reload(); });

    $('btn-encuadrar').addEventListener('click', () => tablero.encuadrar());
    $('btn-completa').addEventListener('click', () => {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen().catch(() => { /* el navegador no lo permite */ });
    });

    await refrescar();
    tablero.encuadrar();
    emitir(id, 'mesa-abierta');
    cargarImagenes().then(() => tablero.dibujar());
}
