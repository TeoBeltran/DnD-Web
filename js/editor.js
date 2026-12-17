// Pantalla "Editor de mapas". Guarda solo, después de cada cambio.
import { cambiarSecretos, cargarMapa, cargarSecretos, escuchar, guardarMapa, listarMapas } from './almacenamiento.js';
import { VARIANTES } from './modelo-mapa.js';
import { TERRENOS } from './terrenos.js';
import { cargarImagenes, muestra, sprite, tieneImagen } from './sprites.js';
import { OBJETOS, spriteObjeto } from './objetos.js';
import { Tablero } from './tablero.js';
import { Pintura } from './pintura.js';
import { clave, deClave, dentroDelMapa, linea, rectangulo } from './hex.js';
import { CLASES, dibujarFondoDeMarca, dibujarMarca, nuevoEvento } from './eventos.js';
import { borrarEvento, editarEvento } from './form-evento.js';
import { avisar } from './modal.js';
import { descargarCompleto } from './paquete.js';

const $ = id => document.getElementById(id);

// Sin id en la dirección (desde el menú principal), abre el último mapa modificado.
const id = new URLSearchParams(location.search).get('id');
const mapa = id ? await cargarMapa(id) : (await listarMapas())[0] ?? null;

if (mapa) {
    if (!id) history.replaceState(null, '', `?id=${encodeURIComponent(mapa.id)}`);
    iniciar(await cargarSecretos(mapa.id));
} else {
    $('mensaje').textContent = id
        ? 'Ese mapa no existe. Puede que lo hayas borrado.'
        : 'Todavía no hay mapas. Creá el primero en Mis mapas.';
}

