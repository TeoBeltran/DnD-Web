// Muestra un mapa en un <canvas>, con zoom y desplazamiento. No sabe de herramientas ni de guardado:
// avisa qué hexágono se toca a través de las funciones al... que le asigne cada pantalla.
//
// Mouse: la rueda hace zoom; el botón derecho o el del medio desplazan.
// Pantalla táctil: dos dedos hacen zoom y desplazan.
import { RAIZ3, VECINOS, centro, clave, dentroDelMapa, pixelAHex, punta, qDeColumna, trazarHex } from './hex.js';
import { sprite } from './sprites.js';
import { NIEBLA, OSCURO } from './vision.js';
import { ejeDePuerta, objetoEn, spriteObjeto } from './objetos.js';

const T_MAXIMO = 110;
const MARGEN = 28;          // aire alrededor del mapa al encuadrarlo
const QUIETO = 5;           // píxeles: si se mueve menos que esto, es un toque y no un arrastre
const MINIMO_VISIBLE = 90;  // píxeles del mapa que siempre quedan a la vista

export class Tablero {
    // Las funciones reciben { q, r }, aunque esté fuera del mapa,
    // y, después, el punto { x, y } de la pantalla.
    alPresionar = () => false;  // devolver true para quedarse con el arrastre; si no, se desplaza
    alArrastrar = () => {};
    alTocar = () => {};         // clic o toque corto que no usó alPresionar
    alSoltar = () => {};
    alCancelar = () => {};      // el arrastre se cortó o se convirtió en un gesto de dos dedos
    alCambiarZoom = () => {};
    alMover = () => {};         // cambió el zoom o la posición
    alPasar = () => {};         // el mouse entró a otro hexágono. null = fuera del mapa
    alDibujar = () => {};       // para dibujar encima del mapa. Recibe el ctx
    puertas = {};               // puertas abiertas o cerradas jugando: ver objetos.js
    vision = null;              // { estado, detalle } de vision.js. null = se ve todo
    resaltarSobre = true;       // marcar el hexágono que está bajo el mouse

    #modoMover = false;
    #punteros = new Map();
    #cursor = 'crosshair';
    #gesto = null;              // 'herramienta', 'mover', 'dosDedos' o 'espera'
    #sobre = null;
    #toque = null;              // dónde empezó un posible toque
    #pedido = 0;

