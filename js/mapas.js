// Pantalla "Mis mapas".
import { listarMapas, cargarMapa, guardarMapa, borrarMapa } from './almacenamiento.js';
import { crearMapa, duplicarMapa, mapaATexto, textoAMapa, MAX_LADO, MAX_NOMBRE } from './modelo-mapa.js';
import { abrirModal, avisar } from './modal.js';
import { dibujarVistaPrevia } from './vista-previa.js';

const lista = document.getElementById('lista-mapas');
const estado = document.getElementById('estado');
const vacio = document.getElementById('vacio');
const plantilla = document.getElementById('plantilla-mapa');
const inputArchivo = document.getElementById('input-archivo');

const formatoFecha = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' });

let mapasEnPantalla = [];

function dibujarVistas() {
    lista.querySelectorAll('canvas').forEach((canvas, i) => dibujarVistaPrevia(canvas, mapasEnPantalla[i]));
}

async function mostrarMapas() {
    const mapas = await listarMapas();
    mapasEnPantalla = mapas;
    estado.hidden = true;
    vacio.hidden = mapas.length > 0;
    lista.replaceChildren(...mapas.map(crearTarjeta));
    dibujarVistas();
}

function crearTarjeta(mapa) {
    const tarjeta = plantilla.content.firstElementChild.cloneNode(true);
    tarjeta.querySelector('.mapa-nombre').textContent = mapa.nombre;
    tarjeta.querySelector('.mapa-tamano').textContent = `${mapa.columnas} × ${mapa.filas} hexágonos`;
    tarjeta.querySelector('.mapa-fecha').textContent = `Modificado el ${formatoFecha.format(mapa.modificado)}`;
    for (const enlace of tarjeta.querySelectorAll('.abrir')) enlace.href = `editor.html?id=${encodeURIComponent(mapa.id)}`;
    tarjeta.querySelector('.jugar').href = `jugar.html?id=${encodeURIComponent(mapa.id)}`;
    for (const [clase, accion] of [['duplicar', duplicar], ['exportar', exportar], ['borrar', borrar]]) {
        tarjeta.querySelector('.' + clase).addEventListener('click', () => ejecutar(() => accion(mapa.id)));
    }
    return tarjeta;
}

// Corre una acción y, si falla, muestra el motivo en un modal.
async function ejecutar(accion) {
    try { await accion(); } catch (e) { await avisar('No se pudo completar', e.message); }
    await mostrarMapas();
}

// Se vuelve a leer al momento de usarlo, por si cambió en otra pestaña.
async function leerMapa(id) {
    const mapa = await cargarMapa(id);
    if (!mapa) throw new Error('Ese mapa ya no existe.');
    return mapa;
}

function leerLado(texto, nombre) {
    const n = Number(texto);
    if (!Number.isInteger(n) || n < 1 || n > MAX_LADO) {
        throw new Error(`${nombre}: poné un número entero de 1 a ${MAX_LADO}.`);
    }
    return n;
}

async function crear() {
    await abrirModal({
        titulo: 'Nuevo mapa',
        texto: `Cada hexágono equivale a 5 pies. El máximo es ${MAX_LADO} × ${MAX_LADO}.`,
        aceptar: 'Crear',
        campos: [
            { id: 'nombre', etiqueta: 'Nombre', type: 'text', maxLength: MAX_NOMBRE, autocomplete: 'off' },
            { id: 'columnas', etiqueta: 'Columnas (ancho)', mitad: true, type: 'text', inputMode: 'numeric', value: '30' },
            { id: 'filas', etiqueta: 'Filas (alto)', mitad: true, type: 'text', inputMode: 'numeric', value: '20' },
        ],
        alAceptar: async valores => {
            if (!valores.nombre) throw new Error('Ponele un nombre al mapa.');
            const columnas = leerLado(valores.columnas, 'Columnas');
            const filas = leerLado(valores.filas, 'Filas');
            await guardarMapa(crearMapa(valores.nombre, columnas, filas));
        },
    });
}

async function duplicar(id) {
    await guardarMapa(duplicarMapa(await leerMapa(id)));
}

async function borrar(id) {
    const mapa = await leerMapa(id);
    await abrirModal({
        titulo: 'Borrar mapa',
        texto: `Se va a borrar "${mapa.nombre}", con las fichas que tenga puestas. No se puede deshacer.`,
        aceptar: 'Borrar',
        peligro: true,
        alAceptar: () => borrarMapa(id),
    });
}

async function exportar(id) {
    const mapa = await leerMapa(id);
    const url = URL.createObjectURL(new Blob([mapaATexto(mapa)], { type: 'application/json' }));
    const enlace = document.createElement('a');
    enlace.href = url;
    // Se sacan los caracteres que Windows no permite en nombres de archivo.
    enlace.download = `mapa - ${mapa.nombre.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')}.json`;
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function importar(archivo) {
    await guardarMapa(textoAMapa(await archivo.text()));
}

document.getElementById('btn-crear').addEventListener('click', () => ejecutar(crear));
document.getElementById('btn-importar').addEventListener('click', () => inputArchivo.click());
inputArchivo.addEventListener('change', () => {
    const archivo = inputArchivo.files[0];
    inputArchivo.value = '';    // permite volver a elegir el mismo archivo
    if (archivo) ejecutar(() => importar(archivo));
});

// Las vistas previas dependen del tamaño en pantalla y del tema.
let espera = 0;
addEventListener('resize', () => { clearTimeout(espera); espera = setTimeout(dibujarVistas, 120); });
new MutationObserver(dibujarVistas).observe(document.documentElement, { attributeFilter: ['data-theme'] });

// Al volver con el botón Atrás, el navegador puede mostrar la página guardada, con datos viejos.
addEventListener('pageshow', evento => { if (evento.persisted) mostrarMapas(); });

mostrarMapas();
