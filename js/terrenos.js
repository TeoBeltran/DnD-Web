// Tipos de terreno. Para sumar uno, agregarlo acá.
// color  color liso que se usa en las vistas previas y mientras falte el spritesheet
// costo  movimiento que cuesta entrar: 1 = normal, 2 = terreno difícil, Infinity = no se puede
// tapa   true si no deja ver lo que hay detrás (el hexágono en sí se ve)
export const TERRENOS = {
    pasto:    { nombre: 'Pasto',    color: '#8fae62', costo: 1, tapa: false },
    camino:   { nombre: 'Camino',   color: '#c9ad7c', costo: 1, tapa: false },
    tierra:   { nombre: 'Tierra',   color: '#9a7350', costo: 1, tapa: false },
    edificio: { nombre: 'Edificio', color: '#b58a5a', costo: 1, tapa: false },
    raices:   { nombre: 'Raíces',   color: '#6f6a3a', costo: 2, tapa: false },
    jungla:   { nombre: 'Jungla',   color: '#4f7d4a', costo: 2, tapa: true },
    rio:      { nombre: 'Río',      color: '#6fb0c0', costo: 2, tapa: false },
    mar:      { nombre: 'Mar',      color: '#2f6f88', costo: Infinity, tapa: false },
    pared:    { nombre: 'Pared',    color: '#5b5f66', costo: Infinity, tapa: true },
    montana:  { nombre: 'Montaña',  color: '#8d8a80', costo: Infinity, tapa: true },
};

export const COLOR_DESCONOCIDO = '#8a8f91';
