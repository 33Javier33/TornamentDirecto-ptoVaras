const MAX_ASIENTOS = 10;
const CLAVE_GUARDADO = 'torneo_holdem_es_v1';
const CLAVE_RESPALDO = 'torneo_holdem_es_respaldo_v1';

const NIVELES_INICIALES = [
  { minutos: 15, ciegaMenor: 100, ciegaMayor: 200, ante: 0 },
  { minutos: 15, ciegaMenor: 200, ciegaMayor: 400, ante: 0 },
  { minutos: 20, ciegaMenor: 300, ciegaMayor: 600, ante: 100 },
  { minutos: 20, ciegaMenor: 500, ciegaMayor: 1000, ante: 100 },
  { minutos: 30, ciegaMenor: 1000, ciegaMayor: 2000, ante: 200 },
  { minutos: 30, ciegaMenor: 2000, ciegaMayor: 4000, ante: 500 }
];

const DENOMINACIONES_INICIALES = [
  { color: '#15803d', valor: 25 },
  { color: '#1f2937', valor: 100 },
  { color: '#7e22ce', valor: 500 },
  { color: '#eab308', valor: 1000 },
  { color: '#dc2626', valor: 5000 }
];

const MODO_TV = location.hash === '#tv';

let estado = cargarEstado();
let enMarcha = false;
let idTemporizador = null;
let ultimaHoraGuardado = '';

function clonar(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function estadoInicial() {
  return {
    jugadores: [],
    mesas: [],
    niveles: clonar(NIVELES_INICIALES),
    denominaciones: clonar(DENOMINACIONES_INICIALES),
    conteo: {},
    conteos: [],
    nivelActual: 0,
    segundosRestantes: NIVELES_INICIALES[0].minutos * 60
  };
}

function formatearFechaHora(fecha = new Date()) {
  const dd = String(fecha.getDate()).padStart(2, '0');
  const mm = String(fecha.getMonth() + 1).padStart(2, '0');
  const yyyy = fecha.getFullYear();
  const hh = String(fecha.getHours()).padStart(2, '0');
  const min = String(fecha.getMinutes()).padStart(2, '0');
  return `${dd}-${mm}-${yyyy} ${hh}:${min}`;
}

function actualizarIndicadorGuardado(texto, esError = false) {
  const el = document.getElementById('save-status');
  if (!el) return;
  el.style.color = esError ? 'var(--danger)' : 'var(--accent)';
  el.innerHTML = `<span class="save-dot" style="background:${esError ? 'var(--danger)' : 'var(--accent)'}"></span><span>${escapar(texto)}</span>`;
}

// Completa lo que falte en torneos guardados con versiones anteriores
function normalizar(datos) {
  const e = { ...estadoInicial(), ...datos };
  e.jugadores.forEach(j => {
    if (j.entregadas === undefined) j.entregadas = 10000 * (1 + Number(j.recompras || 0));
  });
  return e;
}

function cargarEstado() {
  const fuentes = [
    () => localStorage.getItem(CLAVE_GUARDADO),
    () => sessionStorage.getItem(CLAVE_RESPALDO)
  ];

  for (const leer of fuentes) {
    try {
      const crudo = leer();
      if (!crudo) continue;
      const datos = JSON.parse(crudo);
      if (datos && typeof datos === 'object') {
        return normalizar(datos);
      }
    } catch {}
  }
  return estadoInicial();
}

function guardar() {
  // La pantalla de TV lee estos datos para saber si el reloj corre
  estado.enMarcha = enMarcha;
  if (!enMarcha) estado.finNivel = null;
  const payload = JSON.stringify(estado);
  let okLocal = false;

  try {
    localStorage.setItem(CLAVE_GUARDADO, payload);
    okLocal = true;
  } catch {}

  try {
    sessionStorage.setItem(CLAVE_RESPALDO, payload);
  } catch {}

  ultimaHoraGuardado = formatearFechaHora();
  if (okLocal) {
    actualizarIndicadorGuardado(`Guardado en navegador • ${ultimaHoraGuardado}`);
  } else {
    actualizarIndicadorGuardado(`Guardado en sesión (revisa permisos del navegador) • ${ultimaHoraGuardado}`, true);
  }
}

function nuevoId() {
  return Math.random().toString(36).slice(2, 9);
}

function formatoNumero(n) {
  return Number(n || 0).toLocaleString('es-CL');
}

function sonarAviso() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 880;
    osc.connect(ctx.destination);
    osc.start();
    setTimeout(() => { osc.stop(); ctx.close(); }, 450);
  } catch {}
}

// Advertencias: devuelve true solo si se acepta. Si se indica una palabra, hay que escribirla.
function confirmar(titulo, texto, aceptar = 'Aceptar', palabra = '') {
  const dialogo = document.getElementById('dialogo');
  const campo = document.getElementById('dialogo-palabra');
  const btnAceptar = document.getElementById('dialogo-aceptar');
  document.getElementById('dialogo-titulo').textContent = titulo;
  document.getElementById('dialogo-texto').textContent = texto;
  btnAceptar.textContent = aceptar;
  document.getElementById('dialogo-cancelar').hidden = false;
  campo.hidden = !palabra;
  campo.value = '';
  btnAceptar.disabled = Boolean(palabra);
  campo.oninput = () => { btnAceptar.disabled = campo.value.trim().toUpperCase() !== palabra; };
  dialogo.returnValue = '';
  dialogo.showModal();
  (palabra ? campo : document.getElementById('dialogo-cancelar')).focus();
  return new Promise(resolver => {
    dialogo.addEventListener('close', () => resolver(dialogo.returnValue === 'si'), { once: true });
  });
}

// Pide datos en una ventana; devuelve un objeto con los valores o null si se cancela
function pedirDatos(titulo, campos) {
  const dialogo = document.getElementById('dialogo-datos');
  document.getElementById('datos-titulo').textContent = titulo;
  const contenedor = document.getElementById('datos-campos');
  contenedor.innerHTML = campos.map(c => `
    <div class="field">
      <label for="dato-${c.id}">${escapar(c.etiqueta)}</label>
      <input id="dato-${c.id}" type="${c.tipo || 'text'}" value="${escapar(c.valor ?? '')}" ${c.tipo === 'number' ? 'min="0" step="1"' : 'maxlength="200"'} ${c.obligatorio ? 'required' : ''} />
    </div>
  `).join('');
  dialogo.returnValue = '';
  dialogo.showModal();
  contenedor.querySelector('input').focus();
  return new Promise(resolver => {
    dialogo.addEventListener('close', () => {
      if (dialogo.returnValue !== 'si') return resolver(null);
      resolver(Object.fromEntries(campos.map(c => {
        const v = document.getElementById(`dato-${c.id}`).value.trim();
        return [c.id, c.tipo === 'number' ? Math.max(0, Number(v) || 0) : v];
      })));
    }, { once: true });
  });
}

