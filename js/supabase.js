// Conexión con Supabase, sin librerías: todo va por fetch a la API REST.
// La key de acá es la PÚBLICA (publishable): puede estar en el código. Lo que protege los datos
// son los permisos (RLS) que crea supabase/paso4.sql. La key secreta NUNCA va en este proyecto.

export const SUPABASE_URL = 'https://dsjwioecnkkrtomwqjsx.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_gTcJXU91gzDDeyKExKjapA_wCK_umxr';

const CLAVE_SESION = 'dnd_sesion_dm';

async function pedir(ruta, { metodo = 'GET', cuerpo, token, prefer, espera = 8000 } = {}) {
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), espera);
    const headers = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (prefer) headers.Prefer = prefer;
    try {
        const resp = await fetch(SUPABASE_URL + ruta, {
            method: metodo,
            headers,
            body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
            signal: control.signal
        });
        const texto = await resp.text();
        const json = texto ? JSON.parse(texto) : null;
        if (!resp.ok) {
            const msj = (json && (json.message || json.msg || json.error_description || json.error)) || `Error ${resp.status}`;
            const err = new Error(msj);
            err.status = resp.status;
            throw err;
        }
        return json;
    } finally {
        clearTimeout(reloj);
    }
}

// ---------- Personajes ----------

export async function leerPersonajes() {
    return pedir('/rest/v1/personajes?select=id,datos,actualizado&order=id');
}

export async function leerPersonaje(id) {
    const filas = await pedir(`/rest/v1/personajes?select=id,datos,actualizado&id=eq.${encodeURIComponent(id)}`);
    return filas && filas.length ? filas[0] : null;
}

// Suma (o resta, con delta negativo) unidades de un objeto del inventario. No hace falta ser DM.
export async function cambiarCantidad(id, nombre, delta) {
    return pedir('/rest/v1/rpc/cambiar_cantidad', {
        metodo: 'POST',
        cuerpo: { p_id: id, p_nombre: nombre, p_delta: delta }
    });
}

// Crea o pisa la ficha completa de un personaje. Solo el DM (con sesión iniciada).
export async function guardarPersonaje(id, datos) {
    const sesion = await sesionActual();
    if (!sesion) throw new Error('Tenés que iniciar sesión como DM.');
    return pedir('/rest/v1/personajes?on_conflict=id', {
        metodo: 'POST',
        token: sesion.access_token,
        prefer: 'resolution=merge-duplicates,return=minimal',
        cuerpo: { id, datos, actualizado: new Date().toISOString() }
    });
}

// ---------- Estado de combate (vida actual, ranuras gastadas, etc.), uno por personaje y modo ----------

export async function leerEstado(id, modo) {
    const filas = await pedir(`/rest/v1/estados?select=datos,actualizado&personaje_id=eq.${encodeURIComponent(id)}&modo=eq.${modo}`);
    return filas && filas.length ? filas[0] : null;
}

// Fechas de última modificación de varios personajes (para saber si algo cambió sin bajar todo).
export async function leerFechas(ids, modo) {
    const lista = ids.map(encodeURIComponent).join(',');
    const [fichas, estados] = await Promise.all([
        pedir(`/rest/v1/personajes?select=id,actualizado&id=in.(${lista})`),
        pedir(`/rest/v1/estados?select=personaje_id,actualizado&modo=eq.${modo}&personaje_id=in.(${lista})`)
    ]);
    return {
        fichas: Object.fromEntries(fichas.map(f => [f.id, f.actualizado])),
        estados: Object.fromEntries(estados.map(e => [e.personaje_id, e.actualizado]))
    };
}

// Mezcla "cambios" con el estado guardado. Un valor null borra ese dato. Devuelve la fecha nueva.
export async function guardarEstado(id, modo, cambios) {
    return pedir('/rest/v1/rpc/guardar_estado', {
        metodo: 'POST',
        cuerpo: { p_id: id, p_modo: modo, p_cambios: cambios }
    });
}

// ---------- Sesión del DM ----------

function guardarSesion(json, email) {
    const sesion = {
        access_token: json.access_token,
        refresh_token: json.refresh_token,
        expira: Date.now() + (json.expires_in || 3600) * 1000,
        email: (json.user && json.user.email) || email || ''
    };
    localStorage.setItem(CLAVE_SESION, JSON.stringify(sesion));
    return sesion;
}

export async function iniciarSesion(email, clave) {
    const json = await pedir('/auth/v1/token?grant_type=password', {
        metodo: 'POST',
        cuerpo: { email, password: clave }
    });
    return guardarSesion(json, email);
}

// Devuelve la sesión guardada (renovándola si está por vencer) o null si no hay.
export async function sesionActual() {
    let sesion = null;
    try { sesion = JSON.parse(localStorage.getItem(CLAVE_SESION)); } catch (e) { sesion = null; }
    if (!sesion || !sesion.refresh_token) return null;
    if (Date.now() < sesion.expira - 60000) return sesion;
    try {
        const json = await pedir('/auth/v1/token?grant_type=refresh_token', {
            metodo: 'POST',
            cuerpo: { refresh_token: sesion.refresh_token }
        });
        return guardarSesion(json, sesion.email);
    } catch (e) {
        if (e.status) localStorage.removeItem(CLAVE_SESION); // la sesión ya no sirve
        return null;
    }
}

export async function esDM() {
    const sesion = await sesionActual();
    if (!sesion) return false;
    return pedir('/rest/v1/rpc/es_dm', { metodo: 'POST', cuerpo: {}, token: sesion.access_token });
}

export async function cerrarSesion() {
    const sesion = await sesionActual();
    localStorage.removeItem(CLAVE_SESION);
    if (sesion) {
        try { await pedir('/auth/v1/logout', { metodo: 'POST', token: sesion.access_token }); } catch (e) { /* ya se borró local */ }
    }
}
