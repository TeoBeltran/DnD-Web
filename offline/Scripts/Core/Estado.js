// Estado de combate compartido por Supabase (paso 4).
//
// La hoja y el combate siguen leyendo y escribiendo localStorage como siempre, con un prefijo por
// modo:  Offline → "pj_<id>_<dato>"   Online → "pjon_<id>_<dato>".
// Este módulo engancha localStorage: cada vez que se guarda o borra un dato con esos prefijos, el
// cambio se manda a Supabase (tabla "estados", un registro por personaje y modo). Al abrir una
// hoja se baja lo que hay en Supabase. Sin internet los cambios quedan anotados en
// "pjestado_pendientes" y se mandan cuando vuelve la conexión.

import { leerEstado, leerFechas, guardarEstado } from '../../../js/supabase.js';

const PREFIJOS = { offline: 'pj_', online: 'pjon_' };
const CLAVE_PENDIENTES = 'pjestado_pendientes'; // { "offline|nika": { "vidaActual": "40", "turno": null } }
const PATRON = /^(pj|pjon)_([^_]+)_(.+)$/;

export const prefijoDe = (id, modo) => `${PREFIJOS[modo] || PREFIJOS.offline}${id}_`;

const setOriginal = Storage.prototype.setItem;
const removeOriginal = Storage.prototype.removeItem;
let aplicandoRemoto = false;
const conocidas = {};      // "modo|id" → fecha del estado que ya está aplicado en este dispositivo
const propias = new Set(); // fechas de los guardados hechos desde acá (no son cambios "de otro")

function leerPendientes() {
    try { return JSON.parse(localStorage.getItem(CLAVE_PENDIENTES)) || {}; } catch (e) { return {}; }
}
function guardarPendientes(p) {
    if (Object.keys(p).length) setOriginal.call(localStorage, CLAVE_PENDIENTES, JSON.stringify(p));
    else removeOriginal.call(localStorage, CLAVE_PENDIENTES);
}

function anotar(clave, valor) {
    const m = clave.match(PATRON);
    if (!m) return;
    const modo = m[1] === 'pjon' ? 'online' : 'offline';
    const p = leerPendientes();
    const k = `${modo}|${m[2]}`;
    p[k] = p[k] || {};
    p[k][m[3]] = valor;
    guardarPendientes(p);
    programarEnvio();
}

Storage.prototype.setItem = function (clave, valor) {
    setOriginal.call(this, clave, valor);
    if (this === localStorage && !aplicandoRemoto) anotar(String(clave), String(valor));
};
Storage.prototype.removeItem = function (clave) {
    const existia = this === localStorage && localStorage.getItem(clave) !== null;
    removeOriginal.call(this, clave);
    if (existia && !aplicandoRemoto) anotar(String(clave), null);
};

let reloj = null;
function programarEnvio() {
    clearTimeout(reloj);
    reloj = setTimeout(() => { enviarPendientes(); }, 300);
}

let enviando = null;
// Manda todo lo pendiente. Si no hay internet, queda guardado para después.
export function enviarPendientes() {
    if (enviando) return enviando.then(() => (Object.keys(leerPendientes()).length ? enviarPendientes() : undefined));
    enviando = (async () => {
        const p = leerPendientes();
        for (const k of Object.keys(p)) {
            const [modo, id] = k.split('|');
            const cambios = p[k];
            try {
                const fecha = await guardarEstado(id, modo, cambios);
                propias.add(fecha);
                conocidas[k] = fecha;
            } catch (e) {
                if (!e.status) return; // sin conexión: se reintenta después
                console.warn(`[estado] Supabase rechazó el estado de ${k}:`, e.message);
            }
            // Se sacan solo los datos que no volvieron a cambiar mientras se mandaba.
            const ahora = leerPendientes();
            if (ahora[k]) {
                Object.keys(cambios).forEach(d => { if (ahora[k][d] === cambios[d]) delete ahora[k][d]; });
                if (!Object.keys(ahora[k]).length) delete ahora[k];
                guardarPendientes(ahora);
            }
        }
    })().finally(() => { enviando = null; });
    return enviando;
}

