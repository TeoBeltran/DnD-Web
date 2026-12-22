// Personajes (DM): ver, cargar y editar las fichas que están en Supabase.
// Solo funciona con un usuario de Supabase que esté en la tabla "dm" (ver supabase/paso4.sql).

import { iniciarSesion, sesionActual, cerrarSesion, esDM, leerPersonajes, guardarPersonaje } from '../js/supabase.js';
import { ICONOS_PERSONAJE, rutaJsonPersonaje } from './Scripts/Datos/Constantes.js';

// Los personajes de la mesa: los mismos ids que usa la hoja (?p=...).
const IDS = Object.keys(ICONOS_PERSONAJE);

const $ = id => document.getElementById(id);
let filas = [];
let editando = null;

function mostrar(seccion) {
    $('login-container').hidden = seccion !== 'login';
    $('panel').hidden = seccion !== 'panel';
    $('editor').hidden = seccion !== 'editor';
}

function aviso(texto, error = false) {
    const el = $('aviso');
    el.hidden = !texto;
    el.textContent = texto || '';
    el.classList.toggle('error', error);
}

const nivelDe = datos => {
    const st = (datos.estadisticas || []).find(s => s.nombre === 'Nivel');
    return st ? st.valor : '?';
};

const fecha = iso => iso ? new Date(iso).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '';

async function refrescar() {
    $('lista').innerHTML = '<tr><td colspan="5">Cargando…</td></tr>';
    try {
        filas = await leerPersonajes();
    } catch (e) {
        $('lista').innerHTML = '';
        aviso(`No pude leer Supabase: ${e.message}`, true);
        return;
    }
    const porId = Object.fromEntries(filas.map(f => [f.id, f]));
    const ids = [...new Set([...IDS, ...filas.map(f => f.id)])];
    $('lista').innerHTML = '';
    ids.forEach(id => {
        const f = porId[id];
        const tr = document.createElement('tr');
        if (f) {
            const pj = f.datos.personaje || {};
            tr.innerHTML = `<td>${ICONOS_PERSONAJE[id] || '🎭'} <strong></strong></td><td></td><td>${nivelDe(f.datos)}</td><td>${fecha(f.actualizado)}</td>
                <td><button type="button" class="dm-boton dm-boton-sec" data-accion="descargar">Descargar</button>
                <button type="button" class="dm-boton" data-accion="editar">Editar</button></td>`;
            tr.querySelector('strong').textContent = pj.nombre || id;
            tr.children[1].textContent = pj.clase || '';
            tr.querySelector('[data-accion="editar"]').addEventListener('click', () => abrirEditor(f));
            tr.querySelector('[data-accion="descargar"]').addEventListener('click', () => descargar(f));
        } else {
            tr.innerHTML = `<td>${ICONOS_PERSONAJE[id] || '🎭'} <strong></strong></td><td colspan="4" class="dm-falta">Todavía no está en Supabase</td>`;
            tr.querySelector('strong').textContent = id;
        }
        $('lista').appendChild(tr);
    });
}

function descargar(f) {
    const blob = new Blob([JSON.stringify(f.datos, null, 2) + '\n'], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${f.id}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function abrirEditor(f) {
    editando = f;
    $('editor-titulo').textContent = (f.datos.personaje && f.datos.personaje.nombre) || f.id;
    $('editor-texto').value = JSON.stringify(f.datos, null, 2);
    $('editor-error').hidden = true;
    mostrar('editor');
    $('editor-texto').focus();
}

async function guardarEditor() {
    const err = $('editor-error');
    let datos;
    try {
        datos = JSON.parse($('editor-texto').value);
    } catch (e) {
        err.textContent = `El JSON tiene un error: ${e.message}`;
        err.hidden = false;
        return;
    }
    if (!datos || !datos.personaje || !Array.isArray(datos.estadisticas)) {
        err.textContent = 'A la ficha le falta "personaje" o "estadisticas".';
        err.hidden = false;
        return;
    }
    $('editor-guardar').disabled = true;
    try {
        await guardarPersonaje(editando.id, datos);
        mostrar('panel');
        aviso(`Guardado: ${(datos.personaje.nombre) || editando.id}.`);
        await refrescar();
    } catch (e) {
        err.textContent = `No se pudo guardar: ${e.message}`;
        err.hidden = false;
    } finally {
        $('editor-guardar').disabled = false;
    }
}

async function cargarDesdeArchivos() {
    const yaEstan = IDS.filter(id => filas.some(f => f.id === id));
    const texto = yaEstan.length
        ? `Esto sube los ${IDS.length} personajes desde los archivos .json y PISA lo que hay en Supabase de ${yaEstan.length} de ellos (incluidas las cantidades del inventario). ¿Seguir?`
        : `Esto sube los ${IDS.length} personajes desde los archivos .json a Supabase. ¿Seguir?`;
    if (!confirm(texto)) return;
    const boton = $('btn-cargar-archivos');
    boton.disabled = true;
    const errores = [];
    for (const id of IDS) {
        aviso(`Subiendo ${id}…`);
        try {
            const resp = await fetch(rutaJsonPersonaje(id), { cache: 'no-store' });
            if (!resp.ok) throw new Error(`no encontré ${rutaJsonPersonaje(id)}`);
            await guardarPersonaje(id, await resp.json());
        } catch (e) {
            errores.push(`${id}: ${e.message}`);
        }
    }
    boton.disabled = false;
    aviso(errores.length ? `Terminó con errores → ${errores.join(' · ')}` : `Listo: se subieron los ${IDS.length} personajes.`, errores.length > 0);
    await refrescar();
}

async function entrarAlPanel(sesion) {
    let dm = false;
    try { dm = await esDM(); } catch (e) { dm = false; }
    if (!dm) {
        await cerrarSesion();
        $('login-error').textContent = 'Ese usuario no es DM.';
        mostrar('login');
        return;
    }
    $('sesion-texto').textContent = `Sesión: ${sesion.email}`;
    $('subtitulo').textContent = 'Fichas compartidas (Supabase)';
    mostrar('panel');
    aviso('');
    await refrescar();
}

$('login-form').addEventListener('submit', async e => {
    e.preventDefault();
    $('login-error').textContent = '';
    $('login-boton').disabled = true;
    try {
        const sesion = await iniciarSesion($('login-email').value.trim(), $('login-clave').value);
        $('login-clave').value = '';
        await entrarAlPanel(sesion);
    } catch (err) {
        $('login-error').textContent = /invalid/i.test(err.message) ? 'Mail o contraseña incorrectos.' : `No se pudo entrar: ${err.message}`;
    } finally {
        $('login-boton').disabled = false;
    }
});

$('btn-salir').addEventListener('click', async () => {
    await cerrarSesion();
    $('subtitulo').textContent = 'Iniciá sesión con tu usuario de Supabase';
    mostrar('login');
});
$('btn-cargar-archivos').addEventListener('click', cargarDesdeArchivos);
$('editor-cancelar').addEventListener('click', () => mostrar('panel'));
$('editor-guardar').addEventListener('click', guardarEditor);

(async () => {
    const sesion = await sesionActual();
    if (sesion) await entrarAlPanel(sesion);
    else mostrar('login');
})();
