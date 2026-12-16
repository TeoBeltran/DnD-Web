// Pantalla "Jugar": muestra un mapa, sin editarlo, las fichas que se mueven encima y los turnos.
import { listarMapas, cargarMapa, cargarPartida, guardarPartida, guardarImagen, borrarImagen } from './almacenamiento.js';
import { nuevoId, MAX_NOMBRE } from './modelo-mapa.js';
import { COLORES, achicarImagen, dibujarDisco, dibujarEnCanvas, imagenDe, iniciales, prepararImagen } from './fichas.js';
import { cargarImagenes } from './sprites.js';
import { costoDeEntrar, objetoEn } from './objetos.js';
import { Tablero } from './tablero.js';
import { clave, deClave, dentroDelMapa, distancia, qDeColumna, trazarContorno, trazarHex } from './hex.js';
import { PIES_POR_HEX, alcanceDeFicha } from './movimiento.js';
import { alternarCorrer, definirOrden, gastarMovimiento, puntosDelTurno, puntosQueQuedan, sacarDelCombate, siguienteTurno } from './combate.js';
import { dibujarVistaPrevia } from './vista-previa.js';
import { abrirModal, avisar } from './modal.js';
import { iniciarDados } from './panel-dados.js';
import { NIEBLA, VISIBLE, calcularVistas, indiceDe, loQueMuestra, recordar } from './vision.js';

const $ = id => document.getElementById(id);
// Con importNode los canvas pueden usar la tipografía de la página; con cloneNode, no.
const clonar = plantilla => document.importNode($(plantilla).content, true).firstElementChild;

