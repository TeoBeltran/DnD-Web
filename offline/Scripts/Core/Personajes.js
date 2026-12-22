// Carga de la ficha de un personaje y todo lo que depende del nivel.
//
// De dónde sale la ficha (en este orden):
//   1. Supabase (la copia compartida, la que edita el DM).
//   2. La última copia que se bajó de Supabase en este dispositivo (localStorage "pjdatos_<id>"),
//      por si no hay internet.
//   3. El .json de personajes/personajes_1/ (solo si nunca se pudo bajar de Supabase acá).
//
// Lo que depende del nivel se calcula SIEMPRE al cargar (normalizarPersonaje), así que si el DM
// sube el nivel, la ficha se acomoda sola: vida, ranuras de conjuro, Hit Dice, proficiencia, etc.

import { leerPersonaje, cambiarCantidad } from '../../../js/supabase.js';
import { rutaJsonPersonaje } from '../Datos/Constantes.js';
import { calcularPactMagic } from './Estadisticas.js';
import { obtenerHitDiceSegunClase } from './Util.js';

const CLAVE_CACHE = id => `pjdatos_${id}`;
const CLAVE_PENDIENTES = id => `pjpendientes_${id}`;

// ---------- Tablas de ranuras (D&D 2024), índice = nivel de la clase ----------
// "completo": Bardo, Clérigo, Druida, Hechicero, Mago.
// "medio": Paladín, Ranger y Artífice (redondean para arriba).
// "tercio": Pícaro Arcane Trickster y Guerrero Eldritch Knight.
// "pacto": Brujo (Pact Magic: pocas ranuras, todas del mismo nivel, se recuperan con descanso corto).
const TABLAS_RANURAS = {
    completo: [[], [2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2],
        [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1],
        [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1],
        [4, 3, 3, 3, 3, 2, 2, 1, 1]],
    medio: [[], [2], [2], [3], [3], [4, 2], [4, 2], [4, 3], [4, 3], [4, 3, 2], [4, 3, 2], [4, 3, 3], [4, 3, 3],
        [4, 3, 3, 1], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2], [4, 3, 3, 3, 2]],
    tercio: [[], [], [], [2], [3], [3], [3], [4, 2], [4, 2], [4, 2], [4, 3], [4, 3], [4, 3], [4, 3, 2], [4, 3, 2], [4, 3, 2],
        [4, 3, 3], [4, 3, 3], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 1]]
};
TABLAS_RANURAS.artifice = TABLAS_RANURAS.medio;

// Aporte de cada tipo al nivel de lanzador cuando hay MÁS de una clase que lanza (multiclase).
const APORTE_MULTICLASE = {
    completo: n => n,
    medio: n => Math.ceil(n / 2),
    artifice: n => Math.ceil(n / 2),
    tercio: n => Math.floor(n / 3)
};

const limitar = n => Math.max(1, Math.min(20, parseInt(n) || 1));

// Clases del personaje como lista [{ clase, nivel, lanzador }].
// Un personaje de una sola clase usa personaje.clase + el stat "Nivel" + hechizos.lanzador.
// Uno multiclase usa personaje.clases: [{ "clase": "Paladín", "nivel": 6, "lanzador": "medio" }, ...]
function clasesDe(data) {
    const pj = data.personaje || {};
    if (Array.isArray(pj.clases) && pj.clases.length) {
        return pj.clases.map(c => ({ clase: c.clase, nivel: limitar(c.nivel), lanzador: c.lanzador || null }));
    }
    const st = (data.estadisticas || []).find(s => s.nombre === 'Nivel');
    const lanzador = data.hechizos && data.hechizos.lanzador ? data.hechizos.lanzador : null;
    return [{ clase: pj.clase || '', nivel: limitar(st ? st.valor : 1), lanzador }];
}

function ranurasPorClases(clases) {
    const lanzadoras = clases.filter(c => c.lanzador && TABLAS_RANURAS[c.lanzador]);
    if (!lanzadoras.length) return null;
    if (lanzadoras.length === 1) {
        const c = lanzadoras[0];
        return TABLAS_RANURAS[c.lanzador][c.nivel];
    }
    const nivelLanzador = limitar(lanzadoras.reduce((s, c) => s + APORTE_MULTICLASE[c.lanzador](c.nivel), 0));
    return TABLAS_RANURAS.completo[nivelLanzador];
}

const promedioDado = dado => Math.floor((parseInt(String(dado).replace('d', ''), 10) || 8) / 2) + 1;

