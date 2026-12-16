// Tema claro/oscuro. Script clásico (no módulo): se carga en el <head> para aplicar el tema
// antes de que se pinte la página. Usa la misma clave "tema" que la web de fichas.
(function () {
    const raiz = document.documentElement;
    const esOscuro = () => raiz.getAttribute('data-theme') === 'dark';

    function aplicar(oscuro) {
        if (oscuro) raiz.setAttribute('data-theme', 'dark');
        else raiz.removeAttribute('data-theme');
    }

    try { aplicar(localStorage.getItem('tema') === 'oscuro'); } catch (e) { /* sin acceso: queda claro */ }

    document.addEventListener('DOMContentLoaded', () => {
        const boton = document.getElementById('btn-tema');
        function actualizarBoton() {
            boton.title = esOscuro() ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';
            boton.setAttribute('aria-label', boton.title);
        }
        actualizarBoton();
        boton.addEventListener('click', () => {
            aplicar(!esOscuro());
            try { localStorage.setItem('tema', esOscuro() ? 'oscuro' : 'claro'); } catch (e) { /* no se recuerda */ }
            actualizarBoton();
        });
    });
})();
