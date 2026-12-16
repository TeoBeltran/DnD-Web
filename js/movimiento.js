// Hasta dónde puede moverse una ficha. No toca la pantalla.
import { VECINOS, clave, deClave, dentroDelMapa } from './hex.js';
import { costoDeEntrar } from './objetos.js';

export const PIES_POR_HEX = 5;

// Costo mínimo para llegar a cada hexágono sin pasarse de "puntos" (Dijkstra).
// costoDe(q, r): número entero que cuesta entrar, o Infinity si no se puede.
// Devuelve un Map: clave -> costo. Incluye el inicio, con costo 0.
export function alcance(inicio, puntos, costoDe) {
    const costos = new Map([[clave(inicio.q, inicio.r), 0]]);
    const porCosto = [[inicio]];        // porCosto[n] = hexágonos a los que se llega gastando n
    for (let gasto = 0; gasto < porCosto.length; gasto++) {
        for (const { q, r } of porCosto[gasto] ?? []) {
            if (costos.get(clave(q, r)) < gasto) continue;      // ya se llegó por un camino más barato
            for (const [dq, dr] of VECINOS) {
                const vecino = { q: q + dq, r: r + dr }, k = clave(vecino.q, vecino.r);
                const total = gasto + costoDe(vecino.q, vecino.r);
                if (total > puntos || total >= (costos.get(k) ?? Infinity)) continue;
                costos.set(k, total);
                (porCosto[total] ??= []).push(vecino);
            }
        }
    }
    return costos;
}

// Reglas de la mesa, para cada hexágono al que entra "ficha":
//   - Cuesta lo que diga su terreno. Uno sin pintar cuesta 1.
//   - Si la ficha ignora el terreno difícil, uno de costo 2 le cuesta 1.
//   - Con un objeto que frena el paso (o una puerta cerrada) no se puede entrar.
//   - Una puerta abierta cuesta 1, aunque abajo haya una pared.
//   - Con una ficha del mismo bando cuesta 2 como mínimo, y no se puede terminar ahí.
//   - Con una ficha del otro bando no se puede entrar.
//   - No se puede entrar donde conocido(q, r) sea false. Sirve para no revelar lo que tapa la niebla.
// Devuelve { costos, destinos }: todo lo que se puede pisar y, de eso, donde se puede terminar.
export function alcanceDeFicha(mapa, fichas, ficha, puntos, puertas, conocido = () => true) {
    const ocupados = new Map(fichas.filter(f => f.id !== ficha.id).map(f => [f.hex, f.bando]));
    const costos = alcance(deClave(ficha.hex), puntos, (q, r) => {
        if (!dentroDelMapa(q, r, mapa.columnas, mapa.filas) || !conocido(q, r)) return Infinity;
        const k = clave(q, r);
        let terreno = costoDeEntrar(mapa, k, puertas);
        if (terreno === 2 && ficha.ignoraDificil) terreno = 1;
        if (!ocupados.has(k)) return terreno;
        return ocupados.get(k) === ficha.bando ? Math.max(terreno, 2) : Infinity;
    });
    return { costos, destinos: new Set([...costos.keys()].filter(k => !ocupados.has(k))) };
}
