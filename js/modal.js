// Modales propios. No se cierran al tocar afuera; sí con sus botones o con Escape (cancela).

function crearElemento(etiqueta, clase, texto) {
    const el = document.createElement(etiqueta);
    if (clase) el.className = clase;
    if (texto) el.textContent = texto;
    return el;
}

// campos:    [{ id, etiqueta, mitad (ocupa media fila), ...propiedades del <input> }]
// contenido: elemento HTML opcional, debajo de los campos
// alAceptar: async (valores) => {}. Si lanza un Error, se muestra y el modal queda abierto.
// Devuelve true si se aceptó y false si se canceló.
export function abrirModal({ titulo, texto, campos = [], contenido, aceptar = 'Aceptar', cancelar = 'Cancelar', peligro = false, alAceptar }) {
    return new Promise(resolver => {
        const dialogo = crearElemento('dialog', 'modal');
        const form = crearElemento('form');
        const h2 = crearElemento('h2', '', titulo);
        h2.id = 'modal-titulo';
        dialogo.setAttribute('aria-labelledby', h2.id);
        form.append(h2);
        if (texto) form.append(crearElemento('p', '', texto));

        const grupo = crearElemento('div', 'campos');
        const inputs = campos.map(({ id, etiqueta, mitad, ...props }) => {
            const label = crearElemento('label', mitad ? 'campo campo-mitad' : 'campo', etiqueta);
            const input = Object.assign(document.createElement('input'), props, { id: 'campo-' + id, name: id });
            label.append(input);
            grupo.append(label);
            return input;
        });
        if (inputs.length) form.append(grupo);
        if (contenido) form.append(contenido);

        const error = crearElemento('p', 'modal-error');
        error.setAttribute('role', 'alert');
        const botones = crearElemento('div', 'modal-botones');
        const btnAceptar = crearElemento('button', peligro ? 'btn btn-peligro' : 'btn btn-principal', aceptar);
        const btnCancelar = cancelar ? crearElemento('button', 'btn', cancelar) : null;
        if (btnCancelar) {
            btnCancelar.type = 'button';
            btnCancelar.addEventListener('click', () => dialogo.close());
            botones.append(btnCancelar);
        }
        botones.append(btnAceptar);
        form.append(error, botones);
        dialogo.append(form);

        let aceptado = false;
        form.addEventListener('submit', async evento => {
            evento.preventDefault();
            error.textContent = '';
            btnAceptar.disabled = true;
            try {
                await alAceptar?.(Object.fromEntries(inputs.map(i => [i.name, i.value.trim()])));
                aceptado = true;
                dialogo.close();
            } catch (e) {
                error.textContent = e.message;
                btnAceptar.disabled = false;
            }
        });
        dialogo.addEventListener('close', () => { dialogo.remove(); resolver(aceptado); });

        document.body.append(dialogo);
        dialogo.showModal();
        if (peligro) btnCancelar?.focus();
        else if (inputs[0]) inputs[0].select();
    });
}

export function avisar(titulo, texto) {
    return abrirModal({ titulo, texto, aceptar: 'Entendido', cancelar: null });
}
