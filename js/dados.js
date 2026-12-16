// Tiradas de dados. No toca la pantalla ni el guardado.
export const CARAS = [4, 6, 8, 10, 12, 20, 100];

// Número al azar de 1 a "caras", todos con la misma probabilidad. Se usa crypto y se descartan los
// valores que sobran del último tramo, porque con el resto de la división saldrían más los bajos.
export function tirarDado(caras) {
    const limite = Math.floor(2 ** 32 / caras) * caras;
    const numero = new Uint32Array(1);
    do crypto.getRandomValues(numero); while (numero[0] >= limite);
    return numero[0] % caras + 1;
}

// pedido: { dados: { caras: cantidad }, modificador, modo }
// modo: 'normal', 'ventaja' o 'desventaja'. Solo vale con un único d20: se tiran dos y queda el
// mayor o el menor. El resto de los dados no cambia.
// Devuelve { modo, modificador, grupos: [{ caras, valores, descartado? }], total }
export function tirar({ dados, modificador, modo }, dado = tirarDado) {
    const grupos = CARAS.filter(caras => dados[caras]).map(caras => {
        const valores = Array.from({ length: dados[caras] }, () => dado(caras));
        if (caras !== 20 || valores.length !== 1 || modo === 'normal') return { caras, valores };
        const [menor, mayor] = [valores[0], dado(20)].sort((a, b) => a - b);
        return modo === 'ventaja'
            ? { caras, valores: [mayor], descartado: menor }
            : { caras, valores: [menor], descartado: mayor };
    });
    const suma = grupos.flatMap(g => g.valores).reduce((a, b) => a + b, 0);
    return { modo, modificador, grupos, total: suma + modificador };
}

const conSigno = n => n ? ` ${n > 0 ? '+' : '−'} ${Math.abs(n)}` : '';

// "2d6 + 1d8 + 3"
export function escribirPedido({ dados, modificador }) {
    const partes = CARAS.filter(caras => dados[caras]).map(caras => `${dados[caras]}d${caras}`);
    return partes.length ? partes.join(' + ') + conSigno(modificador) : '';
}

export const pedidoDe = ({ grupos, modificador }) =>
    escribirPedido({ dados: Object.fromEntries(grupos.map(g => [g.caras, g.valores.length])), modificador });

// 20 o 1 natural: lo que salió en el único d20 de la tirada, sin contar el modificador.
export function natural({ grupos }) {
    const d20 = grupos.find(g => g.caras === 20);
    return d20?.valores.length === 1 && [1, 20].includes(d20.valores[0]) ? d20.valores[0] : null;
}