function iniciar(secretos) {
    $('aviso').hidden = true;
    $('editor').hidden = false;
    $('herramientas-mapa').hidden = false;
    document.title = `${mapa.nombre} - Editor de mapas`;
    $('btn-jugar').href = `jugar.html?id=${encodeURIComponent(mapa.id)}`;
    $('nombre').textContent = mapa.nombre;
    $('tamano').textContent = `${mapa.columnas} × ${mapa.filas}`;

    const tablero = new Tablero($('tablero'), mapa);
    const pintura = new Pintura(mapa);
    let capa = 'hexes';             // qué se edita: 'hexes' (terreno), 'objetos' o 'eventos'
    let objeto = { tipo: 'caja', ...valoresDe('caja') };
    let herramienta = 'pincel';
    let tipo = Object.keys(TERRENOS)[0];
    let variante = null;            // null = al azar
    let inicio = null;              // hexágono donde empezó el trazo
    let ultimo = null;              // último hexágono del trazo, para no dejar huecos
    let espacio = false;

    // ----- Guardado -----
    let espera = 0;
    let pendiente = false;
    let yaAviso = false;

    async function guardar() {
        clearTimeout(espera);
        if (!pendiente) return;
        pendiente = false;
        try {
            await guardarMapa(mapa);
            if (!pendiente) $('guardado').textContent = 'Guardado';
            yaAviso = false;
        } catch (e) {
            pendiente = true;
            $('guardado').textContent = 'Sin guardar';
            if (!yaAviso) {
                yaAviso = true;
                avisar('El mapa no se guardó', `${e.message} Podés seguir editando, pero si cerrás esta página perdés los últimos cambios.`);
            }
        }
    }

    function huboCambios() {
        pendiente = true;
        $('guardado').textContent = 'Guardando…';
        clearTimeout(espera);
        espera = setTimeout(guardar, 500);
        tablero.dibujar();
        actualizarHistorial();
    }

    addEventListener('pagehide', guardar);
    document.addEventListener('visibilitychange', () => { if (document.hidden) guardar(); });
    addEventListener('pageshow', evento => { if (evento.persisted) location.reload(); });

    // ----- Pintar -----
    const FIGURAS = { linea, rectangulo };  // se ven mientras se arrastra y quedan al soltar
    const relleno = () => herramienta === 'borrar' ? null : capa === 'hexes' ? { tipo, variante } : objeto;

    tablero.alPresionar = hex => {
        if (capa === 'eventos') return agarrarEvento(hex);
        pintura.empezar(capa);
        if (herramienta === 'rellenar') pintura.rellenar(hex.q, hex.r, relleno());
        else pintura.aplicar(hex.q, hex.r, relleno());
        inicio = ultimo = hex;
        tablero.dibujar();
        actualizarHistorial();
        return true;
    };
    tablero.alArrastrar = hex => {
        if (capa === 'eventos') return arrastrarEvento(hex);
        if (herramienta === 'rellenar' || (hex.q === ultimo.q && hex.r === ultimo.r)) return;
        const figura = FIGURAS[herramienta];
        if (figura) pintura.reiniciar();
        const zona = figura ? figura(inicio, hex) : linea(ultimo, hex);
        for (const { q, r } of zona) pintura.aplicar(q, r, relleno());
        ultimo = hex;
        tablero.dibujar();
    };
    tablero.alSoltar = () => {
        if (capa === 'eventos') return soltarEvento();
        if (pintura.terminar()) huboCambios();
        actualizarHistorial();
    };
    tablero.alCancelar = () => {
        if (capa === 'eventos') { agarrado = null; return tablero.dibujar(); }
        pintura.cancelar();
        tablero.dibujar();
        actualizarHistorial();
    };

    function actualizarHistorial() {
        $('btn-deshacer').disabled = !pintura.puedeDeshacer;
        $('btn-rehacer').disabled = !pintura.puedeRehacer;
    }
    function deshacer() { if (pintura.puedeDeshacer) { pintura.deshacer(); huboCambios(); } }
    function rehacer() { if (pintura.puedeRehacer) { pintura.rehacer(); huboCambios(); } }

    // ----- Eventos -----
    let agarrado = null;        // { evento, hex }: marca que se está arrastrando

    const eventoEn = ({ q, r }) => secretos.eventos.find(e => e.hex === clave(q, r));

    async function cambiarEventos(cambio) {
        secretos = await cambiarSecretos(mapa.id, ({ eventos }) => ({ eventos: cambio(eventos) }));
        mostrarEventos();
        tablero.dibujar();
    }

    function agarrarEvento(hex) {
        const evento = eventoEn(hex);
        agarrado = evento ? { evento, hex } : null;
        return Boolean(evento);     // sin marca, arrastrar desplaza el mapa
    }

    function arrastrarEvento(hex) {
        agarrado.hex = hex;
        tablero.dibujar();
    }

    async function soltarEvento() {
        const { evento, hex } = agarrado;
        agarrado = null;
        tablero.dibujar();
        const k = clave(hex.q, hex.r);
        if (k === evento.hex) return abrirEvento(evento);
        if (!dentroDelMapa(hex.q, hex.r, mapa.columnas, mapa.filas) || eventoEn(hex)) return;
        try {
            await cambiarEventos(eventos => eventos.map(e => e.id === evento.id ? { ...e, hex: k } : e));
        } catch (e) { avisar('El evento no se movió', e.message); }
    }

    tablero.alTocar = hex => {
        if (capa !== 'eventos' || !dentroDelMapa(hex.q, hex.r, mapa.columnas, mapa.filas)) return;
        editarEvento(nuevoEvento(clave(hex.q, hex.r)), {
            titulo: 'Nuevo evento', aceptar: 'Crear', alGuardar: nuevo => cambiarEventos(eventos => [...eventos, nuevo]),
        });
    };

    const abrirEvento = evento => editarEvento(evento, {
        titulo: 'Editar evento', aceptar: 'Guardar',
        alGuardar: cambiado => cambiarEventos(eventos => eventos.map(e => e.id === cambiado.id ? cambiado : e)),
    });

    tablero.alDibujar = ctx => {
        if (capa !== 'eventos') return;
        for (const evento of secretos.eventos) {
            const { q, r } = agarrado?.evento.id === evento.id ? agarrado.hex : deClave(evento.hex);
            const { x, y } = tablero.centroDe(q, r);
            const marca = { clase: evento.clase, hecho: false, soloDM: !evento.seVe };
            dibujarFondoDeMarca(ctx, x, y, tablero.T, marca);
            dibujarMarca(ctx, x, y, tablero.T, marca, false);
        }
    };

    function mostrarEventos() {
        $('eventos').replaceChildren(...secretos.eventos.map(evento => {
            const abrir = document.createElement('button');
            abrir.type = 'button';
            abrir.className = 'evento-fila';
            abrir.style.setProperty('--color-clase', CLASES[evento.clase].color);
            const nombre = document.createElement('span');
            nombre.textContent = evento.nombre;
            const detalle = document.createElement('span');
            detalle.className = 'ficha-detalle';
            detalle.textContent = CLASES[evento.clase].nombre;
            abrir.append(nombre, detalle);
            abrir.addEventListener('click', () => abrirEvento(evento));
            const borrar = document.createElement('button');
            borrar.type = 'button';
            borrar.className = 'btn-texto btn-borrar';
            borrar.textContent = 'Borrar';
            borrar.setAttribute('aria-label', `Borrar ${evento.nombre}`);
            borrar.addEventListener('click', () => borrarEvento(evento, () => cambiarEventos(eventos => eventos.filter(e => e.id !== evento.id))));
            const fila = document.createElement('li');
            fila.append(abrir, borrar);
            return fila;
        }));
    }

    // Eventos cambiados desde "Jugar", con el editor abierto.
    escuchar(mapa.id, async ({ tipo }) => {
        if (tipo !== 'secretos') return;
        secretos = await cargarSecretos(mapa.id);
        mostrarEventos();
        tablero.dibujar();
    });

    // ----- Panel -----
    const marcar = (botones, elegido) => {
        for (const boton of botones) boton.setAttribute('aria-pressed', String(boton === elegido));
    };
    const botonesHerramienta = [...document.querySelectorAll('[data-herramienta]')];

    function elegirHerramienta(nombre) {
        if (pintura.enTrazo) return;
        herramienta = nombre;
        marcar(botonesHerramienta, botonesHerramienta.find(b => b.dataset.herramienta === nombre));
        actualizarModo();
    }
    // En Eventos, arrastrar desplaza el mapa sin elegir ninguna herramienta.
    function actualizarModo() { tablero.modoMover = capa !== 'eventos' && (espacio || herramienta === 'mover'); }

    // Elegir un terreno o un dibujo estando en Borrar o Mover pasa al pincel.
    function listoParaPintar() {
        if (herramienta === 'borrar' || herramienta === 'mover') elegirHerramienta('pincel');
    }

    function crearBoton(clase, contenido, titulo, alTocar) {
        const boton = document.createElement('button');
        boton.type = 'button';
        boton.className = clase;
        boton.append(...contenido);
        if (titulo) { boton.title = titulo; boton.setAttribute('aria-label', titulo); }
        boton.addEventListener('click', () => { alTocar(); listoParaPintar(); });
        return boton;
    }

    function mostrarTerrenos() {
        const botones = Object.entries(TERRENOS).map(([clave, { nombre }]) => {
            const boton = crearBoton('terreno', [muestra(T => sprite(clave, 0, T), 13), nombre], '', () => {
                tipo = clave;
                variante = null;
                marcar(botones, boton);
                mostrarDibujos();
            });
            boton.setAttribute('aria-pressed', String(clave === tipo));
            return boton;
        });
        $('terrenos').replaceChildren(...botones);
    }

    function mostrarDibujos() {
        const botones = [];
        const agregar = (clase, contenido, titulo, valor) => {
            const boton = crearBoton(clase, contenido, titulo, () => { variante = valor; marcar(botones, boton); });
            boton.setAttribute('aria-pressed', String(variante === valor));
            botones.push(boton);
        };
        agregar('dibujo-azar', ['Al azar'], '', null);
        for (let i = 0; i < VARIANTES; i++) agregar('dibujo', [muestra(T => sprite(tipo, i, T), 20)], `Dibujo ${i + 1}`, i);
        $('dibujos').replaceChildren(...botones);
        $('sin-imagen').hidden = tieneImagen(tipo);
        $('sin-imagen').textContent = `Falta la imagen de ${TERRENOS[tipo].nombre}. Por ahora se usa un color.`;
    }

    // ----- Objetos -----
    function valoresDe(tipo) {
        const { nombre, ...valores } = OBJETOS[tipo];
        return valores;
    }

    function mostrarObjetos() {
        const botones = Object.entries(OBJETOS).map(([clave, { nombre }]) => {
            const boton = crearBoton('terreno', [muestra(T => spriteObjeto({ tipo: clave }, 0, T), 17), nombre], '', () => {
                objeto = { tipo: clave, ...valoresDe(clave) };
                marcar(botones, boton);
                mostrarPropiedades();
            });
            boton.setAttribute('aria-pressed', String(clave === objeto.tipo));
            return boton;
        });
        $('objetos').replaceChildren(...botones);
    }

    function mostrarPropiedades() {
        const esPuerta = objeto.tipo === 'puerta';
        $('propiedades-objeto').hidden = esPuerta;
        $('propiedades-puerta').hidden = !esPuerta;
        if (esPuerta) $('abierta').checked = objeto.abierta;
        else {
            $('frena').checked = objeto.frena;
            document.querySelector(`[name=tapa][value=${objeto.tapa}]`).checked = true;
        }
    }

    // Vale para los próximos que se coloquen, no para los que ya están en el mapa.
    const cambiarObjeto = cambio => { objeto = { ...objeto, ...cambio }; listoParaPintar(); };
    $('frena').addEventListener('change', () => cambiarObjeto({ frena: $('frena').checked }));
    $('abierta').addEventListener('change', () => cambiarObjeto({ abierta: $('abierta').checked }));
    for (const radio of document.querySelectorAll('[name=tapa]')) {
        radio.addEventListener('change', () => cambiarObjeto({ tapa: radio.value }));
    }
    for (const radio of document.querySelectorAll('[name=capa]')) {
        radio.addEventListener('change', () => {
            capa = radio.value;
            $('panel-terreno').hidden = capa !== 'hexes';
            $('panel-objetos').hidden = capa !== 'objetos';
            $('panel-eventos').hidden = capa !== 'eventos';
            $('panel-herramientas').hidden = capa === 'eventos';
            tablero.cursor = capa === 'eventos' ? 'pointer' : 'crosshair';
            actualizarModo();
            tablero.dibujar();
        });
    }

    for (const boton of botonesHerramienta) {
        boton.addEventListener('click', () => elegirHerramienta(boton.dataset.herramienta));
    }
    $('btn-deshacer').addEventListener('click', deshacer);
    $('btn-rehacer').addEventListener('click', rehacer);
    $('btn-exportar').addEventListener('click', async () => {
        await guardar();        // por si hay cambios de hace un instante
        if (pendiente) return;  // no se pudo guardar, y guardar() ya avisó
        try { await descargarCompleto(mapa.id); } catch (e) { avisar('El mapa no se exportó', e.message); }
    });
    $('btn-acercar').addEventListener('click', () => tablero.zoom(1.3));
    $('btn-alejar').addEventListener('click', () => tablero.zoom(1 / 1.3));
    $('btn-encuadrar').addEventListener('click', () => tablero.encuadrar());
    tablero.alCambiarZoom = zoom => { $('zoom').textContent = `${Math.round(zoom * 100)} %`; };

    // ----- Teclado -----
    const ATAJOS = { p: 'pincel', l: 'linea', c: 'rectangulo', r: 'rellenar', b: 'borrar', m: 'mover' };
    addEventListener('keydown', evento => {
        if (document.querySelector('dialog[open]')) return;
        const tecla = evento.key.toLowerCase();
        if (evento.ctrlKey || evento.metaKey) {
            if (tecla === 'z' || tecla === 'y') {
                evento.preventDefault();
                if (tecla === 'y' || evento.shiftKey) rehacer(); else deshacer();
            }
        } else if (tecla === ' ' && $('tablero').matches(':hover')) {
            evento.preventDefault();
            if (!espacio && !pintura.enTrazo) { espacio = true; actualizarModo(); }
        } else if (ATAJOS[tecla] && !evento.altKey && capa !== 'eventos') {
            elegirHerramienta(ATAJOS[tecla]);
        }
    });
    const soltarEspacio = () => {
        if (!espacio) return;
        espacio = false;
        actualizarModo();
    };
    addEventListener('keyup', evento => { if (evento.key === ' ') soltarEspacio(); });
    addEventListener('blur', soltarEspacio);

    elegirHerramienta('pincel');
    mostrarTerrenos();
    mostrarDibujos();
    mostrarObjetos();
    mostrarPropiedades();
    mostrarEventos();
    tablero.encuadrar();
    cargarImagenes().then(() => { mostrarTerrenos(); mostrarDibujos(); tablero.dibujar(); });
}
