'use strict';
/* Brinco · niveles
   Cada nivel se dibuja sobre una cuadrícula de 15 filas. La «altura» a va de 1 (fila de abajo) a 15 (arriba).
   Una casilla a altura a ocupa desde a−1 hasta a; su parte de arriba está en a.

   Leyenda:  # suelo   X piedra   B ladrillo   ? bloque con moneda   H bloque con casco   1 bloque con vida
             = plataforma de paso   ^ pinchos   ~ agua o lava   o moneda   * gema   r muelle
             g Ojón (se pisa)   f Zumbo (vuela, se pisa)   p Pinchudo (no se pisa)   l chispa de lava
             m plataforma horizontal   M plataforma vertical   v plataforma que cae
             S salida   C punto de control   F meta */

const NIVELES = (() => {
  function lienzo(ancho) {
    const g = Array.from({ length: 15 }, () => Array(ancho).fill(' '));
    const fila = (a) => 15 - a;
    const L = {
      set(x, a, c) { if (x >= 0 && x < ancho && a >= 1 && a <= 15) g[fila(a)][x] = c; return L; },
      fila(x0, x1, a, c) { for (let x = x0; x <= x1; x++) L.set(x, a, c); return L; },
      col(x, a0, a1, c = 'X') { for (let a = a0; a <= a1; a++) L.set(x, a, c); return L; },
      bloque(x0, x1, a0, a1, c = 'X') { for (let a = a0; a <= a1; a++) L.fila(x0, x1, a, c); return L; },
      suelo(x0, x1, alto = 2) { return L.bloque(x0, x1, 1, alto, '#'); },
      monedas(x0, x1, a) { return L.fila(x0, x1, a, 'o'); },
      escalera(x0, base, pasos, c = 'X') { for (let i = 0; i < pasos; i++) L.col(x0 + i, base, base + i, c); return L; },
      fin() { return g.map((f) => f.join('')); },
    };
    return L;
  }

  /* ---------- 1 · Pradera soleada ---------- */
  function pradera() {
    const L = lienzo(190);
    L.suelo(0, 30).set(6, 3, 'S');
    L.monedas(9, 10, 3);
    L.set(12, 6, '?');
    L.fila(15, 19, 6, 'B').set(16, 6, '?').set(18, 6, 'H');
    L.monedas(15, 19, 9);
    L.set(23, 3, 'g');
    L.fila(26, 28, 5, '=').monedas(26, 28, 6);
    // hueco 31–32
    L.suelo(33, 62);
    L.col(36, 3, 3).col(37, 3, 4).col(38, 3, 5).col(39, 3, 5);
    L.set(44, 3, 'g').set(48, 3, 'g');
    L.set(50, 6, 'B').set(51, 6, '?').set(52, 6, 'B').set(53, 6, '?');
    L.set(52, 10, '*');
    L.fila(63, 65, 1, '~');
    L.suelo(66, 100);
    L.set(68, 3, 'r');
    L.fila(70, 75, 9, '=').monedas(70, 74, 10).set(75, 10, '*');
    L.set(78, 3, 'g').set(80, 3, 'g');
    L.col(84, 3, 4);
    L.set(87, 3, 'g');
    L.col(90, 3, 5);
    L.monedas(91, 93, 7);
    L.set(95, 3, 'C');
    // islas
    L.suelo(104, 108);
    L.suelo(111, 115, 3).monedas(112, 114, 4);
    L.set(117, 6, 'f');
    L.suelo(119, 189);
    L.fila(121, 124, 6, 'B').set(122, 6, '1');
    L.set(128, 3, 'g').set(130, 3, 'g').set(132, 3, 'g');
    L.col(140, 3, 5).col(141, 3, 5).set(141, 10, '*');
    L.set(146, 3, 'p');
    L.fila(148, 150, 6, '?');
    L.escalera(158, 3, 8);
    L.col(166, 3, 10);
    L.monedas(168, 171, 4);
    L.set(176, 3, 'F');
    return { nombre: 'Pradera soleada', mundo: 'pradera', tiempo: 200, mapa: L.fin() };
  }

  /* ---------- 2 · Cueva de cristal ---------- */
  function cueva() {
    const L = lienzo(200);
    L.bloque(0, 199, 14, 15, '#');
    L.suelo(0, 26).set(5, 3, 'S');
    L.set(9, 6, 'H').set(10, 6, '?');
    L.monedas(12, 14, 3);
    L.set(16, 3, 'g');
    L.suelo(27, 70);
    L.set(31, 3, '^').set(32, 3, '^');
    L.set(37, 3, 'p');
    // túnel bajo
    L.bloque(43, 56, 7, 13, '#');
    L.set(47, 3, 'g').set(52, 3, 'g');
    L.monedas(44, 56, 3);
    // jaula con gema (hace falta el casco para romper el suelo de ladrillo)
    L.fila(60, 66, 11, 'X').col(60, 7, 10).col(66, 7, 10);
    L.fila(61, 65, 6, 'B');
    L.monedas(61, 62, 7).set(63, 7, '*').monedas(64, 65, 7);
    // pozo con plataforma vertical
    L.fila(71, 75, 1, '^');
    L.set(72, 3, 'M');
    L.suelo(76, 96, 6);
    L.monedas(78, 82, 7);
    L.set(82, 10, '?');
    L.set(88, 7, 'p').set(92, 7, 'g');
    L.suelo(97, 104);
    L.set(100, 3, 'C');
    // plataformas de cristal
    L.fila(106, 108, 4, '=').fila(111, 113, 6, '=').fila(116, 118, 4, '=');
    L.set(112, 10, '*');
    L.monedas(111, 113, 7);
    L.set(114, 9, 'f');
    L.suelo(121, 150);
    L.bloque(124, 140, 9, 13, '#');
    L.fila(126, 130, 6, 'B').set(128, 6, '?');
    L.set(125, 3, 'g').set(133, 3, 'g');
    L.set(136, 6, '1');
    L.set(144, 3, 'p');
    // foso con plataforma móvil
    L.set(152, 2, 'm');
    L.suelo(161, 199);
    L.bloque(168, 172, 3, 5, 'X');
    L.set(168, 6, '^').set(172, 6, '^');
    L.set(170, 8, '*');
    L.set(178, 3, 'g').set(181, 3, 'g');
    L.monedas(184, 187, 3);
    L.set(192, 3, 'F');
    return { nombre: 'Cueva de cristal', mundo: 'cueva', tiempo: 240, mapa: L.fin() };
  }

  /* ---------- 3 · Bosque nocturno ---------- */
  function bosque() {
    const L = lienzo(215);
    L.suelo(0, 20).set(5, 3, 'S');
    L.set(8, 6, '?').set(10, 6, 'H');
    L.set(15, 3, 'g').set(18, 3, 'g');
    L.fila(21, 26, 1, '~');
    L.fila(23, 24, 3, '=');
    L.suelo(27, 46);
    L.fila(30, 33, 5, '=').fila(34, 37, 8, '=');
    L.monedas(34, 37, 9).set(36, 12, '*');
    L.set(40, 6, 'f').set(44, 5, 'f');
    // lago con plataformas móviles
    L.fila(47, 60, 1, '~');
    L.set(47, 3, 'm');
    L.set(58, 3, 'M');
    L.suelo(61, 85, 5);
    L.set(66, 6, 'g').set(72, 6, 'p');
    L.set(70, 9, '?').set(71, 9, '1');
    L.monedas(74, 78, 6);
    L.set(80, 6, 'C');
    L.suelo(86, 110);
    L.set(90, 3, 'r');
    L.fila(92, 97, 9, '=').monedas(92, 96, 10).set(97, 10, '*');
    L.set(100, 3, 'g').set(103, 3, 'g');
    L.set(106, 5, 'f');
    // troncos en el río
    L.fila(111, 125, 1, '~');
    L.fila(113, 114, 3, '=').fila(117, 118, 4, '=').fila(121, 122, 3, '=');
    L.set(119, 8, 'f');
    L.suelo(126, 160);
    L.fila(130, 132, 6, '?');
    L.set(135, 3, 'g').set(138, 3, 'g').set(141, 3, 'g');
    L.set(146, 3, 'p');
    L.set(154, 3, 'r');
    L.fila(150, 152, 9, '=').set(151, 10, '*');
    L.fila(161, 163, 1, '~');
    L.suelo(164, 214);
    L.set(170, 3, 'g').set(174, 3, 'g');
    L.monedas(178, 182, 3);
    L.escalera(190, 3, 6);
    L.col(196, 3, 8);
    L.set(205, 3, 'F');
    return { nombre: 'Bosque nocturno', mundo: 'bosque', tiempo: 260, mapa: L.fin() };
  }

  /* ---------- 4 · Castillo de lava ---------- */
  function castillo() {
    const L = lienzo(225);
    L.fila(0, 224, 15, '#');
    const lava = (x0, x1) => L.bloque(x0, x1, 1, 2, '~');
    L.suelo(0, 22, 3).set(5, 4, 'S');
    L.set(9, 7, 'H').set(10, 7, '?');
    L.set(12, 4, 'g').set(18, 4, 'p');
    lava(23, 25); L.set(24, 2, 'l');
    L.suelo(26, 40, 3);
    L.set(31, 4, '^').set(32, 4, '^');
    L.bloque(34, 40, 9, 14, '#');
    L.monedas(35, 39, 4);
    // plataformas que caen
    lava(41, 52);
    L.set(43, 4, 'v').set(47, 5, 'v').set(51, 4, 'v');
    L.set(49, 2, 'l');
    L.suelo(53, 75, 3);
    L.set(57, 4, 'g').set(61, 4, 'g');
    L.set(58, 7, '?').set(60, 7, '1');
    L.set(64, 4, 'C');
    // jaula con gema
    L.fila(68, 72, 8, 'B');
    L.col(67, 9, 11).col(73, 9, 11).fila(67, 73, 12, 'X');
    L.set(70, 9, '*').monedas(68, 69, 9).monedas(71, 72, 9);
    // lago de lava
    lava(76, 92);
    L.set(78, 4, 'm');
    L.set(89, 4, 'v');
    L.set(82, 2, 'l').set(91, 2, 'l');
    L.suelo(93, 125, 3);
    L.set(100, 4, 'p');
    L.set(104, 4, '^').set(105, 4, '^');
    L.col(107, 4, 6);
    L.fila(110, 113, 9, '=').set(112, 11, '*');
    L.set(111, 4, 'p');
    L.fila(116, 118, 7, '?');
    L.set(120, 4, 'C');
    // pilares sobre la lava
    lava(126, 150);
    for (const x of [127, 131, 135, 139, 143, 147]) L.bloque(x, x + 1, 1, 5, 'X');
    L.set(129, 2, 'l').set(137, 2, 'l').set(145, 2, 'l');
    L.suelo(151, 160, 3);
    L.set(155, 4, 'g').set(158, 4, 'p');
    lava(161, 172);
    L.set(163, 5, 'v').set(167, 7, 'v').set(171, 5, 'v');
    L.set(168, 10, '*');
    L.suelo(173, 224, 3);
    L.set(180, 4, 'g').set(183, 4, 'g').set(190, 4, 'p');
    L.set(186, 7, '?');
    L.escalera(198, 4, 5);
    L.monedas(204, 207, 4);
    L.set(212, 4, 'F');
    return { nombre: 'Castillo de lava', mundo: 'castillo', tiempo: 300, mapa: L.fin() };
  }

  return [pradera(), cueva(), bosque(), castillo()];
})();

if (typeof module !== 'undefined') module.exports = NIVELES;
