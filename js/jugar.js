// Pantalla "Jugar": muestra un mapa, sin editarlo, y las fichas que se mueven encima.
import { listarMapas, cargarMapa, cargarPartida, guardarPartida, guardarImagen, borrarImagen } from './almacenamiento.js';
import { nuevoId, MAX_NOMBRE } from './modelo-mapa.js';
import { COLORES, achicarImagen, dibujarDisco, dibujarEnCanvas, imagenDe, iniciales, prepararImagen } from './fichas.js';
import { cargarImagenes } from './sprites.js';
import { Tablero } from './tablero.js';
import { clave, dentroDelMapa, distancia, qDeColumna } from './hex.js';
import { dibujarVistaPrevia } from './vista-previa.js';
import { abrirModal, avisar } from './modal.js';

const $ = id => document.getElementById(id);
// Con importNode los canvas pueden usar la tipografía de la página; con cloneNode, no.
const clonar = plantilla => document.importNode($(plantilla).content, true).firstElementChild;

const id = new URLSearchParams(location.search).get('id');
const mapa = id ? await cargarMapa(id) : null;
if (mapa) await iniciar();
else await elegirMapa();

addEventListener('pageshow', evento => { if (evento.persisted) location.reload(); });

// ===== Elegir mapa =====
async function elegirMapa() {
    const mapas = await listarMapas();
    $('mensaje').hidden = !id && mapas.length > 0;
    $('mensaje').textContent = !mapas.length
        ? 'Todavía no hay mapas. Creá el primero en Mis mapas.'
        : 'Ese mapa no existe. Puede que lo hayas borrado. Elegí otro.';
    $('ir-a-mapas').hidden = mapas.length > 0;
    $('lista-mapas').replaceChildren(...mapas.map(m => {
        const tarjeta = clonar('plantilla-mapa');
        tarjeta.href = `?id=${encodeURIComponent(m.id)}`;
        tarjeta.querySelector('.mapa-nombre').textContent = m.nombre;
        tarjeta.querySelector('.mapa-tamano').textContent = `${m.columnas} × ${m.filas} hexágonos`;
        return tarjeta;
    }));
    const dibujar = () => $('lista-mapas').querySelectorAll('canvas').forEach((c, i) => dibujarVistaPrevia(c, mapas[i]));
    dibujar();
    addEventListener('resize', dibujar);
    new MutationObserver(dibujar).observe(document.documentElement, { attributeFilter: ['data-theme'] });
}