// Acomoda todo lo que depende del nivel. Modifica y devuelve "data".
export function normalizarPersonaje(data) {
    if (!data || !data.personaje) return data;
    const clases = clasesDe(data);
    const nivel = limitar(clases.reduce((s, c) => s + c.nivel, 0));

    // Nivel total (multiclase = suma de los niveles de cada clase).
    const stNivel = (data.estadisticas || []).find(s => s.nombre === 'Nivel');
    if (stNivel) stNivel.valor = String(nivel);
    if (clases.length > 1 && !data.personaje.clase) data.personaje.clase = clases[0].clase;

    // Vida: una tirada de dado de golpe por cada nivel después del 1ro. Las que falten (porque
    // el personaje subió de nivel) se completan con el promedio del dado de la clase de ese nivel.
    if (data.vidaFormula) {
        const tiradas = Array.isArray(data.vidaFormula.tiradas) ? data.vidaFormula.tiradas.slice(0, nivel - 1) : [];
        const dadosPorNivel = [];
        clases.forEach(c => { for (let i = 0; i < c.nivel; i++) dadosPorNivel.push(obtenerHitDiceSegunClase(c.clase)); });
        while (tiradas.length < nivel - 1) tiradas.push(promedioDado(dadosPorNivel[tiradas.length + 1] || dadosPorNivel[0]));
        data.vidaFormula.tiradas = tiradas;
    }

    // Ranuras de conjuro según la tabla de la clase (o la regla de multiclase). Las del Brujo
    // (Pact Magic) van aparte, como en las reglas: se suman a las otras si es multiclase.
    if (data.hechizos) {
        const cantidades = ranurasPorClases(clases);
        const brujo = clases.find(c => c.lanzador === 'pacto');
        if (cantidades || brujo) {
            const recupera = data.hechizos.recuperaRanuras || 'largo';
            const ranuras = (cantidades || []).map((c, i) => ({ nivel: `Nivel ${i + 1}`, cantidad: String(c), recupera }));
            if (brujo) {
                const { nivelRanura, cantidad } = calcularPactMagic(brujo.nivel);
                const clave = `Nivel ${nivelRanura}`;
                const misma = ranuras.find(r => r.nivel === clave);
                if (misma) misma.cantidad = String(parseInt(misma.cantidad) + cantidad);
                else ranuras.push({ nivel: clave, cantidad: String(cantidad), recupera: 'corto' });
                ranuras.sort((x, y) => parseInt(x.nivel.slice(6)) - parseInt(y.nivel.slice(6)));
            }
            data.hechizos.ranuras = ranuras;
        }
        if (!Array.isArray(data.hechizos.ranuras)) data.hechizos.ranuras = [];
    }
    return data;
}

// ---------- Cambios de cantidad del inventario (compartidos con Supabase) ----------

function leerPendientes(id) {
    try { return JSON.parse(localStorage.getItem(CLAVE_PENDIENTES(id))) || []; } catch (e) { return []; }
}

function guardarPendientes(id, lista) {
    if (lista.length) localStorage.setItem(CLAVE_PENDIENTES(id), JSON.stringify(lista));
    else localStorage.removeItem(CLAVE_PENDIENTES(id));
}

// Aplica a una ficha los cambios que todavía no llegaron a Supabase (por falta de internet).
function aplicarPendientes(data, pendientes) {
    pendientes.forEach(p => {
        const obj = (data.inventario || []).find(o => o.nombre === p.nombre);
        if (obj) obj.cantidad = Math.max(0, (Number(obj.cantidad) || 0) + p.delta);
    });
}

// La copia local (pjdatos_<id>) refleja lo que ya llegó a Supabase.
function sumarEnCopia(id, nombre, delta) {
    try {
        const cache = JSON.parse(localStorage.getItem(CLAVE_CACHE(id)));
        const obj = cache && cache.datos && (cache.datos.inventario || []).find(o => o.nombre === nombre);
        if (!obj) return;
        obj.cantidad = Math.max(0, (Number(obj.cantidad) || 0) + delta);
        localStorage.setItem(CLAVE_CACHE(id), JSON.stringify(cache));
    } catch (e) { /* sin copia local */ }
}

const enviando = new Set();
// Manda a Supabase los cambios pendientes, en orden. Si no hay internet quedan para la próxima.
export async function enviarPendientes(id) {
    if (enviando.has(id)) return;
    enviando.add(id);
    try {
        let lista = leerPendientes(id);
        while (lista.length) {
            const p = lista[0];
            try {
                await cambiarCantidad(id, p.nombre, p.delta);
                sumarEnCopia(id, p.nombre, p.delta);
            } catch (e) {
                if (!e.status) break; // sin conexión: se reintenta después
                console.warn(`[inventario] Supabase rechazó el cambio de "${p.nombre}":`, e.message);
            }
            lista = leerPendientes(id).slice(1);
            guardarPendientes(id, lista);
        }
    } finally {
        enviando.delete(id);
    }
}

// Registra que se sumaron/restaron unidades de un objeto (ej. tomar una poción) y lo manda.
export function registrarCambioCantidad(id, nombre, delta) {
    if (!delta) return;
    const lista = leerPendientes(id);
    lista.push({ nombre, delta });
    guardarPendientes(id, lista);
    return enviarPendientes(id);
}

window.addEventListener('online', () => {
    Object.keys(localStorage)
        .filter(k => k.startsWith('pjpendientes_'))
        .forEach(k => enviarPendientes(k.slice('pjpendientes_'.length)));
});

// ---------- Carga ----------

// Devuelve { datos, origen, actualizado } con origen 'supabase' | 'copia' | 'archivo'. "datos" ya viene normalizado.
export async function cargarPersonaje(id) {
    let datos = null;
    let origen = null;
    let actualizado = null;

    await enviarPendientes(id).catch(() => {});
    try {
        const fila = await leerPersonaje(id);
        if (fila && fila.datos) {
            datos = fila.datos;
            origen = 'supabase';
            actualizado = fila.actualizado;
            localStorage.setItem(CLAVE_CACHE(id), JSON.stringify({ datos, actualizado: fila.actualizado, bajado: new Date().toISOString() }));
        }
    } catch (e) {
        console.warn(`[personajes] No se pudo leer "${id}" de Supabase, uso la copia local.`, e.message);
    }

    if (!datos) {
        try {
            const cache = JSON.parse(localStorage.getItem(CLAVE_CACHE(id)));
            if (cache && cache.datos) { datos = cache.datos; origen = 'copia'; }
        } catch (e) { /* copia rota */ }
    }

    if (!datos) {
        const resp = await fetch(rutaJsonPersonaje(id));
        if (!resp.ok) throw new Error(`No existe el personaje "${id}"`);
        datos = await resp.json();
        origen = 'archivo';
    }

    datos = JSON.parse(JSON.stringify(datos));
    aplicarPendientes(datos, leerPendientes(id));
    return { datos: normalizarPersonaje(datos), origen, actualizado };
}
