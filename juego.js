'use strict';
/* Brinco · motor del juego: física, choques, enemigos y dibujo en canvas */

const Motor = (() => {
  const T = 16;
  const FILAS = 15;
  const ALTO = T * FILAS;
  const SOLIDOS = '#XB?H1U';
  const esSolido = (c) => c !== undefined && c !== ' ' && SOLIDOS.includes(c);

  const FIS = {
    gravedad: 2400, gravedadSalto: 1050, caidaMax: 430,
    andar: 100, correr: 160, acelSuelo: 900, acelAire: 650, frenado: 1100, giro: 1900,
    salto: 390, saltoCorriendo: 412, coyote: 0.1, buffer: 0.13,
    rebote: 300, muelle: 500, gravEnemigo: 1500,
  };

  const PUNTOS = { moneda: 10, ladrillo: 50, gema: 500, casco: 1000, enemigo: 100, control: 0 };

  /* ---------- Estado ---------- */

  function nuevaPartida(nivel) {
    return {
      vidas: 5, monedas: 0, puntos: 0,
      cambios: new Map(),         // casillas cambiadas que se mantienen tras morir
      gemas: new Set(),           // gemas recogidas (clave x,y)
      control: null,              // punto de control activado
      enemigos: 0, saltos: 0, muertes: 0, monedasTot: 0, tiempoJugado: 0,
      nivel,
    };
  }

  function crearEstado(nivel, run) {
    const mapa = nivel.mapa.map((f) => f.split(''));
    const ancho = mapa[0].length;
    const st = {
      nivel, run, mapa, ancho, anchoPx: ancho * T,
      jug: null, enemigos: [], plataformas: [], muelles: [], banderas: [], items: [],
      particulas: [], textos: [], golpes: [], eventos: [],
      meta: null, camX: 0, vista: 400, t: 0, tiempo: nivel.tiempo,
      saltoPrev: false, fin: null, gemasNivel: [],
    };
    // Aplicar cambios persistentes (monedas cogidas, bloques usados, ladrillos rotos)
    for (const [k, c] of run.cambios) {
      const [x, y] = k.split(',').map(Number);
      mapa[y][x] = c;
    }
    let inicio = { x: 2 * T, y: 11 * T };
    for (let y = 0; y < FILAS; y++) {
      for (let x = 0; x < ancho; x++) {
        const c = mapa[y][x];
        const px = x * T, py = y * T;
        let limpiar = true;
        switch (c) {
          case 'S': inicio = { x: px + 3, y: py + T - 14 }; break;
          case 'g': case 'p':
            st.enemigos.push({ tipo: c, x: px + 1, y: py + 2, w: 14, h: 14, vx: -32, vy: 0, t: 0, activo: false, suelo: false });
            break;
          case 'f':
            st.enemigos.push({ tipo: c, x: px + 1, y: py + 2, w: 14, h: 12, x0: px + 1, y0: py + 2, vx: -1, vy: 0, t: Math.random() * 6, activo: false });
            break;
          case 'l':
            st.enemigos.push({ tipo: c, x: px + 3, y: py + T, w: 10, h: 10, y0: py + T, vy: 0, t: 0, espera: 0.8 + (x % 5) * 0.35, activo: false });
            mapa[y][x] = '~'; limpiar = false;
            break;
          case 'm': case 'M':
            st.plataformas.push({ tipo: c, x: px, y: py, w: 3 * T, h: 6, x0: px, y0: py, t: 0, dx: 0, dy: 0, yPrev: py });
            break;
          case 'v':
            st.plataformas.push({ tipo: c, x: px, y: py, w: 2 * T, h: 8, x0: px, y0: py, t: 0, dx: 0, dy: 0, yPrev: py, fase: 'quieta', vy: 0, temblor: 0 });
            break;
          case 'r':
            st.muelles.push({ x: px + 1, y: py + 6, w: 14, h: 10, comp: 0 });
            break;
          case 'C': {
            const activa = run.control && run.control.x === px + 3;
            st.banderas.push({ x: px, y: py, activa: !!activa });
            break;
          }
          case 'F': st.meta = { x: px + 7, yBase: py + T, alto: 9 * T, bandera: 0 }; break;
          case '*': st.gemasNivel.push(x + ',' + y); limpiar = false; break;
          default: limpiar = false;
        }
        if (limpiar) mapa[y][x] = ' ';
      }
    }
    // Gemas ya recogidas en esta partida
    for (const k of run.gemas) {
      const [x, y] = k.split(',').map(Number);
      if (mapa[y][x] === '*') mapa[y][x] = ' ';
    }
    st.gemasNivel.sort((a, b) => Number(a.split(',')[0]) - Number(b.split(',')[0]));
    for (const k of run.gemas) if (!st.gemasNivel.includes(k)) st.gemasNivel.push(k);
    const pos = run.control || inicio;
    st.jug = {
      x: pos.x, y: pos.y, w: 10, h: 14, vx: 0, vy: 0, dir: 1, suelo: false,
      coyote: 0, buffer: 0, subiendo: false, forzado: false,
      casco: !!run.casco, invul: 0, estado: 'vivo', tm: 0, sobre: null, combo: 0, paso: 0,
    };
    st.camX = Math.max(0, pos.x - 120);
    return st;
  }

  /* ---------- Utilidades ---------- */

  const casilla = (st, tx, ty) => {
    if (tx < 0 || tx >= st.ancho) return 'X';
    if (ty < 0 || ty >= FILAS) return ' ';
    return st.mapa[ty][tx];
  };
  const poner = (st, tx, ty, c, persistir = true) => {
    st.mapa[ty][tx] = c;
    if (persistir) st.run.cambios.set(tx + ',' + ty, c);
  };
  const solapan = (a, b, m = 0) =>
    a.x + m < b.x + b.w && a.x + a.w - m > b.x && a.y + m < b.y + b.h && a.y + a.h - m > b.y;
  const ev = (st, e) => st.eventos.push(e);
  function texto(st, x, y, txt) { st.textos.push({ x, y, txt: String(txt), t: 0 }); }
  function sumar(st, n, x, y) {
    st.run.puntos += n;
    if (x !== undefined && n > 0) texto(st, x, y, n);
  }
  function moneda(st) {
    st.run.monedas++; st.run.monedasTot++;
    sumar(st, PUNTOS.moneda);
    if (st.run.monedas >= 100) { st.run.monedas -= 100; st.run.vidas++; ev(st, 'vida'); }
    ev(st, 'moneda');
  }
  function particulas(st, x, y, color, n, fuerza = 160) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      st.particulas.push({ x, y, vx: Math.cos(a) * fuerza * (0.4 + Math.random() * 0.6), vy: Math.sin(a) * fuerza * 0.7 - fuerza * 0.6, t: 0, vida: 0.5 + Math.random() * 0.4, color, tam: 2 + (Math.random() * 2 | 0) });
    }
  }

  /* ---------- Choques con el mapa ---------- */

  function moverX(st, e, dx) {
    if (!dx) return false;
    e.x += dx;
    const y0 = Math.floor(e.y / T), y1 = Math.floor((e.y + e.h - 0.01) / T);
    if (dx > 0) {
      const tx = Math.floor((e.x + e.w - 0.01) / T);
      for (let ty = y0; ty <= y1; ty++) {
        if (esSolido(casilla(st, tx, ty))) { e.x = tx * T - e.w; e.vx = 0; return true; }
      }
    } else {
      const tx = Math.floor(e.x / T);
      for (let ty = y0; ty <= y1; ty++) {
        if (esSolido(casilla(st, tx, ty))) { e.x = (tx + 1) * T; e.vx = 0; return true; }
      }
    }
    return false;
  }

  // Devuelve la columna golpeada con la cabeza (o null)
  function moverY(st, e, dy, abajoPrev) {
    e.y += dy;
    const x0 = Math.floor(e.x / T), x1 = Math.floor((e.x + e.w - 0.01) / T);
    if (dy > 0) {
      const ty = Math.floor((e.y + e.h - 0.01) / T);
      for (let tx = x0; tx <= x1; tx++) {
        const c = casilla(st, tx, ty);
        if (esSolido(c) || (c === '=' && abajoPrev <= ty * T + 0.5)) {
          e.y = ty * T - e.h; e.vy = 0; e.suelo = true; return null;
        }
      }
    } else if (dy < 0) {
      const ty = Math.floor(e.y / T);
      let mejor = null, dist = 99;
      for (let tx = x0; tx <= x1; tx++) {
        if (esSolido(casilla(st, tx, ty))) {
          const d = Math.abs(tx * T + T / 2 - (e.x + e.w / 2));
          if (d < dist) { dist = d; mejor = tx; }
        }
      }
      if (mejor !== null) { e.y = (ty + 1) * T; e.vy = 0; return { tx: mejor, ty }; }
    }
    return null;
  }

  /* ---------- Bloques ---------- */

  function golpearBloque(st, tx, ty) {
    const c = casilla(st, tx, ty);
    const p = st.jug;
    const cx = tx * T + T / 2, cy = ty * T;
    if (c === '?') {
      poner(st, tx, ty, 'U');
      moneda(st);
      st.items.push({ tipo: 'pop', x: cx - 5, y: cy - 12, w: 10, h: 12, vy: -260, t: 0 });
      empujar(st, tx, ty);
    } else if (c === 'H' || c === '1') {
      poner(st, tx, ty, 'U');
      st.items.push({ tipo: c === 'H' ? 'casco' : 'vida', x: tx * T + 2, y: cy, w: 12, h: 12, vx: 0, vy: 0, saliendo: 0.55, yFin: cy - 12, t: 0 });
      empujar(st, tx, ty);
      ev(st, 'aparece');
    } else if (c === 'B') {
      if (p.casco) {
        poner(st, tx, ty, ' ');
        const col = PAL[st.nivel.mundo].ladrillo[0];
        particulas(st, cx, cy + 8, col, 8, 170);
        sumar(st, PUNTOS.ladrillo);
        empujar(st, tx, ty, true);
        ev(st, 'romper');
      } else {
        empujar(st, tx, ty);
        ev(st, 'tope');
      }
    } else {
      ev(st, 'tope');
    }
  }

  function empujar(st, tx, ty, roto = false) {
    if (!roto) st.golpes.push({ tx, ty, t: 0 });
    const zona = { x: tx * T, y: ty * T - 6, w: T, h: 6 };
    for (const e of st.enemigos) {
      if (!e.muerte && e.tipo !== 'l' && solapan(e, zona)) voltear(st, e);
    }
    for (const it of st.items) {
      if (it.tipo !== 'pop' && !it.saliendo && solapan(it, zona)) { it.vy = -250; it.vx = (it.x + 6 < tx * T + 8 ? -1 : 1) * 50; }
    }
    // Monedas encima del bloque
    if (casilla(st, tx, ty - 1) === 'o') {
      poner(st, tx, ty - 1, ' ');
      moneda(st);
      st.items.push({ tipo: 'pop', x: tx * T + 3, y: (ty - 1) * T, w: 10, h: 12, vy: -260, t: 0 });
    }
  }

  function voltear(st, e) {
    e.muerte = 'volteado'; e.vy = -260; e.vx = 0;
    st.run.enemigos++;
    sumar(st, PUNTOS.enemigo, e.x + 4, e.y);
    ev(st, 'pisar');
  }

  /* ---------- Jugador ---------- */

  function danar(st) {
    const p = st.jug;
    if (p.invul > 0 || p.estado !== 'vivo') return;
    if (p.casco) {
      p.casco = false; st.run.casco = false; p.invul = 1.6;
      particulas(st, p.x + 5, p.y, '#f2c230', 6, 120);
      ev(st, 'dano');
    } else morir(st);
  }

  function morir(st) {
    const p = st.jug;
    if (p.estado !== 'vivo') return;
    p.estado = 'muerto'; p.tm = 0; p.vy = -380; p.vx = 0; p.casco = false; st.run.casco = false;
    st.run.muertes++;
    ev(st, 'muerte');
  }

  function actualizarJugador(st, inp, dt) {
    const p = st.jug;
    if (p.estado === 'muerto') {
      p.tm += dt;
      if (p.tm > 0.45) { p.vy = Math.min(600, p.vy + 1400 * dt); p.y += p.vy * dt; }
      if (p.tm > 2 && !st.fin) {
        st.run.vidas--;
        if (st.run.vidas <= 0) st.fin = { tipo: 'gameover' };
        else st.reiniciar = true;
      }
      return;
    }
    if (p.estado === 'meta') { actualizarMeta(st, dt); return; }

    p.invul = Math.max(0, p.invul - dt);
    const pulso = inp.saltar && !st.saltoPrev;
    st.saltoPrev = inp.saltar;
    p.buffer = pulso ? FIS.buffer : Math.max(0, p.buffer - dt);

    // Plataforma que lo lleva
    if (p.sobre) {
      const pl = p.sobre;
      moverX(st, p, pl.dx);
      p.y = pl.y - p.h;
    }

    const dir = (inp.der ? 1 : 0) - (inp.izq ? 1 : 0);
    const max = inp.correr ? FIS.correr : FIS.andar;
    if (dir) {
      p.dir = dir;
      let acel = p.suelo || p.sobre ? FIS.acelSuelo : FIS.acelAire;
      if ((p.suelo || p.sobre) && p.vx * dir < 0) acel = FIS.giro;
      p.vx += dir * acel * dt;
      if (Math.abs(p.vx) > max) {
        const s = Math.sign(p.vx);
        p.vx = s * Math.max(max, Math.abs(p.vx) - FIS.frenado * dt);
      }
    } else {
      const f = (p.suelo || p.sobre ? FIS.frenado : 250) * dt;
      p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f;
    }

    const enSuelo = p.suelo || !!p.sobre;
    p.coyote = enSuelo ? FIS.coyote : Math.max(0, p.coyote - dt);
    if (enSuelo) p.combo = 0;
    if (p.buffer > 0 && p.coyote > 0) {
      p.vy = -(Math.abs(p.vx) > 130 ? FIS.saltoCorriendo : FIS.salto);
      p.subiendo = true; p.buffer = 0; p.coyote = 0; p.sobre = null; p.suelo = false;
      st.run.saltos++;
      ev(st, 'salto');
    }
    if (!inp.saltar) p.subiendo = false;
    const g = p.vy < 0 && (p.subiendo || p.forzado) ? FIS.gravedadSalto : FIS.gravedad;
    p.vy = Math.min(FIS.caidaMax, p.vy + g * dt);
    if (p.vy >= 0) p.forzado = false;

    const abajoPrev = p.y + p.h;
    moverX(st, p, p.vx * dt);
    p.suelo = false;
    const sobreAntes = p.sobre;
    p.sobre = null;
    const golpe = moverY(st, p, p.vy * dt, abajoPrev);
    if (golpe) { p.subiendo = false; p.forzado = false; golpearBloque(st, golpe.tx, golpe.ty); }

    // Aterrizar en plataformas
    if (p.vy >= 0) {
      for (const pl of st.plataformas) {
        if (pl.fase === 'oculta') continue;
        const ab = p.y + p.h;
        const prevTop = pl === sobreAntes ? pl.y : pl.yPrev;
        if (p.x + p.w > pl.x + 1 && p.x < pl.x + pl.w - 1 && abajoPrev <= prevTop + 1.5 && ab >= pl.y - 0.5) {
          p.y = pl.y - p.h; p.vy = 0; p.sobre = pl;
          break;
        }
      }
    }

    // Muelles
    for (const m of st.muelles) {
      if (p.vy >= 0 && solapan(p, m) && abajoPrev <= m.y + 4) {
        p.y = m.y - p.h; p.vy = -FIS.muelle; p.forzado = true; p.subiendo = true; p.suelo = false; p.sobre = null;
        m.comp = 0.25;
        ev(st, 'muelle');
      }
    }

    // Peligros y recogidas en casillas
    const x0 = Math.floor(p.x / T), x1 = Math.floor((p.x + p.w - 0.01) / T);
    const y0 = Math.floor(p.y / T), y1 = Math.floor((p.y + p.h - 0.01) / T);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const c = casilla(st, tx, ty);
        if (c === 'o') {
          poner(st, tx, ty, ' ');
          moneda(st);
          particulas(st, tx * T + 8, ty * T + 8, '#ffe066', 4, 70);
        } else if (c === '*') {
          poner(st, tx, ty, ' ', false);
          st.run.gemas.add(tx + ',' + ty);
          sumar(st, PUNTOS.gema, tx * T, ty * T);
          particulas(st, tx * T + 8, ty * T + 8, '#d68cff', 10, 120);
          ev(st, 'gema');
        } else if (c === '^') {
          if (p.y + p.h > ty * T + 8 && p.x + p.w > tx * T + 2 && p.x < tx * T + 14) danar(st);
        } else if (c === '~') {
          if (p.y + p.h > ty * T + 6) { morir(st); return; }
        }
      }
    }

    if (p.y > ALTO + 8) { morir(st); return; }

    // Animación de pasos
    if (enSuelo) p.paso += Math.abs(p.vx) * dt;

    // Banderas de control
    for (const b of st.banderas) {
      if (!b.activa && p.x + p.w / 2 > b.x + 6) {
        b.activa = true;
        st.run.control = { x: b.x + 3, y: b.y + T - p.h };
        particulas(st, b.x + 8, b.y - 20, '#7dff8a', 10, 110);
        ev(st, 'control');
      }
    }

    // Meta
    if (st.meta && p.x + p.w >= st.meta.x - 1) iniciarMeta(st);
  }

  function iniciarMeta(st) {
    const p = st.jug, m = st.meta;
    p.estado = 'meta'; p.tm = 0; p.vx = 0; p.vy = 0; p.sobre = null;
    p.x = m.x - p.w + 1;
    const arriba = m.yBase - m.alto;
    const frac = Math.max(0, Math.min(1, (m.yBase - (p.y + p.h)) / (m.alto - T)));
    const altura = [100, 200, 400, 800, 1000, 2000, 5000][Math.min(6, Math.floor(frac * 6.99))];
    const tiempo = Math.ceil(Math.max(0, st.tiempo)) * 10;
    sumar(st, altura, p.x, p.y - 8);
    st.run.puntos += tiempo;
    m.bandera = Math.max(0, Math.min(1, (p.y - arriba) / m.alto));
    st.resultado = { altura, tiempo, segundos: st.nivel.tiempo - st.tiempo };
    ev(st, 'meta');
  }

  function actualizarMeta(st, dt) {
    const p = st.jug, m = st.meta;
    p.tm += dt;
    const suelo = m.yBase - p.h;
    m.bandera = Math.min(1, m.bandera + dt * 1.2);
    if (p.y < suelo && p.tm < 1.4) {
      p.y = Math.min(suelo, p.y + 150 * dt);
    } else if (p.tm > 0.6) {
      p.dir = 1; p.vx = 70;
      moverX(st, p, p.vx * dt);
      p.vy = Math.min(FIS.caidaMax, p.vy + FIS.gravedad * dt);
      p.suelo = false;
      moverY(st, p, p.vy * dt, p.y + p.h);
      p.paso += 70 * dt;
    }
    if (p.tm > 2.6 && !st.fin) st.fin = { tipo: 'meta', ...st.resultado };
  }

  /* ---------- Enemigos, plataformas y objetos ---------- */

  function actualizarEnemigos(st, dt) {
    const p = st.jug;
    const abajoPrevJug = p.y + p.h - p.vy * dt;
    for (const e of st.enemigos) {
      if (e.borrar) continue;
      if (!e.activo) {
        if (e.x < st.camX + st.vista + 40 && e.x > st.camX - 80) e.activo = true; else continue;
      }
      e.t += dt;
      if (e.muerte === 'aplastado') { e.tm -= dt; if (e.tm <= 0) e.borrar = true; continue; }
      if (e.muerte === 'volteado') { e.vy += 1500 * dt; e.y += e.vy * dt; if (e.y > ALTO + 40) e.borrar = true; continue; }

      if (e.tipo === 'g' || e.tipo === 'p') {
        if (e.x < st.camX - 200) { e.borrar = true; continue; }
        e.vy = Math.min(430, e.vy + FIS.gravEnemigo * dt);
        if (e.tipo === 'p' && e.suelo) {
          const tx = Math.floor((e.vx > 0 ? e.x + e.w + 1 : e.x - 1) / T);
          const ty = Math.floor((e.y + e.h + 2) / T);
          const c = casilla(st, tx, ty);
          if (!esSolido(c) && c !== '=') e.vx = -e.vx;
        }
        const v = e.vx;
        if (moverX(st, e, v * dt)) e.vx = -v;
        e.suelo = false;
        moverY(st, e, e.vy * dt, e.y + e.h);
        const c = casilla(st, Math.floor((e.x + 7) / T), Math.floor((e.y + e.h - 2) / T));
        if (e.y > ALTO + 20 || c === '~') { e.borrar = true; continue; }
      } else if (e.tipo === 'f') {
        const nx = e.x0 + Math.sin(e.t * 0.9) * 28;
        e.vx = nx - e.x; e.x = nx;
        e.y = e.y0 + Math.sin(e.t * 2.2) * 14;
      } else if (e.tipo === 'l') {
        if (e.espera > 0) {
          e.espera -= dt;
          if (e.espera <= 0) { e.vy = -560; e.oculta = false; }
          continue;
        }
        e.vy += 1500 * dt; e.y += e.vy * dt;
        if (e.y > e.y0) { e.y = e.y0; e.espera = 1.6 + Math.random() * 1.2; e.oculta = true; continue; }
      }

      // Contacto con el jugador
      if (p.estado !== 'vivo' || e.oculta) continue;
      if (solapan(p, e, 2)) {
        const pisable = e.tipo === 'g' || e.tipo === 'f';
        if (pisable && p.vy > 0 && abajoPrevJug <= e.y + 8) {
          if (e.tipo === 'g') { e.muerte = 'aplastado'; e.tm = 0.5; }
          else { e.muerte = 'volteado'; e.vy = 0; }
          p.combo++;
          const n = PUNTOS.enemigo * Math.pow(2, Math.min(4, p.combo - 1));
          st.run.enemigos++;
          sumar(st, n, e.x, e.y - 4);
          p.vy = -FIS.rebote; p.subiendo = true; p.y = Math.min(p.y, e.y - p.h);
          particulas(st, e.x + 7, e.y + 10, '#ffffff', 5, 90);
          ev(st, 'pisar');
        } else if (p.invul <= 0) {
          danar(st);
        }
      }
    }
    st.enemigos = st.enemigos.filter((e) => !e.borrar);
  }

  function actualizarPlataformas(st, dt) {
    const w = (Math.PI * 2) / 4.2;
    for (const pl of st.plataformas) {
      pl.yPrev = pl.y;
      const ox = pl.x, oy = pl.y;
      pl.t += dt;
      if (pl.tipo === 'm') {
        pl.x = pl.x0 + ((1 - Math.cos(pl.t * w)) / 2) * 6 * T;
      } else if (pl.tipo === 'M') {
        pl.y = pl.y0 - ((1 - Math.cos(pl.t * w)) / 2) * 4 * T;
      } else if (pl.tipo === 'v') {
        if (pl.fase === 'quieta' && st.jug.sobre === pl) { pl.fase = 'tiembla'; pl.temblor = 0.5; ev(st, 'cruje'); }
        else if (pl.fase === 'tiembla') { pl.temblor -= dt; if (pl.temblor <= 0) { pl.fase = 'cae'; pl.vy = 0; } }
        else if (pl.fase === 'cae') {
          pl.vy = Math.min(400, pl.vy + 900 * dt); pl.y += pl.vy * dt;
          if (pl.y > ALTO + 30) { pl.fase = 'oculta'; pl.temblor = 3.5; if (st.jug.sobre === pl) st.jug.sobre = null; }
        } else if (pl.fase === 'oculta') {
          pl.temblor -= dt;
          if (pl.temblor <= 0) { pl.fase = 'quieta'; pl.y = pl.y0; pl.yPrev = pl.y0; }
        }
      }
      pl.dx = pl.x - ox; pl.dy = pl.y - oy;
    }
  }

  function actualizarItems(st, dt) {
    const p = st.jug;
    for (const it of st.items) {
      it.t += dt;
      if (it.tipo === 'pop') {
        it.vy += 900 * dt; it.y += it.vy * dt;
        if (it.t > 0.55) { it.borrar = true; sumar(st, 0); }
        continue;
      }
      if (it.saliendo > 0) {
        it.saliendo -= dt;
        it.y = it.yFin + 12 * Math.max(0, it.saliendo / 0.55);
        if (it.saliendo <= 0) { it.y = it.yFin; it.vx = 48; }
        continue;
      }
      it.vy = Math.min(400, it.vy + 1200 * dt);
      const v = it.vx;
      if (moverX(st, it, v * dt)) it.vx = -v;
      moverY(st, it, it.vy * dt, it.y + it.h);
      if (it.y > ALTO + 20) { it.borrar = true; continue; }
      if (p.estado === 'vivo' && solapan(p, it)) {
        it.borrar = true;
        if (it.tipo === 'casco') {
          if (p.casco) sumar(st, PUNTOS.casco, it.x, it.y);
          p.casco = true; st.run.casco = true;
          ev(st, 'casco');
        } else {
          st.run.vidas++;
          texto(st, it.x - 4, it.y, '+1 ❤');
          ev(st, 'vida');
        }
      }
    }
    st.items = st.items.filter((i) => !i.borrar);
  }

  function actualizarEfectos(st, dt) {
    for (const q of st.particulas) { q.t += dt; q.vy += 700 * dt; q.x += q.vx * dt; q.y += q.vy * dt; }
    st.particulas = st.particulas.filter((q) => q.t < q.vida);
    for (const t of st.textos) { t.t += dt; t.y -= 28 * dt; }
    st.textos = st.textos.filter((t) => t.t < 0.9);
    for (const g of st.golpes) g.t += dt;
    st.golpes = st.golpes.filter((g) => g.t < 0.16);
    for (const m of st.muelles) m.comp = Math.max(0, m.comp - dt);
  }

  function actualizarCamara(st, dt, inmediato = false) {
    const p = st.jug;
    const max = Math.max(0, st.anchoPx - st.vista);
    const obj = Math.max(0, Math.min(max, p.x + p.w / 2 - st.vista * 0.4));
    st.camX = inmediato ? obj : st.camX + (obj - st.camX) * Math.min(1, dt * 7);
  }

  /* ---------- Paso principal ---------- */

  function paso(st, inp, dt) {
    if (st.fin) return;
    st.t += dt;
    if (st.jug.estado === 'vivo') {
      st.tiempo -= dt;
      st.run.tiempoJugado += dt;
      if (st.tiempo <= 0) { st.tiempo = 0; morir(st); }
    }
    actualizarPlataformas(st, dt);
    actualizarJugador(st, inp, dt);
    actualizarEnemigos(st, dt);
    actualizarItems(st, dt);
    actualizarEfectos(st, dt);
    actualizarCamara(st, dt);
  }

  /* ---------- Dibujo ---------- */

  const PAL = {
    pradera: {
      cielo: ['#5ec2f2', '#cdeffd'], tierra: '#c07a3e', tierra2: '#9a5a2a', cesped: '#62cc3c', cesped2: '#3c9a28',
      piedra: '#b9a78c', piedra2: '#8b7860', liquido: ['#5cb8f0', '#2f86cc'], madera: '#c98a4b', ladrillo: ['#cf6a35', '#8a3a18'],
    },
    cueva: {
      cielo: ['#120e1b', '#2a2238'], tierra: '#5e5170', tierra2: '#463c56', cesped: '#5fd6c6', cesped2: '#2e9a8f',
      piedra: '#7a6f8c', piedra2: '#544a66', liquido: ['#4aa6e8', '#2a70b8'], madera: '#6fd2c8', ladrillo: ['#8e70b8', '#54407a'],
    },
    bosque: {
      cielo: ['#0c1631', '#2b4675'], tierra: '#6a4a33', tierra2: '#4d3524', cesped: '#48a865', cesped2: '#2a6e3e',
      piedra: '#7d8597', piedra2: '#59606f', liquido: ['#3f86cc', '#1f5592'], madera: '#a8743f', ladrillo: ['#a65a38', '#62301a'],
    },
    castillo: {
      cielo: ['#1c080d', '#4a161c'], tierra: '#77727f', tierra2: '#55505e', cesped: '#a39eac', cesped2: '#6f6a78',
      piedra: '#8a8494', piedra2: '#5d5868', liquido: ['#ffb02e', '#e8480f'], madera: '#8a6a4a', ladrillo: ['#a54444', '#5e1e1e'],
    },
  };

  const SPR = {
    jug: [
      '...KK.....KK....',
      '..KOoK...KOoK...',
      '..KOOoK.KOOoK...',
      '..KoooooKooooK..',
      '.KoooooooooooK..',
      '.KoooKhoooKhoK..',
      '.KoooKKoooKKoK..',
      '.KooohhhhhhhhKK.',
      '..KoohhhhhhhKK..',
      '....KKbbbbbbK...',
      'KK...KbBbbbbK...',
      'KhK..KohhhhoK...',
      'KooK.KohhhhoK...',
      '.KoooooooooooK..',
      '..KKKKOK..KOK...',
      '.....KKK..KKK...',
    ],
    jugPaso: [
      '...KK.....KK....',
      '..KOoK...KOoK...',
      '..KOOoK.KOOoK...',
      '..KoooooKooooK..',
      '.KoooooooooooK..',
      '.KoooKhoooKhoK..',
      '.KoooKKoooKKoK..',
      '.KooohhhhhhhhKK.',
      '..KoohhhhhhhKK..',
      '....KKbbbbbbK...',
      'KK...KbBbbbbK...',
      'KhK..KohhhhoK...',
      'KooK.KohhhhoK...',
      '.KoooooooooooK..',
      '..KKKKOKK.KOK...',
      '....KKK....KKK..',
    ],
    jugSalto: [
      '...KK.....KK....',
      '..KOoK...KOoK...',
      '..KOOoK.KOOoK...',
      '..KoooooKooooK..',
      '.KoooooooooooK..',
      '.KoooKhoooKhoK..',
      '.KoooKKoooKKoK..',
      '.KooohhhhhhhhKK.',
      '..KoohhhhhhhKK..',
      '....KKbbbbbbK...',
      'KhK..KbBbbbbK...',
      'KooK.KohhhhoK...',
      'KooK.KohhhhoK...',
      '.KoooooooooooK..',
      '..KKKKKOK.KOK...',
      '.......KK..KK...',
    ],
    casco: [
      '................',
      '................',
      '...kkkkkkkkk....',
      '..kyyyyyyyyykl..',
      '..kYYYYYYYYYkk..',
    ],
    ojon: [
      '................',
      '................',
      '................',
      '.....kkkkkk.....',
      '....kppppppk....',
      '...kppppppppk...',
      '..kppwwwwwwppk..',
      '..kpwwwkkwwwpk..',
      '..kpwwwkkwwwpk..',
      '..kppwwwwwwppk..',
      '..kppppppppppk..',
      '..kpPppppppPpk..',
      '...kppppppppk...',
      '....kkkkkkkk....',
      '....kfk..kfk....',
      '....kkk..kkk....',
    ],
    ojon2: [
      '................',
      '................',
      '................',
      '.....kkkkkk.....',
      '....kppppppk....',
      '...kppppppppk...',
      '..kppwwwwwwppk..',
      '..kpwwwkkwwwpk..',
      '..kpwwwkkwwwpk..',
      '..kppwwwwwwppk..',
      '..kppppppppppk..',
      '..kpPppppppPpk..',
      '...kppppppppk...',
      '....kkkkkkkk....',
      '...kfk....kfk...',
      '...kkk....kkk...',
    ],
    zumbo: [
      '................',
      '..ww........ww..',
      '.wwww......wwww.',
      '.wwwwkkkkkkwwww.',
      '..wwkyyyyyykww..',
      '....kyyyyyyk....',
      '...kyykyykyyk...',
      '...kyykyykyyk...',
      '...kyyyyyyyyk...',
      '...kkkkkkkkkk...',
      '...kyyyyyyyyk...',
      '...kkkkkkkkkk...',
      '....kyyyyyyk....',
      '.....kkkkkk.....',
      '................',
      '................',
    ],
    zumbo2: [
      '................',
      '................',
      '................',
      '.wwwwkkkkkkwwww.',
      'wwwwkyyyyyykwwww',
      '.ww.kyyyyyyk.ww.',
      '...kyykyykyyk...',
      '...kyykyykyyk...',
      '...kyyyyyyyyk...',
      '...kkkkkkkkkk...',
      '...kyyyyyyyyk...',
      '...kkkkkkkkkk...',
      '....kyyyyyyk....',
      '.....kkkkkk.....',
      '................',
      '................',
    ],
    pincho: [
      '................',
      '................',
      '....k..k..k.....',
      '...kgk.kgk.kgk..',
      '..kgggkgggkgggk.',
      '..kggggggggggck.',
      '.kgggggggggcccck',
      '.kgggggggggcwkck',
      '.kgggggggggcccck',
      '.kggggggggggccrk',
      '.kgggggggggggckk',
      '..kggggggggggk..',
      '...kkkkkkkkkk...',
      '...kfk....kfk...',
      '...kkk....kkk...',
      '................',
    ],
    pincho2: [
      '................',
      '................',
      '....k..k..k.....',
      '...kgk.kgk.kgk..',
      '..kgggkgggkgggk.',
      '..kggggggggggck.',
      '.kgggggggggcccck',
      '.kgggggggggcwkck',
      '.kgggggggggcccck',
      '.kggggggggggccrk',
      '.kgggggggggggckk',
      '..kggggggggggk..',
      '...kkkkkkkkkk...',
      '....kfk..kfk....',
      '....kkk..kkk....',
      '................',
    ],
    corazon: [
      '..kkk..kkk..',
      '.krrrkkrrrk.',
      'krwrrrrrrrrk',
      'krrrrrrrrrrk',
      'krrrrrrrrrrk',
      '.krrrrrrrrk.',
      '..krrrrrrk..',
      '...krrrrk...',
      '....krrk....',
      '.....kk.....',
    ],
    cascoItem: [
      '....kkkk....',
      '..kkyyyykk..',
      '.kyyyyyyyykl',
      '.kyyyyyyyykl',
      'kYYYYYYYYYYk',
      'kkkkkkkkkkkk',
    ],
  };
  const COLORES = {
    k: '#1d2433', K: '#2a1a12', o: '#f08a24', O: '#c4621a', h: '#fff3e2', B: '#25579e', b: '#3a7bd5', w: '#ffffff', m: '#1b6f66', r: '#e5483e', c: '#f6e7c1', f: '#7a4a2a',
    y: '#f4c430', Y: '#c48f12', l: '#fff6a8', p: '#9b5de5', P: '#6c3bb0', g: '#8a8f9c', s: '#c9ced8',
  };

  const cache = {};
  function lienzo(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  function sprite(nombre, espejo = false) {
    const k = nombre + (espejo ? '<' : '');
    if (cache[k]) return cache[k];
    const filas = SPR[nombre];
    const w = filas[0].length, h = filas.length;
    const c = lienzo(w, h), g = c.getContext('2d');
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const ch = filas[y][espejo ? w - 1 - x : x];
        if (ch === '.') continue;
        g.fillStyle = COLORES[ch];
        g.fillRect(x, y, 1, 1);
      }
    }
    cache[k] = c;
    return c;
  }

  // Ruido determinista para texturas
  const ruido = (x, y) => {
    let n = (x * 374761393 + y * 668265263) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };

  function casillaImg(mundo, c, var_) {
    const k = mundo + c + var_;
    if (cache[k]) return cache[k];
    const P = PAL[mundo];
    const cv = lienzo(T, T), g = cv.getContext('2d');
    const r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    if (c === '#') {
      if (mundo === 'castillo') {
        r(0, 0, T, T, P.tierra);
        g.fillStyle = P.tierra2;
        r(0, 7, T, 1, P.tierra2); r(0, 15, T, 1, P.tierra2);
        r(var_ % 2 ? 4 : 11, 0, 1, 7, P.tierra2); r(var_ % 2 ? 11 : 4, 8, 1, 7, P.tierra2);
        r(0, 0, T, 1, 'rgba(255,255,255,0.12)');
        if (var_ >= 2) { r(0, 0, T, 3, P.cesped); r(0, 3, T, 1, P.cesped2); }
      } else {
        r(0, 0, T, T, P.tierra);
        for (let i = 0; i < 7; i++) {
          const x = (ruido(i, var_ + 3) * 14) | 0, y = (ruido(var_ + 9, i) * 14) | 0;
          r(x, y, 2, 2, P.tierra2);
        }
        if (var_ >= 2) {
          r(0, 0, T, 4, P.cesped);
          for (let x = 0; x < T; x += 2) r(x, 4, 2, ((ruido(x, var_) * 3) | 0) + 1, P.cesped);
          r(0, 0, T, 1, 'rgba(255,255,255,0.25)');
          for (let x = 1; x < T; x += 4) r(x, 2, 1, 1, P.cesped2);
        }
      }
    } else if (c === 'X') {
      r(0, 0, T, T, P.piedra);
      r(0, 0, T, 2, 'rgba(255,255,255,0.28)'); r(0, 0, 2, T, 'rgba(255,255,255,0.18)');
      r(0, 14, T, 2, P.piedra2); r(14, 0, 2, T, P.piedra2);
      r(4, 4, 2, 2, P.piedra2); r(10, 9, 2, 2, P.piedra2);
      g.strokeStyle = 'rgba(0,0,0,0.35)'; g.strokeRect(0.5, 0.5, T - 1, T - 1);
    } else if (c === 'B') {
      const [a, b] = P.ladrillo;
      r(0, 0, T, T, b);
      for (let fy = 0; fy < 4; fy++) {
        const off = fy % 2 ? 4 : 0;
        for (let fx = -1; fx < 3; fx++) {
          const x = fx * 8 + off;
          r(x + 1, fy * 4 + 1, 7, 3, a);
          r(x + 1, fy * 4 + 1, 7, 1, 'rgba(255,255,255,0.22)');
        }
      }
    } else if (c === '?' || c === 'H' || c === '1') {
      r(0, 0, T, T, '#b47b14');
      r(1, 1, 14, 14, '#f4b632');
      r(1, 1, 14, 2, '#ffd86a'); r(1, 1, 2, 14, '#ffd86a');
      [[2, 2], [13, 2], [2, 13], [13, 13]].forEach(([x, y]) => r(x, y, 1, 1, '#8a5a0a'));
      const q = ['.kkk.', 'k...k', '...k.', '..k..', '.....', '..k..'];
      q.forEach((fila, y) => [...fila].forEach((ch, x) => {
        if (ch === 'k') { r(6 + x, 4 + y, 1, 1, '#fff4c8'); r(7 + x, 5 + y, 1, 1, '#9a6410'); }
      }));
      q.forEach((fila, y) => [...fila].forEach((ch, x) => { if (ch === 'k') r(6 + x, 4 + y, 1, 1, '#fff4c8'); }));
    } else if (c === 'U') {
      r(0, 0, T, T, '#6b4c2e');
      r(1, 1, 14, 14, '#a27a4e');
      r(1, 1, 14, 1, '#bb9363');
      [[3, 3], [12, 3], [3, 12], [12, 12]].forEach(([x, y]) => r(x, y, 1, 1, '#5b3d22'));
    } else if (c === '=') {
      r(0, 0, T, 6, P.madera);
      r(0, 0, T, 1, 'rgba(255,255,255,0.35)');
      r(0, 5, T, 1, 'rgba(0,0,0,0.35)');
      r(7, 1, 1, 4, 'rgba(0,0,0,0.2)');
    } else if (c === '^') {
      for (let i = 0; i < 2; i++) {
        const x0 = i * 8;
        for (let y = 0; y < 8; y++) {
          const w = Math.round((y + 1) * 0.5) * 2;
          r(x0 + 4 - w / 2, 8 + y, w, 1, y < 2 ? '#f2f4f8' : '#b8bfcc');
        }
        r(x0 + 4, 10, 1, 6, '#7c8494');
      }
    }
    cache[k] = cv;
    return cv;
  }

  function dibujarFondo(ctx, st, W) {
    const mundo = st.nivel.mundo, P = PAL[mundo];
    const grd = ctx.createLinearGradient(0, 0, 0, ALTO);
    grd.addColorStop(0, P.cielo[0]); grd.addColorStop(1, P.cielo[1]);
    ctx.fillStyle = grd; ctx.fillRect(0, 0, W, ALTO);
    const cam = st.camX;
    const rep = (par, paso, fn) => {
      const off = cam * par;
      const i0 = Math.floor(off / paso) - 1, i1 = Math.ceil((off + W) / paso) + 1;
      for (let i = i0; i <= i1; i++) fn(i * paso - off, i);
    };
    if (mundo === 'pradera') {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      rep(0.15, 140, (x, i) => {
        const y = 30 + ruido(i, 1) * 50;
        for (const [dx, dy, rx, ry] of [[0, 0, 22, 9], [14, -6, 14, 9], [-14, -2, 12, 7]]) {
          ctx.beginPath(); ctx.ellipse(x + dx, y + dy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
        }
      });
      ctx.fillStyle = '#9ad78a';
      rep(0.3, 170, (x, i) => { ctx.beginPath(); ctx.ellipse(x, ALTO - 30, 90 + ruido(i, 2) * 40, 70 + ruido(i, 3) * 30, 0, Math.PI, 0); ctx.fill(); });
      ctx.fillStyle = '#6fbf5a';
      rep(0.55, 120, (x, i) => { ctx.beginPath(); ctx.ellipse(x, ALTO - 28, 40 + ruido(i, 4) * 20, 22 + ruido(i, 5) * 10, 0, Math.PI, 0); ctx.fill(); });
    } else if (mundo === 'cueva') {
      ctx.fillStyle = '#231b30';
      rep(0.25, 60, (x, i) => {
        const h = 30 + ruido(i, 1) * 40;
        ctx.beginPath(); ctx.moveTo(x - 18, 0); ctx.lineTo(x, h); ctx.lineTo(x + 18, 0); ctx.fill();
        const h2 = 40 + ruido(i, 2) * 60;
        ctx.beginPath(); ctx.moveTo(x + 10, ALTO); ctx.lineTo(x + 30, ALTO - h2); ctx.lineTo(x + 50, ALTO); ctx.fill();
      });
      rep(0.4, 90, (x, i) => {
        const y = 60 + ruido(i, 3) * 110;
        const a = 0.35 + 0.25 * Math.sin(st.t * 2 + i);
        ctx.fillStyle = `rgba(95,214,198,${a})`;
        ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 3, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 3, y); ctx.fill();
      });
    } else if (mundo === 'bosque') {
      ctx.fillStyle = '#fff9d6';
      rep(0.05, 53, (x, i) => { if (ruido(i, 7) > 0.4) ctx.fillRect(x, 8 + ruido(i, 8) * 110, 1, 1); });
      ctx.fillStyle = '#fdf3c0';
      const lx = W * 0.78 - cam * 0.02;
      ctx.beginPath(); ctx.arc(lx, 44, 18, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(253,243,192,0.12)';
      ctx.beginPath(); ctx.arc(lx, 44, 30, 0, 7); ctx.fill();
      ctx.fillStyle = '#16294a';
      rep(0.3, 46, (x, i) => {
        const h = 90 + ruido(i, 1) * 50;
        ctx.beginPath(); ctx.moveTo(x - 20, ALTO); ctx.lineTo(x, ALTO - h); ctx.lineTo(x + 20, ALTO); ctx.fill();
      });
      ctx.fillStyle = '#10203a';
      rep(0.55, 70, (x, i) => {
        const h = 70 + ruido(i, 2) * 40;
        ctx.beginPath(); ctx.moveTo(x - 24, ALTO); ctx.lineTo(x, ALTO - h); ctx.lineTo(x + 24, ALTO); ctx.fill();
      });
      rep(0.7, 64, (x, i) => {
        const y = 100 + ruido(i, 4) * 90 + Math.sin(st.t * 1.5 + i) * 6;
        ctx.fillStyle = `rgba(230,255,120,${0.4 + 0.4 * Math.sin(st.t * 3 + i * 2)})`;
        ctx.fillRect(x + Math.sin(st.t + i) * 8, y, 2, 2);
      });
    } else if (mundo === 'castillo') {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      rep(0.35, 32, (x, i) => {
        for (let y = 0; y < ALTO; y += 12) ctx.fillRect(x + ((y / 12) % 2) * 16, y, 1, 12);
      });
      for (let y = 0; y < ALTO; y += 12) { ctx.fillRect(0, y, W, 1); }
      rep(0.35, 128, (x, i) => {
        const g = 0.5 + 0.2 * Math.sin(st.t * 4 + i);
        ctx.fillStyle = `rgba(255,120,40,${g})`;
        ctx.fillRect(x + 40, 60, 14, 26);
        ctx.beginPath(); ctx.arc(x + 47, 60, 7, Math.PI, 0); ctx.fill();
        ctx.fillStyle = '#1c080d'; ctx.fillRect(x + 46, 52, 2, 34); ctx.fillRect(x + 40, 72, 14, 2);
      });
    }
  }

  function dibujar(ctx, st) {
    const W = st.vista;
    const P = PAL[st.nivel.mundo];
    ctx.imageSmoothingEnabled = false;
    dibujarFondo(ctx, st, W);
    const cam = Math.round(st.camX);
    ctx.save();
    ctx.translate(-cam, 0);

    const x0 = Math.max(0, Math.floor(cam / T) - 1), x1 = Math.min(st.ancho - 1, Math.ceil((cam + W) / T) + 1);
    const t = st.t;
    const golpe = new Map(st.golpes.map((g) => [g.tx + ',' + g.ty, Math.sin((g.t / 0.16) * Math.PI) * 5]));
    for (let y = 0; y < FILAS; y++) {
      for (let x = x0; x <= x1; x++) {
        const c = st.mapa[y][x];
        if (c === ' ') continue;
        const px = x * T, py = y * T;
        if (c === 'o') {
          const f = Math.abs(Math.cos(t * 4 + x * 0.5));
          const w = Math.max(2, Math.round(10 * f));
          ctx.fillStyle = '#b8860b'; ctx.fillRect(px + 8 - w / 2, py + 2, w, 12);
          ctx.fillStyle = '#ffd43b'; ctx.fillRect(px + 8 - w / 2 + 1, py + 3, Math.max(1, w - 2), 10);
          if (w > 5) { ctx.fillStyle = '#fff3b0'; ctx.fillRect(px + 8 - w / 2 + 2, py + 4, 2, 6); }
          continue;
        }
        if (c === '*') {
          const dy = Math.sin(t * 3 + x) * 2;
          ctx.fillStyle = 'rgba(214,140,255,0.25)';
          ctx.beginPath(); ctx.arc(px + 8, py + 8 + dy, 9 + Math.sin(t * 5) * 1.5, 0, 7); ctx.fill();
          ctx.fillStyle = '#7b2fbf';
          ctx.beginPath(); ctx.moveTo(px + 8, py + 1 + dy); ctx.lineTo(px + 15, py + 7 + dy); ctx.lineTo(px + 8, py + 15 + dy); ctx.lineTo(px + 1, py + 7 + dy); ctx.fill();
          ctx.fillStyle = '#d68cff';
          ctx.beginPath(); ctx.moveTo(px + 8, py + 3 + dy); ctx.lineTo(px + 13, py + 7 + dy); ctx.lineTo(px + 8, py + 13 + dy); ctx.lineTo(px + 3, py + 7 + dy); ctx.fill();
          ctx.fillStyle = '#ffffff'; ctx.fillRect(px + 6, py + 5 + dy, 2, 2);
          continue;
        }
        if (c === '~') {
          const arriba = y > 0 && st.mapa[y - 1][x] === '~';
          ctx.fillStyle = P.liquido[1]; ctx.fillRect(px, py, T, T);
          if (!arriba) {
            ctx.fillStyle = P.liquido[0];
            for (let i = 0; i < T; i += 2) {
              const h = 3 + Math.round(Math.sin((px + i) * 0.35 + t * 4) * 1.5);
              ctx.fillRect(px + i, py + 6 - h + 2, 2, h + 2);
            }
            if (st.nivel.mundo === 'castillo') {
              ctx.fillStyle = 'rgba(255,240,150,0.7)';
              if (ruido(x, Math.floor(t * 2)) > 0.8) ctx.fillRect(px + 6, py + 10, 2, 2);
            }
          }
          continue;
        }
        let v = 0;
        if (c === '#') {
          const arriba = y > 0 ? st.mapa[y - 1][x] : ' ';
          v = (x + y) % 2 + (arriba !== '#' ? 2 : 0);
        }
        const dy = golpe.get(x + ',' + y) || 0;
        ctx.drawImage(casillaImg(st.nivel.mundo, c, v), px, py - dy);
        if ((c === '?' || c === 'H' || c === '1') && Math.sin(t * 3) > 0.6) {
          ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(px + 1, py + 1 - dy, 14, 14);
        }
      }
    }

    // Banderas de control
    for (const b of st.banderas) {
      ctx.fillStyle = '#d9d9d9'; ctx.fillRect(b.x + 7, b.y - 24, 2, 40);
      ctx.fillStyle = '#555'; ctx.fillRect(b.x + 5, b.y + 13, 6, 3);
      const ondea = Math.sin(t * 6) * 1.5;
      ctx.fillStyle = b.activa ? '#38d96b' : '#9aa0a8';
      ctx.beginPath(); ctx.moveTo(b.x + 9, b.y - 24); ctx.lineTo(b.x + 21, b.y - 19 + ondea); ctx.lineTo(b.x + 9, b.y - 13); ctx.fill();
    }

    // Meta
    if (st.meta) {
      const m = st.meta, arriba = m.yBase - m.alto;
      ctx.fillStyle = '#3a3f4b'; ctx.fillRect(m.x - 6, m.yBase - 8, 14, 8);
      ctx.fillStyle = '#e8edf2'; ctx.fillRect(m.x, arriba, 2, m.alto - 8);
      ctx.fillStyle = '#ffd43b'; ctx.beginPath(); ctx.arc(m.x + 1, arriba - 2, 3, 0, 7); ctx.fill();
      const fy = arriba + 4 + m.bandera * (m.alto - 30);
      const ondea = Math.sin(t * 6) * 2;
      ctx.fillStyle = '#ff6b3d';
      ctx.beginPath(); ctx.moveTo(m.x, fy); ctx.lineTo(m.x - 18, fy + 6 + ondea); ctx.lineTo(m.x, fy + 13); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillRect(m.x - 8, fy + 5, 3, 3);
    }

    // Plataformas
    for (const pl of st.plataformas) {
      if (pl.fase === 'oculta') continue;
      const sx = pl.fase === 'tiembla' ? Math.round(Math.sin(t * 60)) : 0;
      if (pl.tipo === 'v') {
        ctx.fillStyle = '#5a3d2a'; ctx.fillRect(pl.x + sx, pl.y, pl.w, pl.h);
        ctx.fillStyle = '#b98a5a'; ctx.fillRect(pl.x + sx + 1, pl.y + 1, pl.w - 2, pl.h - 3);
        ctx.fillStyle = '#5a3d2a';
        for (let i = 4; i < pl.w; i += 8) ctx.fillRect(pl.x + sx + i, pl.y + 2, 1, pl.h - 4);
      } else {
        ctx.fillStyle = '#2b2f3a'; ctx.fillRect(pl.x, pl.y, pl.w, pl.h);
        ctx.fillStyle = pl.tipo === 'm' ? '#ff9f43' : '#54a0ff';
        ctx.fillRect(pl.x + 1, pl.y + 1, pl.w - 2, pl.h - 3);
        ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(pl.x + 1, pl.y + 1, pl.w - 2, 1);
        ctx.fillStyle = '#2b2f3a';
        for (let i = 6; i < pl.w; i += 12) ctx.fillRect(pl.x + i, pl.y + 2, 2, 2);
      }
    }

    // Muelles
    for (const m of st.muelles) {
      const c = m.comp > 0 ? 4 : 0;
      ctx.fillStyle = '#3a3f4b'; ctx.fillRect(m.x, m.y + 8, m.w, 2);
      ctx.fillStyle = '#c9ced8';
      for (let i = 0; i < 3; i++) ctx.fillRect(m.x + 3 + (i % 2) * 2, m.y + 2 + c + i * (2 - c / 3), m.w - 8, 1);
      ctx.fillStyle = '#e5483e'; ctx.fillRect(m.x - 1, m.y + c, m.w + 2, 3);
    }

    // Objetos
    for (const it of st.items) {
      if (it.tipo === 'pop') {
        ctx.fillStyle = '#ffd43b'; ctx.fillRect(it.x + 2, it.y, 6, 12);
        ctx.fillStyle = '#fff3b0'; ctx.fillRect(it.x + 3, it.y + 2, 2, 7);
      } else {
        ctx.drawImage(sprite(it.tipo === 'casco' ? 'cascoItem' : 'corazon'), Math.round(it.x), Math.round(it.y + (it.tipo === 'casco' ? 6 : 2)));
      }
    }

    // Enemigos
    for (const e of st.enemigos) {
      if (!e.activo || e.oculta) continue;
      const ex = Math.round(e.x - 1), ey = Math.round(e.y - 2);
      if (e.tipo === 'l') {
        const r = 5 + Math.sin(t * 20) * 0.8;
        ctx.fillStyle = 'rgba(255,120,40,0.4)'; ctx.beginPath(); ctx.arc(e.x + 5, e.y + 5, r + 3, 0, 7); ctx.fill();
        ctx.fillStyle = '#ff8a1f'; ctx.beginPath(); ctx.arc(e.x + 5, e.y + 5, r, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff1a8'; ctx.beginPath(); ctx.arc(e.x + 4, e.y + 4, r * 0.45, 0, 7); ctx.fill();
        continue;
      }
      let nombre;
      const fr = Math.floor(e.t * 6) % 2;
      if (e.tipo === 'g') nombre = fr ? 'ojon2' : 'ojon';
      else if (e.tipo === 'p') nombre = fr ? 'pincho2' : 'pincho';
      else nombre = Math.floor(e.t * 14) % 2 ? 'zumbo2' : 'zumbo';
      const img = sprite(nombre, e.vx > 0 ? false : true);
      if (e.muerte === 'aplastado') {
        ctx.drawImage(img, 0, 3, 16, 13, ex, ey + 10, 16, 6);
      } else if (e.muerte === 'volteado') {
        ctx.save(); ctx.translate(ex, ey + 16); ctx.scale(1, -1); ctx.drawImage(img, 0, 0); ctx.restore();
      } else {
        ctx.drawImage(img, ex, ey);
      }
    }

    // Jugador
    const p = st.jug;
    const parpadeo = p.invul > 0 && Math.floor(p.invul * 14) % 2 === 0;
    if (!parpadeo) {
      const esp = p.dir < 0;
      const px = Math.round(p.x - 3), py = Math.round(p.y - 2);
      if (p.estado === 'muerto') {
        ctx.save(); ctx.translate(px, py + 16); ctx.scale(1, -1); ctx.drawImage(sprite('jug', esp), 0, 0); ctx.restore();
      } else {
        const enSuelo = p.suelo || p.sobre || (p.estado === 'meta');
        let nombre = 'jug';
        if (!enSuelo && p.estado !== 'meta') nombre = 'jugSalto';
        else if (Math.abs(p.vx) > 5 && Math.floor(p.paso / 7) % 2) nombre = 'jugPaso';
        ctx.drawImage(sprite(nombre, esp), px, py);
        if (p.casco) ctx.drawImage(sprite('casco', esp), px, py);
      }
    }

    // Partículas y textos
    for (const q of st.particulas) {
      ctx.globalAlpha = Math.max(0, 1 - q.t / q.vida);
      ctx.fillStyle = q.color; ctx.fillRect(Math.round(q.x), Math.round(q.y), q.tam, q.tam);
    }
    ctx.globalAlpha = 1;
    ctx.font = 'bold 8px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const tx of st.textos) {
      ctx.globalAlpha = Math.max(0, 1 - tx.t / 0.9);
      ctx.fillStyle = '#000'; ctx.fillText(tx.txt, tx.x + 9, tx.y + 1);
      ctx.fillStyle = '#fff'; ctx.fillText(tx.txt, tx.x + 8, tx.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // Oscuridad de la cueva
    if (st.nivel.mundo === 'cueva') {
      if (!cache.sombra || cache.sombra.width !== W) cache.sombra = lienzo(W, ALTO);
      const s = cache.sombra, g = s.getContext('2d');
      g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, W, ALTO);
      g.fillStyle = 'rgba(6,4,14,0.78)'; g.fillRect(0, 0, W, ALTO);
      g.globalCompositeOperation = 'destination-out';
      const luz = (x, y, r) => {
        const gr = g.createRadialGradient(x, y, r * 0.4, x, y, r);
        gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      };
      const r = (p.casco ? 150 : 100) + Math.sin(t * 3) * 2;
      const lx = p.x + 5 - cam + (p.casco ? p.dir * 24 : 0);
      luz(lx, p.y + 4, r);
      for (const b of st.banderas) if (b.activa) luz(b.x + 8 - cam, b.y - 10, 40);
      if (st.meta) luz(st.meta.x - cam, st.meta.yBase - 60, 60);
      for (let y = 0; y < FILAS; y++) for (let x = x0; x <= x1; x++) {
        const c = st.mapa[y][x];
        if (c === '*') luz(x * T + 8 - cam, y * T + 8, 26);
        else if (c === '?' || c === 'H' || c === '1') luz(x * T + 8 - cam, y * T + 8, 18);
      }
      ctx.drawImage(s, 0, 0);
    }
  }

  return { T, FILAS, ALTO, FIS, PAL, nuevaPartida, crearEstado, paso, dibujar, actualizarCamara, esSolido, sprite };
})();

if (typeof module !== 'undefined') module.exports = Motor;
