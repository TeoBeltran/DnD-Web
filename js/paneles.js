// Paneles de la derecha en "Jugar": dados, DM y evento. Hay uno abierto por vez.
const paneles = () => [...document.querySelectorAll('.panel-derecho')];

// Abre el panel con ese id y cierra los otros. Con null los cierra todos.
export function mostrarPanel(id) {
    for (const panel of paneles()) panel.hidden = panel.id !== id;
    for (const boton of document.querySelectorAll('[data-panel]')) {
        boton.setAttribute('aria-expanded', String(boton.dataset.panel === id));
    }
}

export const panelAbierto = () => paneles().find(panel => !panel.hidden)?.id ?? null;

for (const boton of document.querySelectorAll('[data-panel]')) {
    boton.addEventListener('click', () => mostrarPanel(panelAbierto() === boton.dataset.panel ? null : boton.dataset.panel));
}
for (const boton of document.querySelectorAll('.cerrar-panel')) {
    boton.addEventListener('click', () => mostrarPanel(null));
}
