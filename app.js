'use strict';
/* Brinco · pantallas, controles, sonido, progreso, estadísticas y actualizaciones */

const CLAVE = 'brinco.datos';
const PASO = 1 / 120;
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

/* ---------- Datos guardados ---------- */

const datosIniciales = () => ({
  ajustes: { tema: 'auto', botones: 'normal', correrSiempre: false, sonido: true, vibracion: true },
  progreso: { desbloqueado: 1, niveles: NIVELES.map(() => ({ superado: 0, record: 0, mejorTiempo: null, gemas: 0 })) },
  stats: statsIniciales(),
});
function statsIniciales() {
  return { intentos: 0, superados: 0, sinVidas: 0, monedas: 0, enemigos: 0, saltos: 0, muertes: 0, tiempo: 0, intentosNivel: NIVELES.map(() => 0) };
}
function cargar() {
  const base = datosIniciales();
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE));
    if (!d) return base;
    return {
      ajustes: { ...base.ajustes, ...d.ajustes },
      progreso: {
        desbloqueado: d.progreso?.desbloqueado || 1,
        niveles: base.progreso.niveles.map((n, i) => ({ ...n, ...(d.progreso?.niveles?.[i] || {}) })),
      },
      stats: { ...base.stats, ...d.stats, intentosNivel: base.stats.intentosNivel.map((v, i) => d.stats?.intentosNivel?.[i] || 0) },
    };
  } catch { return base; }
}
let datos = cargar();
const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch { /* sin espacio */ } };

/* ---------- Tema ---------- */

const mqOscuro = matchMedia('(prefers-color-scheme: dark)');
function aplicarTema() {
  const t = datos.ajustes.tema;
  const oscuro = t === 'oscuro' || (t === 'auto' && mqOscuro.matches);
  document.documentElement.dataset.tema = oscuro ? 'oscuro' : 'claro';
}
mqOscuro.addEventListener?.('change', aplicarTema);
aplicarTema();

/* ---------- Navegación ---------- */

let actual = 'inicio';
function mostrar(id, empujar = true) {
  $$('.pantalla').forEach((p) => p.classList.toggle('activa', p.id === id));
  actual = id;
  if (empujar && id !== 'inicio') history.pushState({ p: id }, '');
  if (id === 'inicio') pintarInicio();
  if (id === 'niveles') pintarNiveles();
  if (id === 'estadisticas') pintarStats();
  if (id === 'ajustes') pintarAjustes();
  if (id === 'ayuda') pintarAyuda();
  if (id !== 'partida' && actualizacionPendiente) location.reload();
}
history.replaceState({ p: 'inicio' }, '');
window.addEventListener('popstate', () => {
  if (actual === 'partida') {
    if (juego.st && !juego.pausado && !juego.finMostrado) { pausar(); history.pushState({ p: 'partida' }, ''); }
    else salirDePartida(false);
    return;
  }
  if (actual !== 'inicio') mostrar('inicio', false);
});
$$('[data-ir]').forEach((b) => b.addEventListener('click', () => mostrar(b.dataset.ir)));
$$('[data-volver]').forEach((b) => b.addEventListener('click', () => history.back()));

/* ---------- Inicio ---------- */

function pintarLogo() {
  const c = $('#logo'), g = c.getContext('2d');
  g.clearRect(0, 0, 16, 16);
  g.drawImage(Motor.sprite('jug'), 0, 0);
}
function siguienteNivel() {
  const p = datos.progreso;
  const i = p.niveles.findIndex((n) => !n.superado);
  return i === -1 ? 0 : Math.min(i, p.desbloqueado - 1);
}
function pintarInicio() {
  const i = siguienteNivel();
  const algo = datos.progreso.niveles.some((n) => n.superado);
  $('#btnJugar').textContent = algo ? `▶ Jugar · Nivel ${i + 1}` : '▶ Jugar';
}
$('#btnJugar').addEventListener('click', () => empezarNivel(siguienteNivel()));

/* ---------- Niveles ---------- */