    constructor(canvas, mapa) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.mapa = mapa;
        this.T = 30;
        this.ox = this.oy = 0;  // dónde cae en pantalla el centro del hexágono 0,0
        this.#leerColores();
        this.#medir();
        this.encuadrar();
        this.#escuchar();
    }

    // Con true, arrastrar con el botón principal o con un dedo desplaza el mapa.
    set modoMover(valor) { this.#modoMover = valor; this.#actualizarCursor(); this.dibujar(); }

    set cursor(valor) { this.#cursor = valor; this.#actualizarCursor(); }

    // ----- Cámara -----
    #medir() {
        const { width, height } = this.canvas.getBoundingClientRect();
        this.escala = window.devicePixelRatio || 1;
        this.ancho = width;
        this.alto = height;
        this.canvas.width = Math.round(width * this.escala);
        this.canvas.height = Math.round(height * this.escala);
    }

    // Tamaño del mapa medido en radios T.
    get #medidas() {
        const { columnas, filas } = this.mapa;
        return { ancho: RAIZ3 * (columnas + (filas > 1 ? 0.5 : 0)), alto: 1.5 * (filas - 1) + 2 };
    }

    get #tEncuadre() {
        const { ancho, alto } = this.#medidas;
        return Math.max(1, Math.min((this.ancho - MARGEN * 2) / ancho, (this.alto - MARGEN * 2) / alto, 60));
    }

    encuadrar() {
        const { ancho, alto } = this.#medidas;
        this.T = this.#tEncuadre;
        this.ox = (this.ancho - ancho * this.T) / 2 + this.T * RAIZ3 / 2;
        this.oy = (this.alto - alto * this.T) / 2 + this.T;
        this.#cambioZoom();
    }

    // Cambia el zoom dejando quieto el punto (x, y) de la pantalla. Sin punto, usa el centro.
    zoom(factor, x = this.ancho / 2, y = this.alto / 2) {
        const nuevo = Math.min(T_MAXIMO, Math.max(Math.min(this.#tEncuadre, 10), this.T * factor));
        this.ox = x - (x - this.ox) * nuevo / this.T;
        this.oy = y - (y - this.oy) * nuevo / this.T;
        this.T = nuevo;
        this.#limitar();
        this.#cambioZoom();
    }

    mover(dx, dy) {
        this.ox += dx;
        this.oy += dy;
        this.#limitar();
        this.dibujar();
        this.alMover();
    }

    #limitar() {
        const { ancho, alto } = this.#medidas;
        const izquierda = this.T * RAIZ3 / 2, arriba = this.T;
        const entre = (v, a, b) => Math.min(b, Math.max(a, v));
        this.ox = entre(this.ox, MINIMO_VISIBLE - ancho * this.T + izquierda, this.ancho - MINIMO_VISIBLE + izquierda);
        this.oy = entre(this.oy, MINIMO_VISIBLE - alto * this.T + arriba, this.alto - MINIMO_VISIBLE + arriba);
    }

    #cambioZoom() {
        this.alCambiarZoom(this.T / 40);    // 100 % equivale a un radio de 40 píxeles
        this.dibujar();
        this.alMover();
    }

    centroDe(q, r) {
        const { x, y } = centro(q, r, this.T);
        return { x: this.ox + x, y: this.oy + y };
    }

    // Qué parte del mapa se ve, medida en radios T, para que otra ventana muestre lo mismo.
    get camara() {
        return {
            x: (this.ancho / 2 - this.ox) / this.T, y: (this.alto / 2 - this.oy) / this.T,
            medioAncho: this.ancho / 2 / this.T, medioAlto: this.alto / 2 / this.T,
        };
    }

    set camara({ x, y, medioAncho, medioAlto }) {
        this.T = Math.min(T_MAXIMO, this.ancho / 2 / medioAncho, this.alto / 2 / medioAlto);
        this.ox = this.ancho / 2 - x * this.T;
        this.oy = this.alto / 2 - y * this.T;
        this.#cambioZoom();
    }

    hexEn(x, y) { return pixelAHex(x - this.ox, y - this.oy, this.T); }

    // ----- Dibujo -----
    #leerColores() {
        const estilo = getComputedStyle(this.canvas);
        this.colores = {
            vacio: estilo.getPropertyValue('--hex-vacio'),
            linea: estilo.getPropertyValue('--hex-linea'),
            resalte: estilo.getPropertyValue('--accion'),
            niebla: estilo.getPropertyValue('--niebla'),
            nieblaClara: estilo.getPropertyValue('--niebla-clara'),
        };
    }

    // Se puede llamar muchas veces seguidas: dibuja una sola vez por cuadro.
    dibujar() {
        this.#pedido ||= requestAnimationFrame(() => { this.#pedido = 0; this.#pintar(); });
    }

    #pintar() {
        const { ctx, T, ox, oy, mapa, escala } = this;
        const { columnas, filas, hexes } = mapa;
        ctx.setTransform(escala, 0, 0, escala, 0, 0);
        ctx.clearRect(0, 0, this.ancho, this.alto);

        // Solo las filas y columnas que entran en pantalla.
        const paso = T * RAIZ3;
        const fila0 = Math.max(0, Math.floor((-oy - T) / (T * 1.5)));
        const fila1 = Math.min(filas - 1, Math.ceil((this.alto - oy + T) / (T * 1.5)));
        const col0 = Math.max(0, Math.floor(-ox / paso - 1));
        const col1 = Math.min(columnas - 1, Math.ceil((this.ancho - ox) / paso + 0.5));

        const vacios = new Path2D();
        const lineas = new Path2D();
        const conLineas = T > 3.5;
        const lado = (T + 0.6) * 2;     // apenas más grande, para que no se vean juntas
        const pintados = [];
        const conObjeto = [];
        const niebla = new Path2D(), nieblaClara = new Path2D(), sombra = new Path2D();
        for (let r = fila0; r <= fila1; r++) {
            for (let c = col0; c <= col1; c++) {
                const x = ox + paso * (c + (r & 1) / 2), y = oy + T * 1.5 * r;
                const q = qDeColumna(c, r), k = clave(q, r);
                const i = r * columnas + c;
                const estado = this.vision?.estado[i];
                if (estado === NIEBLA) {
                    trazarHex(niebla, x, y, T + 0.6);
                    if ((c * 7 + r * 13 + (c * r) % 5) % 4 === 0) trazarHex(nieblaClara, x, y, T + 0.6);
                    continue;
                }
                if (estado === OSCURO) trazarHex(sombra, x, y, T + 0.3);
                const hex = hexes[k];
                if (mapa.objetos[k] && (!this.vision || this.vision.detalle[i])) conObjeto.push({ objeto: objetoEn(mapa, k, this.puertas), q, r, x, y });
                if (hex) pintados.push(hex, x, y);
                else trazarHex(vacios, x, y, T + 0.3);
                if (conLineas) this.#trazarLados(lineas, x, y, c, r);
            }
        }
        ctx.fillStyle = this.colores.vacio;
        ctx.fill(vacios);
        for (let i = 0; i < pintados.length; i += 3) {
            const { tipo, variante } = pintados[i];
            ctx.drawImage(sprite(tipo, variante, T * escala), pintados[i + 1] - lado / 2, pintados[i + 2] - lado / 2, lado, lado);
        }
        ctx.strokeStyle = this.colores.linea;
        ctx.lineWidth = 1;
        ctx.stroke(lineas);
        for (const { objeto, q, r, x, y } of conObjeto) {
            const eje = objeto.tipo === 'puerta' ? ejeDePuerta(mapa, q, r) : 0;
            ctx.drawImage(spriteObjeto(objeto, eje, T * escala), x - T, y - T, T * 2, T * 2);
        }
        ctx.fillStyle = 'rgba(6, 16, 24, 0.58)';
        ctx.fill(sombra);
        ctx.fillStyle = this.colores.niebla;
        ctx.fill(niebla);
        ctx.fillStyle = this.colores.nieblaClara;
        ctx.fill(nieblaClara);

        if (this.#sobre && this.resaltarSobre && !this.#modoMover) this.marcarHex(this.#sobre, this.colores.resalte);
        this.alDibujar(ctx);
    }

    marcarHex({ q, r }, color) {
        const { x, y } = this.centroDe(q, r);
        this.ctx.beginPath();
        trazarHex(this.ctx, x, y, this.T);
        this.ctx.strokeStyle = color;
        this.ctx.lineWidth = Math.max(2, this.T * 0.08);
        this.ctx.lineJoin = 'round';
        this.ctx.stroke();
    }

    // Cada lado compartido se traza una sola vez: los 3 primeros siempre, los otros 3 solo cuando
    // del otro lado no hay hexágono.
    #trazarLados(trazado, x, y, c, r) {
        const { columnas, filas } = this.mapa;
        trazado.moveTo(...punta(x, y, this.T, 0));
        for (let i = 1; i <= 3; i++) trazado.lineTo(...punta(x, y, this.T, i));
        if (c > 0 && c < columnas - 1 && r > 0) return;
        const q = qDeColumna(c, r);
        for (let i = 3; i < 6; i++) {
            if (dentroDelMapa(q + VECINOS[i][0], r + VECINOS[i][1], columnas, filas)) continue;
            trazado.moveTo(...punta(x, y, this.T, i));
            trazado.lineTo(...punta(x, y, this.T, (i + 1) % 6));
        }
    }

    // ----- Mouse y pantalla táctil -----
    #actualizarCursor() {
        this.canvas.style.cursor = this.#gesto === 'mover' ? 'grabbing' : this.#modoMover ? 'grab' : this.#cursor;
    }

    #posicion(evento) {
        const marco = this.canvas.getBoundingClientRect();
        return { x: evento.clientX - marco.left, y: evento.clientY - marco.top };
    }

    // Punto medio y separación de los dos dedos.
    #pinza() {
        const [a, b] = [...this.#punteros.values()];
        return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, separacion: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
    }

    #resaltar(hex) {
        const { columnas, filas } = this.mapa;
        if (hex && !dentroDelMapa(hex.q, hex.r, columnas, filas)) hex = null;
        if (hex?.q === this.#sobre?.q && hex?.r === this.#sobre?.r) return;
        this.#sobre = hex;
        this.alPasar(hex);
        this.dibujar();
    }

    #escuchar() {
        const { canvas } = this;

        canvas.addEventListener('pointerdown', evento => {
            const p = this.#posicion(evento);
            if (this.#punteros.size && evento.pointerType !== 'touch') return;  // otro botón en pleno arrastre
            if (this.#punteros.size >= 2) return;
            canvas.setPointerCapture(evento.pointerId);
            this.#punteros.set(evento.pointerId, p);
            if (this.#punteros.size === 2) {
                if (this.#gesto === 'herramienta') this.alCancelar();
                this.#toque = null;
                this.#gesto = 'dosDedos';
                this.#resaltar(null);
            } else {
                const usar = evento.button === 0 && !this.#modoMover;
                this.#gesto = usar && this.alPresionar(this.hexEn(p.x, p.y), p) ? 'herramienta' : 'mover';
                this.#toque = usar && this.#gesto === 'mover' ? p : null;
            }
            this.#actualizarCursor();
        });

        canvas.addEventListener('pointermove', evento => {
            const p = this.#posicion(evento);
            if (evento.pointerType === 'mouse') this.#resaltar(this.hexEn(p.x, p.y));
            const anterior = this.#punteros.get(evento.pointerId);
            if (!anterior) return;
            if (this.#gesto === 'dosDedos') {
                const antes = this.#pinza();
                this.#punteros.set(evento.pointerId, p);
                const ahora = this.#pinza();
                this.mover(ahora.x - antes.x, ahora.y - antes.y);
                this.zoom(ahora.separacion / antes.separacion, ahora.x, ahora.y);
                return;
            }
            this.#punteros.set(evento.pointerId, p);
            if (this.#toque && Math.hypot(p.x - this.#toque.x, p.y - this.#toque.y) > QUIETO) this.#toque = null;
            if (this.#gesto === 'mover') this.mover(p.x - anterior.x, p.y - anterior.y);
            if (this.#gesto === 'herramienta') this.alArrastrar(this.hexEn(p.x, p.y), p);
        });

        const soltar = evento => {
            if (!this.#punteros.delete(evento.pointerId)) return;
            if (this.#gesto === 'herramienta') evento.type === 'pointerup' ? this.alSoltar() : this.alCancelar();
            if (this.#toque && evento.type === 'pointerup') this.alTocar(this.hexEn(this.#toque.x, this.#toque.y));
            this.#toque = null;
            // Al levantar un dedo de dos, el otro no hace nada hasta que también se levante.
            this.#gesto = this.#punteros.size ? 'espera' : null;
            this.#actualizarCursor();
        };
        canvas.addEventListener('pointerup', soltar);
        canvas.addEventListener('pointercancel', soltar);
        canvas.addEventListener('pointerleave', () => this.#resaltar(null));
        canvas.addEventListener('contextmenu', evento => evento.preventDefault());

        canvas.addEventListener('wheel', evento => {
            evento.preventDefault();
            const { x, y } = this.#posicion(evento);
            const delta = evento.deltaY * (evento.deltaMode === 1 ? 33 : 1);
            this.zoom(Math.exp(-delta * (evento.ctrlKey ? 0.01 : 0.0016)), x, y);
            this.#resaltar(this.hexEn(x, y));
        }, { passive: false });

        new ResizeObserver(() => {
            const { ancho, alto } = this;
            this.#medir();
            this.ox += (this.ancho - ancho) / 2;
            this.oy += (this.alto - alto) / 2;
            this.#limitar();
            this.#pintar();     // en el momento: cambiar el tamaño borra el canvas
        }).observe(canvas);
        new MutationObserver(() => { this.#leerColores(); this.dibujar(); })
            .observe(document.documentElement, { attributeFilter: ['data-theme'] });
        this.#actualizarCursor();
    }
}