document.getElementById('datos-cancelar').addEventListener('click', () => document.getElementById('dialogo-datos').close(''));

function avisar(titulo, texto) {
  const respuesta = confirmar(titulo, texto, 'Entendido');
  document.getElementById('dialogo-cancelar').hidden = true;
  document.getElementById('dialogo-aceptar').focus();
  return respuesta;
}

// Breaks: son filas de la estructura de niveles con descanso = true
function etiquetaNivel(niveles, i) {
  if (niveles[i]?.descanso) return 'BREAK';
  const numero = niveles.slice(0, i + 1).filter(n => !n.descanso).length;
  return `Nivel ${numero} de ${niveles.filter(n => !n.descanso).length}`;
}

// Nivel con ciegas que se juega en la posición i, o el que viene si i es un break
function nivelDeJuego(niveles, i) {
  return niveles.slice(i).find(n => !n.descanso)
    || niveles.filter(n => !n.descanso).pop()
    || NIVELES_INICIALES[0];
}

function describirNivel(n) {
  if (!n) return 'Último nivel';
  if (n.descanso) return `Break de ${n.minutos} min`;
  return `${formatoNumero(n.ciegaMenor)} / ${formatoNumero(n.ciegaMayor)}${n.ante ? ` • Ante ${formatoNumero(n.ante)}` : ''}`;
}

// Último break alcanzado al que todavía le falta el conteo
function breakSinConteo() {
  const ultimo = estado.niveles.slice(0, estado.nivelActual + 1).filter(n => n.descanso).pop();
  if (!ultimo || ultimo.conteoOmitido) return null;
  return estado.conteos.some(c => c.breakId === ultimo.id) ? null : ultimo;
}

function relojAvanzado() {
  return estado.segundosRestantes < (estado.niveles[estado.nivelActual]?.minutos || 15) * 60;
}

function abrirPestana(nombre) {
  document.querySelector(`.tab-btn[data-tab="${nombre}"]`).click();
}

// Pestañas
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('view-' + btn.dataset.tab).classList.add('active');
    dibujar();
  });
});

// Reloj
// finNivel es la hora exacta en que termina el nivel: así el reloj no se
// atrasa si el navegador frena la ventana del director mientras está oculta.
function fijarSegundos(segundos) {
  estado.segundosRestantes = segundos;
  estado.finNivel = Date.now() + segundos * 1000;
}

function calcularReloj(e) {
  let nivel = e.nivelActual;
  let fin = e.finNivel;
  if (!e.enMarcha || !fin) return { nivel, fin, segundos: e.segundosRestantes, terminado: false };
  const ahora = Date.now();
  while (fin <= ahora) {
    if (nivel + 1 >= e.niveles.length) return { nivel, fin, segundos: 0, terminado: true };
    nivel += 1;
    fin += (e.niveles[nivel].minutos || 15) * 60000;
  }
  return { nivel, fin, segundos: Math.ceil((fin - ahora) / 1000), terminado: false };
}

function latido() {
  if (!enMarcha) return;
  const r = calcularReloj(estado);
  const cambioNivel = r.nivel !== estado.nivelActual;
  estado.nivelActual = r.nivel;
  estado.finNivel = r.fin;
  estado.segundosRestantes = r.segundos;
  if (r.terminado) {
    enMarcha = false;
    clearInterval(idTemporizador);
    idTemporizador = null;
  }
  guardar();
  if (cambioNivel || r.terminado) {
    sonarAviso();
    dibujar();
  } else {
    dibujarReloj();
  }
}

function siguienteNivel(autoIniciar = false) {
  if (estado.nivelActual + 1 < estado.niveles.length) {
    estado.nivelActual += 1;
  } else {
    enMarcha = false;
    clearInterval(idTemporizador);
    idTemporizador = null;
    guardar();
    dibujarReloj();
    return;
  }
  fijarSegundos((estado.niveles[estado.nivelActual].minutos || 15) * 60);
  enMarcha = autoIniciar;
  guardar();
  dibujar();
}

document.getElementById('btn-start').addEventListener('click', () => {
  if (enMarcha) latido();
  enMarcha = !enMarcha;
  if (enMarcha) fijarSegundos(estado.segundosRestantes);
  if (enMarcha && !idTemporizador) {
    idTemporizador = setInterval(latido, 1000);
  } else if (!enMarcha && idTemporizador) {
    clearInterval(idTemporizador);
    idTemporizador = null;
  }
  guardar();
  dibujarReloj();
});

document.getElementById('btn-next').addEventListener('click', async () => {
  const pendiente = breakSinConteo() && estado.niveles[estado.nivelActual].descanso;
  if (pendiente) {
    if (!await confirmar('Falta contar las fichas', 'Todavía no guardas el conteo de fichas de este break. ¿Terminar el break de todas formas?', 'Terminar break')) return;
  } else if (relojAvanzado() || estado.nivelActual + 1 >= estado.niveles.length) {
    if (!await confirmar('¿Pasar al siguiente nivel?', 'Se perderá el tiempo que queda del nivel actual.', 'Pasar de nivel')) return;
  }
  siguienteNivel(enMarcha);
});

document.getElementById('btn-reset-clock').addEventListener('click', async () => {
  if (relojAvanzado() && !await confirmar('¿Reiniciar el nivel?', 'El reloj volverá al tiempo completo de este nivel.', 'Reiniciar nivel')) return;
  const lvl = estado.niveles[estado.nivelActual] || { minutos: 15 };
  fijarSegundos((lvl.minutos || 15) * 60);
  guardar();
  dibujarReloj();
});

document.querySelectorAll('[data-min]').forEach(btn => {
  btn.addEventListener('click', async () => {
    const mins = Number(btn.dataset.min);
    if (relojAvanzado() && !await confirmar('¿Cambiar la duración?', `El reloj de este nivel empezará de nuevo en ${mins} minutos.`, 'Cambiar')) return;
    if (estado.niveles[estado.nivelActual]) {
      estado.niveles[estado.nivelActual].minutos = mins;
    }
    fijarSegundos(mins * 60);
    guardar();
    dibujar();
  });
});

