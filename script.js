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
        return { ...estadoInicial(), ...datos };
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

document.getElementById('btn-next').addEventListener('click', () => siguienteNivel(enMarcha));

document.getElementById('btn-reset-clock').addEventListener('click', () => {
  const lvl = estado.niveles[estado.nivelActual] || { minutos: 15 };
  fijarSegundos((lvl.minutos || 15) * 60);
  guardar();
  dibujarReloj();
});

document.querySelectorAll('[data-min]').forEach(btn => {
  btn.addEventListener('click', () => {
    const mins = Number(btn.dataset.min);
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
  estado.jugadores.push({ id: nuevoId(), nombre, fichas, recompras: 0, activo: true });
  document.getElementById('p-name').value = '';
  asignarActivosAMesas();
  guardar();
  dibujar();
});

document.getElementById('btn-demo-20').addEventListener('click', () => {
  for (let i = 1; i <= 20; i++) {
    estado.jugadores.push({
      id: nuevoId(),
      nombre: `Jugador ${String(i).padStart(2, '0')}`,
      fichas: 10000,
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
  lector.onload = () => {
    try {
      const datos = JSON.parse(String(lector.result || '{}'));
      if (!Array.isArray(datos.jugadores) || !Array.isArray(datos.niveles)) {
        alert('El archivo JSON no tiene una estructura de torneo válida.');
        return;
      }
      enMarcha = false;
      clearInterval(idTemporizador);
      idTemporizador = null;
      estado = { ...estadoInicial(), ...datos };
      guardar();
      dibujar();
    } catch {
      alert('No se pudo leer el archivo JSON.');
    }
  };
  lector.readAsText(archivo);
  e.target.value = '';
});

document.getElementById('btn-wipe').addEventListener('click', () => {
  if (!confirm('¿Reiniciar todo el torneo y borrar los datos guardados en el navegador?')) return;
  enMarcha = false;
  clearInterval(idTemporizador);
  idTemporizador = null;
  estado = estadoInicial();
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

document.getElementById('btn-balance').addEventListener('click', () => {
  balancearMesas(true);
  guardar();
  dibujar();
});

// Niveles
document.getElementById('btn-add-level').addEventListener('click', () => {
  const ultimo = estado.niveles[estado.niveles.length - 1] || { minutos: 20, ciegaMenor: 1000, ciegaMayor: 2000, ante: 200 };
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
  const lvl = estado.niveles[estado.nivelActual] || { minutos: 15, ciegaMenor: 100, ciegaMayor: 200, ante: 0 };
  const sig = estado.niveles[estado.nivelActual + 1];
  const min = Math.floor(estado.segundosRestantes / 60);
  const seg = estado.segundosRestantes % 60;
  const relojEl = document.getElementById('clock');
  relojEl.textContent = `${String(min).padStart(2, '0')}:${String(seg).padStart(2, '0')}`;
  relojEl.classList.toggle('alert', estado.segundosRestantes <= 60 && estado.segundosRestantes > 0);

  document.getElementById('lvl-tag').textContent =
    `Nivel ${estado.nivelActual + 1} de ${estado.niveles.length} • ${enMarcha ? 'EN JUEGO' : 'EN PAUSA'}`;
  document.getElementById('b-sb').textContent = formatoNumero(lvl.ciegaMenor);
  document.getElementById('b-bb').textContent = formatoNumero(lvl.ciegaMayor);
  document.getElementById('b-ante').textContent = formatoNumero(lvl.ante);
  document.getElementById('b-next').textContent = sig ? `${formatoNumero(sig.ciegaMenor)} / ${formatoNumero(sig.ciegaMayor)}` : 'Último nivel';
  document.getElementById('btn-start').textContent = enMarcha ? 'Pausar' : 'Iniciar';
}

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
      <td>${j.recompras}</td>
      <td><span class="badge ${j.activo ? 'b-green' : 'b-red'}">${j.activo ? 'Activo' : 'Eliminado'}</span></td>
      <td style="display:flex; gap:5px; flex-wrap:wrap;">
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

  tbodyPlayers.querySelectorAll('[data-recompra]').forEach(btn => {
    btn.addEventListener('click', () => {
      const j = estado.jugadores.find(x => x.id === btn.dataset.recompra);
      if (j) { j.fichas += 10000; j.recompras += 1; j.activo = true; asignarActivosAMesas(); guardar(); dibujar(); }
    });
  });

  tbodyPlayers.querySelectorAll('[data-eliminar]').forEach(btn => {
    btn.addEventListener('click', () => {
      const j = estado.jugadores.find(x => x.id === btn.dataset.eliminar);
      if (j) { j.activo = !j.activo; if (!j.activo) j.fichas = 0; asignarActivosAMesas(); guardar(); dibujar(); }
    });
  });

  tbodyPlayers.querySelectorAll('[data-borrar]').forEach(btn => {
    btn.addEventListener('click', () => {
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
    tr.innerHTML = `
      <td><strong>Nivel ${i + 1}</strong> ${i === estado.nivelActual ? '<span class="badge b-green">Actual</span>' : ''}</td>
      <td><input type="number" min="1" value="${lvl.minutos}" data-l="${i}" data-f="minutos" /></td>
      <td><input type="number" min="0" step="50" value="${lvl.ciegaMenor}" data-l="${i}" data-f="ciegaMenor" /></td>
      <td><input type="number" min="0" step="50" value="${lvl.ciegaMayor}" data-l="${i}" data-f="ciegaMayor" /></td>
      <td><input type="number" min="0" step="50" value="${lvl.ante}" data-l="${i}" data-f="ante" /></td>
      <td><button class="secondary small" data-ir-nivel="${i}">Ir a nivel</button></td>
    `;
    tbodyLevels.appendChild(tr);
  });

  tbodyLevels.querySelectorAll('input[data-l]').forEach(inp => {
    inp.addEventListener('change', () => {
      const i = Number(inp.dataset.l);
      const f = inp.dataset.f;
      estado.niveles[i][f] = Math.max(0, Number(inp.value) || 0);
      if (i === estado.nivelActual && f === 'minutos') {
        fijarSegundos(estado.niveles[i].minutos * 60);
      }
      guardar();
      dibujarReloj();
    });
  });

  tbodyLevels.querySelectorAll('[data-ir-nivel]').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.irNivel);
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

// Pantalla de TV: solo lee lo guardado por el director, nunca escribe
document.getElementById('btn-tv').addEventListener('click', () => {
  const tv = window.open(location.href.split('#')[0] + '#tv', 'tv_torneo_holdem', 'popup,width=1280,height=720');
  if (!tv) { alert('El navegador bloqueó la ventana. Permite las ventanas emergentes para proyectar en la TV.'); return; }
  tv.focus();
});

function dibujarTV() {
  const e = cargarEstado();
  const r = calcularReloj(e);
  const corriendo = e.enMarcha && !r.terminado;
  const lvl = e.niveles[r.nivel] || NIVELES_INICIALES[0];
  const sig = e.niveles[r.nivel + 1];
  const poner = (id, texto) => { document.getElementById(id).textContent = texto; };

  poner('tv-reloj', `${String(Math.floor(r.segundos / 60)).padStart(2, '0')}:${String(r.segundos % 60).padStart(2, '0')}`);
  document.getElementById('tv-reloj').classList.toggle('alert', r.segundos <= 60 && r.segundos > 0);
  document.getElementById('tv-progreso').style.width =
    `${Math.min(100, r.segundos / ((lvl.minutos || 15) * 60) * 100)}%`;
  poner('tv-nivel', `Nivel ${r.nivel + 1} de ${e.niveles.length}`);
  poner('tv-estado', corriendo ? 'EN JUEGO' : 'EN PAUSA');
  document.getElementById('tv-estado').className = `tv-estado badge ${corriendo ? 'b-green' : 'b-warn'}`;
  poner('tv-ciegas', `${formatoNumero(lvl.ciegaMenor)} / ${formatoNumero(lvl.ciegaMayor)}`);
  poner('tv-ante', formatoNumero(lvl.ante));
  poner('tv-siguiente', sig
    ? `${formatoNumero(sig.ciegaMenor)} / ${formatoNumero(sig.ciegaMayor)}${sig.ante ? ` • Ante ${formatoNumero(sig.ante)}` : ''}`
    : 'Último nivel');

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
}

// Uso sin internet e instalación como app (solo cuando se abre desde una web)
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