// ===== Partida =====
async function iniciar() {
    const partida = await cargarPartida(mapa.id);
    await Promise.all([document.fonts.load("800 20px 'Alegreya Sans'"), ...partida.fichas.map(f => prepararImagen(f.imagen))]);

    $('elegir').hidden = true;
    $('partida').hidden = false;
    $('herramientas-mapa').hidden = false;
    document.title = `${mapa.nombre} - Jugar`;
    $('nombre').textContent = mapa.nombre;
    $('tamano').textContent = `${mapa.columnas} × ${mapa.filas}`;
    $('volver').href = 'jugar.html';
    $('volver').title = 'Volver a elegir mapa';
    $('btn-editar').href = `editor.html?id=${encodeURIComponent(mapa.id)}`;

    const tablero = new Tablero($('tablero'), mapa);
    let elegida = null;     // id de la ficha elegida
    let arrastre = null;    // { ficha, hex, punto, dx, dy }

    const fichaEn = ({ q, r }) => partida.fichas.find(f => f.hex === clave(q, r));
    const hexDe = ficha => { const [q, r] = ficha.hex.split(',').map(Number); return { q, r }; };
    const dentro = ({ q, r }) => dentroDelMapa(q, r, mapa.columnas, mapa.filas);

    // Primero guarda y después cambia la pantalla: si el guardado falla, todo queda como estaba.
    async function cambiarFichas(fichas) {
        await guardarPartida({ ...partida, fichas });
        partida.fichas = fichas;
        mostrarLista();
        tablero.dibujar();
    }

    // ----- Mover -----
    // Solo a un hexágono del mapa que no tenga otra ficha.
    const puedeIr = (ficha, hex) => dentro(hex) && [undefined, ficha].includes(fichaEn(hex));

    tablero.resaltarSobre = false;
    tablero.cursor = 'grab';
    tablero.alPasar = hex => { tablero.cursor = hex && fichaEn(hex) ? 'pointer' : 'grab'; };
    tablero.alPresionar = (hex, punto) => {
        const ficha = fichaEn(hex);
        elegir(ficha?.id ?? null);
        if (!ficha) return false;       // sin ficha, arrastrar desplaza el mapa
        const { x, y } = tablero.centroDe(hex.q, hex.r);
        arrastre = { ficha, hex, punto, dx: x - punto.x, dy: y - punto.y };
        return true;
    };
    tablero.alArrastrar = (hex, punto) => {
        Object.assign(arrastre, { hex, punto });
        tablero.dibujar();
    };
    tablero.alSoltar = async () => {
        const { ficha, hex } = arrastre;
        const destino = clave(hex.q, hex.r);
        arrastre = null;
        tablero.dibujar();
        if (destino === ficha.hex || !puedeIr(ficha, hex)) return;
        try {
            await cambiarFichas(partida.fichas.map(f => f.id === ficha.id ? { ...f, hex: destino } : f));
        } catch (e) { avisar('La ficha no se movió', e.message); }
    };
    tablero.alCancelar = () => { arrastre = null; tablero.dibujar(); };

    // ----- Dibujo -----
    tablero.alDibujar = ctx => {
        const { T } = tablero;
        for (const ficha of partida.fichas) {
            const { q, r } = hexDe(ficha);
            const { x, y } = tablero.centroDe(q, r);
            ctx.globalAlpha = arrastre?.ficha.id === ficha.id ? 0.35 : 1;
            dibujarFicha(ctx, ficha, x, y);
            ctx.globalAlpha = 1;
        }
        if (!arrastre) return;
        const { ficha, hex, punto, dx, dy } = arrastre;
        if (dentro(hex)) tablero.marcarHex(hex, puedeIr(ficha, hex) ? tablero.colores.resalte : '#d23b2c');
        ctx.save();
        ctx.shadowColor = 'rgba(0, 15, 20, 0.5)';
        ctx.shadowBlur = T * 0.4 * tablero.escala;
        ctx.shadowOffsetY = T * 0.2 * tablero.escala;
        ctx.beginPath();
        ctx.arc(punto.x + dx, punto.y + dy, T * 0.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        dibujarFicha(ctx, ficha, punto.x + dx, punto.y + dy);
    };

    function dibujarFicha(ctx, ficha, x, y) {
        const { T } = tablero;
        const R = T * 0.74;
        if (ficha.id === elegida) {
            ctx.beginPath();
            ctx.arc(x, y, R + Math.max(2.5, T * 0.09), 0, Math.PI * 2);
            ctx.fillStyle = tablero.colores.resalte;
            ctx.fill();
        }
        dibujarDisco(ctx, x, y, R, ficha, imagenDe(ficha.imagen));
        if (T < 16) return;     // de muy lejos, el nombre no se lee
        const letra = Math.min(17, Math.max(12, T * 0.4));
        ctx.font = `700 ${letra}px 'Alegreya Sans', sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        const texto = ficha.nombre.length > 18 ? ficha.nombre.slice(0, 17) + '…' : ficha.nombre;
        const ancho = ctx.measureText(texto).width + letra * 0.8;
        const arriba = y + R - letra * 0.35;
        ctx.beginPath();
        ctx.roundRect(x - ancho / 2, arriba, ancho, letra * 1.3, 4);
        ctx.fillStyle = '#132a33';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(texto, x, arriba + letra * 0.96);
    }

    // ----- Lista -----
    function elegir(idFicha) {
        if (idFicha === elegida) return;
        elegida = idFicha;
        mostrarLista();
        tablero.dibujar();
    }

    function mostrarLista() {
        $('sin-fichas').hidden = partida.fichas.length > 0;
        $('fichas').replaceChildren(...partida.fichas.map(ficha => {
            const fila = clonar('plantilla-ficha');
            fila.classList.toggle('ficha-elegida', ficha.id === elegida);
            fila.querySelector('.ficha-nombre').textContent = ficha.nombre;
            dibujarEnCanvas(fila.querySelector('canvas'), 36, ficha, imagenDe(ficha.imagen));
            const botonElegir = fila.querySelector('.ficha-elegir');
            botonElegir.title = 'Buscar en el mapa';
            botonElegir.addEventListener('click', () => {
                elegir(ficha.id);
                const { q, r } = hexDe(ficha);
                const { x, y } = tablero.centroDe(q, r);
                tablero.mover(tablero.ancho / 2 - x, tablero.alto / 2 - y);
            });
            for (const [clase, verbo, accion] of [['editar', 'Editar', editar], ['quitar', 'Quitar', quitar]]) {
                const boton = fila.querySelector('.' + clase);
                boton.title = `${verbo} a ${ficha.nombre}`;
                boton.setAttribute('aria-label', boton.title);
                boton.addEventListener('click', () => accion(ficha));
            }
            return fila;
        }));
    }

    // ----- Agregar, editar y quitar -----
    // Muestra el formulario y, al aceptar, llama a alGuardar({ nombre, color, letras, imagen }).
    function formulario(titulo, aceptar, ficha, alGuardar) {
        const contenido = clonar('plantilla-aspecto');
        const vista = contenido.querySelector('canvas');
        const archivo = contenido.querySelector('input[type=file]');
        const subir = contenido.querySelector('.subir');
        const sacar = contenido.querySelector('.sacar');
        const campoLetras = contenido.querySelector('.campo-letras');
        const letras = campoLetras.querySelector('input');
        letras.value = ficha.letras ?? '';
        let color = ficha.color;
        let mapaDeBits = imagenDe(ficha.imagen);
        let blobNuevo = null;       // imagen elegida ahora, sin guardar todavía

        const actualizar = () => {
            const nombre = document.getElementById('campo-nombre')?.value.trim() || ficha.nombre;
            dibujarEnCanvas(vista, 64, { nombre, color, letras: letras.value.trim() }, mapaDeBits);
            letras.placeholder = iniciales(nombre);     // lo que se usa si queda vacío
            campoLetras.hidden = Boolean(mapaDeBits);
            subir.textContent = mapaDeBits ? 'Cambiar imagen' : 'Elegir imagen';
            sacar.hidden = !mapaDeBits;
        };
        letras.addEventListener('input', evento => {
            // Hasta 2. No se usa maxlength porque cuenta los emojis como 2 caracteres o más.
            if (!evento.isComposing) {
                const partes = [...new Intl.Segmenter('es').segment(letras.value)];
                if (partes.length > 2) letras.value = partes.slice(0, 2).map(p => p.segment).join('');
            }
            actualizar();
        });
        for (const [nombre, valor] of COLORES) {
            const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'color', checked: valor === color, title: nombre });
            radio.setAttribute('aria-label', nombre);
            radio.style.setProperty('--color-ficha', valor);
            radio.addEventListener('change', () => { color = valor; actualizar(); });
            contenido.querySelector('.colores').append(radio);
        }
        subir.addEventListener('click', () => archivo.click());
        sacar.addEventListener('click', () => { mapaDeBits = undefined; blobNuevo = null; actualizar(); });
        archivo.addEventListener('change', async () => {
            const elegido = archivo.files[0];
            archivo.value = '';
            if (!elegido) return;
            try {
                blobNuevo = await achicarImagen(elegido);
                mapaDeBits = await createImageBitmap(blobNuevo);
                actualizar();
            } catch (e) { avisar('No se pudo usar la imagen', e.message); }
        });

        abrirModal({
            titulo,
            aceptar,
            contenido,
            campos: [{ id: 'nombre', etiqueta: 'Nombre', type: 'text', maxLength: MAX_NOMBRE, autocomplete: 'off', value: ficha.nombre, oninput: actualizar }],
            alAceptar: async ({ nombre }) => {
                if (!nombre) throw new Error('Ponele un nombre a la ficha.');
                let imagen = mapaDeBits ? ficha.imagen : null;
                if (blobNuevo) {
                    imagen = nuevoId('img');
                    await guardarImagen(imagen, blobNuevo);
                    await prepararImagen(imagen);
                }
                try {
                    await alGuardar({ nombre, color, letras: letras.value.trim(), imagen });
                } catch (e) {
                    if (blobNuevo) await borrarImagen(imagen);
                    throw e;
                }
                if (ficha.imagen && ficha.imagen !== imagen) await borrarImagen(ficha.imagen);
            },
        });
        actualizar();
    }

    // Hexágono libre más cercano al centro de lo que se ve.
    function lugarLibre() {
        const medio = tablero.hexEn(tablero.ancho / 2, tablero.alto / 2);
        let mejor = null;
        for (let r = 0; r < mapa.filas; r++) {
            for (let c = 0; c < mapa.columnas; c++) {
                const hex = { q: qDeColumna(c, r), r };
                const lejos = distancia(hex, medio);
                if ((!mejor || lejos < mejor.lejos) && !fichaEn(hex)) mejor = { hex, lejos };
            }
        }
        return mejor?.hex;
    }

    function agregar() {
        const usados = partida.fichas.map(f => f.color);
        const [, color] = COLORES.find(([, valor]) => !usados.includes(valor)) ?? COLORES[0];
        formulario('Agregar ficha', 'Agregar', { nombre: '', color, imagen: null }, async datos => {
            const lugar = lugarLibre();
            if (!lugar) throw new Error('No queda ningún hexágono libre en el mapa.');
            const nueva = { id: nuevoId('f'), ...datos, hex: clave(lugar.q, lugar.r) };
            await cambiarFichas([...partida.fichas, nueva]);
            elegir(nueva.id);
        });
    }

    function editar(ficha) {
        formulario('Editar ficha', 'Guardar', ficha, datos =>
            cambiarFichas(partida.fichas.map(f => f.id === ficha.id ? { ...f, ...datos } : f)));
    }

    function quitar(ficha) {
        abrirModal({
            titulo: 'Quitar ficha',
            texto: `Se va a quitar a "${ficha.nombre}" de este mapa.`,
            aceptar: 'Quitar',
            peligro: true,
            alAceptar: async () => {
                await cambiarFichas(partida.fichas.filter(f => f.id !== ficha.id));
                if (ficha.imagen) await borrarImagen(ficha.imagen);
            },
        });
    }

    $('btn-agregar').addEventListener('click', agregar);
    $('btn-acercar').addEventListener('click', () => tablero.zoom(1.3));
    $('btn-alejar').addEventListener('click', () => tablero.zoom(1 / 1.3));
    $('btn-encuadrar').addEventListener('click', () => tablero.encuadrar());
    tablero.alCambiarZoom = zoom => { $('zoom').textContent = `${Math.round(zoom * 100)} %`; };

    mostrarLista();
    tablero.encuadrar();
    cargarImagenes().then(() => tablero.dibujar());
}