// Jugadores
document.getElementById('form-player').addEventListener('submit', e => {
  e.preventDefault();
  const nombre = document.getElementById('p-name').value.trim();
  const fichas = Math.max(0, Number(document.getElementById('p-stack').value) || 0);
  if (!nombre) return;
  const jugador = { id: nuevoId(), nombre, fichas, entregadas: fichas, recompras: 0, activo: true };
  estado.jugadores.push(jugador);
  document.getElementById('p-name').value = '';
  asignarActivosAMesas();
  guardar();
  dibujar();
  if (nubeConectada && document.getElementById('p-nube').checked) guardarJugadorComoCliente(jugador);
});

document.getElementById('btn-demo-20').addEventListener('click', async () => {
  if (estado.jugadores.length && !await confirmar('¿Cargar 20 jugadores de prueba?', `Ya hay ${estado.jugadores.length} jugadores inscritos. Se agregarán 20 más y se sortearán de nuevo todas las mesas.`, 'Cargar 20')) return;
  for (let i = 1; i <= 20; i++) {
    estado.jugadores.push({
      id: nuevoId(),
      nombre: `Jugador ${String(i).padStart(2, '0')}`,
      fichas: 10000,
      entregadas: 10000,
      recompras: 0,
      activo: true
    });
  }
  balancearMesas(true);
  guardar();
  dibujar();
});