const ESTADOS = ['ciego', 'mudo', 'sordo'];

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

    let vistas = null;      // qué ve cada jugador ahora

    const fichaEn = ({ q, r }) => partida.fichas.find(f => f.hex === clave(q, r));
    const hexDe = ficha => deClave(ficha.hex);
    const dentro = ({ q, r }) => dentroDelMapa(q, r, mapa.columnas, mapa.filas);
    const enTurno = () => partida.combate && partida.fichas.find(f => f.id === partida.combate.turno);
    const enPies = puntos => puntos * PIES_POR_HEX;

    // Lo que se ve según "Ver como". El DM ve todo; el grupo y los jugadores, sus propias fichas y
    // las que estén en un hexágono del todo visible.
    const esDM = () => partida.verComo === 'dm';
    const estadoDe = ({ q, r }) => esDM() ? VISIBLE : tablero.vision.estado[indiceDe(mapa, q, r)];
    const seVe = ficha => esDM() || (partida.verComo === 'grupo' && ficha.bando === 'jugador')
        || ficha.id === partida.verComo || estadoDe(hexDe(ficha)) === VISIBLE;

    let zona = null;        // alcance de la ficha en turno: { costos, destinos }
    let deshacibles = [];   // movimientos, corridas, turnos y puertas. Se pierde al salir

    // Único lugar que cambia la partida. Primero guarda y después cambia la pantalla: si el
    // guardado falla, todo queda como estaba.
    async function cambiar(cambios, { sePuedeDeshacer = false, sigueHistorial = false } = {}) {
        const { fichas, combate, puertas, explorado } = partida;
        const nueva = { ...partida, ...cambios };
        const suyo = nueva.fichas.find(f => f.id === nueva.verComo);
        if (!['dm', 'grupo'].includes(nueva.verComo) && suyo?.bando !== 'jugador') nueva.verComo = 'grupo';
        const vistasNuevas = calcularVistas(mapa, nueva);
        nueva.explorado = recordar(nueva.explorado, vistasNuevas);
        await guardarPartida(nueva);
        Object.assign(partida, nueva);
        vistas = vistasNuevas;
        // Agregar, editar o quitar fichas corta el historial: no se puede volver a antes de eso.
        if (sePuedeDeshacer) deshacibles = [...deshacibles.slice(-99), { fichas, combate, puertas, explorado }];
        else if (!sigueHistorial) deshacibles = [];
        actualizar();
    }

    async function deshacer() {
        if (!deshacibles.length || arrastre) return;
        const antes = deshacibles.at(-1);
        await guardarPartida({ ...partida, ...antes });
        Object.assign(partida, antes);
        vistas = calcularVistas(mapa, partida);
        deshacibles.pop();
        if (partida.combate) elegida = partida.combate.turno;
        actualizar();
    }

    function actualizar() {
        const { verComo, combate, puertas, luz } = partida;
        tablero.puertas = puertas;
        tablero.vision = esDM() ? null
            : loQueMuestra(vistas, partida.explorado, verComo, partida.fichas.find(f => f.id === verComo)?.sordo);
        if (elegida && !partida.fichas.some(f => f.id === elegida && seVe(f))) elegida = null;

        // A un jugador se le marca el alcance con lo que se ve en pantalla: ni la niebla ni un enemigo
        // oculto se notan. El de un enemigo solo lo ve el DM, aunque siempre se respeta al moverlo.
        const ficha = enTurno();
        const conLoQueSeVe = !esDM() && ficha?.bando === 'jugador';
        zona = ficha ? alcanceDeFicha(
            mapa, conLoQueSeVe ? partida.fichas.filter(seVe) : partida.fichas, ficha, puntosQueQuedan(combate, ficha), puertas,
            conLoQueSeVe ? (q, r) => estadoDe({ q, r }) !== NIEBLA : undefined,
        ) : null;
        document.querySelector(`[name=luz][value=${luz}]`).checked = true;
        mostrarVerComo();
        mostrarTurno();
        mostrarLista();
        $('btn-deshacer').disabled = !deshacibles.length;
        tablero.dibujar();
    }

    function mostrarVerComo() {
        const opcion = (valor, texto) => new Option(texto, valor, false, valor === partida.verComo);
        $('ver-como').replaceChildren(
            opcion('dm', 'DM (todo)'), opcion('grupo', 'El grupo'),
            ...partida.fichas.filter(f => f.bando === 'jugador').map(f => opcion(f.id, f.nombre)),
        );
    }

    // Corre una acción de un botón y, si falla el guardado, avisa.
    const alTocar = (idBoton, accion) => $(idBoton).addEventListener('click', async () => {
        try { await accion(); } catch (e) { avisar('No se pudo completar', e.message); }
    });

    let esperaNota = 0;
    function mostrarNota(texto) {
        $('nota').textContent = texto;
        clearTimeout(esperaNota);
        esperaNota = setTimeout(() => { $('nota').textContent = ''; }, 5000);
    }

    // ----- Mover -----
    // Por qué una ficha no puede ir a un hexágono, o null si puede. Con combate, sin la tilde
    // "Mover sin límite", solo se mueve la ficha en turno y hasta donde le alcance.
    function impedimento(ficha, hex) {
        if (!dentro(hex)) return 'Eso queda fuera del mapa.';
        if (![undefined, ficha].includes(fichaEn(hex))) return 'Ese hexágono está ocupado.';
        if (!partida.combate || $('sin-limite').checked) return null;
        if (ficha.id !== partida.combate.turno) return `No es el turno de ${ficha.nombre}. Para mover igual, activá "Mover sin límite".`;
        if (!zona.destinos.has(clave(hex.q, hex.r))) return `${ficha.nombre} no llega hasta ahí.`;
        return null;
    }

    tablero.resaltarSobre = false;
    tablero.cursor = 'grab';
    const esPuerta = hex => mapa.objetos[clave(hex.q, hex.r)]?.tipo === 'puerta' && estadoDe(hex) === VISIBLE;
    const fichaVisibleEn = hex => [fichaEn(hex)].find(f => f && seVe(f));
    tablero.alPasar = hex => { tablero.cursor = hex && (fichaVisibleEn(hex) || esPuerta(hex)) ? 'pointer' : 'grab'; };
    tablero.alTocar = async hex => {
        if (!esPuerta(hex)) return;
        const k = clave(hex.q, hex.r);
        try {
            await cambiar({ puertas: { ...partida.puertas, [k]: !objetoEn(mapa, k, partida.puertas).abierta } }, { sePuedeDeshacer: true });
        } catch (e) { avisar('La puerta no cambió', e.message); }
    };
    tablero.alPresionar = (hex, punto) => {
        const ficha = fichaVisibleEn(hex);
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
        if (destino === ficha.hex) return;
        const motivo = impedimento(ficha, hex);
        if (motivo) return mostrarNota(motivo);
        const { combate } = partida;
        const gasta = combate && ficha.id === combate.turno && !$('sin-limite').checked;
        try {
            await cambiar({
                fichas: partida.fichas.map(f => f.id === ficha.id ? { ...f, hex: destino } : f),
                combate: gasta ? gastarMovimiento(combate, ficha, zona.costos.get(destino)) : combate,
            }, { sePuedeDeshacer: true });
            mostrarNota('');
        } catch (e) { avisar('La ficha no se movió', e.message); }
    };
    tablero.alCancelar = () => { arrastre = null; tablero.dibujar(); };

    // ----- Dibujo -----
    tablero.alDibujar = ctx => {
        const { T } = tablero;
        if (zona && (esDM() || enTurno().bando === 'jugador')) dibujarZona(ctx);
        for (const ficha of partida.fichas.filter(seVe)) {
            const { q, r } = hexDe(ficha);
            const { x, y } = tablero.centroDe(q, r);
            ctx.globalAlpha = arrastre?.ficha.id === ficha.id ? 0.35 : 1;
            dibujarFicha(ctx, ficha, x, y);
            ctx.globalAlpha = 1;
        }
        if (!arrastre) return;
        const { ficha, hex, punto, dx, dy } = arrastre;
        if (dentro(hex)) tablero.marcarHex(hex, impedimento(ficha, hex) ? '#d23b2c' : '#ffffff');
        ctx.save();
        ctx.shadowColor = 'rgba(0, 15, 20, 0.5)';
        ctx.shadowBlur = T * 0.4 * tablero.escala;
        ctx.shadowOffsetY = T * 0.2 * tablero.escala;
        ctx.beginPath();
        ctx.arc(punto.x + dx, punto.y + dy, T * 0.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        dibujarFicha(ctx, ficha, punto.x + dx, punto.y + dy);
        const costo = zona?.costos.get(clave(hex.q, hex.r));
        if (costo && ficha.id === partida.combate.turno && !$('sin-limite').checked && !impedimento(ficha, hex)) {
            etiqueta(ctx, `${enPies(costo)} pies`, punto.x + dx, punto.y + dy - Math.max(T, 22) - 18, 17);
        }
    };

    function dibujarZona(ctx) {
        const { T } = tablero;
        const centroDe = (q, r) => tablero.centroDe(q, r);
        ctx.beginPath();
        for (const k of zona.destinos) {
            const { q, r } = deClave(k);
            const { x, y } = centroDe(q, r);
            trazarHex(ctx, x, y, T);
        }
        ctx.fillStyle = 'rgba(255, 205, 80, 0.38)';
        ctx.fill();
        ctx.beginPath();
        trazarContorno(ctx, new Set(zona.costos.keys()), centroDe, T);
        ctx.strokeStyle = tablero.colores.resalte;
        ctx.lineWidth = Math.max(2.5, T * 0.11);
        ctx.lineCap = 'round';
        ctx.stroke();
    }

    function etiqueta(ctx, texto, x, arriba, letra) {
        ctx.font = `700 ${letra}px 'Alegreya Sans', sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        const ancho = ctx.measureText(texto).width + letra * 0.8;
        ctx.beginPath();
        ctx.roundRect(x - ancho / 2, arriba, ancho, letra * 1.3, 4);
        ctx.fillStyle = '#132a33';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(texto, x, arriba + letra * 0.96);
    }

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
        const texto = ficha.nombre.length > 18 ? ficha.nombre.slice(0, 17) + '…' : ficha.nombre;
        etiqueta(ctx, texto, x, y + R - letra * 0.35, letra);
    }

    // ----- Turnos -----
    function mostrarTurno() {
        const { combate } = partida;
        const ficha = enTurno();
        $('turno').hidden = !combate;
        $('btn-terminar-combate').hidden = !combate;
        $('btn-combate').textContent = combate ? 'Iniciativas' : 'Iniciar combate';
        $('btn-combate').disabled = !partida.fichas.length;
        $('btn-agregar').classList.toggle('btn-principal', !partida.fichas.length);
        if (!combate) { $('sin-limite').checked = false; return; }
        const total = puntosDelTurno(combate, ficha), quedan = puntosQueQuedan(combate, ficha);
        $('ronda').textContent = `Ronda ${combate.ronda}`;
        // De un enemigo que no se ve, no se muestra ni quién es ni cuánto se mueve.
        const oculto = !seVe(ficha);
        $('turno-nombre').textContent = oculto ? 'Turno de alguien oculto' : `Turno de ${ficha.nombre}`;
        $('turno-movimiento').textContent = oculto ? 'Para moverlo, elegí ver como DM' : `Le quedan ${enPies(quedan)} de ${enPies(total)} pies`;
        $('turno').classList.toggle('turno-oculto', oculto);
        $('barra').style.width = `${total ? quedan / total * 100 : 0}%`;
        $('turno-accion').textContent = combate.accionUsada ? 'Acción gastada: corrió' : 'Acción disponible';
        $('btn-correr').textContent = `Correr (+${enPies(puntosDelTurno({ correr: false }, ficha))} pies)`;
        $('btn-correr').setAttribute('aria-pressed', String(Boolean(combate.correr)));
        $('btn-correr').disabled = Boolean(combate.accionUsada);
        $('btn-correr').title = combate.correr
            ? 'La acción se gasta recién al pasarse de la velocidad normal. Tocá de nuevo para no correr.'
            : 'Duplica el movimiento de este turno';
    }

    function verEnTurno() {
        const ficha = enTurno();
        if (!seVe(ficha)) return;
        elegir(ficha.id);
        const { q, r } = hexDe(ficha);
        const { x, y } = tablero.centroDe(q, r);
        const borde = 60;
        if (x < borde || y < borde || x > tablero.ancho - borde || y > tablero.alto - borde) centrar(ficha);
    }

    // Pide la iniciativa de cada ficha. La que queda vacía no participa.
    function pedirIniciativas() {
        const { combate } = partida;
        const contenido = document.createElement('div');
        contenido.className = 'iniciativas';
        const inputs = partida.fichas.map(ficha => {
            const fila = document.createElement('label');
            const disco = document.createElement('canvas');
            dibujarEnCanvas(disco, 32, ficha, imagenDe(ficha.imagen));
            const nombre = document.createElement('span');
            nombre.textContent = ficha.nombre;
            const input = Object.assign(document.createElement('input'), {
                type: 'text', inputMode: 'numeric', autocomplete: 'off',
                value: combate?.orden.find(p => p.id === ficha.id)?.iniciativa ?? '',
            });
            fila.append(disco, nombre, input);
            contenido.append(fila);
            return input;
        });
        abrirModal({
            titulo: combate ? 'Iniciativas' : 'Iniciar combate',
            texto: 'Cargá la iniciativa total de cada ficha: lo que sacó el dado más su modificador. Las que dejes vacías no participan.',
            aceptar: combate ? 'Guardar' : 'Empezar',
            contenido,
            alAceptar: async () => {
                const participantes = [];
                inputs.forEach((input, i) => {
                    const texto = input.value.trim();
                    if (!texto) return;
                    if (!/^[+-]?\d{1,3}$/.test(texto)) {
                        input.focus();
                        throw new Error(`La iniciativa de ${partida.fichas[i].nombre} tiene que ser un número entero.`);
                    }
                    participantes.push({ id: partida.fichas[i].id, iniciativa: Number(texto) });
                });
                if (!participantes.length) throw new Error('Cargá al menos una iniciativa.');
                await cambiar({ combate: definirOrden(combate, participantes) });
                verEnTurno();
            },
        });
        inputs[0].focus();
    }

    async function terminarTurno() {
        await cambiar({ combate: siguienteTurno(partida.combate) }, { sePuedeDeshacer: true });
        mostrarNota('');
        verEnTurno();
    }

    function terminarCombate() {
        abrirModal({
            titulo: 'Terminar combate',
            texto: 'Se borran los turnos y las iniciativas. Las fichas quedan donde están.',
            aceptar: 'Terminar combate',
            peligro: true,
            alAceptar: () => cambiar({ combate: null }),
        });
    }

    // ----- Lista -----
    function elegir(idFicha) {
        if (idFicha === elegida) return;
        elegida = idFicha;
        mostrarLista();
        tablero.dibujar();
    }

    function centrar(ficha) {
        const { q, r } = hexDe(ficha);
        const { x, y } = tablero.centroDe(q, r);
        tablero.mover(tablero.ancho / 2 - x, tablero.alto / 2 - y);
    }

    // Con combate: primero los que participan, por iniciativa, y después el resto. Los que no se ven
    // según "Ver como" no figuran.
    function mostrarLista() {
        const visibles = partida.fichas.filter(seVe);
        const orden = (partida.combate?.orden ?? []).filter(p => visibles.some(f => f.id === p.id));
        const enCombate = orden.map(p => visibles.find(f => f.id === p.id));
        const resto = visibles.filter(f => !enCombate.includes(f));
        const filas = enCombate.map((ficha, i) => crearFila(ficha, orden[i].iniciativa));
        if (enCombate.length && resto.length) {
            const separador = document.createElement('li');
            separador.className = 'fichas-separador';
            separador.textContent = 'Fuera del combate';
            filas.push(separador);
        }
        $('sin-fichas').hidden = partida.fichas.length > 0;
        $('fichas').replaceChildren(...filas, ...resto.map(ficha => crearFila(ficha, '')));
    }

    function crearFila(ficha, iniciativa) {
        const fila = clonar('plantilla-ficha');
        fila.classList.toggle('ficha-elegida', ficha.id === elegida);
        fila.classList.toggle('ficha-en-turno', ficha.id === partida.combate?.turno);
        fila.querySelector('.ficha-nombre').textContent = ficha.nombre;
        fila.querySelector('.ficha-detalle').textContent = [
            ficha.bando === 'enemigo' ? 'Enemigo' : 'Jugador', `${ficha.velocidad} pies`, ...ESTADOS.filter(e => ficha[e]),
        ].join(', ');
        fila.querySelector('.ficha-iniciativa').textContent = iniciativa;
        dibujarEnCanvas(fila.querySelector('canvas'), 36, ficha, imagenDe(ficha.imagen));
        const botonElegir = fila.querySelector('.ficha-elegir');
        botonElegir.title = 'Buscar en el mapa';
        botonElegir.addEventListener('click', () => { elegir(ficha.id); centrar(ficha); });
        for (const [clase, verbo, accion] of [['editar', 'Editar', editar], ['quitar', 'Quitar', quitar]]) {
            const boton = fila.querySelector('.' + clase);
            boton.title = `${verbo} a ${ficha.nombre}`;
            boton.setAttribute('aria-label', boton.title);
            boton.addEventListener('click', () => accion(ficha));
        }
        return fila;
    }

    // ----- Agregar, editar y quitar -----
    // Muestra el formulario y, al aceptar, llama a alGuardar({ nombre, color, letras, imagen } más lo demás
    // que se carga de la ficha.
    function formulario(titulo, aceptar, ficha, alGuardar) {
        const contenido = clonar('plantilla-aspecto');
        const vista = contenido.querySelector('canvas');
        const archivo = contenido.querySelector('input[type=file]');
        const subir = contenido.querySelector('.subir');
        const sacar = contenido.querySelector('.sacar');
        const campoLetras = contenido.querySelector('.campo-letras');
        const letras = campoLetras.querySelector('input');
        const campo = nombre => contenido.querySelector(`[name=${nombre}]`);
        const PIES = { velocidad: 'La velocidad', visionNocturna: 'La visión nocturna', luzPropia: 'La luz que lleva' };
        const TILDES = ['ignoraDificil', ...ESTADOS];
        for (const nombre of Object.keys(PIES)) campo(nombre).value = ficha[nombre];
        for (const nombre of TILDES) campo(nombre).checked = ficha[nombre];
        contenido.querySelector(`[name=bando][value=${ficha.bando}]`).checked = true;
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
                const datos = {};
                for (const [nombre, texto] of Object.entries(PIES)) {
                    datos[nombre] = Number(campo(nombre).value);
                    if (!/^\d{1,3}$/.test(campo(nombre).value.trim()) || datos[nombre] % PIES_POR_HEX) {
                        throw new Error(`${texto} tiene que ser un número de 0 a 995, de 5 en 5.`);
                    }
                }
                for (const nombre of TILDES) datos[nombre] = campo(nombre).checked;
                const bando = contenido.querySelector('[name=bando]:checked').value;
                let imagen = mapaDeBits ? ficha.imagen : null;
                if (blobNuevo) {
                    imagen = nuevoId('img');
                    await guardarImagen(imagen, blobNuevo);
                    await prepararImagen(imagen);
                }
                try {
                    await alGuardar({ ...datos, nombre, bando, color, letras: letras.value.trim(), imagen });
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
        // Con algo que frena el paso, se usa solo si no queda otro lugar.
        const frenado = k => costoDeEntrar(mapa, k, partida.puertas) === Infinity;
        let mejor = null;
        for (let r = 0; r < mapa.filas; r++) {
            for (let c = 0; c < mapa.columnas; c++) {
                const hex = { q: qDeColumna(c, r), r };
                const lejos = distancia(hex, medio) + (frenado(clave(hex.q, hex.r)) ? 1000 : 0);
                if ((!mejor || lejos < mejor.lejos) && !fichaEn(hex)) mejor = { hex, lejos };
            }
        }
        return mejor?.hex;
    }

    function agregar() {
        const usados = partida.fichas.map(f => f.color);
        const [, color] = COLORES.find(([, valor]) => !usados.includes(valor)) ?? COLORES[0];
        formulario('Agregar ficha', 'Agregar', {
            nombre: '', bando: 'jugador', velocidad: 30, visionNocturna: 0, luzPropia: 0, color, imagen: null,
        }, async datos => {
            const lugar = lugarLibre();
            if (!lugar) throw new Error('No queda ningún hexágono libre en el mapa.');
            const nueva = { id: nuevoId('f'), ...datos, hex: clave(lugar.q, lugar.r) };
            await cambiar({ fichas: [...partida.fichas, nueva] });
            if (seVe(nueva)) elegir(nueva.id);
            else mostrarNota(`${nueva.nombre} quedó donde el grupo no ve. Elegí ver como DM para moverlo.`);
        });
    }

    function editar(ficha) {
        formulario('Editar ficha', 'Guardar', ficha, datos =>
            cambiar({ fichas: partida.fichas.map(f => f.id === ficha.id ? { ...f, ...datos } : f) }));
    }

    function quitar(ficha) {
        abrirModal({
            titulo: 'Quitar ficha',
            texto: `Se va a quitar a "${ficha.nombre}" de este mapa.`,
            aceptar: 'Quitar',
            peligro: true,
            alAceptar: async () => {
                await cambiar({
                    fichas: partida.fichas.filter(f => f.id !== ficha.id),
                    combate: partida.combate && sacarDelCombate(partida.combate, ficha.id),
                });
                if (ficha.imagen) await borrarImagen(ficha.imagen);
            },
        });
    }

    $('btn-agregar').addEventListener('click', agregar);
    $('btn-combate').addEventListener('click', pedirIniciativas);
    $('btn-terminar-combate').addEventListener('click', terminarCombate);
    alTocar('btn-siguiente', terminarTurno);
    alTocar('btn-correr', () => cambiar({ combate: alternarCorrer(partida.combate) }, { sePuedeDeshacer: true }));
    alTocar('btn-deshacer', deshacer);
    alTocar('btn-olvidar', () => cambiar({ explorado: {} }, { sePuedeDeshacer: true }));
    // Si el guardado falla, actualizar() vuelve a mostrar la opción que sigue valiendo.
    const alElegir = async cambios => {
        try { await cambiar(cambios, { sigueHistorial: true }); } catch (e) { actualizar(); avisar('No se pudo completar', e.message); }
    };
    $('ver-como').addEventListener('change', () => { $('sin-limite').checked = false; alElegir({ verComo: $('ver-como').value }); });
    for (const radio of document.querySelectorAll('[name=luz]')) {
        radio.addEventListener('change', () => alElegir({ luz: radio.value }));
    }
    addEventListener('keydown', evento => {
        if (!(evento.ctrlKey || evento.metaKey) || evento.shiftKey || evento.key.toLowerCase() !== 'z') return;
        if (document.querySelector('dialog[open]')) return;
        evento.preventDefault();
        $('btn-deshacer').click();
    });
    $('btn-acercar').addEventListener('click', () => tablero.zoom(1.3));
    $('btn-alejar').addEventListener('click', () => tablero.zoom(1 / 1.3));
    $('btn-encuadrar').addEventListener('click', () => tablero.encuadrar());
    tablero.alCambiarZoom = zoom => { $('zoom').textContent = `${Math.round(zoom * 100)} %`; };

    vistas = calcularVistas(mapa, partida);
    partida.explorado = recordar(partida.explorado, vistas);     // el mapa pudo cambiar en el editor
    if (partida.combate) elegida = partida.combate.turno;
    actualizar();
    iniciarDados(mapa.id);
    tablero.encuadrar();
    cargarImagenes().then(() => tablero.dibujar());
}
