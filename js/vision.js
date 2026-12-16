// Qué ve cada personaje. No toca la pantalla.
//
// Cada vista es un Uint8Array con un valor por hexágono (posición = fila * columnas + columna):
export const NIEBLA = 0;    // no hay línea directa: no se ve nada
export const OSCURO = 1;    // hay línea, pero no llega la vista (o ya se vio antes): solo el terreno
export const VISIBLE = 2;   // se ve todo
//
// Reglas, para cada jugador:
//   - Hay línea directa con un hexágono si nada de lo que está en el medio tapa la visión. Lo que
//     tapa se ve, pero no lo que tiene detrás. El hexágono donde está parado nunca le tapa.
//   - Con luz ("claro") ve todo lo que tenga línea directa, sin límite de distancia.
//   - A oscuras ("oscuro"), de eso ve solo lo que está dentro de su visión nocturna o iluminado por
//     la luz que lleva cualquier ficha.
//   - Ciego: no ve por sí mismo. Ciego o mudo: no les suma a los demás. Sordo: ve solo lo suyo.
import { VECINOS, clave, columnaDeQ, deClave, dentroDelMapa, distancia, qDeColumna } from './hex.js';
import { TERRENOS } from './terrenos.js';
import { objetoEn } from './objetos.js';
import { PIES_POR_HEX } from './movimiento.js';

export const indiceDe = (mapa, q, r) => r * mapa.columnas + columnaDeQ(q, r);
const hexDe = (mapa, i) => {
    const r = Math.floor(i / mapa.columnas);
    return { q: qDeColumna(i % mapa.columnas, r), r };
};

// 1 en los hexágonos que no dejan ver lo que hay detrás.
function loQueTapa(mapa, puertas) {
    const tapa = new Uint8Array(mapa.columnas * mapa.filas);
    for (let i = 0; i < tapa.length; i++) {
        const { q, r } = hexDe(mapa, i), k = clave(q, r);
        const objeto = objetoEn(mapa, k, puertas);
        // Una puerta manda sobre el terreno, porque lo común es ponerla encima de una pared.
        const tapado = objeto?.tipo === 'puerta'
            ? objeto.tapa === 'todo'
            : objeto?.tapa === 'todo' || TERRENOS[mapa.hexes[k]?.tipo]?.tapa;
        tapa[i] = tapado ? 1 : 0;
    }
    return tapa;
}

// ¿Está libre el camino recto de a hasta b, sin contar las puntas? Cuando la línea pasa justo entre
// dos hexágonos hay que elegir uno: "lado" (1 o -1) dice cuál.
function caminoLibre(mapa, tapa, a, b, lado) {
    const pasos = distancia(a, b);
    const q0 = a.q + 1e-5 * lado, r0 = a.r + 2e-5 * lado;
    const dq = (b.q - a.q) / pasos, dr = (b.r - a.r) / pasos;
    for (let i = 1; i < pasos; i++) {
        const q = q0 + dq * i, r = r0 + dr * i, s = -q - r;
        let rq = Math.round(q), rr = Math.round(r);
        const rs = Math.round(s);
        const eq = Math.abs(rq - q), er = Math.abs(rr - r), es = Math.abs(rs - s);
        if (eq > er && eq > es) rq = -rr - rs;
        else if (er > es) rr = -rq - rs;
        // Cerca del borde, la línea puede pasar apenas por afuera del mapa: eso no tapa.
        const columna = rq + (rr - (rr & 1)) / 2;
        if (rr >= 0 && rr < mapa.filas && columna >= 0 && columna < mapa.columnas && tapa[rr * mapa.columnas + columna]) return false;
    }
    return true;
}

// 1 en cada hexágono con línea directa desde "origen".
function lineaDirecta(mapa, tapa, origen) {
    const ve = new Uint8Array(tapa.length);
    for (let i = 0; i < ve.length; i++) {
        const hex = hexDe(mapa, i);
        if (caminoLibre(mapa, tapa, origen, hex, 1) || caminoLibre(mapa, tapa, origen, hex, -1)) ve[i] = 1;
    }
    // Una pared se ve si se ve el piso de al lado. Sin esto, mirando a lo largo de una pared, cada
    // tramo taparía al siguiente y quedarían huecos de niebla.
    const paredes = [];
    for (let i = 0; i < ve.length; i++) {
        if (!tapa[i] || ve[i]) continue;
        const { q, r } = hexDe(mapa, i);
        const asoma = VECINOS.some(([dq, dr]) => {
            if (!dentroDelMapa(q + dq, r + dr, mapa.columnas, mapa.filas)) return false;
            const v = indiceDe(mapa, q + dq, r + dr);
            return ve[v] && !tapa[v];
        });
        if (asoma) paredes.push(i);
    }
    for (const i of paredes) ve[i] = 1;
    // Esquinas: una pared o montaña se ve si se ven dos de las que tiene al lado. Solo ahí, porque no
    // se puede entrar: en una jungla esto mostraría a alguien escondido.
    const esMuro = i => {
        const { q, r } = hexDe(mapa, i), k = clave(q, r);
        return tapa[i] && TERRENOS[mapa.hexes[k]?.tipo]?.costo === Infinity && mapa.objetos[k]?.tipo !== 'puerta';
    };
    const esquinas = [];
    for (let i = 0; i < ve.length; i++) {
        if (ve[i] || !esMuro(i)) continue;
        const { q, r } = hexDe(mapa, i);
        const vistas = VECINOS.filter(([dq, dr]) => {
            if (!dentroDelMapa(q + dq, r + dr, mapa.columnas, mapa.filas)) return false;
            const v = indiceDe(mapa, q + dq, r + dr);
            return ve[v] && esMuro(v);
        });
        if (vistas.length >= 2) esquinas.push(i);
    }
    for (const i of esquinas) ve[i] = 1;
    return ve;
}

