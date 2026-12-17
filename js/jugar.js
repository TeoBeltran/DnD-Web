// Pantalla "Jugar": muestra un mapa, sin editarlo, las fichas que se mueven encima y los turnos.
import {
    listarMapas, cargarMapa, cargarPartida, guardarPartida, cargarSecretos, cambiarSecretos, guardarImagen, borrarImagen,
    emitir, escuchar,
} from './almacenamiento.js';
import { nuevoId, MAX_NOMBRE } from './modelo-mapa.js';
import { COLORES, achicarImagen, dibujarEnCanvas, imagenDe, iniciales, prepararImagen } from './fichas.js';
import { cargarImagenes } from './sprites.js';
import { costoDeEntrar, objetoEn } from './objetos.js';
import { Tablero } from './tablero.js';
import { clave, deClave, dentroDelMapa, distancia, qDeColumna } from './hex.js';
import { PIES_POR_HEX } from './movimiento.js';
import { alternarCorrer, definirOrden, gastarMovimiento, puntosDelTurno, puntosQueQuedan, sacarDelCombate, siguienteTurno } from './combate.js';
import { dibujarVistaPrevia } from './vista-previa.js';
import { abrirModal, avisar } from './modal.js';
import { iniciarDados } from './panel-dados.js';
import { VISIBLE, calcularVistas, recordar } from './vision.js';
import { armarEscena, dibujarEscena, dibujarEtiqueta, dibujarFicha } from './escena.js';
import { CLASES, marcasParaMesa, nuevoEvento, paginaVacia } from './eventos.js';
import { borrarEvento, editarEvento } from './form-evento.js';
import { crearPagina } from './pagina-evento.js';
import { mostrarPanel, panelAbierto } from './paneles.js';

const $ = id => document.getElementById(id);
// Con importNode los canvas pueden usar la tipografía de la página; con cloneNode, no.
const clonar = plantilla => document.importNode($(plantilla).content, true).firstElementChild;

const ESTADOS = ['ciego', 'mudo', 'sordo'];

const id = new URLSearchParams(location.search).get('id');
const mapa = id ? await cargarMapa(id) : null;
if (mapa) await iniciar();
else await elegirMapa();

addEventListener('pageshow', evento => { if (evento.persisted) location.reload(); });

// ===== Elegir mapa =====
async function elegirMapa() {
    const mapas = await listarMapas();
    $('mensaje').hidden = !id && mapas.length > 0;
    $('mensaje').textContent = !mapas.length
        ? 'Todavía no hay mapas. Creá el primero en Mis mapas.'
        : 'Ese mapa no existe. Puede que lo hayas borrado. Elegí otro.';
    $('ir-a-mapas').hidden = mapas.length > 0;
    $('lista-mapas').replaceChildren(...mapas.map(m => {
        const tarjeta = clonar('plantilla-mapa');
        tarjeta.href = `?id=${encodeURIComponent(m.id)}`;
        tarjeta.querySelector('.mapa-nombre').textContent = m.nombre;
        tarjeta.querySelector('.mapa-tamano').textContent = `${m.columnas} × ${m.filas} hexágonos`;
        return tarjeta;
    }));
    const dibujar = () => $('lista-mapas').querySelectorAll('canvas').forEach((c, i) => dibujarVistaPrevia(c, mapas[i]));
    dibujar();
    addEventListener('resize', dibujar);
    new MutationObserver(dibujar).observe(document.documentElement, { attributeFilter: ['data-theme'] });
}