const gemasTexto = (mask) => [0, 1, 2].map((b) => (mask & (1 << b) ? '◆' : '◇')).join('');
const formatoTiempo = (s) => (s == null ? '—' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`);

function pintarNiveles() {
  const cont = $('#listaNiveles');
  cont.innerHTML = '';
  NIVELES.forEach((n, i) => {
    const p = datos.progreso.niveles[i];
    const bloqueado = i >= datos.progreso.desbloqueado;
    const b = document.createElement('button');
    b.className = `nivel m-${n.mundo}${bloqueado ? ' bloqueado' : ''}${p.superado ? ' superado' : ''}`;
    b.innerHTML = `<div><div class="num">${i + 1}</div><div class="nombre">${n.nombre}</div></div>
      <div class="datos"><div class="gemas">${gemasTexto(p.gemas)}</div>
      ${p.superado ? `Récord ${p.record.toLocaleString('es-ES')} · ${formatoTiempo(p.mejorTiempo)}` : bloqueado ? 'Supera el nivel anterior' : 'Sin superar'}</div>`;
    b.addEventListener('click', () => { if (!bloqueado) empezarNivel(i); });
    cont.appendChild(b);
  });
}

/* ---------- Sonido y vibración ---------- */

let audio = null;
function ctxAudio() {
  if (!datos.ajustes.sonido) return null;
  if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (audio.state === 'suspended') audio.resume();
  return audio;
}
function tono(notas, { tipo = 'square', dur = 0.08, vol = 0.07, desliz = 0 } = {}) {
  const a = ctxAudio(); if (!a) return;
  let t = a.currentTime;
  for (const f of notas) {
    const o = a.createOscillator(), g = a.createGain();
    o.type = tipo; o.frequency.setValueAtTime(f, t);
    if (desliz) o.frequency.exponentialRampToValueAtTime(Math.max(30, f * desliz), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
    t += dur * 0.9;
  }
}
function ruidoSonido(dur = 0.15, vol = 0.12, filtro = 1200) {
  const a = ctxAudio(); if (!a) return;
  const n = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = buf; f.type = 'lowpass'; f.frequency.value = filtro; g.gain.value = vol;
  s.connect(f).connect(g).connect(a.destination); s.start();
}
const SONIDOS = {
  salto: () => tono([280], { dur: 0.14, desliz: 2.2, vol: 0.05 }),
  moneda: () => tono([988, 1319], { dur: 0.07, vol: 0.05 }),
  pisar: () => tono([420], { tipo: 'triangle', dur: 0.12, desliz: 0.35, vol: 0.12 }),
  tope: () => tono([140], { dur: 0.06, vol: 0.06 }),
  romper: () => ruidoSonido(0.18, 0.2, 1600),
  aparece: () => tono([523, 659, 784], { dur: 0.06, vol: 0.05 }),
  casco: () => tono([523, 659, 784, 1047], { dur: 0.07, vol: 0.06 }),
  vida: () => tono([784, 988, 1175, 1568], { dur: 0.08, vol: 0.06 }),
  dano: () => tono([420], { tipo: 'sawtooth', dur: 0.28, desliz: 0.3, vol: 0.07 }),
  muerte: () => tono([660, 550, 440, 330, 220], { tipo: 'triangle', dur: 0.12, vol: 0.12 }),
  gema: () => tono([1047, 1319, 1568, 2093], { tipo: 'triangle', dur: 0.06, vol: 0.1 }),
  muelle: () => tono([200], { tipo: 'sine', dur: 0.22, desliz: 4.5, vol: 0.14 }),
  control: () => tono([659, 880], { tipo: 'triangle', dur: 0.1, vol: 0.1 }),
  meta: () => tono([523, 659, 784, 1047, 784, 1047], { tipo: 'triangle', dur: 0.13, vol: 0.12 }),
  cruje: () => ruidoSonido(0.12, 0.08, 500),
};
const VIBRA = { dano: 60, muerte: [80, 60, 120], gema: 25, romper: 20, pisar: 15, meta: [30, 40, 30] };
function vibrar(e) {
  if (!datos.ajustes.vibracion || !navigator.vibrate || !VIBRA[e]) return;
  try { navigator.vibrate(VIBRA[e]); } catch { /* sin vibración */ }
}

/* ---------- Controles ---------- */

const entrada = { izq: false, der: false, saltar: false, correr: false };
const teclas = { izq: false, der: false, saltar: false, correr: false };
const punteros = new Map();
let rects = null;
function medirBotones() {
  const r = (id) => { const b = $(id).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, r: b.width / 2 }; };
  rects = { izq: r('#bIzq'), der: r('#bDer'), saltar: r('#bSaltar'), correr: datos.ajustes.correrSiempre ? null : r('#bCorrer') };
}
function leerTactil() {
  const t = { izq: false, der: false, saltar: false, correr: false };
  if (!rects) medirBotones();
  const mitad = innerWidth / 2;
  for (const p of punteros.values()) {
    if (p.x < mitad) {
      const corte = (rects.izq.x + rects.der.x) / 2;
      if (p.x < corte) t.izq = true; else t.der = true;
    } else {
      const ds = Math.hypot(p.x - rects.saltar.x, p.y - rects.saltar.y);
      if (!rects.correr) { t.saltar = true; continue; }
      const dc = Math.hypot(p.x - rects.correr.x, p.y - rects.correr.y);
      const ambos = ds < rects.saltar.r * 1.35 && dc < rects.correr.r * 1.35;
      if (ambos) { t.saltar = true; t.correr = true; }
      else if (ds <= dc) t.saltar = true; else t.correr = true;
    }
  }
  return t;
}
function actualizarEntrada() {
  const t = leerTactil();
  entrada.izq = t.izq || teclas.izq;
  entrada.der = t.der || teclas.der;
  entrada.saltar = t.saltar || teclas.saltar;
  entrada.correr = datos.ajustes.correrSiempre || t.correr || teclas.correr;
  $('#bIzq').classList.toggle('on', entrada.izq);
  $('#bDer').classList.toggle('on', entrada.der);
  $('#bSaltar').classList.toggle('on', entrada.saltar);
  $('#bCorrer').classList.toggle('on', t.correr || teclas.correr);
}
const tactil = $('#tactil');
const ponPuntero = (e) => { punteros.set(e.pointerId, { x: e.clientX, y: e.clientY }); e.preventDefault(); ctxAudio(); };
tactil.addEventListener('pointerdown', (e) => { try { tactil.setPointerCapture(e.pointerId); } catch { /* sin captura */ } ponPuntero(e); });
tactil.addEventListener('pointermove', (e) => { if (punteros.has(e.pointerId)) ponPuntero(e); });
['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => tactil.addEventListener(t, (e) => punteros.delete(e.pointerId)));
tactil.addEventListener('contextmenu', (e) => e.preventDefault());

const MAPA_TECLAS = { ArrowLeft: 'izq', KeyA: 'izq', ArrowRight: 'der', KeyD: 'der', ArrowUp: 'saltar', Space: 'saltar', KeyW: 'saltar', KeyZ: 'saltar', ShiftLeft: 'correr', ShiftRight: 'correr', KeyX: 'correr' };
addEventListener('keydown', (e) => {
  if (actual !== 'partida') return;
  if (MAPA_TECLAS[e.code]) { teclas[MAPA_TECLAS[e.code]] = true; e.preventDefault(); ctxAudio(); }
  if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) { juego.pausado ? reanudar() : pausar(); }
});
addEventListener('keyup', (e) => { if (MAPA_TECLAS[e.code]) teclas[MAPA_TECLAS[e.code]] = false; });

/* ---------- Partida ---------- */

const lienzo = $('#lienzo');
const ctx = lienzo.getContext('2d');
const juego = { st: null, run: null, idx: 0, pausado: false, acum: 0, ultimo: 0, raf: 0, finMostrado: false, hud: {} };

function ajustarVista() {
  const w = innerWidth, h = innerHeight;
  const vista = Math.max(256, Math.min(640, Math.round((Motor.ALTO * w) / Math.max(1, h))));
  if (lienzo.width !== vista) lienzo.width = vista;
  lienzo.height = Motor.ALTO;
  if (juego.st) juego.st.vista = vista;
  rects = null;
}
addEventListener('resize', () => { ajustarVista(); if (actual === 'partida' && innerHeight > innerWidth && !juego.pausado && !juego.finMostrado) pausar(); });

function aplicarControles() {
  const c = $('#controles');
  c.classList.toggle('grande', datos.ajustes.botones === 'grande');
  c.classList.toggle('sin-correr', datos.ajustes.correrSiempre);
  rects = null;
}

function empezarNivel(i) {
  if (juego.st) cerrarIntento();
  juego.idx = i;
  juego.run = Motor.nuevaPartida(i);
  juego.st = Motor.crearEstado(NIVELES[i], juego.run);
  juego.pausado = false; juego.finMostrado = false; juego.acum = 0; juego.hud = {};
  datos.stats.intentos++; datos.stats.intentosNivel[i]++;
  guardar();
  if (actual !== 'partida') mostrar('partida'); else history.replaceState({ p: 'partida' }, '');
  ajustarVista(); aplicarControles();
  Motor.actualizarCamara(juego.st, 0, true);
  ocultarCapa();
  cartel(`Nivel ${i + 1}`, NIVELES[i].nombre);
  try { screen.orientation?.lock?.('landscape').catch(() => {}); } catch { /* no disponible */ }
  if (!juego.raf) { juego.ultimo = performance.now(); juego.raf = requestAnimationFrame(bucle); }
}

let cartelTimer = 0;
function cartel(n, t) {
  const c = $('#cartel');
  c.innerHTML = `<div class="n">${n}</div><div class="t">${t}</div>`;
  c.classList.remove('oculto');
  clearTimeout(cartelTimer);
  cartelTimer = setTimeout(() => c.classList.add('oculto'), 1700);
}

function bucle(ahora) {
  juego.raf = requestAnimationFrame(bucle);
  const dt = Math.min(0.1, (ahora - juego.ultimo) / 1000);
  juego.ultimo = ahora;
  const st = juego.st;
  if (!st || actual !== 'partida') { cancelAnimationFrame(juego.raf); juego.raf = 0; return; }
  actualizarEntrada();
  if (!juego.pausado && !juego.finMostrado) {
    juego.acum += dt;
    while (juego.acum >= PASO) {
      Motor.paso(juego.st, entrada, PASO);
      juego.acum -= PASO;
      for (const e of juego.st.eventos) { SONIDOS[e]?.(); vibrar(e); }
      juego.st.eventos.length = 0;
      if (juego.st.reiniciar) {
        juego.st = Motor.crearEstado(NIVELES[juego.idx], juego.run);
        ajustarVista();
        Motor.actualizarCamara(juego.st, 0, true);
        cartel(`Vidas: ${juego.run.vidas}`, NIVELES[juego.idx].nombre);
      }
      if (juego.st.fin) { finDeNivel(juego.st.fin); break; }
    }
  }
  Motor.dibujar(ctx, juego.st);
  pintarHud();
}

function pintarHud() {
  const st = juego.st, r = juego.run, h = juego.hud;
  const pon = (id, txt) => { if (h[id] !== txt) { h[id] = txt; $(id).innerHTML = txt; } };
  pon('#hVidas', `❤ ${r.vidas}`);
  pon('#hMonedas', `<i class="moneda"></i> ${r.monedas}`);
  pon('#hGemas', st.gemasNivel.map((k) => (r.gemas.has(k) ? '◆' : '◇')).join(''));
  pon('#hPuntos', r.puntos.toLocaleString('es-ES'));
  const t = Math.ceil(st.tiempo);
  pon('#hTiempo', `⏱ ${t}`);
  $('#hTiempo').classList.toggle('poco', t <= 30);
}

function pausar() {
  if (!juego.st || juego.finMostrado) return;
  juego.pausado = true;
  punteros.clear();
  mostrarCapa(`<h2>Pausa</h2><p class="sub">Nivel ${juego.idx + 1} · ${NIVELES[juego.idx].nombre}</p>
    <div class="botones col">
      <button class="btn principal" data-acc="seguir">Continuar</button>
      <button class="btn" data-acc="reiniciar">Reiniciar nivel</button>
      <button class="btn" data-acc="salir">Salir a niveles</button>
    </div>`);
}
function reanudar() {
  if (innerHeight > innerWidth) return;
  juego.pausado = false; juego.acum = 0; juego.ultimo = performance.now();
  ocultarCapa();
}
function mostrarCapa(html) {
  $('#capaPanel').innerHTML = html;
  $('#capa').classList.remove('oculto');
  $$('#capaPanel [data-acc]').forEach((b) => b.addEventListener('click', () => accion(b.dataset.acc)));
}
function ocultarCapa() { $('#capa').classList.add('oculto'); }
function accion(a) {
  if (a === 'seguir') reanudar();
  else if (a === 'reiniciar' || a === 'repetir') empezarNivel(juego.idx);
  else if (a === 'siguiente') empezarNivel(Math.min(NIVELES.length - 1, juego.idx + 1));
  else if (a === 'salir') salirDePartida(true);
}
$('#btnPausa').addEventListener('click', () => (juego.pausado ? reanudar() : pausar()));
$('#btnSalirGirar').addEventListener('click', () => salirDePartida(true));

function cerrarIntento() {
  const r = juego.run;
  if (!r || r.cerrado) return;
  r.cerrado = true;
  const s = datos.stats;
  s.monedas += r.monedasTot; s.enemigos += r.enemigos; s.saltos += r.saltos; s.muertes += r.muertes;
  s.tiempo += Math.round(r.tiempoJugado);
  guardar();
}

function salirDePartida(atras) {
  cerrarIntento();
  juego.st = null; juego.run = null;
  ocultarCapa(); punteros.clear();
  if (atras) { history.replaceState({ p: 'niveles' }, ''); mostrar('niveles', false); }
  else mostrar('niveles', true);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && actual === 'partida' && !juego.pausado && !juego.finMostrado) pausar();
});

function finDeNivel(fin) {
  juego.finMostrado = true;
  punteros.clear();
  const r = juego.run, st = juego.st, i = juego.idx;
  cerrarIntento();
  if (fin.tipo === 'gameover') {
    datos.stats.sinVidas++;
    guardar();
    mostrarCapa(`<h2>Sin vidas</h2><p class="sub">${NIVELES[i].nombre}</p>
      <div class="resumen"><span>Puntos</span><span>${r.puntos.toLocaleString('es-ES')}</span></div>
      <div class="botones"><button class="btn principal" data-acc="repetir">Reintentar</button><button class="btn" data-acc="salir">Niveles</button></div>`);
    return;
  }
  const p = datos.progreso.niveles[i];
  let mask = 0;
  st.gemasNivel.forEach((k, b) => { if (r.gemas.has(k)) mask |= 1 << b; });
  const record = r.puntos > p.record;
  const mejorT = p.mejorTiempo == null || fin.segundos < p.mejorTiempo;
  p.superado++;
  p.record = Math.max(p.record, r.puntos);
  if (mejorT) p.mejorTiempo = Math.round(fin.segundos * 10) / 10;
  p.gemas |= mask;
  datos.progreso.desbloqueado = Math.max(datos.progreso.desbloqueado, Math.min(NIVELES.length, i + 2));
  datos.stats.superados++;
  guardar();
  const ultimo = i === NIVELES.length - 1;
  const base = r.puntos - fin.altura - fin.tiempo;
  mostrarCapa(`<h2>${ultimo ? '¡Has completado Brinco!' : '¡Nivel superado!'}</h2>
    <p class="sub">${NIVELES[i].nombre} · ${formatoTiempo(fin.segundos)}</p>
    ${record ? '<div class="record">★ Nuevo récord</div>' : ''}
    <div class="gemas-grande">${gemasTexto(mask)}</div>
    <div class="resumen">
      <span>Recorrido</span><span>${base.toLocaleString('es-ES')}</span>
      <span>Altura en el mástil</span><span>${fin.altura.toLocaleString('es-ES')}</span>
      <span>Tiempo sobrante</span><span>${fin.tiempo.toLocaleString('es-ES')}</span>
      <span class="tot">Total</span><span class="tot">${r.puntos.toLocaleString('es-ES')}</span>
    </div>
    <div class="botones">
      ${ultimo ? '' : '<button class="btn principal" data-acc="siguiente">Siguiente</button>'}
      <button class="btn" data-acc="repetir">Repetir</button>
      <button class="btn" data-acc="salir">Niveles</button>
    </div>`);
}

/* ---------- Estadísticas ---------- */

function pintarStats() {
  const s = datos.stats, p = datos.progreso;
  const gemas = p.niveles.reduce((n, l) => n + [0, 1, 2].filter((b) => l.gemas & (1 << b)).length, 0);
  const h = Math.floor(s.tiempo / 3600), m = Math.floor((s.tiempo % 3600) / 60);
  const items = [
    [`${p.niveles.filter((l) => l.superado).length} / ${NIVELES.length}`, 'Niveles superados'],
    [`${gemas} / ${NIVELES.length * 3}`, 'Gemas'],
    [s.intentos, 'Partidas'],
    [s.superados, 'Metas alcanzadas'],
    [s.monedas.toLocaleString('es-ES'), 'Monedas'],
    [s.enemigos.toLocaleString('es-ES'), 'Enemigos derrotados'],
    [s.saltos.toLocaleString('es-ES'), 'Saltos'],
    [s.muertes, 'Vidas perdidas'],
    [s.sinVidas, 'Partidas sin vidas'],
    [h ? `${h} h ${m} min` : `${m} min`, 'Tiempo jugado'],
  ];
  $('#statsTotales').innerHTML = items.map(([v, e]) => `<div class="tarjeta"><div class="v">${v}</div><div class="e">${e}</div></div>`).join('');
  $('#statsNiveles').innerHTML = `<tr><th>Nivel</th><th>Partidas</th><th>Superado</th><th>Récord</th><th>Mejor tiempo</th><th>Gemas</th></tr>` +
    NIVELES.map((n, i) => {
      const l = p.niveles[i];
      return `<tr><td>${i + 1} · ${n.nombre}</td><td class="num">${s.intentosNivel[i]}</td><td class="num">${l.superado}</td>
        <td class="num">${l.record.toLocaleString('es-ES')}</td><td class="num">${formatoTiempo(l.mejorTiempo)}</td><td>${gemasTexto(l.gemas)}</td></tr>`;
    }).join('');
}
$('#btnBorrarStats').addEventListener('click', () => {
  if (!confirm('¿Borrar las estadísticas? El progreso y los récords se mantienen.')) return;
  datos.stats = statsIniciales(); guardar(); pintarStats();
});

/* ---------- Ajustes ---------- */

function pintarAjustes() {
  const a = datos.ajustes;
  $$('.segmentos').forEach((s) => s.querySelectorAll('button').forEach((b) => b.classList.toggle('sel', a[s.dataset.ajuste] === b.dataset.valor)));
  $$('input[data-ajuste]').forEach((i) => { i.checked = !!a[i.dataset.ajuste]; });
}
$$('.segmentos').forEach((s) => s.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
  datos.ajustes[s.dataset.ajuste] = b.dataset.valor; guardar(); aplicarTema(); aplicarControles(); pintarAjustes();
})));
$$('input[data-ajuste]').forEach((i) => i.addEventListener('change', () => {
  datos.ajustes[i.dataset.ajuste] = i.checked; guardar(); aplicarControles();
  if (i.dataset.ajuste === 'sonido' && i.checked) SONIDOS.moneda();
  if (i.dataset.ajuste === 'vibracion' && i.checked) vibrar('gema');
}));
$('#btnBorrarTodo').addEventListener('click', () => {
  if (!confirm('¿Borrar todo el progreso, los récords y las estadísticas? Los ajustes se mantienen.')) return;
  const a = datos.ajustes;
  datos = datosIniciales(); datos.ajustes = a; guardar(); pintarAjustes();
});

/* ---------- Ayuda ---------- */

function pintarAyuda() {
  const cont = $('#leyendaEnemigos');
  if (cont.childElementCount) return;
  const lista = [
    ['ojon', '<b>Ojón:</b> camina sin mirar. Salta encima para derrotarlo.'],
    ['zumbo', '<b>Zumbo:</b> vuela arriba y abajo. También se puede pisar.'],
    ['pincho', '<b>Pinchudo:</b> no se puede pisar. Salta por encima o rómpele el suelo con un golpe desde abajo.'],
  ];
  for (const [s, t] of lista) {
    const d = document.createElement('div');
    const c = document.createElement('canvas'); c.width = 16; c.height = 16;
    c.getContext('2d').drawImage(Motor.sprite(s, true), 0, 0);
    const p = document.createElement('p'); p.innerHTML = t;
    d.append(c, p); cont.appendChild(d);
  }
  const d = document.createElement('div');
  d.innerHTML = '<canvas width="16" height="16"></canvas><p><b>Chispas:</b> saltan de la lava del castillo. Ni se pisan ni se rompen: espera a que bajen.</p>';
  const g = d.querySelector('canvas').getContext('2d');
  g.fillStyle = '#ff8a1f'; g.beginPath(); g.arc(8, 8, 6, 0, 7); g.fill();
  g.fillStyle = '#fff1a8'; g.beginPath(); g.arc(7, 7, 2.5, 0, 7); g.fill();
  cont.appendChild(d);
}

/* ---------- Versión y actualizaciones ---------- */

let actualizacionPendiente = false;
async function mostrarVersion() {
  try {
    const k = (await caches.keys()).filter((n) => n.startsWith('brinco-')).sort().pop();
    const v = k ? k.replace('brinco-', '') : '';
    $('#versionInicio').textContent = v ? `Versión ${v}` : '';
    $('#versionAjustes').textContent = v ? `Brinco · versión ${v}` : '';
  } catch { /* sin caché */ }
}
if ('serviceWorker' in navigator) {
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((reg) => { reg.update?.(); }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!habia) { mostrarVersion(); return; }
    if (actual === 'partida') actualizacionPendiente = true;
    else location.reload();
  });
}

pintarLogo();
pintarInicio();
mostrarVersion();
setTimeout(mostrarVersion, 1500);
