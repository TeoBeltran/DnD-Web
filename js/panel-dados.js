// Panel de dados de la pantalla "Jugar".
import { cargarTiradas, guardarTiradas } from './almacenamiento.js';
import { CARAS, escribirPedido, natural, tirar } from './dados.js';
import { conMenos, detalleDe, pedidoSinNatural, tituloDe } from './dados-vista.js';

const $ = id => document.getElementById(id);
const MAX_HISTORIAL = 50;
const MAX_DADOS = 40;
const MAX_MODIFICADOR = 99;

export async function iniciarDados(mapaId) {
    let tiradas = await cargarTiradas(mapaId);      // de la más nueva a la más vieja
    let pedido = nuevoPedido();
    let yaTirado = false;       // después de tirar, tocar un dado empieza otra tirada
    let animacion = 0;

    function nuevoPedido() { return { dados: {}, modificador: 0, modo: 'normal' }; }

    function agregarDado(caras) {
        if (yaTirado) { pedido = nuevoPedido(); yaTirado = false; }
        const cantidad = Object.values(pedido.dados).reduce((a, b) => a + b, 0);
        if (cantidad >= MAX_DADOS) return;
        pedido.dados[caras] = (pedido.dados[caras] ?? 0) + 1;
        if (pedido.dados[20] > 1) pedido.modo = 'normal';   // la ventaja es para un solo d20
        mostrarPedido();
    }

    function elegirModo(modo) {
        pedido.modo = modo;
        if (modo !== 'normal') pedido.dados[20] = 1;
        mostrarPedido();
    }

    function cambiarModificador(n) {
        pedido.modificador = Math.min(MAX_MODIFICADOR, Math.max(-MAX_MODIFICADOR, pedido.modificador + n));
        mostrarPedido();
    }

    function mostrarPedido() {
        const texto = escribirPedido(pedido);
        $('pedido').textContent = texto || 'Tocá los dados que quieras tirar';
        $('modificador').textContent = pedido.modificador > 0 ? `+${pedido.modificador}` : conMenos(pedido.modificador);
        $('btn-tirar').disabled = !texto;
        document.querySelector(`[name=modo][value=${pedido.modo}]`).checked = true;
    }

    const secreta = tirada => tirada.secreta ? ' (secreta)' : '';

    function mostrarResultado(tirada, animar) {
        cancelAnimationFrame(animacion);
        const especial = natural(tirada);
        const terminar = () => {
            $('total').textContent = conMenos(tirada.total);
            $('resultado').dataset.natural = especial ?? '';
            $('resultado-titulo').textContent = tituloDe(tirada) + secreta(tirada);
            $('resultado-detalle').replaceChildren(detalleDe(tirada));
        };
        $('resultado').hidden = false;
        if (!animar || matchMedia('(prefers-reduced-motion: reduce)').matches) return terminar();
        // Números que giran un momento. El resultado ya está decidido y guardado.
        $('resultado').dataset.natural = '';
        $('resultado-titulo').textContent = pedidoSinNatural(tirada) + secreta(tirada);
        $('resultado-detalle').textContent = '…';
        const inicio = performance.now();
        const tope = tirada.grupos.reduce((suma, g) => suma + g.caras * g.valores.length, 0);
        const paso = ahora => {
            if (ahora - inicio > 450) return terminar();
            $('total').textContent = 1 + Math.floor(Math.random() * tope);
            animacion = requestAnimationFrame(paso);
        };
        animacion = requestAnimationFrame(paso);
    }

    function mostrarHistorial() {
        $('historial-titulo').hidden = tiradas.length < 2;
        $('historial').replaceChildren(...tiradas.slice(1).map(tirada => {
            const fila = document.createElement('li');
            const total = document.createElement('strong');
            total.textContent = conMenos(tirada.total);
            const textos = document.createElement('div');
            const nombre = document.createElement('div');
            nombre.textContent = pedidoSinNatural(tirada) + secreta(tirada);
            const abajo = document.createElement('div');
            abajo.className = 'historial-detalle';
            abajo.append(detalleDe(tirada));
            textos.append(nombre, abajo);
            fila.append(total, textos);
            fila.dataset.natural = natural(tirada) ?? '';
            return fila;
        }));
    }

    async function hacerTirada() {
        const tirada = { ...tirar(pedido), secreta: $('secreta').checked };
        tiradas = [tirada, ...tiradas].slice(0, MAX_HISTORIAL);
        yaTirado = true;
        mostrarResultado(tirada, true);
        mostrarHistorial();
        // Si no se puede guardar, la tirada vale igual: solo no queda en el historial al recargar.
        try { await guardarTiradas(mapaId, tiradas); } catch (e) { /* sigue en pantalla */ }
    }

    $('dados-caras').replaceChildren(...CARAS.map(caras => {
        const boton = document.createElement('button');
        boton.type = 'button';
        boton.className = `dado dado-${caras}`;
        boton.title = `Sumar un d${caras}`;
        const texto = document.createElement('span');
        texto.textContent = `d${caras}`;
        boton.append(texto);
        boton.addEventListener('click', () => agregarDado(caras));
        return boton;
    }));
    for (const radio of document.querySelectorAll('[name=modo]')) {
        radio.addEventListener('change', () => elegirModo(radio.value));
    }
    $('btn-menos').addEventListener('click', () => cambiarModificador(-1));
    $('btn-mas').addEventListener('click', () => cambiarModificador(1));
    $('btn-tirar').addEventListener('click', hacerTirada);
    $('btn-limpiar').addEventListener('click', () => { pedido = nuevoPedido(); yaTirado = false; mostrarPedido(); });

    mostrarPedido();
    if (tiradas.length) mostrarResultado(tiradas[0], false);
    mostrarHistorial();
}