function sumar(vistas, largo) {
    const total = new Uint8Array(largo);
    for (const vista of vistas) for (let i = 0; i < largo; i++) if (vista[i] > total[i]) total[i] = vista[i];
    return total;
}

// Devuelve { grupo, fichas: Map(id -> vista) }, con una vista por jugador.
export function calcularVistas(mapa, { fichas, puertas, luz }) {
    const largo = mapa.columnas * mapa.filas;
    const tapa = loQueTapa(mapa, puertas);
    const lineas = new Map();
    const lineaDe = ficha => {
        if (!lineas.has(ficha.hex)) lineas.set(ficha.hex, lineaDirecta(mapa, tapa, deClave(ficha.hex)));
        return lineas.get(ficha.hex);
    };

    const iluminado = new Uint8Array(largo);
    if (luz === 'oscuro') {
        for (const ficha of fichas.filter(f => f.luzPropia > 0)) {
            const linea = lineaDe(ficha), centro = deClave(ficha.hex);
            for (let i = 0; i < largo; i++) {
                if (linea[i] && distancia(centro, hexDe(mapa, i)) * PIES_POR_HEX <= ficha.luzPropia) iluminado[i] = 1;
            }
        }
    }

    const jugadores = fichas.filter(f => f.bando === 'jugador');
    const propias = new Map(jugadores.map(ficha => {
        const vista = new Uint8Array(largo);
        const { q, r } = deClave(ficha.hex);
        if (!ficha.ciego) {
            const linea = lineaDe(ficha);
            for (let i = 0; i < largo; i++) {
                if (!linea[i]) continue;
                const llega = luz !== 'oscuro' || iluminado[i]
                    || distancia({ q, r }, hexDe(mapa, i)) * PIES_POR_HEX <= ficha.visionNocturna;
                vista[i] = llega ? VISIBLE : OSCURO;
            }
        }
        vista[indiceDe(mapa, q, r)] = VISIBLE;      // siempre sabe dónde está parado
        return [ficha.id, vista];
    }));

    const cuentan = jugadores.filter(f => !f.ciego && !f.mudo).map(f => propias.get(f.id));
    const contado = sumar(cuentan, largo);
    const grupo = contado.slice();
    // En la vista del grupo, las fichas propias se ven siempre, aunque alguna no pueda avisar.
    for (const ficha of jugadores) {
        const { q, r } = deClave(ficha.hex);
        grupo[indiceDe(mapa, q, r)] = VISIBLE;
    }
    return {
        grupo,
        fichas: new Map(jugadores.map(f => [f.id, f.sordo ? propias.get(f.id) : sumar([propias.get(f.id), contado], largo)])),
    };
}

// ----- Lo ya explorado -----
// Se guarda por jugador y para el grupo: { grupo o id: { terreno, detalle } }. "terreno" son los
// hexágonos que alguna vez vio, y "detalle" los que vio del todo, con sus objetos. Cada uno es una
// lista de bits en base64: un mapa de 100 x 100 ocupa menos de 2 KB.
function aTexto(marcas) {
    let bytes = '';
    for (let i = 0; i < marcas.length; i += 8) {
        let byte = 0;
        for (let b = 0; b < 8; b++) if (marcas[i + b]) byte |= 1 << b;
        bytes += String.fromCharCode(byte);
    }
    return btoa(bytes);
}

function deTexto(texto, largo) {
    const marcas = new Uint8Array(largo);
    if (!texto) return marcas;
    const bytes = atob(texto);
    for (let i = 0; i < largo; i++) marcas[i] = bytes.charCodeAt(i >> 3) >> (i & 7) & 1;
    return marcas;
}

// Suma lo que se ve ahora a lo explorado. Olvida a las fichas que ya no están.
export function recordar(explorado, vistas) {
    const nuevo = {};
    for (const [id, vista] of [['grupo', vistas.grupo], ...vistas.fichas]) {
        const terreno = deTexto(explorado[id]?.terreno, vista.length);
        const detalle = deTexto(explorado[id]?.detalle, vista.length);
        vista.forEach((valor, i) => {
            if (valor >= OSCURO) terreno[i] = 1;
            if (valor === VISIBLE) detalle[i] = 1;
        });
        nuevo[id] = { terreno: aTexto(terreno), detalle: aTexto(detalle) };
    }
    return nuevo;
}

// Lo que se muestra al "ver como" el grupo o un jugador: lo que ve ahora más lo que recuerda.
// Devuelve { estado, detalle }: detalle es 1 donde se dibujan los objetos. Un sordo no cuenta con lo
// que recuerda el grupo.
export function loQueMuestra(vistas, explorado, verComo, sordo) {
    const vista = verComo === 'grupo' ? vistas.grupo : vistas.fichas.get(verComo);
    const recuerdos = [explorado[verComo], ...(verComo === 'grupo' || sordo ? [] : [explorado.grupo])];
    const largo = vista.length;
    const terreno = sumar(recuerdos.map(r => deTexto(r?.terreno, largo)), largo);
    const visto = sumar(recuerdos.map(r => deTexto(r?.detalle, largo)), largo);
    return {
        estado: vista.map((valor, i) => valor || (terreno[i] ? OSCURO : NIEBLA)),
        detalle: vista.map((valor, i) => valor === VISIBLE || visto[i] ? 1 : 0),
    };
}