document.getElementById('btn-exportar').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(estado, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `torneo-holdem-${formatearFechaHora().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById('input-importar').addEventListener('change', e => {
  const archivo = e.target.files?.[0];
  if (!archivo) return;
  const lector = new FileReader();
  lector.onload = async () => {
    try {
      const datos = JSON.parse(String(lector.result || '{}'));
      if (!Array.isArray(datos.jugadores) || !Array.isArray(datos.niveles)) {
        avisar('Archivo no válido', 'El archivo JSON no tiene una estructura de torneo válida.');
        return;
      }
      if (estado.jugadores.length && !await confirmar('¿Reemplazar el torneo actual?', `Se perderán los datos actuales (${estado.jugadores.length} jugadores, mesas, niveles y conteos) y se usarán los del archivo.\nSi los necesitas, cancela y exporta un respaldo primero.`, 'Reemplazar')) return;
      enMarcha = false;
      clearInterval(idTemporizador);
      idTemporizador = null;
      estado = normalizar(datos);
      claveConteo = '';
      guardar();
      dibujar();
    } catch {
      avisar('Archivo no válido', 'No se pudo leer el archivo JSON.');
    }
  };
  lector.readAsText(archivo);
  e.target.value = '';
});

document.getElementById('btn-wipe').addEventListener('click', async () => {
  if (!await confirmar('¿Borrar todo el torneo?', `Se borrarán ${estado.jugadores.length} jugadores, las mesas, los niveles, las fichas y los conteos. No se puede deshacer: exporta un respaldo antes si lo necesitas.\n\nEscribe BORRAR para confirmar.`, 'Borrar todo', 'BORRAR')) return;
  enMarcha = false;
  clearInterval(idTemporizador);
  idTemporizador = null;
  estado = estadoInicial();
  claveConteo = '';
  try {
    localStorage.removeItem(CLAVE_GUARDADO);
    sessionStorage.removeItem(CLAVE_RESPALDO);
  } catch {}
  guardar();
  dibujar();
});

// Mesas (máx. 10)
function balancearMesas(mezclar = false) {
  const idsActivos = estado.jugadores.filter(j => j.activo).map(j => j.id);
  if (mezclar) {
    for (let i = idsActivos.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [idsActivos[i], idsActivos[j]] = [idsActivos[j], idsActivos[i]];
    }
  }
  const totalMesas = Math.max(idsActivos.length ? 1 : 0, Math.ceil(idsActivos.length / MAX_ASIENTOS));
  const mesas = Array.from({ length: totalMesas }, (_, i) => ({ id: i + 1, asientos: [] }));

  let idx = 0;
  while (idx < idsActivos.length) {
    for (let m = 0; m < totalMesas && idx < idsActivos.length; m++) {
      if (mesas[m].asientos.length < MAX_ASIENTOS) {
        mesas[m].asientos.push(idsActivos[idx++]);
      }
    }
  }
  estado.mesas = mesas;
}

function asignarActivosAMesas() {
  const setActivos = new Set(estado.jugadores.filter(j => j.activo).map(j => j.id));
  const sentados = new Set();
  estado.mesas.forEach(m => {
    m.asientos = m.asientos.filter(id => setActivos.has(id));
    m.asientos.forEach(id => sentados.add(id));
  });
  const sinMesa = [...setActivos].filter(id => !sentados.has(id));

  sinMesa.forEach(id => {
    let destino = estado.mesas.find(m => m.asientos.length < MAX_ASIENTOS);
    if (!destino) {
      destino = { id: estado.mesas.length + 1, asientos: [] };
      estado.mesas.push(destino);
    }
    destino.asientos.push(id);
  });
  estado.mesas = estado.mesas.filter(m => m.asientos.length > 0);
}

document.getElementById('btn-balance').addEventListener('click', async () => {
  if (estado.mesas.length && !await confirmar('¿Sortear las mesas de nuevo?', 'Todos los jugadores cambiarán de mesa y de asiento. La distribución actual se perderá.', 'Sortear')) return;
  balancearMesas(true);
  guardar();
  dibujar();
});

// Niveles
document.getElementById('btn-add-level').addEventListener('click', () => {
  const ultimo = estado.niveles.filter(n => !n.descanso).pop() || { minutos: 20, ciegaMenor: 1000, ciegaMayor: 2000, ante: 200 };
  estado.niveles.push({
    minutos: ultimo.minutos,
    ciegaMenor: ultimo.ciegaMenor * 2,
    ciegaMayor: ultimo.ciegaMayor * 2,
    ante: ultimo.ante * 2
  });
  guardar();
  dibujar();
});

function mesaDeJugador(jugadorId) {
  const m = estado.mesas.find(mesa => mesa.asientos.includes(jugadorId));
  return m ? `Mesa ${m.id}` : '—';
}

function dibujarReloj() {
  const lvl = nivelDeJuego(estado.niveles, estado.nivelActual);
  const sig = estado.niveles[estado.nivelActual + 1];
  const min = Math.floor(estado.segundosRestantes / 60);
  const seg = estado.segundosRestantes % 60;
  const relojEl = document.getElementById('clock');
  relojEl.textContent = `${String(min).padStart(2, '0')}:${String(seg).padStart(2, '0')}`;
  relojEl.classList.toggle('alert', estado.segundosRestantes <= 60 && estado.segundosRestantes > 0);

  document.getElementById('lvl-tag').textContent =
    `${etiquetaNivel(estado.niveles, estado.nivelActual)} • ${enMarcha ? 'EN JUEGO' : 'EN PAUSA'}`;
  document.getElementById('b-sb').textContent = formatoNumero(lvl.ciegaMenor);
  document.getElementById('b-bb').textContent = formatoNumero(lvl.ciegaMayor);
  document.getElementById('b-ante').textContent = formatoNumero(lvl.ante);
  document.getElementById('b-next').textContent = describirNivel(sig);
  document.getElementById('btn-start').textContent = enMarcha ? 'Pausar' : 'Iniciar';
  dibujarAvisoBreak();
}

function dibujarAvisoBreak() {
  const pendiente = breakSinConteo();
  const aviso = document.getElementById('aviso-break');
  aviso.hidden = !pendiente;
  if (!pendiente) return;
  const enBreak = estado.niveles[estado.nivelActual] === pendiente;
  aviso.classList.toggle('atrasado', !enBreak);
  document.getElementById('aviso-break-titulo').textContent = enBreak
    ? 'BREAK: hay que contar las fichas de los participantes'
    : 'El break terminó sin el conteo de fichas';
  document.getElementById('aviso-break-texto').textContent = enBreak
    ? 'Guarda el conteo antes de que termine el break.'
    : 'Haz el conteo lo antes posible para mantener el control del torneo.';
}

document.getElementById('btn-ir-conteo').addEventListener('click', () => abrirPestana('conteo'));

document.getElementById('btn-omitir-conteo').addEventListener('click', async () => {
  const pendiente = breakSinConteo();
  if (!pendiente || !await confirmar('¿Omitir este conteo?', 'No quedará registro del control de fichas de este break.', 'Omitir conteo')) return;
  pendiente.conteoOmitido = true;
  guardar();
  dibujar();
});

// Conteo de fichas
let claveConteo = '';

function jugadoresPorMesa() {
  return estado.mesas.flatMap(m => m.asientos.map(id => estado.jugadores.find(j => j.id === id))).filter(j => j?.activo);
}

function resumenConteo() {
  const jugadores = jugadoresPorMesa();
  const contados = jugadores.filter(j => estado.conteo[j.id] !== undefined);
  const entregadas = estado.jugadores.reduce((acc, j) => acc + Number(j.entregadas || 0), 0);
  const contadas = contados.reduce((acc, j) => acc + estado.conteo[j.id], 0);
  return { jugadores, entregadas, contadas, porContar: jugadores.length - contados.length, diferencia: contadas - entregadas };
}

function textoDiferencia(d) {
  if (!d) return 'Cuadra';
  return d < 0 ? `Faltan ${formatoNumero(-d)}` : `Sobran ${formatoNumero(d)}`;
}

function dibujarResumenConteo() {
  const r = resumenConteo();
  document.getElementById('conteo-entregadas').textContent = formatoNumero(r.entregadas);
  document.getElementById('conteo-contadas').textContent = formatoNumero(r.contadas);
  const el = document.getElementById('conteo-resultado');
  el.textContent = !r.jugadores.length ? '—'
    : r.porContar ? `${r.porContar} jugador(es) por contar`
    : textoDiferencia(r.diferencia);
  el.className = !r.jugadores.length ? '' : r.porContar ? 'txt-warn' : r.diferencia ? 'txt-error' : 'txt-ok';
}

function dibujarConteo() {
  // Solo se rehace la tabla si cambió la lista, para no interrumpir a quien está anotando
  const jugadores = jugadoresPorMesa();
  const clave = JSON.stringify(jugadores.map(j => [j.id, j.nombre, j.fichas, mesaDeJugador(j.id)]));
  if (clave !== claveConteo) {
    claveConteo = clave;
    const tbody = document.getElementById('tbody-conteo');
    tbody.innerHTML = jugadores.map(j => `
      <tr>
        <td>${mesaDeJugador(j.id)}</td>
        <td><strong>${escapar(j.nombre)}</strong></td>
        <td>${formatoNumero(j.fichas)}</td>
        <td><input type="number" min="0" step="1" data-conteo="${escapar(j.id)}" value="${estado.conteo[j.id] ?? ''}" aria-label="Fichas contadas de ${escapar(j.nombre)}" /></td>
      </tr>
    `).join('') || '<tr><td colspan="4" class="muted">Sin jugadores activos.</td></tr>';
    tbody.querySelectorAll('[data-conteo]').forEach(inp => {
      inp.addEventListener('input', () => {
        if (inp.value === '') delete estado.conteo[inp.dataset.conteo];
        else estado.conteo[inp.dataset.conteo] = Math.max(0, Number(inp.value) || 0);
        guardar();
        dibujarResumenConteo();
      });
    });
  }
  dibujarResumenConteo();

  document.getElementById('tbody-conteos').innerHTML = [...estado.conteos].reverse().map(c => `
    <tr>
      <td>${escapar(c.fecha)}</td>
      <td>${escapar(c.momento)}</td>
      <td>${formatoNumero(c.entregadas)}</td>
      <td>${formatoNumero(c.contadas)}</td>
      <td><span class="badge ${c.contadas === c.entregadas ? 'b-green' : 'b-red'}">${textoDiferencia(c.contadas - c.entregadas)}</span></td>
    </tr>
  `).join('') || '<tr><td colspan="5" class="muted">Todavía no hay conteos guardados.</td></tr>';
}

document.getElementById('btn-guardar-conteo').addEventListener('click', async () => {
  const r = resumenConteo();
  if (!r.jugadores.length) return;
  if (r.porContar) {
    await avisar('Conteo incompleto', `Falta anotar las fichas de ${r.porContar} jugador(es). Si alguno ya perdió, márcalo como eliminado en Base de Jugadores.`);
    return;
  }
  if (r.diferencia && !await confirmar('El conteo no cuadra', `Entregadas: ${formatoNumero(r.entregadas)}\nContadas: ${formatoNumero(r.contadas)}\n${textoDiferencia(r.diferencia)} fichas.\n\nRevisa las mesas antes de seguir. ¿Guardar de todas formas?`, 'Guardar con diferencia')) return;
  const pendiente = breakSinConteo();
  r.jugadores.forEach(j => { j.fichas = estado.conteo[j.id]; });
  estado.conteos.push({
    fecha: formatearFechaHora(),
    momento: etiquetaNivel(estado.niveles, estado.nivelActual),
    breakId: pendiente ? pendiente.id : null,
    entregadas: r.entregadas,
    contadas: r.contadas,
    detalle: r.jugadores.map(j => ({ nombre: j.nombre, fichas: j.fichas }))
  });
  estado.conteo = {};
  claveConteo = '';
  guardar();
  dibujar();
});

document.getElementById('btn-vaciar-conteo').addEventListener('click', async () => {
  if (!Object.keys(estado.conteo).length) return;
  if (!await confirmar('¿Vaciar lo anotado?', 'Se borrarán las cantidades anotadas que aún no guardas. El historial no cambia.', 'Vaciar')) return;
  estado.conteo = {};
  claveConteo = '';
  guardar();
  dibujar();
});

function dibujarDenominaciones() {
  const contenedor = document.getElementById('fichas-container');
  contenedor.innerHTML = estado.denominaciones.map((d, i) => `
    <div class="ficha-item">
      <div class="ficha-poker" style="--ficha:${escapar(d.color)}"></div>
      <div class="field">
        <label for="ficha-valor-${i}">Valor ficha ${i + 1}</label>
        <input id="ficha-valor-${i}" type="number" min="0" step="1" value="${Number(d.valor) || 0}" />
      </div>
      <div class="field">
        <label for="ficha-color-${i}">Color</label>
        <input id="ficha-color-${i}" type="color" value="${escapar(d.color)}" />
      </div>
    </div>
  `).join('');

  estado.denominaciones.forEach((d, i) => {
    const valorEl = document.getElementById(`ficha-valor-${i}`);
    const colorEl = document.getElementById(`ficha-color-${i}`);
    valorEl.addEventListener('change', () => {
      d.valor = Math.max(0, Number(valorEl.value) || 0);
      valorEl.value = d.valor;
      guardar();
    });
    colorEl.addEventListener('input', () => {
      d.color = colorEl.value;
      contenedor.querySelectorAll('.ficha-poker')[i].style.setProperty('--ficha', d.color);
      guardar();
    });
  });
}

function dibujar() {
  dibujarReloj();
  dibujarDenominaciones();
  dibujarConteo();
  dibujarClientes();

  const activos = estado.jugadores.filter(j => j.activo);
  const totalFichas = activos.reduce((acc, j) => acc + Number(j.fichas || 0), 0);
  const promedio = activos.length ? Math.round(totalFichas / activos.length) : 0;

  document.getElementById('k-activos').textContent = activos.length;
  document.getElementById('k-mesas').textContent = estado.mesas.length;
  document.getElementById('k-fichas').textContent = formatoNumero(totalFichas);
  document.getElementById('k-avg').textContent = formatoNumero(promedio);

  const ordenados = [...estado.jugadores].sort((a, b) => {
    if (a.activo !== b.activo) return a.activo ? -1 : 1;
    return b.fichas - a.fichas;
  });

  const tbodyLive = document.getElementById('tbody-live');
  tbodyLive.innerHTML = ordenados.length ? '' : '<tr><td colspan="6" class="muted">Sin jugadores inscritos.</td></tr>';
  ordenados.forEach((j, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>#${i + 1}</strong></td>
      <td>${escapar(j.nombre)}</td>
      <td>${j.activo ? mesaDeJugador(j.id) : 'Eliminado'}</td>
      <td><strong>${formatoNumero(j.fichas)}</strong></td>
      <td>${j.recompras}</td>
      <td><span class="badge ${j.activo ? 'b-green' : 'b-red'}">${j.activo ? 'Activo' : 'Eliminado'}</span></td>
    `;
    tbodyLive.appendChild(tr);
  });

  const resumen = document.getElementById('table-summary');
  resumen.textContent = `${activos.length} jugadores activos en ${estado.mesas.length} mesa(s). Capacidad máxima: ${MAX_ASIENTOS} asientos por mesa.`;

  const contenedor = document.getElementById('tables-container');
  contenedor.innerHTML = '';
  estado.mesas.forEach(m => {
    const tarjeta = document.createElement('div');
    tarjeta.className = 'poker-table';
    const asientosHtml = m.asientos.map((id, idx) => {
      const j = estado.jugadores.find(x => x.id === id);
      if (!j) return '';
      return `
        <div class="seat-item">
          <span><strong>Asiento ${idx + 1}:</strong> ${escapar(j.nombre)}</span>
          <span class="badge b-blue">${formatoNumero(j.fichas)}</span>
        </div>
      `;
    }).join('');

    tarjeta.innerHTML = `
      <div class="poker-head">
        <h3>Mesa ${m.id}</h3>
        <span class="badge ${m.asientos.length === MAX_ASIENTOS ? 'b-warn' : 'b-green'}">${m.asientos.length}/${MAX_ASIENTOS} asientos</span>
      </div>
      ${asientosHtml}
    `;
    contenedor.appendChild(tarjeta);
  });

  const tbodyPlayers = document.getElementById('tbody-players');
  tbodyPlayers.innerHTML = '';
  estado.jugadores.forEach((j, idx) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${idx + 1}</td>
      <td><strong>${escapar(j.nombre)}</strong></td>
      <td><input type="number" step="100" value="${j.fichas}" data-fichas="${j.id}" /></td>
      <td><input type="number" min="0" step="100" value="${j.entregadas}" data-entregadas="${j.id}" /></td>
      <td>${j.recompras}</td>
      <td><span class="badge ${j.activo ? 'b-green' : 'b-red'}">${j.activo ? 'Activo' : 'Eliminado'}</span></td>
      <td style="display:flex; gap:5px; flex-wrap:wrap;">
        <button class="secondary small" data-editar="${j.id}">Editar</button>
        <button class="blue small" data-recompra="${j.id}">+Recompra</button>
        <button class="warn small" data-eliminar="${j.id}">${j.activo ? 'Eliminar' : 'Reingresar'}</button>
        <button class="danger small" data-borrar="${j.id}">Borrar</button>
      </td>
    `;
    tbodyPlayers.appendChild(tr);
  });

  tbodyPlayers.querySelectorAll('[data-fichas]').forEach(inp => {
    inp.addEventListener('change', () => {
      const j = estado.jugadores.find(x => x.id === inp.dataset.fichas);
      if (j) { j.fichas = Math.max(0, Number(inp.value) || 0); guardar(); dibujar(); }
    });
  });

  tbodyPlayers.querySelectorAll('[data-entregadas]').forEach(inp => {
    inp.addEventListener('change', () => {
      const j = estado.jugadores.find(x => x.id === inp.dataset.entregadas);
      if (j) { j.entregadas = Math.max(0, Number(inp.value) || 0); guardar(); dibujar(); }
    });
  });

  tbodyPlayers.querySelectorAll('[data-editar]').forEach(btn => {
    btn.addEventListener('click', () => editarJugador(btn.dataset.editar));
  });

  tbodyPlayers.querySelectorAll('[data-recompra]').forEach(btn => {
    btn.addEventListener('click', () => {
      const j = estado.jugadores.find(x => x.id === btn.dataset.recompra);
      if (j) { j.fichas += 10000; j.entregadas += 10000; j.recompras += 1; j.activo = true; asignarActivosAMesas(); guardar(); dibujar(); }
    });
  });

  tbodyPlayers.querySelectorAll('[data-eliminar]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const j = estado.jugadores.find(x => x.id === btn.dataset.eliminar);
      if (j?.activo && !await confirmar(`¿Eliminar a ${j.nombre} del torneo?`, `Quedará con 0 fichas (ahora tiene ${formatoNumero(j.fichas)}) y dejará libre su asiento. Si te equivocas, “Reingresar” le devuelve sus fichas.`, 'Eliminar')) return;
      if (j) { j.activo = !j.activo; if (!j.activo) { j.fichasAntes = j.fichas; j.fichas = 0; } else if (!j.fichas) { j.fichas = j.fichasAntes || 0; } asignarActivosAMesas(); guardar(); dibujar(); }
    });
  });

  tbodyPlayers.querySelectorAll('[data-borrar]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const j = estado.jugadores.find(x => x.id === btn.dataset.borrar);
      if (!j || !await confirmar(`¿Borrar a ${j.nombre}?`, 'Se borrará por completo, con sus fichas y recompras, y no se puede deshacer.\nSi ya jugó y perdió, usa “Eliminar”: así sus fichas siguen contando en el control.', 'Borrar jugador')) return;
      estado.jugadores = estado.jugadores.filter(x => x.id !== btn.dataset.borrar);
      asignarActivosAMesas();
      guardar();
      dibujar();
    });
  });

  const tbodyLevels = document.getElementById('tbody-levels');
  tbodyLevels.innerHTML = '';
  estado.niveles.forEach((lvl, i) => {
    const tr = document.createElement('tr');
    const actual = i === estado.nivelActual ? '<span class="badge b-green">Actual</span>' : '';
    tr.innerHTML = lvl.descanso ? `
      <td><strong class="txt-warn">Break</strong> ${actual}</td>
      <td><input type="number" min="1" value="${lvl.minutos}" data-l="${i}" data-f="minutos" /></td>
      <td colspan="3" class="muted">Descanso y conteo de fichas</td>
      <td style="display:flex; gap:5px; flex-wrap:wrap;">
        <button class="secondary small" data-ir-nivel="${i}">Ir al break</button>
        <button class="danger small" data-quitar-break="${i}">Quitar</button>
      </td>
    ` : `
      <td><strong>Nivel ${estado.niveles.slice(0, i + 1).filter(n => !n.descanso).length}</strong> ${actual}</td>
      <td><input type="number" min="1" value="${lvl.minutos}" data-l="${i}" data-f="minutos" /></td>
      <td><input type="number" min="0" step="50" value="${lvl.ciegaMenor}" data-l="${i}" data-f="ciegaMenor" /></td>
      <td><input type="number" min="0" step="50" value="${lvl.ciegaMayor}" data-l="${i}" data-f="ciegaMayor" /></td>
      <td><input type="number" min="0" step="50" value="${lvl.ante}" data-l="${i}" data-f="ante" /></td>
      <td style="display:flex; gap:5px; flex-wrap:wrap;">
        <button class="secondary small" data-ir-nivel="${i}">Ir a nivel</button>
        ${estado.niveles[i + 1]?.descanso ? '' : `<button class="warn small" data-agregar-break="${i}">+ Break</button>`}
      </td>
    `;
    tbodyLevels.appendChild(tr);
  });

  tbodyLevels.querySelectorAll('input[data-l]').forEach(inp => {
    inp.addEventListener('change', async () => {
      const i = Number(inp.dataset.l);
      const f = inp.dataset.f;
      if (i === estado.nivelActual && f === 'minutos' && relojAvanzado()
        && !await confirmar('¿Cambiar la duración?', 'Es el nivel en juego: el reloj empezará de nuevo con los minutos nuevos.', 'Cambiar')) {
        inp.value = estado.niveles[i].minutos;
        return;
      }
      estado.niveles[i][f] = Math.max(0, Number(inp.value) || 0);
      if (i === estado.nivelActual && f === 'minutos') {
        fijarSegundos(estado.niveles[i].minutos * 60);
      }
      guardar();
      dibujarReloj();
    });
  });

  tbodyLevels.querySelectorAll('[data-agregar-break]').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.agregarBreak) + 1;
      const yaPaso = i <= estado.nivelActual;
      estado.niveles.splice(i, 0, { descanso: true, id: nuevoId(), minutos: 10, conteoOmitido: yaPaso });
      if (yaPaso) estado.nivelActual += 1;
      guardar();
      dibujar();
    });
  });

  tbodyLevels.querySelectorAll('[data-quitar-break]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const descanso = estado.niveles[Number(btn.dataset.quitarBreak)];
      if (!await confirmar('¿Quitar este break?', 'Se eliminará de la estructura junto con su aviso de conteo de fichas.', 'Quitar break')) return;
      const i = estado.niveles.indexOf(descanso);
      if (i === estado.nivelActual) {
        await avisar('Este break está en curso', 'Para terminarlo usa “Siguiente nivel”. Después lo puedes quitar.');
        return;
      }
      estado.niveles.splice(i, 1);
      if (i < estado.nivelActual) estado.nivelActual -= 1;
      guardar();
      dibujar();
    });
  });

  tbodyLevels.querySelectorAll('[data-ir-nivel]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const i = Number(btn.dataset.irNivel);
      if (relojAvanzado() && !await confirmar('¿Cambiar de nivel?', 'Se perderá el tiempo que queda del nivel actual y el reloj partirá desde el inicio del nivel elegido.', 'Cambiar de nivel')) return;
      estado.nivelActual = i;
      fijarSegundos((estado.niveles[i].minutos || 15) * 60);
      guardar();
      dibujar();
    });
  });
}

function escapar(s) {
  return String(s).replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
}

async function editarJugador(id) {
  const j = estado.jugadores.find(x => x.id === id);
  if (!j) return;
  const datos = await pedirDatos('Editar jugador', [
    { id: 'nombre', etiqueta: 'Nombre / Apodo', valor: j.nombre, obligatorio: true },
    { id: 'fichas', etiqueta: 'Fichas actuales', tipo: 'number', valor: j.fichas },
    { id: 'entregadas', etiqueta: 'Fichas entregadas (inscripción + recompras)', tipo: 'number', valor: j.entregadas },
    { id: 'recompras', etiqueta: 'Recompras', tipo: 'number', valor: j.recompras }
  ]);
  if (!datos) return;
  if (!datos.nombre) { avisar('Falta el nombre', 'El jugador no se modificó.'); return; }
  Object.assign(j, datos);
  guardar();
  dibujar();
}

// Clientes en la nube (Supabase). La tabla solo se abre con la clave del director:
// ver supabase/torneo_clientes.sql. Si no hay internet, el torneo sigue igual.
const NUBE_URL = 'https://teemahksasdougehrcly.supabase.co/rest/v1/rpc/';
const NUBE_LLAVE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRlZW1haGtzYXNkb3VnZWhyY2x5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEyOTkwNjIsImV4cCI6MjA5Njg3NTA2Mn0.EIQ7gRcwf3zYgvGESKw3s5lnZMABN_EuNWsrJK3L1zk';
const CLAVE_NUBE = 'torneo_holdem_es_clave_nube';
let nubeConectada = false;
let claveDirector = '';
let clientes = [];

const ERRORES_NUBE = {
  CLAVE_INCORRECTA: 'La clave no es correcta.',
  CLIENTE_NO_EXISTE: 'Ese cliente ya no existe. Aprieta “Actualizar”.',
  PGRST202: 'Falta crear la tabla en Supabase: ejecuta supabase/torneo_clientes.sql.',
  23505: 'Ya existe otro cliente con ese nombre.',
  23514: 'El nombre no puede quedar vacío.'
};

async function llamarNube(funcion, datos = {}) {
  let r;
  try {
    r = await fetch(NUBE_URL + funcion, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: NUBE_LLAVE, Authorization: `Bearer ${NUBE_LLAVE}` },
      body: JSON.stringify({ p_clave: claveDirector, ...datos })
    });
  } catch {
    throw new Error('Sin conexión con la nube. Revisa el internet.');
  }
  const texto = await r.text();
  let respuesta = null;
  try { respuesta = texto ? JSON.parse(texto) : null; } catch {}
  if (!r.ok) {
    const error = new Error(ERRORES_NUBE[respuesta?.message] || ERRORES_NUBE[respuesta?.code] || `La nube respondió con un error (${r.status}).`);
    error.claveIncorrecta = respuesta?.message === 'CLAVE_INCORRECTA';
    throw error;
  }
  return respuesta;
}

function estadoNube(texto, esError = false) {
  const el = document.getElementById('nube-estado');
  el.textContent = texto;
  el.className = esError ? 'txt-error' : 'muted';
}

function guardarClaveNube(clave) {
  try {
    if (clave) localStorage.setItem(CLAVE_NUBE, clave);
    else localStorage.removeItem(CLAVE_NUBE);
  } catch {}
}

function desconectarNube(texto, esError = false) {
  nubeConectada = false;
  claveDirector = '';
  clientes = [];
  guardarClaveNube('');
  estadoNube(texto, esError);
  dibujarClientes();
}

async function cargarClientes() {
  estadoNube('Conectando con la nube…');
  try {
    clientes = await llamarNube('torneo_clientes_listar');
    nubeConectada = true;
    guardarClaveNube(claveDirector);
    estadoNube(`Conectado • ${clientes.length} cliente(s) guardado(s)`);
    dibujarClientes();
  } catch (error) {
    if (error.claveIncorrecta) desconectarNube(error.message, true);
    else estadoNube(error.message, true);
  }
}

// Ejecuta un cambio en la nube y refresca la lista; devuelve null si falló
async function cambiarEnNube(funcion, datos) {
  try {
    const respuesta = await llamarNube(funcion, datos);
    await cargarClientes();
    return respuesta || true;
  } catch (error) {
    estadoNube(error.message, true);
    await avisar('No se guardó en la nube', error.message);
    return null;
  }
}

async function guardarJugadorComoCliente(jugador) {
  const cliente = await cambiarEnNube('torneo_clientes_guardar', { p_nombre: jugador.nombre });
  if (!cliente) return;
  jugador.clienteId = cliente.id;
  guardar();
  dibujarClientes();
}

function camposCliente(c = {}) {
  return [
    { id: 'nombre', etiqueta: 'Nombre / Apodo', valor: c.nombre, obligatorio: true },
    { id: 'telefono', etiqueta: 'Teléfono (opcional)', tipo: 'tel', valor: c.telefono },
    { id: 'nota', etiqueta: 'Nota (opcional)', valor: c.nota }
  ];
}

function dibujarClientes() {
  document.getElementById('form-nube').hidden = nubeConectada;
  document.getElementById('nube-panel').hidden = !nubeConectada;
  document.getElementById('opcion-nube').hidden = !nubeConectada;

  const buscado = document.getElementById('cliente-buscar').value.trim().toLowerCase();
  const visibles = clientes.filter(c => `${c.nombre} ${c.telefono}`.toLowerCase().includes(buscado));
  const inscritos = new Set(estado.jugadores.map(j => j.clienteId).filter(Boolean));
  document.getElementById('tbody-clientes').innerHTML = visibles.map(c => `
    <tr>
      <td><strong>${escapar(c.nombre)}</strong></td>
      <td>${escapar(c.telefono)}</td>
      <td>${escapar(c.nota)}</td>
      <td style="display:flex; gap:5px; flex-wrap:wrap;">
        ${inscritos.has(c.id)
          ? '<span class="badge b-green">En el torneo</span>'
          : `<button class="small" data-cliente-inscribir="${escapar(c.id)}">Inscribir</button>`}
        <button class="secondary small" data-cliente-editar="${escapar(c.id)}">Editar</button>
        <button class="danger small" data-cliente-borrar="${escapar(c.id)}">Borrar</button>
      </td>
    </tr>
  `).join('') || '<tr><td colspan="4" class="muted">Sin clientes para mostrar.</td></tr>';
}

document.getElementById('form-nube').addEventListener('submit', e => {
  e.preventDefault();
  const campo = document.getElementById('nube-clave');
  claveDirector = campo.value;
  campo.value = '';
  cargarClientes();
});

document.getElementById('btn-nube-actualizar').addEventListener('click', cargarClientes);
document.getElementById('btn-nube-salir').addEventListener('click', () => desconectarNube('Desconectado. Los clientes siguen guardados en la nube.'));
document.getElementById('cliente-buscar').addEventListener('input', dibujarClientes);

document.getElementById('btn-cliente-nuevo').addEventListener('click', async () => {
  const d = await pedirDatos('Nuevo cliente', camposCliente());
  if (d) cambiarEnNube('torneo_clientes_guardar', { p_nombre: d.nombre, p_telefono: d.telefono, p_nota: d.nota });
});

document.getElementById('tbody-clientes').addEventListener('click', async e => {
  const { clienteInscribir, clienteEditar, clienteBorrar } = e.target.dataset;
  const c = clientes.find(x => x.id === (clienteInscribir || clienteEditar || clienteBorrar));
  if (!c) return;
  if (clienteInscribir) {
    const fichas = Math.max(0, Number(document.getElementById('p-stack').value) || 0);
    estado.jugadores.push({ id: nuevoId(), clienteId: c.id, nombre: c.nombre, fichas, entregadas: fichas, recompras: 0, activo: true });
    asignarActivosAMesas();
    guardar();
    dibujar();
  } else if (clienteEditar) {
    const d = await pedirDatos('Editar cliente', camposCliente(c));
    if (d) cambiarEnNube('torneo_clientes_guardar', { p_id: c.id, p_nombre: d.nombre, p_telefono: d.telefono, p_nota: d.nota });
  } else if (await confirmar(`¿Borrar a ${c.nombre} de los clientes?`, 'Se borrará de la nube y no se puede deshacer. Si está jugando, sigue en el torneo.', 'Borrar cliente')) {
    cambiarEnNube('torneo_clientes_borrar', { p_id: c.id });
  }
});

function iniciarNube() {
  try { claveDirector = localStorage.getItem(CLAVE_NUBE) || ''; } catch {}
  if (claveDirector) cargarClientes();
}

// Pantalla de TV: solo lee lo guardado por el director, nunca escribe
document.getElementById('btn-tv').addEventListener('click', () => {
  const tv = window.open(location.href.split('#')[0] + '#tv', 'tv_torneo_holdem', 'popup,width=1280,height=720');
  if (!tv) { avisar('No se pudo abrir la pantalla de TV', 'El navegador bloqueó la ventana. Permite las ventanas emergentes para proyectar en la TV.'); return; }
  tv.focus();
});

function dibujarTV() {
  const e = cargarEstado();
  const r = calcularReloj(e);
  const corriendo = e.enMarcha && !r.terminado;
  const enBreak = Boolean(e.niveles[r.nivel]?.descanso);
  const minutosNivel = e.niveles[r.nivel]?.minutos || 15;
  const lvl = nivelDeJuego(e.niveles, r.nivel);
  const sig = e.niveles[r.nivel + 1];
  const poner = (id, texto) => { document.getElementById(id).textContent = texto; };

  poner('tv-reloj', `${String(Math.floor(r.segundos / 60)).padStart(2, '0')}:${String(r.segundos % 60).padStart(2, '0')}`);
  document.getElementById('tv-reloj').classList.toggle('alert', r.segundos <= 60 && r.segundos > 0);
  document.getElementById('tv-progreso').style.width =
    `${Math.min(100, r.segundos / (minutosNivel * 60) * 100)}%`;
  poner('tv-nivel', etiquetaNivel(e.niveles, r.nivel));
  document.getElementById('tv-nivel').classList.toggle('txt-warn', enBreak);
  poner('tv-ciegas-lbl', enBreak ? 'CIEGAS AL VOLVER' : 'CIEGAS');
  document.getElementById('tv-linea-siguiente').hidden = enBreak;
  document.getElementById('tv-aviso').hidden = !enBreak;
  poner('tv-estado', !corriendo ? 'EN PAUSA' : enBreak ? 'DESCANSO' : 'EN JUEGO');
  document.getElementById('tv-estado').className = `tv-estado badge ${corriendo ? 'b-green' : 'b-warn'}`;
  poner('tv-ciegas', `${formatoNumero(lvl.ciegaMenor)} / ${formatoNumero(lvl.ciegaMayor)}`);
  poner('tv-ante', formatoNumero(lvl.ante));
  poner('tv-siguiente', describirNivel(sig));

  const activos = e.jugadores.filter(j => j.activo);
  const total = activos.reduce((acc, j) => acc + Number(j.fichas || 0), 0);
  poner('tv-jugadores', `${activos.length} / ${e.jugadores.length}`);
  poner('tv-mesas', e.mesas.length);
  poner('tv-fichas', formatoNumero(total));
  poner('tv-promedio', formatoNumero(activos.length ? Math.round(total / activos.length) : 0));

  document.getElementById('tv-lideres').innerHTML = activos
    .sort((a, b) => b.fichas - a.fichas)
    .slice(0, 5)
    .map((j, i) => `<div class="tv-lider"><span class="nombre">${i + 1}. ${escapar(j.nombre)}</span><strong>${formatoNumero(j.fichas)}</strong></div>`)
    .join('') || '<div class="tv-lider">Sin jugadores inscritos.</div>';

  const valores = e.denominaciones.filter(d => d.valor > 0).sort((a, b) => a.valor - b.valor);
  document.getElementById('tv-panel-valores').hidden = !valores.length;
  document.getElementById('tv-valores').innerHTML = valores
    .map(d => `<div class="tv-ficha"><div class="ficha-poker" style="--ficha:${escapar(d.color)}"></div><strong>${formatoNumero(d.valor)}</strong></div>`)
    .join('');
}

function iniciarTV() {
  document.body.classList.add('modo-tv');
  document.title = 'Pantalla TV - Torneo Texas Hold\'em';

  const pantallaCompleta = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };
  document.getElementById('tv-completa').addEventListener('click', pantallaCompleta);
  document.addEventListener('dblclick', e => { if (e.target.id !== 'tv-completa') pantallaCompleta(); });

  // Evita que la pantalla se apague durante el torneo (si el navegador lo permite)
  const mantenerEncendida = () => {
    if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').catch(() => {});
  };
  document.addEventListener('visibilitychange', mantenerEncendida);
  mantenerEncendida();

  window.addEventListener('storage', dibujarTV);
  setInterval(dibujarTV, 250);
  dibujarTV();
}

if (MODO_TV) {
  iniciarTV();
} else {
  window.addEventListener('beforeunload', () => {
    if (enMarcha) latido();
    enMarcha = false;
    guardar();
  });

  guardar();
  dibujar();
  iniciarNube();
}

// Uso sin internet e instalación como app (solo cuando se abre desde una web)
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
