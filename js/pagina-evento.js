// Muestra una página de un evento tal como la ven los jugadores. La usan la ventana de mesa, la
// vista previa del DM y "Ver en grande".
import { direccionDe } from './imagenes.js';

// pagina: { titulo, texto, imagen, opciones: [{ texto }] }
// alElegir(i): si está, las opciones son botones. Si no, solo se leen.
export function crearPagina({ titulo, texto, imagen, opciones }, alElegir) {
    const caja = document.createElement('div');
    caja.className = 'pagina-evento';
    if (imagen) {
        const img = document.createElement('img');
        img.alt = '';
        direccionDe(imagen).then(direccion => { if (direccion) img.src = direccion; else img.remove(); });
        caja.append(img);
    }
    if (titulo) {
        const h2 = document.createElement('h2');
        h2.textContent = titulo;
        caja.append(h2);
    }
    if (texto) {
        const p = document.createElement('p');
        p.className = 'pagina-texto';
        p.textContent = texto;
        caja.append(p);
    }
    if (opciones.length) {
        const lista = document.createElement('ul');
        lista.className = 'pagina-opciones';
        opciones.forEach((opcion, i) => {
            const fila = document.createElement('li');
            const el = document.createElement(alElegir ? 'button' : 'span');
            el.textContent = opcion.texto;
            if (alElegir) {
                el.type = 'button';
                el.addEventListener('click', () => alElegir(i));
            }
            fila.append(el);
            lista.append(fila);
        });
        caja.append(lista);
    }
    return caja;
}
