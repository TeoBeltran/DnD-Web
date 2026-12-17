// Cómo se escribe una tirada en pantalla. Lo usan el panel de dados y la ventana de mesa.
import { natural, pedidoDe } from './dados.js';

const MODOS = { ventaja: 'con ventaja', desventaja: 'con desventaja' };

export const conMenos = numero => String(numero).replace('-', '−');

// "1d20 + 5 con ventaja: ¡20 natural!"
export function tituloDe(tirada) {
    const especial = natural(tirada);
    return pedidoSinNatural(tirada) + (especial ? `: ¡${especial} natural!` : '');
}
export const pedidoSinNatural = tirada => [pedidoDe(tirada), MODOS[tirada.modo]].filter(Boolean).join(' ');

// "d20 (18, 7 tachado) + d4 (3) + 5"
export function detalleDe({ grupos, modificador }) {
    const linea = document.createElement('span');
    grupos.forEach(({ caras, valores, descartado }, i) => {
        linea.append(`${i ? ' + ' : ''}d${caras} (${valores.join(', ')}`);
        if (descartado) {
            const tachado = document.createElement('s');
            tachado.textContent = descartado;
            linea.append(', ', tachado);
        }
        linea.append(')');
    });
    if (modificador) linea.append(` ${modificador > 0 ? '+' : '−'} ${Math.abs(modificador)}`);
    return linea;
}