// ===== Partida =====
async function iniciar() {
    const partida = await cargarPartida(mapa.id);
    let secretos = await cargarSecretos(mapa.id);
    await Promise.all([document.fonts.load("800 20px 'Alegreya Sans'"), ...partida.fichas.map(f => prepararImagen(f.imagen))]);

    $('elegir').hidden = true;
    $('partida').hidden = false;
    $('herramientas-mapa').hidden = false;
    document.title = `${mapa.nombre} - Jugar`;
    $('nombre').textContent = mapa.nombre;
    $('tamano').textContent = `${mapa.columnas} × ${mapa.filas}`;
    $('volver').href = 'jugar.html';
    $('volver').title = 'Volver a elegir mapa';
    $('btn-editar').href = `editor.html?id=${encodeURIComponent(mapa.id)}`;

    const tablero = new Tablero($('tablero'), mapa);
    let elegida = null;     // id de la ficha elegida
    let arrastre = null;    // { ficha, hex, punto, dx, dy }

    let vistas = null;      // qué ve cada jugador ahora

    const fichaEn = ({ q, r }) => partida.fichas.find(f => f.hex === clave(q, r));
    const hexDe = ficha => deClave(ficha.hex);
    const dentro = ({ q, r }) => dentroDelMapa(q, r, mapa.columnas, mapa.filas);
    const enPies = puntos => puntos * PIES_POR_HEX;

    let escena = null;      // qué se muestra según "Ver como": ver escena.js
    const enTurno = () => escena.enTurno;
    const seVe = ficha => escena.seVe(ficha);
    let deshacibles = [];   // movimientos, corridas, turnos, puertas y eventos. Se pierde al salir

    // Único lugar que cambia la partida. Primero guarda y después cambia la pantalla: si el
    // guardado falla, todo queda como estaba.
    async function cambiar(cambios, { sePuedeDeshacer = false, sigueHistorial = false } = {}) {
        const { fichas, combate, puertas, explorado, eventos } = partida;
        const nueva = { ...partida, ...cambios };
        const esJugador = id => nueva.fichas.some(f => f.id === id && f.bando === 'jugador');
        if (!['dm', 'grupo'].includes(nueva.verComo) && !esJugador(nueva.verComo)) nueva.verComo = 'grupo';
        if (nueva.mesaVe !== 'grupo' && !esJugador(nueva.mesaVe)) nueva.mesaVe = 'grupo';
        const vistasNuevas = calcularVistas(mapa, nueva);
        nueva.explorado = recordar(nueva.explorado, vistasNuevas);
        nueva.marcas = marcasParaMesa(secretos.eventos, nueva.eventos);
        await guardarPartida(nueva);
        Object.assign(partida, nueva);
        vistas = vistasNuevas;
        // Agregar, editar o quitar fichas corta el historial: no se puede volver a antes de eso.
        if (sePuedeDeshacer) deshacibles = [...deshacibles.slice(-99), { fichas, combate, puertas, explorado, eventos }];
        else if (!sigueHistorial) deshacibles = [];
        actualizar();
    }

    async function deshacer() {
        if (!deshacibles.length || arrastre) return;
        const antes = deshacibles.at(-1);
        antes.marcas = marcasParaMesa(secretos.eventos, antes.eventos);
        await guardarPartida({ ...partida, ...antes });
        Object.assign(partida, antes);
        vistas = calcularVistas(mapa, partida);
        deshacibles.pop();
        if (partida.combate) elegida = partida.combate.turno;
        actualizar();
    }

    function actualizar() {
        const { verComo, puertas, luz } = partida;
        escena = armarEscena(mapa, partida, vistas, verComo);
        tablero.puertas = puertas;
        tablero.vision = escena.vision;
        if (elegida && !partida.fichas.some(f => f.id === elegida && seVe(f))) elegida = null;
        document.querySelector(`[name=luz][value=${luz}]`).checked = true;
        mostrarVerComo();
        mostrarTurno();
        mostrarLista();
        mostrarPanelDM();
        mostrarEvento();
        $('btn-deshacer').disabled = !deshacibles.length;
        tablero.dibujar();
    }

    function mostrarVerComo() {
        const opciones = elegido => [['grupo', 'El grupo'], ...partida.fichas.filter(f => f.bando === 'jugador').map(f => [f.id, f.nombre])]
            .map(([valor, texto]) => new Option(texto, valor, false, valor === elegido));
        $('ver-como').replaceChildren(new Option('DM (todo)', 'dm', false, escena.esDM), ...opciones(partida.verComo));
        $('mesa-ve').replaceChildren(...opciones(partida.mesaVe));
    }

    // Corre una acción de un botón y, si falla el guardado, avisa.
    const alTocar = (idBoton, accion) => $(idBoton).addEventListener('click', async () => {
        try { await accion(); } catch (e) { avisar('No se pudo completar', e.message); }
    });

    // Aviso sobre el mapa. "accion" es opcional: { texto, alTocar } agrega un botón.
    let esperaNota = 0;
    function mostrarNota(texto, accion) {
        $('nota').replaceChildren(texto);
        if (accion) {
            const boton = document.createElement('button');
            boton.type = 'button';
            boton.textContent = accion.texto;
            boton.addEventListener('click', () => { mostrarNota(''); accion.alTocar(); });
            $('nota').append(boton);
        }
        clearTimeout(esperaNota);
        if (texto) esperaNota = setTimeout(() => $('nota').replaceChildren(), accion ? 15000 : 5000);
    }

    // ----- Mover -----
    // Por qué una ficha no puede ir a un hexágono, o null si puede. Con combate, sin la tilde "Mover
    // cualquier ficha", solo se mueve la ficha en turno y hasta donde le alcance.
    // Devuelve { texto, forzable }: forzable es true si es por el turno o la distancia.
    function impedimento(ficha, hex) {
        if (!dentro(hex)) return { texto: 'Eso queda fuera del mapa.' };
        if (![undefined, ficha].includes(fichaEn(hex))) return { texto: 'Ese hexágono está ocupado.' };
        if (!partida.combate || partida.sinLimite) return null;
        if (ficha.id !== partida.combate.turno) return { texto: `No es el turno de ${ficha.nombre}.`, forzable: true };
        if (!escena.zona.destinos.has(clave(hex.q, hex.r))) return { texto: `${ficha.nombre} no llega hasta ahí.`, forzable: true };
        return null;
    }

    // libre: sin gastar movimiento, sea o no su turno.
    async function moverFicha(ficha, destino, libre) {
        const { combate } = partida;
        const gasta = combate && ficha.id === combate.turno && !libre;
        try {
            await cambiar({
                fichas: partida.fichas.map(f => f.id === ficha.id ? { ...f, hex: destino } : f),
                combate: gasta ? gastarMovimiento(combate, ficha, escena.zona.costos.get(destino)) : combate,
            }, { sePuedeDeshacer: true });
            avisarSiHayEvento(ficha, destino);
        } catch (e) { avisar('La ficha no se movió', e.message); }
    }

    tablero.resaltarSobre = false;
    tablero.cursor = 'grab';
    const esPuerta = hex => mapa.objetos[clave(hex.q, hex.r)]?.tipo === 'puerta' && escena.estadoDe(hex) === VISIBLE;
    const fichaVisibleEn = hex => [fichaEn(hex)].find(f => f && seVe(f));
    tablero.alPasar = hex => {
        tablero.cursor = poniendoEvento ? 'crosshair'
            : hex && (fichaVisibleEn(hex) || esPuerta(hex) || eventoMarcadoEn(hex)) ? 'pointer' : 'grab';
    };
    tablero.alTocar = async hex => {
        if (poniendoEvento) return ponerEvento(hex);
        const evento = eventoMarcadoEn(hex);
        if (evento) abrirEvento(evento.id);
        if (!esPuerta(hex)) return;
        const k = clave(hex.q, hex.r);
        try {
            await cambiar({ puertas: { ...partida.puertas, [k]: !objetoEn(mapa, k, partida.puertas).abierta } }, { sePuedeDeshacer: true });
        } catch (e) { avisar('La puerta no cambió', e.message); }
    };
    tablero.alPresionar = (hex, punto) => {
        if (poniendoEvento) return false;
        const ficha = fichaVisibleEn(hex);
        elegir(ficha?.id ?? null);
        if (!ficha) return false;       // sin ficha, arrastrar desplaza el mapa
        const { x, y } = tablero.centroDe(hex.q, hex.r);
        arrastre = { ficha, hex, punto, dx: x - punto.x, dy: y - punto.y };
        return true;
    };
    tablero.alArrastrar = (hex, punto) => {
        Object.assign(arrastre, { hex, punto });
        tablero.dibujar();
    };
    tablero.alSoltar = () => {
        const { ficha, hex } = arrastre;
        const destino = clave(hex.q, hex.r);
        arrastre = null;
        tablero.dibujar();
        if (destino === ficha.hex) {        // solo la tocó
            const evento = eventoMarcadoEn(hex);
            if (evento) abrirEvento(evento.id);
            return;
        }
        const motivo = impedimento(ficha, hex);
        if (!motivo) return moverFicha(ficha, destino, partida.sinLimite);
        mostrarNota(motivo.texto, motivo.forzable && {
            texto: 'Mover igual',
            // Pudo cambiar algo desde que apareció el aviso.
            alTocar: () => {
                const actual = partida.fichas.find(f => f.id === ficha.id);
                if (actual && !fichaEn(hex)) moverFicha(actual, destino, true);
            },
        });
    };
    tablero.alCancelar = () => { arrastre = null; tablero.dibujar(); };

    // ----- Dibujo -----
    tablero.alDibujar = ctx => {
        const { T } = tablero;
        dibujarEscena(ctx, tablero, escena, {
            fichas: partida.fichas, marcas: marcasQueSeVen(), elegida, arrastrada: arrastre?.ficha.id,
        });
        if (!arrastre) return;
        const { ficha, hex, punto, dx, dy } = arrastre;
        if (dentro(hex)) tablero.marcarHex(hex, impedimento(ficha, hex) ? '#d23b2c' : '#ffffff');
        ctx.save();
        ctx.shadowColor = 'rgba(0, 15, 20, 0.5)';
        ctx.shadowBlur = T * 0.4 * tablero.escala;
        ctx.shadowOffsetY = T * 0.2 * tablero.escala;
        ctx.beginPath();
        ctx.arc(punto.x + dx, punto.y + dy, T * 0.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        dibujarFicha(ctx, tablero, ficha, punto.x + dx, punto.y + dy, true);
        const costo = escena.zona?.costos.get(clave(hex.q, hex.r));
        if (costo && ficha.id === partida.combate.turno && !partida.sinLimite && !impedimento(ficha, hex)) {
            dibujarEtiqueta(ctx, `${enPies(costo)} pies`, punto.x + dx, punto.y + dy - Math.max(T, 22) - 18, 17);
        }
    };

    // ----- Eventos -----
    let eventoAbierto = null;       // id del evento del panel
    let paginaAbierta = null;       // id de la página que se está viendo en el panel
    let poniendoEvento = false;     // esperando que se toque el hexágono de un evento nuevo

    const eventoDe = id => secretos.eventos.find(e => e.id === id);
    const eventoEn = k => secretos.eventos.find(e => e.hex === k);
    const estadoEvento = id => partida.eventos[id] ?? { revelado: false, hecho: false };
    const loVenJugadores = evento => evento.seVe || estadoEvento(evento.id).revelado;

    // Con "Resaltar" se ven todas las marcas. Sin eso, solo las que verían los jugadores.
    function marcasQueSeVen() {
        if (!partida.resaltar) return partida.marcas.filter(m => escena.seRecuerda(deClave(m.hex)));
        return secretos.eventos.map(e => ({ hex: e.hex, clase: e.clase, hecho: estadoEvento(e.id).hecho, soloDM: !loVenJugadores(e) }));
    }

    function eventoMarcadoEn({ q, r }) {
        const evento = eventoEn(clave(q, r));
        return evento && (partida.resaltar || (loVenJugadores(evento) && escena.seRecuerda({ q, r }))) ? evento : null;
    }

    // Al terminar el movimiento de un jugador sobre un evento. Viendo como el grupo, o sin resaltar,
    // no dice cuál es, por si esta es la pantalla compartida.
    function avisarSiHayEvento(ficha, k) {
        const evento = eventoEn(k);
        if (!evento || ficha.bando !== 'jugador' || estadoEvento(evento.id).hecho) return mostrarNota('');
        const conNombre = escena.esDM || partida.resaltar;
        mostrarNota(`${ficha.nombre} llegó a ${conNombre ? `"${evento.nombre}"` : 'un evento'}.`, { texto: 'Abrir', alTocar: () => abrirEvento(evento.id) });
    }

    function abrirEvento(id) {
        eventoAbierto = id;
        // Si ya se está mostrando en la mesa, sigue en la misma página.
        paginaAbierta = partida.enMesa?.evento === id ? partida.enMesa.pagina : eventoDe(id).paginas[0].id;
        mostrarPanel('panel-evento');
        mostrarEvento();
    }

    function cerrarEvento() {
        eventoAbierto = null;
        if (panelAbierto() === 'panel-evento') mostrarPanel('panel-dm');
    }

    const paraMesa = (evento, pagina) => ({
        evento: evento.id, pagina: pagina.id, titulo: pagina.titulo, texto: pagina.texto, imagen: pagina.imagen,
        opciones: pagina.opciones.map(({ texto }) => ({ texto })),
    });

    async function irAPagina(id) {
        const evento = eventoDe(eventoAbierto);
        const enMesa = partida.enMesa?.evento === evento.id;
        paginaAbierta = id ?? evento.paginas[0].id;
        if (enMesa) await cambiar({ enMesa: id ? paraMesa(evento, evento.paginas.find(p => p.id === id)) : null }, { sigueHistorial: true });
        else mostrarEvento();
    }
    const elegirOpcion = async i => {
        const pagina = eventoDe(eventoAbierto).paginas.find(p => p.id === paginaAbierta);
        const { irA } = pagina.opciones[i];
        try { await irAPagina(irA); } catch (e) { avisar('No se pudo completar', e.message); }
        return irA;
    };

    function mostrarEvento() {
        const evento = eventoAbierto && eventoDe(eventoAbierto);
        if (!evento) return eventoAbierto ? cerrarEvento() : undefined;
        const i = Math.max(0, evento.paginas.findIndex(p => p.id === paginaAbierta));
        const pagina = evento.paginas[i];
        paginaAbierta = pagina.id;
        const enMesa = partida.enMesa?.evento === evento.id;
        $('ev-nombre').textContent = evento.nombre;
        $('ev-clase').textContent = CLASES[evento.clase].nombre;
        $('ev-clase').style.setProperty('--color-clase', CLASES[evento.clase].color);
        $('ev-nota').hidden = !evento.notaDM;
        $('ev-nota-texto').textContent = evento.notaDM;
        const vacia = paginaVacia(pagina);
        $('ev-cual').textContent = evento.paginas.length > 1 ? `Página ${i + 1} de ${evento.paginas.length}` : 'Lo que ven los jugadores';
        $('ev-primera').hidden = i === 0;
        $('ev-pagina').replaceChildren(vacia ? 'Este evento no tiene nada para mostrar. Podés agregarlo con Editar.' : crearPagina(pagina, elegirOpcion));
        $('ev-mostrar').disabled = vacia;
        $('ev-mostrar').textContent = enMesa ? 'Dejar de mostrar en la mesa' : 'Mostrar en la mesa';
        $('ev-mostrar').classList.toggle('btn-principal', !enMesa);
        $('ev-grande').disabled = vacia;
        $('ev-fila-revelado').hidden = evento.seVe;
        $('ev-revelado').checked = estadoEvento(evento.id).revelado;
        $('ev-hecho').checked = estadoEvento(evento.id).hecho;
    }

    const marcarEvento = cambio => cambiar(
        { eventos: { ...partida.eventos, [eventoAbierto]: { ...estadoEvento(eventoAbierto), ...cambio } } },
        { sePuedeDeshacer: true },
    );

    async function mostrarEnMesa() {
        const evento = eventoDe(eventoAbierto);
        if (partida.enMesa?.evento === evento.id) return cambiar({ enMesa: null }, { sigueHistorial: true });
        await cambiar({ enMesa: paraMesa(evento, evento.paginas.find(p => p.id === paginaAbierta)) }, { sigueHistorial: true });
        if (!mesaAbierta) mostrarNota('La ventana de mesa está cerrada.', { texto: 'Abrirla', alTocar: abrirMesa });
    }

    // Para jugar con una sola ventana: la página a pantalla llena, sin la nota del DM.
    function verEnGrande() {
        const caja = document.createElement('div');
        const poner = () => caja.replaceChildren(crearPagina(eventoDe(eventoAbierto).paginas.find(p => p.id === paginaAbierta), async i => {
            if (await elegirOpcion(i)) poner();
            else caja.closest('dialog').close();
        }));
        poner();
        abrirModal({ contenido: caja, aceptar: 'Cerrar', cancelar: null, ancho: true });
    }

    // Guarda los eventos y actualiza lo que ya se ve: marcas y, si se está mostrando, la página.
    async function cambiarEventos(cambio) {
        secretos = await cambiarSecretos(mapa.id, ({ eventos }) => ({ eventos: cambio(eventos) }));
        await ponerAlDia();
    }

    async function ponerAlDia() {
        const { enMesa } = partida;
        const evento = enMesa && eventoDe(enMesa.evento);
        const pagina = evento?.paginas.find(p => p.id === enMesa.pagina);
        const eventos = Object.fromEntries(Object.entries(partida.eventos).filter(([id]) => eventoDe(id)));
        await cambiar({ eventos, enMesa: pagina ? paraMesa(evento, pagina) : null }, { sigueHistorial: true });
    }

    function empezarEvento() {
        poniendoEvento = true;
        tablero.cursor = 'crosshair';
        mostrarNota('Tocá el hexágono donde va el evento.', { texto: 'Cancelar', alTocar: dejarDePoner });
        clearTimeout(esperaNota);
    }

    function dejarDePoner() {
        poniendoEvento = false;
        tablero.cursor = 'grab';
        mostrarNota('');
    }

    function ponerEvento(hex) {
        if (!dentro(hex)) return;
        dejarDePoner();
        const k = clave(hex.q, hex.r);
        if (eventoEn(k)) return mostrarNota('Ahí ya hay un evento.', { texto: 'Abrir', alTocar: () => abrirEvento(eventoEn(k).id) });
        editarEvento(nuevoEvento(k), {
            titulo: 'Nuevo evento', aceptar: 'Crear',
            alGuardar: async nuevo => {
                await cambiarEventos(eventos => [...eventos, nuevo]);
                if (!partida.resaltar) await cambiar({ resaltar: true }, { sigueHistorial: true });
                abrirEvento(nuevo.id);
            },
        });
    }

    // ----- Panel del DM y ventana de mesa -----
    let mesaAbierta = false;

    function mostrarPanelDM() {
        $('btn-mesa').textContent = mesaAbierta ? 'Ir a la ventana de mesa' : 'Abrir ventana de mesa';
        $('mesa-sigue').checked = partida.mesaSigue;
        $('resaltar').checked = partida.resaltar;
        $('mostrando').hidden = !partida.enMesa;
        $('mostrando-que').textContent = partida.enMesa ? `Mostrando: ${eventoDe(partida.enMesa.evento)?.nombre ?? ''}` : '';
        $('sin-eventos').hidden = secretos.eventos.length > 0;
        $('eventos').replaceChildren(...secretos.eventos.map(evento => {
            const boton = document.createElement('button');
            boton.type = 'button';
            boton.className = 'evento-fila';
            boton.style.setProperty('--color-clase', CLASES[evento.clase].color);
            const nombre = document.createElement('span');
            nombre.textContent = evento.nombre;
            const detalle = document.createElement('span');
            detalle.className = 'ficha-detalle';
            detalle.textContent = [CLASES[evento.clase].nombre, ...(estadoEvento(evento.id).hecho ? ['ya pasó'] : [])].join(', ');
            boton.append(nombre, detalle);
            boton.addEventListener('click', () => { abrirEvento(evento.id); centrar(evento); });
            const fila = document.createElement('li');
            fila.append(boton);
            return fila;
        }));
    }

    function abrirMesa() {
        // El nombre hace que, si ya está abierta, se use la misma.
        const ventana = window.open(`mesa.html?id=${encodeURIComponent(mapa.id)}`, 'tablero_mesa', 'popup,width=1280,height=760');
        if (ventana) ventana.focus();
        else avisar('El navegador bloqueó la ventana', 'Permití las ventanas emergentes para esta página y probá de nuevo.');
    }

    // Se manda como mucho una vez por cuadro.
    let pedidoCamara = 0;
    tablero.alMover = () => {
        if (!partida.mesaSigue) return;
        pedidoCamara ||= requestAnimationFrame(() => { pedidoCamara = 0; emitir(mapa.id, 'camara', tablero.camara); });
    };

    escuchar(mapa.id, async ({ tipo }) => {
        if (tipo === 'mesa-abierta' || tipo === 'mesa-cerrada') {
            mesaAbierta = tipo === 'mesa-abierta';
            mostrarPanelDM();
            if (mesaAbierta) tablero.alMover();
        }
        // Cambios hechos en el editor, con esta pantalla abierta.
        try {
            if (tipo === 'secretos') {
                secretos = await cargarSecretos(mapa.id);
                if (document.activeElement !== $('notas')) $('notas').value = secretos.notas;
                await ponerAlDia();
            }
            if (tipo === 'mapa') {
                Object.assign(mapa, await cargarMapa(mapa.id) ?? {});
                vistas = calcularVistas(mapa, partida);
                actualizar();
            }
        } catch (e) { avisar('No se pudo actualizar la partida', e.message); }
    });

    // Notas generales del mapa: se guardan solas.
    let esperaNotas = 0;
    async function guardarNotas() {
        if (!esperaNotas) return;
        clearTimeout(esperaNotas);
        esperaNotas = 0;
        try {
            secretos = await cambiarSecretos(mapa.id, () => ({ notas: $('notas').value }));
            $('notas-estado').textContent = 'Guardado';
        } catch (e) { $('notas-estado').textContent = `${e.message}`; }
    }
    $('notas').value = secretos.notas;
    $('notas').addEventListener('input', () => {
        $('notas-estado').textContent = 'Guardando…';
        clearTimeout(esperaNotas);
        esperaNotas = setTimeout(guardarNotas, 500);
    });
    addEventListener('pagehide', guardarNotas);

    // ----- Turnos -----
    function mostrarTurno() {
        const { combate } = partida;
        const ficha = enTurno();
        $('turno').hidden = !combate;
        $('btn-terminar-combate').hidden = !combate;
        $('btn-combate').textContent = combate ? 'Iniciativas' : 'Iniciar combate';
        $('btn-combate').disabled = !partida.fichas.length;
        $('btn-agregar').classList.toggle('btn-principal', !partida.fichas.length);
        $('sin-limite').checked = partida.sinLimite;
        if (!combate) return;
        const total = puntosDelTurno(combate, ficha), quedan = puntosQueQuedan(combate, ficha);
        $('ronda').textContent = `Ronda ${combate.ronda}`;
        // De un enemigo que no se ve, no se muestra ni quién es ni cuánto se mueve.
        const oculto = !seVe(ficha);
        $('turno-nombre').textContent = oculto ? 'Turno de alguien oculto' : `Turno de ${ficha.nombre}`;
        $('turno-movimiento').textContent = oculto ? 'Para moverlo, elegí ver como DM' : `Le quedan ${enPies(quedan)} de ${enPies(total)} pies`;
        $('turno').classList.toggle('turno-oculto', oculto);
        $('barra').style.width = `${total ? quedan / total * 100 : 0}%`;
        $('turno-accion').textContent = combate.accionUsada ? 'Acción gastada: corrió' : 'Acción disponible';
        $('btn-correr').textContent = `Correr (+${enPies(puntosDelTurno({ correr: false }, ficha))} pies)`;
        $('btn-correr').setAttribute('aria-pressed', String(Boolean(combate.correr)));
        $('btn-correr').disabled = Boolean(combate.accionUsada);
        $('btn-correr').title = combate.correr
            ? 'La acción se gasta recién al pasarse de la velocidad normal. Tocá de nuevo para no correr.'
            : 'Duplica el movimiento de este turno';
    }

    function verEnTurno() {
        const ficha = enTurno();
        if (!seVe(ficha)) return;
        elegir(ficha.id);
        const { q, r } = hexDe(ficha);
        const { x, y } = tablero.centroDe(q, r);
        const borde = 60;
        if (x < borde || y < borde || x > tablero.ancho - borde || y > tablero.alto - borde) centrar(ficha);
    }

    // Pide la iniciativa de cada ficha. La que queda vacía no participa.
    function pedirIniciativas() {
        const { combate } = partida;
        const contenido = document.createElement('div');
        contenido.className = 'iniciativas';
        const inputs = partida.fichas.map(ficha => {
            const fila = document.createElement('label');
            const disco = document.createElement('canvas');
            dibujarEnCanvas(disco, 32, ficha, imagenDe(ficha.imagen));
            const nombre = document.createElement('span');
            nombre.textContent = ficha.nombre;
            const input = Object.assign(document.createElement('input'), {
                type: 'text', inputMode: 'numeric', autocomplete: 'off',
                value: combate?.orden.find(p => p.id === ficha.id)?.iniciativa ?? '',
            });
            fila.append(disco, nombre, input);
            contenido.append(fila);
            return input;
        });
        abrirModal({
            titulo: combate ? 'Iniciativas' : 'Iniciar combate',
            texto: 'Cargá la iniciativa total de cada ficha: lo que sacó el dado más su modificador. Las que dejes vacías no participan.',
            aceptar: combate ? 'Guardar' : 'Empezar',
            contenido,
            alAceptar: async () => {
                const participantes = [];
                inputs.forEach((input, i) => {
                    const texto = input.value.trim();
                    if (!texto) return;
                    if (!/^[+-]?\d{1,3}$/.test(texto)) {
                        input.focus();
                        throw new Error(`La iniciativa de ${partida.fichas[i].nombre} tiene que ser un número entero.`);
                    }
                    participantes.push({ id: partida.fichas[i].id, iniciativa: Number(texto) });
                });
                if (!participantes.length) throw new Error('Cargá al menos una iniciativa.');
                await cambiar({ combate: definirOrden(combate, participantes) });
                verEnTurno();
            },
        });
        inputs[0].focus();
    }

    async function terminarTurno() {
        await cambiar({ combate: siguienteTurno(partida.combate) }, { sePuedeDeshacer: true });
        mostrarNota('');
        verEnTurno();
    }

    function terminarCombate() {
        abrirModal({
            titulo: 'Terminar combate',
            texto: 'Se borran los turnos y las iniciativas. Las fichas quedan donde están.',
            aceptar: 'Terminar combate',
            peligro: true,
            alAceptar: () => cambiar({ combate: null }),
        });
    }

    // ----- Lista -----
    function elegir(idFicha) {
        if (idFicha === elegida) return;
        elegida = idFicha;
        mostrarLista();
        tablero.dibujar();
    }

    function centrar(ficha) {
        const { q, r } = hexDe(ficha);
        const { x, y } = tablero.centroDe(q, r);
        tablero.mover(tablero.ancho / 2 - x, tablero.alto / 2 - y);
    }

    // Con combate: primero los que participan, por iniciativa, y después el resto. Los que no se ven
    // según "Ver como" no figuran.
    function mostrarLista() {
        const visibles = partida.fichas.filter(seVe);
        const orden = (partida.combate?.orden ?? []).filter(p => visibles.some(f => f.id === p.id));
        const enCombate = orden.map(p => visibles.find(f => f.id === p.id));
        const resto = visibles.filter(f => !enCombate.includes(f));
        const filas = enCombate.map((ficha, i) => crearFila(ficha, orden[i].iniciativa));
        if (enCombate.length && resto.length) {
            const separador = document.createElement('li');
            separador.className = 'fichas-separador';
            separador.textContent = 'Fuera del combate';
            filas.push(separador);
        }
        $('sin-fichas').hidden = partida.fichas.length > 0;
        $('fichas').replaceChildren(...filas, ...resto.map(ficha => crearFila(ficha, '')));
    }

    function crearFila(ficha, iniciativa) {
        const fila = clonar('plantilla-ficha');
        fila.classList.toggle('ficha-elegida', ficha.id === elegida);
        fila.classList.toggle('ficha-en-turno', ficha.id === partida.combate?.turno);
        fila.querySelector('.ficha-nombre').textContent = ficha.nombre;
        fila.querySelector('.ficha-detalle').textContent = [
            ficha.bando === 'enemigo' ? 'Enemigo' : 'Jugador', `${ficha.velocidad} pies`, ...ESTADOS.filter(e => ficha[e]),
        ].join(', ');
        fila.querySelector('.ficha-iniciativa').textContent = iniciativa;
        dibujarEnCanvas(fila.querySelector('canvas'), 36, ficha, imagenDe(ficha.imagen));
        const botonElegir = fila.querySelector('.ficha-elegir');
        botonElegir.title = 'Buscar en el mapa';
        botonElegir.addEventListener('click', () => { elegir(ficha.id); centrar(ficha); });
        for (const [clase, verbo, accion] of [['editar', 'Editar', editar], ['quitar', 'Quitar', quitar]]) {
            const boton = fila.querySelector('.' + clase);
            boton.title = `${verbo} a ${ficha.nombre}`;
            boton.setAttribute('aria-label', boton.title);
            boton.addEventListener('click', () => accion(ficha));
        }
        return fila;
    }

    // ----- Agregar, editar y quitar -----
    // Muestra el formulario y, al aceptar, llama a alGuardar({ nombre, color, letras, imagen } más lo demás
    // que se carga de la ficha.
    function formulario(titulo, aceptar, ficha, alGuardar) {
        const contenido = clonar('plantilla-aspecto');
        const vista = contenido.querySelector('canvas');
        const archivo = contenido.querySelector('input[type=file]');
        const subir = contenido.querySelector('.subir');
        const sacar = contenido.querySelector('.sacar');
        const campoLetras = contenido.querySelector('.campo-letras');
        const letras = campoLetras.querySelector('input');
        const campo = nombre => contenido.querySelector(`[name=${nombre}]`);
        const PIES = { velocidad: 'La velocidad', visionNocturna: 'La visión nocturna', luzPropia: 'La luz que lleva' };
        const TILDES = ['ignoraDificil', ...ESTADOS];
        for (const nombre of Object.keys(PIES)) campo(nombre).value = ficha[nombre];
        for (const nombre of TILDES) campo(nombre).checked = ficha[nombre];
        contenido.querySelector(`[name=bando][value=${ficha.bando}]`).checked = true;
        letras.value = ficha.letras ?? '';
        let color = ficha.color;
        let mapaDeBits = imagenDe(ficha.imagen);
        let blobNuevo = null;       // imagen elegida ahora, sin guardar todavía

        const actualizar = () => {
            const nombre = document.getElementById('campo-nombre')?.value.trim() || ficha.nombre;
            dibujarEnCanvas(vista, 64, { nombre, color, letras: letras.value.trim() }, mapaDeBits);
            letras.placeholder = iniciales(nombre);     // lo que se usa si queda vacío
            campoLetras.hidden = Boolean(mapaDeBits);
            subir.textContent = mapaDeBits ? 'Cambiar imagen' : 'Elegir imagen';
            sacar.hidden = !mapaDeBits;
        };
        letras.addEventListener('input', evento => {
            // Hasta 2. No se usa maxlength porque cuenta los emojis como 2 caracteres o más.
            if (!evento.isComposing) {
                const partes = [...new Intl.Segmenter('es').segment(letras.value)];
                if (partes.length > 2) letras.value = partes.slice(0, 2).map(p => p.segment).join('');
            }
            actualizar();
        });
        for (const [nombre, valor] of COLORES) {
            const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'color', checked: valor === color, title: nombre });
            radio.setAttribute('aria-label', nombre);
            radio.style.setProperty('--color-ficha', valor);
            radio.addEventListener('change', () => { color = valor; actualizar(); });
            contenido.querySelector('.colores').append(radio);
        }
        subir.addEventListener('click', () => archivo.click());
        sacar.addEventListener('click', () => { mapaDeBits = undefined; blobNuevo = null; actualizar(); });
        archivo.addEventListener('change', async () => {
            const elegido = archivo.files[0];
            archivo.value = '';
            if (!elegido) return;
            try {
                blobNuevo = await achicarImagen(elegido);
                mapaDeBits = await createImageBitmap(blobNuevo);
                actualizar();
            } catch (e) { avisar('No se pudo usar la imagen', e.message); }
        });

        abrirModal({
            titulo,
            aceptar,
            contenido,
            campos: [{ id: 'nombre', etiqueta: 'Nombre', type: 'text', maxLength: MAX_NOMBRE, autocomplete: 'off', value: ficha.nombre, oninput: actualizar }],
            alAceptar: async ({ nombre }) => {
                if (!nombre) throw new Error('Ponele un nombre a la ficha.');
                const datos = {};
                for (const [nombre, texto] of Object.entries(PIES)) {
                    datos[nombre] = Number(campo(nombre).value);
                    if (!/^\d{1,3}$/.test(campo(nombre).value.trim()) || datos[nombre] % PIES_POR_HEX) {
                        throw new Error(`${texto} tiene que ser un número de 0 a 995, de 5 en 5.`);
                    }
                }
                for (const nombre of TILDES) datos[nombre] = campo(nombre).checked;
                const bando = contenido.querySelector('[name=bando]:checked').value;
                let imagen = mapaDeBits ? ficha.imagen : null;
                if (blobNuevo) {
                    imagen = nuevoId('img');
                    await guardarImagen(imagen, blobNuevo);
                    await prepararImagen(imagen);
                }
                try {
                    await alGuardar({ ...datos, nombre, bando, color, letras: letras.value.trim(), imagen });
                } catch (e) {
                    if (blobNuevo) await borrarImagen(imagen);
                    throw e;
                }
                if (ficha.imagen && ficha.imagen !== imagen) await borrarImagen(ficha.imagen);
            },
        });
        actualizar();
    }

    // Hexágono libre más cercano al centro de lo que se ve.
    function lugarLibre() {
        const medio = tablero.hexEn(tablero.ancho / 2, tablero.alto / 2);
        // Con algo que frena el paso, se usa solo si no queda otro lugar.
        const frenado = k => costoDeEntrar(mapa, k, partida.puertas) === Infinity;
        let mejor = null;
        for (let r = 0; r < mapa.filas; r++) {
            for (let c = 0; c < mapa.columnas; c++) {
                const hex = { q: qDeColumna(c, r), r };
                const lejos = distancia(hex, medio) + (frenado(clave(hex.q, hex.r)) ? 1000 : 0);
                if ((!mejor || lejos < mejor.lejos) && !fichaEn(hex)) mejor = { hex, lejos };
            }
        }
        return mejor?.hex;
    }

    function agregar() {
        const usados = partida.fichas.map(f => f.color);
        const [, color] = COLORES.find(([, valor]) => !usados.includes(valor)) ?? COLORES[0];
        formulario('Agregar ficha', 'Agregar', {
            nombre: '', bando: 'jugador', velocidad: 30, visionNocturna: 0, luzPropia: 0, color, imagen: null,
        }, async datos => {
            const lugar = lugarLibre();
            if (!lugar) throw new Error('No queda ningún hexágono libre en el mapa.');
            const nueva = { id: nuevoId('f'), ...datos, hex: clave(lugar.q, lugar.r) };
            await cambiar({ fichas: [...partida.fichas, nueva] });
            if (seVe(nueva)) elegir(nueva.id);
            else mostrarNota(`${nueva.nombre} quedó donde el grupo no ve. Elegí ver como DM para moverlo.`);
        });
    }

    function editar(ficha) {
        formulario('Editar ficha', 'Guardar', ficha, datos =>
            cambiar({ fichas: partida.fichas.map(f => f.id === ficha.id ? { ...f, ...datos } : f) }));
    }

    function quitar(ficha) {
        abrirModal({
            titulo: 'Quitar ficha',
            texto: `Se va a quitar a "${ficha.nombre}" de este mapa.`,
            aceptar: 'Quitar',
            peligro: true,
            alAceptar: async () => {
                await cambiar({
                    fichas: partida.fichas.filter(f => f.id !== ficha.id),
                    combate: partida.combate && sacarDelCombate(partida.combate, ficha.id),
                });
                if (ficha.imagen) await borrarImagen(ficha.imagen);
            },
        });
    }

    $('btn-agregar').addEventListener('click', agregar);
    $('btn-combate').addEventListener('click', pedirIniciativas);
    $('btn-terminar-combate').addEventListener('click', terminarCombate);
    alTocar('btn-siguiente', terminarTurno);
    alTocar('btn-correr', () => cambiar({ combate: alternarCorrer(partida.combate) }, { sePuedeDeshacer: true }));
    alTocar('btn-deshacer', deshacer);
    alTocar('btn-olvidar', () => cambiar({ explorado: {} }, { sePuedeDeshacer: true }));
    // Si el guardado falla, actualizar() vuelve a mostrar la opción que sigue valiendo.
    const alElegir = async cambios => {
        try { await cambiar(cambios, { sigueHistorial: true }); } catch (e) { actualizar(); avisar('No se pudo completar', e.message); }
    };
    $('ver-como').addEventListener('change', () => alElegir({ verComo: $('ver-como').value }));
    $('mesa-ve').addEventListener('change', () => alElegir({ mesaVe: $('mesa-ve').value }));
    $('sin-limite').addEventListener('change', () => alElegir({ sinLimite: $('sin-limite').checked }));
    $('resaltar').addEventListener('change', () => alElegir({ resaltar: $('resaltar').checked }));
    $('mesa-sigue').addEventListener('change', async () => {
        await alElegir({ mesaSigue: $('mesa-sigue').checked });
        tablero.alMover();
    });
    $('btn-mesa').addEventListener('click', abrirMesa);
    $('btn-nuevo-evento').addEventListener('click', empezarEvento);
    addEventListener('keydown', evento => { if (evento.key === 'Escape' && poniendoEvento) dejarDePoner(); });
    alTocar('btn-dejar-de-mostrar', () => cambiar({ enMesa: null }, { sigueHistorial: true }));
    alTocar('ev-mostrar', mostrarEnMesa);
    alTocar('ev-primera', () => irAPagina(eventoDe(eventoAbierto).paginas[0].id));
    $('ev-grande').addEventListener('click', verEnGrande);
    $('ev-volver').addEventListener('click', () => mostrarPanel('panel-dm'));
    for (const campo of ['revelado', 'hecho']) {
        $('ev-' + campo).addEventListener('change', async () => {
            try { await marcarEvento({ [campo]: $('ev-' + campo).checked }); } catch (e) { actualizar(); avisar('No se pudo completar', e.message); }
        });
    }
    $('ev-editar').addEventListener('click', () => editarEvento(eventoDe(eventoAbierto), {
        titulo: 'Editar evento', aceptar: 'Guardar',
        alGuardar: cambiado => cambiarEventos(eventos => eventos.map(e => e.id === cambiado.id ? cambiado : e)),
    }));
    $('ev-borrar').addEventListener('click', () => {
        const evento = eventoDe(eventoAbierto);
        borrarEvento(evento, () => cambiarEventos(eventos => eventos.filter(e => e.id !== evento.id)));
    });
    for (const radio of document.querySelectorAll('[name=luz]')) {
        radio.addEventListener('change', () => alElegir({ luz: radio.value }));
    }
    addEventListener('keydown', evento => {
        if (!(evento.ctrlKey || evento.metaKey) || evento.shiftKey || evento.key.toLowerCase() !== 'z') return;
        if (document.querySelector('dialog[open]') || evento.target.matches('textarea, input[type=text]')) return;
        evento.preventDefault();
        $('btn-deshacer').click();
    });
    $('btn-acercar').addEventListener('click', () => tablero.zoom(1.3));
    $('btn-alejar').addEventListener('click', () => tablero.zoom(1 / 1.3));
    $('btn-encuadrar').addEventListener('click', () => tablero.encuadrar());
    tablero.alCambiarZoom = zoom => { $('zoom').textContent = `${Math.round(zoom * 100)} %`; };

    vistas = calcularVistas(mapa, partida);
    partida.explorado = recordar(partida.explorado, vistas);     // el mapa pudo cambiar en el editor
    partida.marcas = marcasParaMesa(secretos.eventos, partida.eventos);
    if (partida.combate) elegida = partida.combate.turno;
    actualizar();
    iniciarDados(mapa.id);
    // La mesa lee la partida guardada: tiene que estar al día desde el principio.
    ponerAlDia().catch(() => { /* se vuelve a intentar con el próximo cambio */ });
    emitir(mapa.id, 'hay-mesa');
    tablero.encuadrar();
    cargarImagenes().then(() => tablero.dibujar());
}
