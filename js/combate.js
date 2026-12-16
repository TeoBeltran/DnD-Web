// Orden de turnos. No toca la pantalla ni el guardado: cada función devuelve un combate nuevo.
// Combate: { ronda, turno (id de la ficha), usado, correr, accionUsada, orden: [{ id, iniciativa }] }
//   usado   puntos de movimiento gastados en este turno (1 punto = 1 hexágono = 5 pies)
//   correr  true si eligió Correr: duplica el movimiento de este turno, una sola vez
//   accionUsada  true si ya gastó la acción del turno. Por ahora solo la gasta correr
import { PIES_POR_HEX } from './movimiento.js';

const TURNO_NUEVO = { usado: 0, correr: false, accionUsada: false };

const puntosNormales = ficha => Math.floor(ficha.velocidad / PIES_POR_HEX);
export const puntosDelTurno = (combate, ficha) => puntosNormales(ficha) * (combate.correr ? 2 : 1);
export const puntosQueQuedan = (combate, ficha) => Math.max(0, puntosDelTurno(combate, ficha) - combate.usado);

// Elegir Correr no gasta la acción: la gasta moverse más que la velocidad normal.
export function gastarMovimiento(combate, ficha, costo) {
    const usado = combate.usado + costo;
    return { ...combate, usado, accionUsada: combate.accionUsada || usado > puntosNormales(ficha) };
}

// Mientras la acción no se gastó, Correr se puede prender y apagar.
export const alternarCorrer = combate => combate.accionUsada ? combate : { ...combate, correr: !combate.correr };

export function siguienteTurno(combate) {
    const i = combate.orden.findIndex(p => p.id === combate.turno) + 1;
    const vuelta = i >= combate.orden.length;
    return { ...combate, ...TURNO_NUEVO, turno: combate.orden[vuelta ? 0 : i].id, ronda: combate.ronda + (vuelta ? 1 : 0) };
}

// Saca una ficha. Si era su turno, pasa al siguiente. Devuelve null si no queda nadie.
export function sacarDelCombate(combate, id) {
    if (!combate.orden.some(p => p.id === id)) return combate;
    if (combate.orden.length === 1) return null;
    const sigue = combate.turno === id ? siguienteTurno(combate) : combate;
    return { ...sigue, orden: combate.orden.filter(p => p.id !== id) };
}

// Empieza el combate (combate = null) o cambia quiénes están y sus iniciativas.
// Va de mayor a menor. Los empates quedan en el orden en que vienen.
export function definirOrden(combate, participantes) {
    for (const { id } of combate?.orden ?? []) {
        if (combate && !participantes.some(p => p.id === id)) combate = sacarDelCombate(combate, id);
    }
    const orden = [...participantes].sort((a, b) => b.iniciativa - a.iniciativa);
    return combate ? { ...combate, orden } : { ronda: 1, turno: orden[0].id, ...TURNO_NUEVO, orden };
}
