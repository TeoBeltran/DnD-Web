// Formulario para crear o editar un evento. Se usa en el editor y en "Jugar".
import { borrarImagen, guardarImagen } from './almacenamiento.js';
import { CLASES, MAX_TEXTO, MAX_TITULO, imagenesDe, nuevaPagina, paginaVacia } from './eventos.js';
import { direccionDe, reducirImagen } from './imagenes.js';
import { nuevoId, MAX_NOMBRE } from './modelo-mapa.js';
import { abrirModal, avisar } from './modal.js';

function crear(etiqueta, props = {}, ...hijos) {
    const el = Object.assign(document.createElement(etiqueta), props);
    el.append(...hijos);
    return el;
}
const boton = (clase, texto, alTocar) => {
    const el = crear('button', { type: 'button', className: clase, textContent: texto });
    el.addEventListener('click', alTocar);
    return el;
};

// Muestra el formulario y, al aceptar, llama a alGuardar(eventoNuevo). Si alGuardar lanza un Error,
// queda abierto. Devuelve true si se guardó.
export function editarEvento(original, { titulo, aceptar, alGuardar }) {
    const evento = structuredClone(original);
    const nuevas = new Map();       // id de imagen -> Blob elegido ahora, sin guardar todavía
    const inicial = JSON.stringify(original);
    let tocoSeVe = original.nombre !== '';

    // ----- Datos del evento -----
    const seVe = crear('input', { type: 'checkbox', checked: evento.seVe });
    seVe.addEventListener('change', () => { evento.seVe = seVe.checked; tocoSeVe = true; });
    const clases = crear('fieldset', { className: 'opciones' }, crear('legend', { textContent: 'Tipo' }),
        ...Object.entries(CLASES).map(([clase, { nombre }]) => {
            const radio = crear('input', { type: 'radio', name: 'clase', value: clase, checked: clase === evento.clase });
            radio.addEventListener('change', () => {
                evento.clase = clase;
                if (!tocoSeVe) evento.seVe = seVe.checked = CLASES[clase].seVe;
            });
            return crear('label', {}, radio, nombre);
        }));
    const nota = crear('textarea', { name: 'notaDM', rows: 3, maxLength: MAX_TEXTO, value: evento.notaDM });
    nota.addEventListener('input', () => { evento.notaDM = nota.value; });

    // ----- Páginas -----
    const paginas = crear('div', { className: 'paginas' });
    const nombreDe = (pagina, i) => `Página ${i + 1}${pagina.titulo ? ': ' + pagina.titulo : ''}`;

    function mostrarPaginas() {
        paginas.replaceChildren(...evento.paginas.map(crearPagina));
    }

    // Los títulos se repiten en "lleva a": se actualizan mientras se escribe, sin rehacer todo.
    function actualizarDestinos() {
        for (const select of paginas.querySelectorAll('select')) {
            for (const opcion of select.options) {
                const i = evento.paginas.findIndex(p => p.id === opcion.value);
                if (i >= 0) opcion.textContent = nombreDe(evento.paginas[i], i);
            }
        }
    }

    function crearPagina(pagina, i) {
        const tituloPagina = crear('input', { type: 'text', maxLength: MAX_TITULO, value: pagina.titulo, autocomplete: 'off' });
        tituloPagina.addEventListener('input', () => { pagina.titulo = tituloPagina.value; actualizarDestinos(); });
        const texto = crear('textarea', { rows: 4, maxLength: MAX_TEXTO, value: pagina.texto });
        texto.addEventListener('input', () => { pagina.texto = texto.value; });

        const cabecera = crear('div', { className: 'pagina-cabecera' },
            crear('h3', { textContent: `Página ${i + 1}${i ? '' : ' (la primera que se abre)'}` }));
        if (evento.paginas.length > 1) {
            cabecera.append(boton('btn-texto btn-borrar', 'Quitar página', () => {
                evento.paginas.splice(i, 1);
                for (const otra of evento.paginas) for (const o of otra.opciones) if (o.irA === pagina.id) o.irA = null;
                mostrarPaginas();
            }));
        }

        const opciones = pagina.opciones.map((opcion, n) => {
            const textoOpcion = crear('input', { type: 'text', maxLength: MAX_TITULO, value: opcion.texto, placeholder: 'Qué pueden hacer', autocomplete: 'off' });
            textoOpcion.setAttribute('aria-label', `Opción ${n + 1}`);
            textoOpcion.addEventListener('input', () => { opcion.texto = textoOpcion.value; });
            const destino = crear('select', {},
                ...evento.paginas.map((p, j) => new Option(nombreDe(p, j), p.id, false, p.id === opcion.irA)),
                new Option('Cerrar', '', false, opcion.irA === null));
            destino.setAttribute('aria-label', `A dónde lleva la opción ${n + 1}`);
            destino.addEventListener('change', () => { opcion.irA = destino.value || null; });
            return crear('div', { className: 'opcion' }, textoOpcion, destino,
                boton('btn-texto btn-borrar', 'Quitar', () => { pagina.opciones.splice(n, 1); mostrarPaginas(); }));
        });

        return crear('section', { className: 'pagina-form' },
            cabecera,
            crear('label', { className: 'campo' }, 'Título', tituloPagina),
            crear('label', { className: 'campo' }, 'Texto', texto),
            crearImagen(pagina),
            ...(opciones.length ? [crear('p', { className: 'opciones-titulo', textContent: 'Opciones, y a dónde lleva cada una' })] : []),
            ...opciones,
            boton('btn-texto', 'Agregar opción', () => { pagina.opciones.push({ texto: '', irA: null }); mostrarPaginas(); }));
    }

    function crearImagen(pagina) {
        const fila = crear('div', { className: 'fila-imagen' });
        const archivo = crear('input', { type: 'file', accept: 'image/*', hidden: true });
        archivo.addEventListener('change', async () => {
            if (!archivo.files[0]) return;
            try {
                const blob = await reducirImagen(archivo.files[0]);
                pagina.imagen = nuevoId('img');
                nuevas.set(pagina.imagen, blob);
                fila.replaceWith(crearImagen(pagina));
            } catch (e) { avisar('No se pudo usar la imagen', e.message); }
        });
        if (pagina.imagen) {
            const img = crear('img', { alt: 'Imagen de la página' });
            if (nuevas.has(pagina.imagen)) img.src = URL.createObjectURL(nuevas.get(pagina.imagen));
            else direccionDe(pagina.imagen).then(direccion => { if (direccion) img.src = direccion; });
            fila.append(img);
        }
        fila.append(archivo, boton('btn btn-chico', pagina.imagen ? 'Cambiar imagen' : 'Elegir imagen', () => archivo.click()));
        if (pagina.imagen) fila.append(boton('btn-texto', 'Sacar imagen', () => { pagina.imagen = null; fila.replaceWith(crearImagen(pagina)); }));
        return fila;
    }

    mostrarPaginas();
    const contenido = crear('div', { className: 'form-evento' },
        clases,
        crear('label', { className: 'campo' }, 'Nota para vos (los jugadores no la ven)', nota),
        crear('label', { className: 'tilde' }, seVe, 'Los jugadores ven la marca en el mapa'),
        crear('h2', { className: 'form-titulo', textContent: 'Lo que les mostrás' }),
        paginas,
        boton('btn', 'Agregar página', () => { evento.paginas.push(nuevaPagina()); mostrarPaginas(); paginas.lastElementChild.scrollIntoView({ block: 'nearest' }); }));
    // Enter en un renglón no guarda: es fácil apretarlo a mitad de camino.
    contenido.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) e.preventDefault(); });

    const nombreActual = () => document.getElementById('campo-nombre')?.value.trim() ?? original.nombre;
    return abrirModal({
        titulo, aceptar, contenido, ancho: true,
        campos: [{ id: 'nombre', etiqueta: 'Nombre', type: 'text', maxLength: MAX_NOMBRE, autocomplete: 'off', value: evento.nombre }],
        // Para no perder lo escrito con un Escape.
        confirmarCancelar: () => JSON.stringify({ ...evento, nombre: nombreActual() }) === inicial || abrirModal({
            titulo: 'Descartar cambios', texto: 'Se va a perder lo que escribiste en este evento.',
            aceptar: 'Descartar', cancelar: 'Seguir editando', peligro: true,
        }),
        alAceptar: async ({ nombre }) => {
            if (!nombre) throw new Error('Ponele un nombre al evento.');
            for (const [i, pagina] of evento.paginas.entries()) {
                if (pagina.opciones.some(o => !o.texto.trim())) throw new Error(`En la página ${i + 1} hay una opción sin texto.`);
                if (evento.paginas.length > 1 && paginaVacia(pagina)) throw new Error(`La página ${i + 1} está vacía. Completala o quitala.`);
            }
            const usadas = imagenesDe([evento]).filter(id => nuevas.has(id));
            try {
                for (const id of usadas) await guardarImagen(id, nuevas.get(id));
                await alGuardar({ ...evento, nombre });
            } catch (e) {
                for (const id of usadas) await borrarImagen(id);
                throw e;
            }
            const quedan = new Set(imagenesDe([evento]));
            for (const id of imagenesDe([original])) if (!quedan.has(id)) await borrarImagen(id);
        },
    });
}

// Pide confirmación y borra un evento con sus imágenes.
export function borrarEvento(evento, alBorrar) {
    return abrirModal({
        titulo: 'Borrar evento',
        texto: `Se va a borrar "${evento.nombre}", con sus páginas e imágenes. No se puede deshacer.`,
        aceptar: 'Borrar', peligro: true,
        alAceptar: async () => {
            await alBorrar();
            for (const id of imagenesDe([evento])) await borrarImagen(id);
        },
    });
}