// Baja de Supabase el estado de un personaje en un modo y lo deja en localStorage.
// Si en Supabase todavía no hay nada, sube lo que tenga este dispositivo (así no se pierde lo
// que cada uno tenía guardado antes de este cambio). Devuelve false si no hubo conexión.
export async function sincronizarEstado(id, modo) {
    await enviarPendientes();
    const k = `${modo}|${id}`;
    let fila;
    try {
        fila = await leerEstado(id, modo);
    } catch (e) {
        return false;
    }
    const prefijo = prefijoDe(id, modo);
    const locales = {};
    for (let i = 0; i < localStorage.length; i++) {
        const clave = localStorage.key(i);
        if (clave && clave.startsWith(prefijo)) locales[clave.slice(prefijo.length)] = localStorage.getItem(clave);
    }
    if (!fila) {
        if (Object.keys(locales).length) {
            try {
                const fecha = await guardarEstado(id, modo, locales);
                propias.add(fecha);
                conocidas[k] = fecha;
            } catch (e) { /* se intenta la próxima vez */ }
        }
        return true;
    }
    const pendientes = leerPendientes()[k] || {};
    aplicandoRemoto = true;
    try {
        Object.entries(fila.datos || {}).forEach(([dato, valor]) => {
            if (dato in pendientes) return;
            const texto = typeof valor === 'string' ? valor : JSON.stringify(valor);
            if (locales[dato] !== texto) localStorage.setItem(prefijo + dato, texto);
        });
        Object.keys(locales).forEach(dato => {
            if (!(dato in (fila.datos || {})) && !(dato in pendientes)) localStorage.removeItem(prefijo + dato);
        });
    } finally {
        aplicandoRemoto = false;
    }
    conocidas[k] = fila.actualizado;
    return true;
}

// Revisa cada "cada" ms si alguien (otro dispositivo, el DM) cambió el estado o la ficha de estos
// personajes. Si cambió, baja el estado nuevo y llama a alCambiar(ids que cambiaron).
// "fichas" es { id: fecha de la ficha que ya se cargó }.
export function vigilar(ids, modo, fichas, alCambiar, cada = 5000) {
    const fichasConocidas = { ...fichas };
    let revisando = false;
    const revisar = async () => {
        if (revisando || document.hidden || !ids.length) return;
        // Mientras haya cambios propios sin confirmar, no se compara (si no, un guardado propio
        // que todavía no respondió parecería un cambio de otro y recargaría la hoja).
        if (enviando || Object.keys(leerPendientes()).length) return;
        revisando = true;
        try {
            const f = await leerFechas(ids, modo);
            const cambiados = [];
            for (const id of ids) {
                const k = `${modo}|${id}`;
                const est = f.estados[id];
                const cambioEstado = est && est !== conocidas[k] && !propias.has(est);
                const cambioFicha = f.fichas[id] && fichasConocidas[id] && f.fichas[id] !== fichasConocidas[id];
                if (est && propias.has(est)) conocidas[k] = est;
                if (cambioEstado) await sincronizarEstado(id, modo);
                if (cambioFicha) fichasConocidas[id] = f.fichas[id];
                if (cambioEstado || cambioFicha) cambiados.push(id);
            }
            if (cambiados.length) alCambiar(cambiados);
        } catch (e) {
            /* sin conexión: se vuelve a probar en la próxima vuelta */
        } finally {
            revisando = false;
        }
    };
    const timer = setInterval(revisar, cada);
    return { revisar, parar: () => clearInterval(timer), ids };
}

window.addEventListener('online', () => { enviarPendientes(); });
if (Object.keys(leerPendientes()).length) enviarPendientes();
