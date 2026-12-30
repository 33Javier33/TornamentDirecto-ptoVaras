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
    config: { fichasIniciales: 10000, fichasAddon: 0, recaudado: 0, recaudadoEnTV: true },
    tv: { nombre: '', lugar: '', valorInscripcion: 0, valorReingreso: 0, valorAddon: 0, logo: '', fondo: 'naipes', oscurecer: 30, ocultos: [] },
    jugado: 0,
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
  e.config = { ...estadoInicial().config, ...datos.config };
  e.tv = { ...estadoInicial().tv, ...datos.tv };
  if (!datos.tv) e.config.recaudadoEnTV = true;  // el pozo es parte de la pantalla nueva
  e.jugadores.forEach(j => {
    if (j.entregadas === undefined) j.entregadas = 10000 * (1 + Number(j.recompras || 0));
    if (j.addons === undefined) j.addons = 0;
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

// Solo una ventana del director guarda a la vez: la última que se abrió.
const CLAVE_VENTANA = 'torneo_holdem_es_ventana';
const ID_VENTANA = Math.random().toString(36).slice(2);
let ventanaActiva = true;

function tomarControl() {
  try { localStorage.setItem(CLAVE_VENTANA, ID_VENTANA); } catch {}
  window.addEventListener('storage', e => { if (e.key === CLAVE_VENTANA) revisarVentana(); });
  document.getElementById('dialogo-otra').addEventListener('cancel', e => e.preventDefault());
  document.getElementById('btn-usar-aqui').addEventListener('click', () => location.reload());
}

function revisarVentana() {
  let duena = null;
  try { duena = localStorage.getItem(CLAVE_VENTANA); } catch {}
  if (!ventanaActiva || !duena || duena === ID_VENTANA) return ventanaActiva;
  ventanaActiva = false;
  enMarcha = false;
  clearInterval(idTemporizador);
  idTemporizador = null;
  document.getElementById('dialogo-otra').showModal();
  return false;
}

// Milisegundos que lleva corriendo el reloj del torneo, sin contar las pausas
function tiempoJugado(e) {
  if (!e.enMarcha || !e.guardadoEn) return e.jugado || 0;
  const ultimo = calcularReloj(e);
  const hasta = ultimo.terminado ? ultimo.fin : Date.now();
  return (e.jugado || 0) + Math.max(0, hasta - e.guardadoEn);
}

function guardar() {
  if (!revisarVentana()) return;
  estado.jugado = tiempoJugado(estado);
  // La pantalla de TV lee estos datos para saber si el reloj corre
  estado.enMarcha = enMarcha;
  if (!enMarcha) estado.finNivel = null;
  estado.guardadoEn = Date.now();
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

// Campos de valores (data-miles): se escriben con puntos de miles, 1.250.000
function valorMiles(n) {
  return formatoNumero(Math.round(Number(n) || 0));
}

function leerMiles(campo) {
  return Number(campo.value.replace(/\D/g, ''));
}

document.addEventListener('input', e => {
  if (e.target.matches('[data-miles]')) formatearCampo(e.target, formatearMiles);
}, true);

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
function confirmar(titulo, texto, aceptar = 'Aceptar', palabra = '', cancelar = 'Cancelar') {
  const dialogo = document.getElementById('dialogo');
  const campo = document.getElementById('dialogo-palabra');
  const btnAceptar = document.getElementById('dialogo-aceptar');
  document.getElementById('dialogo-titulo').textContent = titulo;
  document.getElementById('dialogo-texto').textContent = texto;
  btnAceptar.textContent = aceptar;
  document.getElementById('dialogo-cancelar').hidden = false;
  document.getElementById('dialogo-cancelar').textContent = cancelar;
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
// validar(datos) puede devolver un texto de error: la ventana sigue abierta con lo escrito.
function pedirDatos(titulo, campos, validar) {
  const dialogo = document.getElementById('dialogo-datos');
  document.getElementById('datos-titulo').textContent = titulo;
  const contenedor = document.getElementById('datos-campos');
  const error = document.getElementById('datos-error');
  error.textContent = '';
  const leer = () => Object.fromEntries(campos.map(c => {
    const campo = document.getElementById(`dato-${c.id}`);
    return [c.id, c.tipo === 'number' ? leerMiles(campo) : campo.value.trim()];
  }));
  contenedor.innerHTML = campos.map(c => `
    <div class="field">
      <label for="dato-${c.id}">${escapar(c.etiqueta)}</label>
      ${c.opciones ? `<select id="dato-${c.id}">${Object.entries(c.opciones).map(([v, t]) =>
        `<option value="${v}" ${v === c.valor ? 'selected' : ''}>${escapar(t)}</option>`).join('')}</select>` : `
      <input id="dato-${c.id}" ${c.tipo === 'number' ? `type="text" inputmode="numeric" autocomplete="off" data-miles value="${valorMiles(c.valor)}"` : `type="${c.tipo || 'text'}" value="${escapar(c.valor ?? '')}" maxlength="200"`} ${c.obligatorio ? 'required' : ''} />`}
    </div>
  `).join('');
  dialogo.querySelector('form').onsubmit = e => {
    const problema = validar?.(leer());
    if (!problema) return;
    e.preventDefault();
    error.textContent = problema;
  };
  dialogo.returnValue = '';
  dialogo.showModal();
  contenedor.querySelector('input').focus();
  return new Promise(resolver => {
    dialogo.addEventListener('close', () => {
      resolver(dialogo.returnValue === 'si' ? leer() : null);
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

// Al volver después de un cierre o un corte, el reloj sigue como si nada hubiera
// pasado; si el juego estuvo detenido, se puede volver al tiempo que quedaba.
async function avisarReanudacion(alCerrar) {
  const minutos = Math.floor((Date.now() - alCerrar.hora) / 60000);
  if (!(minutos >= 1)) return;
  const tiempo = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const volver = await confirmar('El reloj siguió corriendo',
    `La ventana del director estuvo cerrada ${minutos >= 60 ? `${Math.floor(minutos / 60)} h ${minutos % 60} min` : `${minutos} min`}. No se perdieron datos.\n\nAhora: ${etiquetaNivel(estado.niveles, estado.nivelActual)}, ${tiempo(estado.segundosRestantes)}.\nAl cerrarse: ${etiquetaNivel(estado.niveles, alCerrar.nivel)}, ${tiempo(alCerrar.segundos)}.\n\nSi el juego también estuvo detenido, puedes volver al tiempo que quedaba.`,
    'Volver a ese tiempo', '', 'Seguir así');
  if (!volver) return;
  estado.nivelActual = alCerrar.nivel;
  estado.jugado = alCerrar.jugado;
  fijarSegundos(alCerrar.segundos);
  enMarcha = true;
  if (!idTemporizador) idTemporizador = setInterval(latido, 1000);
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

// Inicio del torneo: fichas iniciales y monto recaudado
function torneoEmpezado() {
  return enMarcha || estado.nivelActual > 0 || relojAvanzado() || estado.conteos.length > 0
    || estado.jugadores.some(j => !j.activo || j.recompras > 0 || j.addons > 0);
}

// Lo que escribió el director o, si lo dejó vacío, lo que suman los valores de "Pantalla TV"
function montoRecaudado(e) {
  const sumar = campo => e.jugadores.reduce((acc, j) => acc + Number(j[campo] || 0), 0);
  return e.config.recaudado || e.jugadores.length * e.tv.valorInscripcion
    + sumar('recompras') * e.tv.valorReingreso + sumar('addons') * e.tv.valorAddon;
}

function ponerConfiguracion() {
  const { fichasIniciales, recaudado, recaudadoEnTV } = estado.config;
  document.getElementById('cfg-fichas').value = valorMiles(fichasIniciales);
  document.getElementById('cfg-recaudado').value = recaudado ? valorMiles(recaudado) : '';
  document.getElementById('cfg-recaudado-tv').checked = recaudadoEnTV;
  document.getElementById('cfg-addon').value = estado.config.fichasAddon ? valorMiles(estado.config.fichasAddon) : '';
  document.getElementById('p-stack').value = valorMiles(fichasIniciales);
  document.getElementById('cfg-ayuda').textContent = 'Las fichas iniciales se usan en cada inscripción y en cada recompra. Si dejas vacío el monto recaudado, se calcula solo con los valores de “8. Pantalla TV”.';
}

document.getElementById('cfg-addon').addEventListener('input', e => {
  estado.config.fichasAddon = leerMiles(e.target);
  guardar();
});

document.getElementById('cfg-fichas').addEventListener('change', e => {
  const antes = estado.config.fichasIniciales;
  const nuevas = leerMiles(e.target);
  if (!nuevas || nuevas === antes) { e.target.value = valorMiles(antes); return; }
  estado.config.fichasIniciales = nuevas;
  // Antes de empezar también se cambian los ya inscritos; con el torneo en juego, no se toca a nadie
  const porCambiar = torneoEmpezado() ? [] : estado.jugadores.filter(j => j.fichas === antes && j.entregadas === antes);
  porCambiar.forEach(j => { j.fichas = nuevas; j.entregadas = nuevas; });
  ponerConfiguracion();
  document.getElementById('cfg-ayuda').textContent = porCambiar.length
    ? `Listo: ${porCambiar.length} jugador(es) inscrito(s) quedaron con ${formatoNumero(nuevas)} fichas.`
    : `Listo: las próximas inscripciones y recompras serán de ${formatoNumero(nuevas)} fichas.${torneoEmpezado() ? ' Los que ya están jugando conservan las suyas.' : ''}`;
  guardar();
  dibujar();
});

document.getElementById('cfg-recaudado').addEventListener('input', e => {
  estado.config.recaudado = leerMiles(e.target);
  guardar();
});

document.getElementById('cfg-recaudado-tv').addEventListener('change', e => {
  estado.config.recaudadoEnTV = e.target.checked;
  guardar();
  dibujarConfiguracionTV();
});

document.getElementById('btn-iniciar-torneo').addEventListener('click', async () => {
  const total = estado.jugadores.length;
  if (!total) { await avisar('No hay jugadores inscritos', 'Inscribe a los jugadores en “3. Base de Jugadores” y después inicia el torneo.'); return; }
  const { fichasIniciales } = estado.config;
  const recaudado = estado.config.recaudado
    || montoRecaudado({ ...estado, jugadores: estado.jugadores.map(() => ({})) });
  const resumen = `Jugadores: ${total}\nFichas iniciales: ${formatoNumero(fichasIniciales)} cada uno (${formatoNumero(fichasIniciales * total)} en total)\nRecaudado en inscripciones: ${recaudado ? `$${formatoNumero(recaudado)}` : 'sin anotar'}`;
  const aceptado = torneoEmpezado()
    ? await confirmar('El torneo ya empezó. ¿Comenzar de nuevo?', `${resumen}\n\nTodos los inscritos vuelven a jugar con las fichas iniciales. Se borran las recompras, los add-ons, los eliminados y los conteos, y el reloj parte desde el nivel 1. No se puede deshacer: exporta un respaldo antes si lo necesitas.\n\nEscribe INICIAR para confirmar.`, 'Comenzar de nuevo', 'INICIAR')
    : await confirmar('¿Iniciar el torneo?', `${resumen}\n\nTodos los inscritos quedan con las fichas iniciales y el reloj empieza a correr en el nivel 1.`, 'Iniciar torneo');
  if (!aceptado) return;
  estado.jugadores.forEach(j => {
    Object.assign(j, { fichas: fichasIniciales, entregadas: fichasIniciales, recompras: 0, addons: 0, activo: true });
    delete j.fichasAntes;
  });
  estado.niveles.forEach(n => { delete n.conteoOmitido; });
  estado.conteo = {};
  estado.conteos = [];
  claveConteo = '';
  asignarActivosAMesas();
  estado.jugado = 0;
  estado.enMarcha = false;
  estado.nivelActual = 0;
  fijarSegundos((estado.niveles[0].minutos || 15) * 60);
  enMarcha = true;
  if (!idTemporizador) idTemporizador = setInterval(latido, 1000);
  guardar();
  dibujar();
});

// Jugadores
function inscribirJugador(nombre, clienteId = null) {
  const fichas = leerMiles(document.getElementById('p-stack'));
  const jugador = { id: nuevoId(), nombre, fichas, entregadas: fichas, recompras: 0, activo: true };
  if (clienteId) jugador.clienteId = clienteId;
  estado.jugadores.push(jugador);
  ['p-name', 'p-apellidos', 'p-documento'].forEach(id => { document.getElementById(id).value = ''; });
  avisarJugador(`${nombre} quedó inscrito.`);
  asignarActivosAMesas();
  guardar();
  dibujar();
  document.getElementById('p-name').focus();
  return jugador;
}

function avisarJugador(texto, esError = false) {
  const el = document.getElementById('jugador-aviso');
  el.textContent = texto;
  el.className = esError ? 'txt-error' : 'txt-ok';
}

function leerFormularioJugador() {
  const valor = id => document.getElementById(id).value.trim();
  return { nombres: valor('p-name'), apellidos: valor('p-apellidos'), tipo: valor('p-tipo'), documento: valor('p-documento') };
}

// Con documento: si ya es cliente se inscribe; si no, se registra como cliente y se inscribe
async function inscribirConDocumento(d) {
  const documento = normalizarDocumento(d.tipo, d.documento);
  if (!documento) {
    avisarJugador(d.tipo === 'rut' ? 'El RUT no es válido: revisa los números y el dígito verificador.' : 'El número de documento no es válido.', true);
    return;
  }
  const mismo = c => c.tipo_documento === d.tipo && c.documento === documento;
  const conocido = clientes.find(mismo);
  const pendiente = leerPendientes().find(mismo);
  if ((conocido && estaInscrito(conocido)) || (pendiente && estado.jugadores.some(j => j.id === pendiente.jugadorId))) {
    avisarJugador('Ese documento ya está inscrito en el torneo.', true);
    return;
  }
  if (conocido) { inscribirCliente(conocido); return; }
  if (!d.nombres || !d.apellidos) {
    avisarJugador(`${nubeConectada ? 'Ese documento no está en tus clientes. ' : ''}Escribe también el nombre y el apellido.`, true);
    return;
  }
  const nuevo = { nombres: d.nombres, apellidos: d.apellidos, tipo_documento: d.tipo, documento };
  if (nubeConectada) {
    const boton = document.querySelector('#form-player [type=submit]');
    boton.disabled = true;
    try {
      const cliente = await llamarNube('torneo_clientes_guardar', {
        p_id: null, p_nombres: d.nombres, p_apellidos: d.apellidos, p_tipo_documento: d.tipo, p_documento: documento, p_telefono: '', p_nota: ''
      });
      await cargarClientes();
      inscribirCliente(cliente);
      avisarJugador(`${d.nombres} ${d.apellidos} quedó inscrito y guardado en tus clientes.`);
      return;
    } catch (error) {
      if (!error.sinConexion) { avisarJugador(error.message, true); return; }
    } finally {
      boton.disabled = false;
    }
  }
  // Sin nube juega igual, y queda en espera para guardarse como cliente al conectar
  const jugador = inscribirJugador(nombreParaTorneo(nuevo));
  guardarPendientes([...leerPendientes().filter(c => !mismo(c)), { ...nuevo, jugadorId: jugador.id }]);
  dibujarSugerencias();
  avisarJugador(`${d.nombres} ${d.apellidos} quedó inscrito. Se guardará en tus clientes cuando conectes la nube.`);
}

document.getElementById('form-player').addEventListener('submit', e => {
  e.preventDefault();
  const d = leerFormularioJugador();
  if (d.documento) { inscribirConDocumento(d); return; }
  const texto = `${d.nombres} ${d.apellidos}`.trim();
  if (!texto) { avisarJugador('Escribe el nombre, el apellido y el documento del jugador.', true); return; }
  if (!nubeConectada) { inscribirJugador(texto); return; }
  // Con una sola coincidencia, Enter la agrega; si hay más, hay que elegir
  const opciones = document.querySelectorAll('#sugerencias button:not(:disabled)');
  const encontrados = document.querySelectorAll('#sugerencias [data-elegir]:not(:disabled)');
  if (encontrados.length === 1) encontrados[0].click();
  else if (d.apellidos && !document.querySelector('#sugerencias [data-elegir]')) inscribirJugador(texto);
  else opciones[0]?.focus();
});

document.getElementById('p-name').addEventListener('input', e => {
  // Si se está escribiendo un RUT, se completa con puntos y guion
  if (/^\d[\d.-]*k?$/i.test(e.target.value)) formatearCampo(e.target, formatearRut);
  avisarJugador('');
  dibujarSugerencias();
});

document.getElementById('p-apellidos').addEventListener('input', () => { avisarJugador(''); dibujarSugerencias(); });

function ajustarDocumentoJugador() {
  const campo = document.getElementById('p-documento');
  const esRut = document.getElementById('p-tipo').value === 'rut';
  campo.placeholder = esRut ? '11.333.555-k' : '';
  if (esRut) formatearCampo(campo, formatearRut);
  avisarJugador('');
  dibujarSugerencias();
}
document.getElementById('p-tipo').addEventListener('change', ajustarDocumentoJugador);
document.getElementById('p-documento').addEventListener('input', ajustarDocumentoJugador);

document.getElementById('sugerencias').addEventListener('click', e => {
  const boton = e.target.closest('button');
  if (!boton) return;
  const { nombres, apellidos } = leerFormularioJugador();
  const texto = `${nombres} ${apellidos}`.trim();
  if (boton.dataset.elegir) inscribirCliente(clientes.find(c => c.id === boton.dataset.elegir));
  else if (boton.dataset.accion === 'registrar') registrarCliente(texto, true);
  else inscribirJugador(texto);
});

document.getElementById('btn-demo-20').addEventListener('click', async () => {
  if (estado.jugadores.length && !await confirmar('¿Cargar 20 jugadores de prueba?', `Ya hay ${estado.jugadores.length} jugadores inscritos. Se agregarán 20 más y se sortearán de nuevo todas las mesas.`, 'Cargar 20')) return;
  for (let i = 1; i <= 20; i++) {
    estado.jugadores.push({
      id: nuevoId(),
      nombre: `Jugador ${String(i).padStart(2, '0')}`,
      fichas: estado.config.fichasIniciales,
      entregadas: estado.config.fichasIniciales,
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
      estado.enMarcha = false;
      claveConteo = '';
      ponerConfiguracion();
      ponerCamposTV();
      guardar();
      dibujar();
      asegurarImagenes();
    } catch {
      avisar('Archivo no válido', 'No se pudo leer el archivo JSON.');
    }
  };
  lector.readAsText(archivo);
  e.target.value = '';
});

document.getElementById('btn-wipe').addEventListener('click', async () => {
  if (!await confirmar('¿Borrar todo el torneo?', `Se borrarán ${estado.jugadores.length} jugadores, las mesas, los niveles, las fichas, los conteos y el monto recaudado. La configuración de la pantalla de TV se conserva. No se puede deshacer: exporta un respaldo antes si lo necesitas.\n\nEscribe BORRAR para confirmar.`, 'Borrar todo', 'BORRAR')) return;
  enMarcha = false;
  clearInterval(idTemporizador);
  idTemporizador = null;
  estado = { ...estadoInicial(), tv: estado.tv };
  claveConteo = '';
  try {
    localStorage.removeItem(CLAVE_GUARDADO);
    sessionStorage.removeItem(CLAVE_RESPALDO);
  } catch {}
  ponerConfiguracion();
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

// Abre una mesa vacía con el primer número que esté libre
function abrirMesa() {
  let id = 1;
  while (estado.mesas.some(m => m.id === id)) id += 1;
  const mesa = { id, asientos: [] };
  estado.mesas.push(mesa);
  estado.mesas.sort((a, b) => a.id - b.id);
  return mesa;
}

function moverJugador(jugadorId, destinoId) {
  const j = estado.jugadores.find(x => x.id === jugadorId);
  const origen = estado.mesas.find(m => m.asientos.includes(jugadorId));
  if (!j || !origen) return;
  const destino = destinoId === 'nueva' ? abrirMesa() : estado.mesas.find(m => m.id === Number(destinoId));
  if (!destino || destino === origen || destino.asientos.length >= MAX_ASIENTOS) return;
  origen.asientos = origen.asientos.filter(id => id !== jugadorId);
  destino.asientos.push(jugadorId);
  estado.mesas = estado.mesas.filter(m => m.asientos.length > 0);
  guardar();
  dibujar();
  avisarMesas(`${j.nombre} pasó a la Mesa ${destino.id}, asiento ${destino.asientos.length}.${origen.asientos.length ? '' : ` La Mesa ${origen.id} quedó vacía y se eliminó.`}`);
}

function avisarMesas(texto) {
  document.getElementById('mesas-aviso').textContent = texto;
}

async function eliminarMesa(mesaId) {
  const mesa = estado.mesas.find(m => m.id === mesaId);
  const otras = estado.mesas.filter(m => m !== mesa);
  if (!mesa || !otras.length) return;
  const libres = otras.reduce((acc, m) => acc + MAX_ASIENTOS - m.asientos.length, 0);
  if (libres < mesa.asientos.length) {
    await avisar(`Todavía no se puede eliminar la Mesa ${mesa.id}`, `Tiene ${mesa.asientos.length} jugadores y en las otras mesas ${libres === 1 ? 'queda 1 asiento libre' : `quedan ${libres} asientos libres`}.`);
    return;
  }
  // Cada jugador va a la mesa que en ese momento tenga menos
  const cupos = otras.map(m => ({ mesa: m, total: m.asientos.length }));
  const cambios = mesa.asientos.map(id => {
    const cupo = cupos.reduce((menor, c) => (c.total < menor.total ? c : menor));
    cupo.total += 1;
    return { id, destino: cupo.mesa, asiento: cupo.total, nombre: estado.jugadores.find(j => j.id === id)?.nombre || '' };
  });
  const lista = cambios.map(c => `• ${c.nombre} → Mesa ${c.destino.id}, asiento ${c.asiento}`).join('\n');
  if (!await confirmar(`¿Eliminar la Mesa ${mesa.id}?`, `Sus jugadores siguen en el torneo con sus fichas y se cambian así:\n${lista}`, 'Eliminar mesa')) return;
  cambios.forEach(c => c.destino.asientos.push(c.id));
  estado.mesas = estado.mesas.filter(m => m !== mesa);
  guardar();
  dibujar();
  avisarMesas(`Mesa ${mesa.id} eliminada. ${cambios.map(c => `${c.nombre} → Mesa ${c.destino.id}, asiento ${c.asiento}`).join(' • ')}`);
}

document.getElementById('tables-container').addEventListener('change', e => {
  if (e.target.dataset.moverJugador) moverJugador(e.target.dataset.moverJugador, e.target.value);
});

document.getElementById('tables-container').addEventListener('click', e => {
  if (e.target.dataset.eliminarMesa) eliminarMesa(Number(e.target.dataset.eliminarMesa));
});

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
      destino = abrirMesa();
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
  avisarMesas('');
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
        <td><input type="text" inputmode="numeric" autocomplete="off" data-conteo="${escapar(j.id)}" value="${formatearMiles(estado.conteo[j.id])}" aria-label="Fichas contadas de ${escapar(j.nombre)}" /></td>
      </tr>
    `).join('') || '<tr><td colspan="4" class="muted">Sin jugadores activos.</td></tr>';
    tbody.querySelectorAll('[data-conteo]').forEach(inp => {
      inp.addEventListener('input', () => {
        formatearCampo(inp, formatearMiles);
        if (inp.value === '') delete estado.conteo[inp.dataset.conteo];
        else estado.conteo[inp.dataset.conteo] = Number(inp.value.replace(/\./g, ''));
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
  const detalle = r.jugadores.map(j => ({ id: j.id, nombre: j.nombre, antes: j.fichas, fichas: estado.conteo[j.id] }));
  r.jugadores.forEach(j => { j.fichas = estado.conteo[j.id]; });
  estado.conteos.push({
    fecha: formatearFechaHora(),
    en: Date.now(),
    momento: etiquetaNivel(estado.niveles, estado.nivelActual),
    breakId: pendiente ? pendiente.id : null,
    entregadas: r.entregadas,
    contadas: r.contadas,
    detalle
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

const MAX_FICHAS = 12;
const COLORES_FICHAS = ['#2563eb', '#f8fafc', '#ec4899', '#f97316', '#06b6d4', '#92400e', '#84cc16', '#94a3b8',
  ...DENOMINACIONES_INICIALES.map(d => d.color)];

// Las fichas claras llevan los detalles oscuros para que se distingan
function detalleFicha(color) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 205 ? '#334155' : '#f8fafc';
}

function fichaVisible(d) {
  return !d.oculta && d.valor > 0;
}

function marcarVisibilidadFicha(tarjeta, d) {
  tarjeta.classList.toggle('no-visible', !fichaVisible(d));
  const texto = tarjeta.querySelector('.badge');
  texto.textContent = d.oculta ? 'Oculta en la TV' : d.valor > 0 ? 'Visible en la TV' : 'Falta el valor';
  texto.className = `badge ${d.oculta ? 'b-red' : d.valor > 0 ? 'b-green' : 'b-warn'}`;
}

function dibujarDenominaciones() {
  const contenedor = document.getElementById('fichas-container');
  contenedor.innerHTML = estado.denominaciones.map((d, i) => `
    <div class="ficha-item">
      <div class="ficha-orden">
        <button type="button" class="secondary small" data-mover="-1" data-ficha="${i}" aria-label="Mover ficha ${i + 1} hacia la izquierda" ${i === 0 ? 'disabled' : ''}>◀</button>
        <strong>Posición ${i + 1}</strong>
        <button type="button" class="secondary small" data-mover="1" data-ficha="${i}" aria-label="Mover ficha ${i + 1} hacia la derecha" ${i === estado.denominaciones.length - 1 ? 'disabled' : ''}>▶</button>
      </div>
      <div class="ficha-poker" style="--ficha:${escapar(d.color)};--detalle:${detalleFicha(d.color)}"></div>
      <div class="field">
        <label for="ficha-valor-${i}">Valor</label>
        <input id="ficha-valor-${i}" type="text" inputmode="numeric" autocomplete="off" data-miles value="${valorMiles(d.valor)}" />
      </div>
      <div class="field">
        <label for="ficha-color-${i}">Color</label>
        <input id="ficha-color-${i}" type="color" value="${escapar(d.color)}" />
      </div>
      <span class="badge"></span>
      <div class="ficha-acciones">
        <button type="button" class="secondary small" data-ocultar="${i}">${d.oculta ? 'Mostrar' : 'Ocultar'}</button>
        <button type="button" class="danger small" data-quitar-ficha="${i}">Eliminar</button>
      </div>
    </div>
  `).join('');

  document.getElementById('btn-agregar-ficha').disabled = estado.denominaciones.length >= MAX_FICHAS;
  document.getElementById('fichas-total').textContent = `${estado.denominaciones.length} de ${MAX_FICHAS} fichas`;

  estado.denominaciones.forEach((d, i) => {
    const tarjeta = contenedor.children[i];
    marcarVisibilidadFicha(tarjeta, d);
    const valorEl = document.getElementById(`ficha-valor-${i}`);
    const colorEl = document.getElementById(`ficha-color-${i}`);
    valorEl.addEventListener('change', () => {
      d.valor = leerMiles(valorEl);
      valorEl.value = valorMiles(d.valor);
      marcarVisibilidadFicha(tarjeta, d);
      guardar();
    });
    colorEl.addEventListener('input', () => {
      d.color = colorEl.value;
      contenedor.querySelectorAll('.ficha-poker')[i].style.setProperty('--ficha', d.color);
      contenedor.querySelectorAll('.ficha-poker')[i].style.setProperty('--detalle', detalleFicha(d.color));
      guardar();
    });
  });
}

document.getElementById('btn-agregar-ficha').addEventListener('click', () => {
  const lista = estado.denominaciones;
  if (lista.length >= MAX_FICHAS) return;
  const usados = lista.map(d => d.color);
  lista.push({ color: COLORES_FICHAS.find(c => !usados.includes(c)) || '#64748b', valor: 0 });
  guardar();
  dibujarDenominaciones();
  document.getElementById(`ficha-valor-${lista.length - 1}`).select();
});

document.getElementById('fichas-container').addEventListener('click', async e => {
  const { ocultar, quitarFicha } = e.target.dataset;
  const ficha = estado.denominaciones[ocultar ?? quitarFicha];
  if (!ficha) return;
  if (ocultar) {
    ficha.oculta = !ficha.oculta;
  } else {
    if (!await confirmar(`¿Eliminar la ficha de ${formatoNumero(ficha.valor)}?`, 'Se quitará de la lista y de la TV. Si solo quieres dejar de mostrarla, usa “Ocultar”: así conservas su valor y su color.', 'Eliminar ficha')) return;
    estado.denominaciones = estado.denominaciones.filter(d => d !== ficha);
  }
  guardar();
  dibujarDenominaciones();
  if (ocultar) document.querySelector(`[data-ocultar="${ocultar}"]`).focus();
});

document.getElementById('fichas-container').addEventListener('click', e => {
  const boton = e.target.closest('[data-mover]');
  if (!boton) return;
  const desde = Number(boton.dataset.ficha);
  const hasta = desde + Number(boton.dataset.mover);
  const lista = estado.denominaciones;
  if (!lista[hasta]) return;
  [lista[desde], lista[hasta]] = [lista[hasta], lista[desde]];
  guardar();
  dibujarDenominaciones();
  // El foco sigue a la ficha para poder moverla varias veces seguidas
  const siguiente = document.querySelector(`[data-ficha="${hasta}"][data-mover="${boton.dataset.mover}"]`);
  (siguiente.disabled ? document.querySelector(`[data-ficha="${hasta}"]:not(:disabled)`) : siguiente).focus();
});

function dibujar() {
  dibujarReloj();
  dibujarDenominaciones();
  dibujarConteo();
  dibujarClientes();
  dibujarConfiguracionTV();
  const calculado = montoRecaudado({ ...estado, config: { ...estado.config, recaudado: 0 } });
  document.getElementById('cfg-recaudado').placeholder = calculado ? `Calculado: ${formatoNumero(calculado)}` : '';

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

  // Avisa cuando los jugadores que quedan caben en menos mesas
  const necesarias = Math.ceil(activos.length / MAX_ASIENTOS);
  const menor = estado.mesas.reduce((a, m) => (!a || m.asientos.length < a.asientos.length ? m : a), null);
  const sugerencia = document.getElementById('mesas-sugerencia');
  sugerencia.hidden = estado.mesas.length <= necesarias;
  sugerencia.textContent = sugerencia.hidden ? ''
    : `Los ${activos.length} jugadores caben en ${necesarias} mesa(s): puedes eliminar la Mesa ${menor.id}, que tiene ${menor.asientos.length}.`;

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
          <select data-mover-jugador="${escapar(j.id)}" aria-label="Mover a ${escapar(j.nombre)} a otra mesa">
            <option value="">Mover a…</option>
            ${estado.mesas.filter(x => x !== m).map(x => `<option value="${x.id}" ${x.asientos.length >= MAX_ASIENTOS ? 'disabled' : ''}>Mesa ${x.id} (${x.asientos.length >= MAX_ASIENTOS ? 'llena' : `${x.asientos.length}/${MAX_ASIENTOS}`})</option>`).join('')}
            ${m.asientos.length > 1 ? '<option value="nueva">Mesa nueva</option>' : ''}
          </select>
        </div>
      `;
    }).join('');

    tarjeta.innerHTML = `
      <div class="poker-head">
        <h3>Mesa ${m.id}</h3>
        <div class="row">
          <span class="badge ${m.asientos.length === MAX_ASIENTOS ? 'b-warn' : 'b-green'}">${m.asientos.length}/${MAX_ASIENTOS} asientos</span>
          ${estado.mesas.length > 1 ? `<button type="button" class="danger small" data-eliminar-mesa="${m.id}">Eliminar mesa</button>` : ''}
        </div>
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
      <td><input type="text" inputmode="numeric" autocomplete="off" data-miles value="${valorMiles(j.fichas)}" data-fichas="${j.id}" /></td>
      <td><input type="text" inputmode="numeric" autocomplete="off" data-miles value="${valorMiles(j.entregadas)}" data-entregadas="${j.id}" /></td>
      <td>${j.recompras}</td>
      <td>${j.addons || 0}</td>
      <td><span class="badge ${j.activo ? 'b-green' : 'b-red'}">${j.activo ? 'Activo' : 'Eliminado'}</span></td>
      <td style="display:flex; gap:5px; flex-wrap:wrap;">
        <button class="secondary small" data-editar="${j.id}">Editar</button>
        <button class="blue small" data-recompra="${j.id}">+Recompra</button>
        <button class="blue small" data-addon="${j.id}" ${j.activo ? '' : 'disabled'}>+Add-on</button>
        <button class="warn small" data-eliminar="${j.id}">${j.activo ? 'Eliminar' : 'Reingresar'}</button>
        <button class="danger small" data-borrar="${j.id}">Borrar</button>
      </td>
    `;
    tbodyPlayers.appendChild(tr);
  });

  tbodyPlayers.querySelectorAll('[data-fichas]').forEach(inp => {
    inp.addEventListener('change', () => {
      const j = estado.jugadores.find(x => x.id === inp.dataset.fichas);
      if (j) { j.fichas = leerMiles(inp); guardar(); dibujar(); }
    });
  });

  tbodyPlayers.querySelectorAll('[data-entregadas]').forEach(inp => {
    inp.addEventListener('change', () => {
      const j = estado.jugadores.find(x => x.id === inp.dataset.entregadas);
      if (j) { j.entregadas = leerMiles(inp); guardar(); dibujar(); }
    });
  });

  tbodyPlayers.querySelectorAll('[data-editar]').forEach(btn => {
    btn.addEventListener('click', () => editarJugador(btn.dataset.editar));
  });

  tbodyPlayers.querySelectorAll('[data-recompra]').forEach(btn => {
    btn.addEventListener('click', () => {
      const j = estado.jugadores.find(x => x.id === btn.dataset.recompra);
      if (j) { j.fichas += estado.config.fichasIniciales; j.entregadas += estado.config.fichasIniciales; j.recompras += 1; j.activo = true; asignarActivosAMesas(); guardar(); dibujar(); }
    });
  });

  tbodyPlayers.querySelectorAll('[data-addon]').forEach(btn => {
    btn.addEventListener('click', () => {
      const j = estado.jugadores.find(x => x.id === btn.dataset.addon);
      const fichas = estado.config.fichasAddon || estado.config.fichasIniciales;
      if (j) { j.fichas += fichas; j.entregadas += fichas; j.addons = (j.addons || 0) + 1; guardar(); dibujar(); }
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
      guardarPendientes(leerPendientes().filter(c => c.jugadorId !== btn.dataset.borrar));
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
      <td><input type="text" inputmode="numeric" autocomplete="off" data-miles value="${valorMiles(lvl.ciegaMenor)}" data-l="${i}" data-f="ciegaMenor" /></td>
      <td><input type="text" inputmode="numeric" autocomplete="off" data-miles value="${valorMiles(lvl.ciegaMayor)}" data-l="${i}" data-f="ciegaMayor" /></td>
      <td><input type="text" inputmode="numeric" autocomplete="off" data-miles value="${valorMiles(lvl.ante)}" data-l="${i}" data-f="ante" /></td>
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
      estado.niveles[i][f] = f === 'minutos' ? Math.max(0, Number(inp.value) || 0) : leerMiles(inp);
      if (f !== 'minutos') inp.value = valorMiles(estado.niveles[i][f]);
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
    { id: 'entregadas', etiqueta: 'Fichas entregadas (inscripción + recompras + add-ons)', tipo: 'number', valor: j.entregadas },
    { id: 'recompras', etiqueta: 'Recompras', tipo: 'number', valor: j.recompras },
    { id: 'addons', etiqueta: 'Add-ons', tipo: 'number', valor: j.addons }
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
  DATOS_INCOMPLETOS: 'Faltan los nombres o los apellidos.',
  DOCUMENTO_INVALIDO: 'El documento no es válido.',
  IMAGEN_NO_EXISTE: 'Esa imagen ya no existe en la nube.',
  LIMITE_IMAGENES: 'Ya hay 40 imágenes guardadas. Borra alguna que no uses.',
  CLIENTE_NO_EXISTE: 'Ese cliente ya no existe. Aprieta “Actualizar”.',
  PGRST202: 'Falta crear o actualizar la tabla en Supabase: ejecuta supabase/torneo_clientes.sql.',
  23505: 'Ya existe otro cliente con ese documento.',
  23514: 'Hay un dato que no es válido.'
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
    const error = new Error('Sin conexión con la nube. Revisa el internet.');
    error.sinConexion = true;
    throw error;
  }
  const texto = await r.text();
  let respuesta = null;
  try { respuesta = texto ? JSON.parse(texto) : null; } catch {}
  if (!r.ok) {
    const error = new Error(ERRORES_NUBE[respuesta?.message] || ERRORES_NUBE[respuesta?.code] || `La nube respondió con un error (${r.status}).`);
    error.faltaSql = respuesta?.code === 'PGRST202';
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
  imagenes = null;
  guardarClaveNube('');
  estadoNube(texto, esError);
  dibujarClientes();
  estadoImagenes('Conecta la nube para subir y elegir tus logos y fondos.');
  dibujarConfiguracionTV();
}

// Clientes inscritos sin conexión: esperan en este computador hasta conectar la nube
const CLAVE_PENDIENTES = 'torneo_holdem_es_clientes_pendientes';

function leerPendientes() {
  try { return JSON.parse(localStorage.getItem(CLAVE_PENDIENTES)) || []; } catch { return []; }
}

function guardarPendientes(lista) {
  try {
    if (lista.length) localStorage.setItem(CLAVE_PENDIENTES, JSON.stringify(lista));
    else localStorage.removeItem(CLAVE_PENDIENTES);
  } catch {}
}

async function listarClientes() {
  return (await llamarNube('torneo_clientes_listar')).map(c => ({
    ...c, nombres: c.nombres ?? c.nombre, apellidos: c.apellidos ?? '', tipo_documento: c.tipo_documento ?? 'rut', documento: c.documento ?? ''
  }));
}

async function subirPendientes() {
  const pendientes = leerPendientes();
  if (!pendientes.length) return;
  await llamarNube('torneo_clientes_importar', { p_clientes: pendientes.map(({ jugadorId, ...c }) => c) });
  clientes = await listarClientes();
  const enNube = p => clientes.find(c => c.tipo_documento === p.tipo_documento && c.documento === p.documento);
  pendientes.forEach(p => {
    const cliente = enNube(p);
    const jugador = estado.jugadores.find(j => j.id === p.jugadorId);
    if (cliente && jugador && !estaInscrito(cliente)) jugador.clienteId = cliente.id;
  });
  guardar();
  // Solo se quitan los que ya se ven en la nube; lo inscrito mientras tanto sigue en espera
  guardarPendientes(leerPendientes().filter(p => !enNube(p)));
}

async function cargarClientes() {
  estadoNube('Conectando con la nube…');
  try {
    clientes = await listarClientes();
    await subirPendientes();
    nubeConectada = true;
    guardarClaveNube(claveDirector);
    estadoNube(`Conectado • ${clientes.length} cliente(s) guardado(s)`);
    dibujarClientes();
    if (!imagenes) cargarImagenes();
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

const TIPOS_DOCUMENTO = { rut: 'RUT chileno', pasaporte: 'Pasaporte', extranjero: 'Identificación extranjera' };

function mostrarDocumento(c) {
  if (!c.documento) return 'Sin documento';
  if (c.tipo_documento !== 'rut') return `${c.tipo_documento === 'pasaporte' ? 'Pasaporte' : 'ID extranjera'} ${c.documento}`;
  return formatearRut(c.documento);
}

// Todas las palabras escritas deben estar en el cliente, en cualquier orden y sin importar tildes
function buscarClientes(texto) {
  const palabras = sinTildes(texto).split(/\s+/).map(p => (/^[\d.]+(-[\dk]?)?$/.test(p) ? p.replace(/[.-]/g, '') : p)).filter(Boolean);
  return clientes.filter(c => {
    const datos = sinTildes(`${c.nombres} ${c.apellidos} ${c.documento} ${c.documento.replace('-', '')} ${c.telefono}`);
    return palabras.every(p => datos.includes(p));
  });
}

// Primer nombre y primer apellido (respeta "de la Cruz"); completo si ya hay otro igual en el torneo
function nombreParaTorneo(c) {
  const apellido = c.apellidos.match(/^((de|del|la|las|los|san|santa|van|von|der|da|di|dos)\s+)*\S+/i)?.[0] || '';
  const corto = `${c.nombres.split(/\s+/)[0]} ${apellido}`.trim();
  const repetido = estado.jugadores.some(j => sinTildes(j.nombre) === sinTildes(corto));
  return repetido ? `${c.nombres} ${c.apellidos}`.trim() : corto;
}

function estaInscrito(c) {
  return estado.jugadores.some(j => j.clienteId === c.id);
}

function inscribirCliente(c) {
  if (c && !estaInscrito(c)) inscribirJugador(nombreParaTorneo(c), c.id);
}

function dibujarSugerencias() {
  const d = leerFormularioJugador();
  const texto = `${d.nombres} ${d.apellidos} ${d.documento}`.trim();
  const caja = document.getElementById('sugerencias');
  document.getElementById('ayuda-buscar').hidden = nubeConectada;
  const enEspera = leerPendientes().length;
  document.getElementById('ayuda-buscar-texto').textContent = `La lista de clientes no está conectada, pero puedes inscribir igual. Con documento, el jugador se guardará en tus clientes cuando la conectes.${enEspera ? ` En espera: ${enEspera}.` : ''}`;
  caja.hidden = !nubeConectada || !texto;
  if (caja.hidden) { caja.innerHTML = ''; return; }
  const encontrados = buscarClientes(texto);
  caja.innerHTML = encontrados.slice(0, 8).map(c => {
    const inscrito = estaInscrito(c);
    return `<button type="button" data-elegir="${escapar(c.id)}" ${inscrito ? 'disabled' : ''}>
      <span>${escapar(`${c.nombres} ${c.apellidos}`)}</span>
      <span class="muted">${inscrito ? 'Ya está en el torneo' : escapar(mostrarDocumento(c))}</span>
    </button>`;
  }).join('')
    + (encontrados.length > 8 ? `<p class="muted" style="padding:8px 12px;">Hay ${encontrados.length - 8} más. Sigue escribiendo para filtrar.</p>` : '')
    + (d.apellidos || d.documento ? '' : `<button type="button" class="registrar" data-accion="registrar">+ Registrar cliente nuevo “${escapar(texto)}”</button>`)
    + (d.documento ? '' : `<button type="button" data-accion="solo-nombre"><span>Inscribir “${escapar(texto)}” sin registrarlo</span></button>`);
  caja.hidden = !caja.innerHTML;
}

function pedirCliente(titulo, c = {}) {
  const respuesta = pedirDatos(titulo, [
    { id: 'nombres', etiqueta: 'Nombres', valor: c.nombres, obligatorio: true },
    { id: 'apellidos', etiqueta: 'Apellidos', valor: c.apellidos, obligatorio: true },
    { id: 'tipo', etiqueta: 'Tipo de documento', valor: c.tipo_documento || 'rut', opciones: TIPOS_DOCUMENTO },
    { id: 'documento', etiqueta: 'Número de documento', valor: c.documento, obligatorio: true },
    { id: 'telefono', etiqueta: 'Teléfono (opcional)', tipo: 'tel', valor: c.telefono },
    { id: 'nota', etiqueta: 'Nota (opcional)', valor: c.nota }
  ], d => {
    if (!d.nombres || !d.apellidos) return 'Escribe los nombres y los apellidos.';
    const documento = normalizarDocumento(d.tipo, d.documento);
    if (!documento) return d.tipo === 'rut' ? 'El RUT no es válido: revisa los números y el dígito verificador.' : 'El número de documento no es válido.';
    const otro = clientes.find(x => x.id !== c.id && x.tipo_documento === d.tipo && x.documento === documento);
    return otro ? `Ese documento ya está registrado: ${otro.nombres} ${otro.apellidos}.` : '';
  });
  const tipo = document.getElementById('dato-tipo');
  const documento = document.getElementById('dato-documento');
  const ajustar = () => {
    documento.placeholder = tipo.value === 'rut' ? 'Ej: 11.333.555-k' : '';
    if (tipo.value === 'rut') formatearCampo(documento, formatearRut);
  };
  tipo.addEventListener('change', ajustar);
  documento.addEventListener('input', ajustar);
  ajustar();
  return respuesta;
}

function guardarCliente(d, id = null) {
  return cambiarEnNube('torneo_clientes_guardar', {
    p_id: id, p_nombres: d.nombres, p_apellidos: d.apellidos, p_tipo_documento: d.tipo,
    p_documento: normalizarDocumento(d.tipo, d.documento), p_telefono: d.telefono, p_nota: d.nota
  });
}

async function registrarCliente(texto = '', inscribir = false) {
  const palabras = texto.split(/\s+/).filter(Boolean);
  const inicial = normalizarRut(texto) ? { documento: texto }
    : { nombres: palabras.slice(0, Math.max(1, Math.floor(palabras.length / 2))).join(' '), apellidos: palabras.slice(Math.max(1, Math.floor(palabras.length / 2))).join(' ') };
  const d = await pedirCliente('Registrar cliente', inicial);
  if (!d) return;
  const cliente = await guardarCliente(d);
  if (cliente && inscribir) inscribirCliente(cliente);
}

const MAX_CLIENTES_VISIBLES = 50;

function dibujarClientes() {
  document.getElementById('form-nube').hidden = nubeConectada;
  document.getElementById('nube-panel').hidden = !nubeConectada;
  dibujarSugerencias();

  const visibles = buscarClientes(document.getElementById('cliente-buscar').value);
  const inscritos = new Set(estado.jugadores.map(j => j.clienteId).filter(Boolean));
  document.getElementById('tbody-clientes').innerHTML = visibles.slice(0, MAX_CLIENTES_VISIBLES).map(c => `
    <tr>
      <td><strong>${escapar(c.nombres)}</strong></td>
      <td><strong>${escapar(c.apellidos)}</strong></td>
      <td>${escapar(mostrarDocumento(c))}</td>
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
  `).join('') || '<tr><td colspan="6" class="muted">Sin clientes para mostrar.</td></tr>';
  document.getElementById('clientes-total').textContent = visibles.length > MAX_CLIENTES_VISIBLES
    ? `Se muestran ${MAX_CLIENTES_VISIBLES} de ${formatoNumero(visibles.length)}. Usa el buscador para encontrar a los demás.` : '';
}

async function importarExcel(archivo) {
  let leido;
  try {
    leido = await leerClientesDeArchivo(archivo);
  } catch (error) {
    await avisar('No se pudo importar', error.message);
    return;
  }
  const { validos, errores } = leido;
  const listaErrores = errores.length
    ? `\n\nNo se importarán ${errores.length} fila(s) con problemas:\n${errores.join('\n')}` : '';
  if (!validos.length) {
    await avisar('No hay clientes para importar', `Revisa el archivo.${listaErrores}`);
    return;
  }
  const muestra = validos.slice(0, 3).map(c => `• Nombres: ${c.nombres} | Apellidos: ${c.apellidos} | ${mostrarDocumento(c)}`).join('\n');
  if (!await confirmar(`¿Importar ${formatoNumero(validos.length)} cliente(s)?`,
    `Revisa que los datos estén en su lugar:\n${muestra}\n\nLos que ya estén registrados con el mismo documento no se modifican.${listaErrores}`, 'Importar')) return;

  let nuevos = 0;
  try {
    for (let i = 0; i < validos.length; i += 500) {
      estadoNube(`Importando ${formatoNumero(Math.min(i + 500, validos.length))} de ${formatoNumero(validos.length)}…`);
      nuevos += await llamarNube('torneo_clientes_importar', { p_clientes: validos.slice(i, i + 500) });
    }
  } catch (error) {
    await cargarClientes();
    await avisar('La importación no terminó', `${error.message}\nSe alcanzaron a guardar ${nuevos} cliente(s). Puedes importar el mismo archivo otra vez: no se repetirán.`);
    return;
  }
  await cargarClientes();
  await avisar('Importación lista', `Clientes nuevos: ${formatoNumero(nuevos)}\nYa estaban registrados: ${formatoNumero(validos.length - nuevos)}\nFilas con problemas: ${formatoNumero(errores.length)}`);
}

document.getElementById('btn-importar-excel').addEventListener('click', () => document.getElementById('input-excel').click());
document.getElementById('input-excel').addEventListener('change', e => {
  const archivo = e.target.files[0];
  e.target.value = '';
  if (archivo) importarExcel(archivo);
});

document.getElementById('form-nube').addEventListener('submit', e => {
  e.preventDefault();
  const campo = document.getElementById('nube-clave');
  claveDirector = campo.value;
  campo.value = '';
  cargarClientes();
});

document.getElementById('nube-ver-clave').addEventListener('change', e => {
  document.getElementById('nube-clave').type = e.target.checked ? 'text' : 'password';
});

document.getElementById('btn-ir-clientes').addEventListener('click', () => {
  abrirPestana('clientes');
  document.getElementById('nube-clave').focus();
});

document.getElementById('btn-nube-actualizar').addEventListener('click', cargarClientes);
document.getElementById('btn-nube-salir').addEventListener('click', () => desconectarNube('Desconectado. Los clientes siguen guardados en la nube.'));
document.getElementById('cliente-buscar').addEventListener('input', dibujarClientes);

document.getElementById('btn-cliente-nuevo').addEventListener('click', () => registrarCliente());

document.getElementById('tbody-clientes').addEventListener('click', async e => {
  const { clienteInscribir, clienteEditar, clienteBorrar } = e.target.dataset;
  const c = clientes.find(x => x.id === (clienteInscribir || clienteEditar || clienteBorrar));
  if (!c) return;
  if (clienteInscribir) {
    inscribirCliente(c);
  } else if (clienteEditar) {
    const d = await pedirCliente('Editar cliente', c);
    if (d) guardarCliente(d, c.id);
  } else if (await confirmar(`¿Borrar a ${c.nombres} ${c.apellidos} de los clientes?`, 'Se borrará de la nube y no se puede deshacer. Si está jugando, sigue en el torneo.', 'Borrar cliente')) {
    cambiarEnNube('torneo_clientes_borrar', { p_id: c.id });
  }
});

// Configuración de la pantalla de TV
const DATOS_TV = {
  precios: 'Valores de inscripción', ronda: 'Ronda', inscripciones: 'Inscripciones', jugadores: 'Jugadores activos',
  mesas: 'Mesas', recompras: 'Recompras', addons: 'Add-ons', conteo: 'Conteo (fichas en juego)', promedio: 'Promedio de fichas',
  pozo: 'Pozo (monto recaudado)', hora: 'Hora', tiempo: 'Tiempo de juego', break: 'Siguiente break',
  fichas: 'Valor de las fichas', lideres: 'Líderes en fichas'
};
const IMAGENES_INCLUIDAS = {
  logo: [{ id: '', nombre: 'Sin logo' }],
  fondo: [{ id: 'naipes', nombre: 'Naipes' }, { id: 'liso', nombre: 'Verde liso' }]
};
// La imagen elegida se copia en este navegador: la TV la muestra aunque se corte el internet
const CLAVE_IMAGEN = 'torneo_holdem_es_imagen_';
let imagenes = null;  // miniaturas de la nube; null si todavía no se cargan

function imagenLocal(tipo) {
  try {
    const guardada = JSON.parse(localStorage.getItem(CLAVE_IMAGEN + tipo));
    return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(guardada?.datos) ? guardada : null;
  } catch { return null; }
}

function esIncluida(tipo, id) {
  return IMAGENES_INCLUIDAS[tipo].some(i => i.id === id);
}

function estadoImagenes(texto, esError = false) {
  const el = document.getElementById('imagenes-estado');
  el.textContent = texto;
  el.className = esError ? 'txt-error' : 'muted';
}

function ponerCamposTV() {
  document.querySelectorAll('[data-tv]').forEach(campo => {
    const valor = estado.tv[campo.dataset.tv];
    campo.value = campo.matches('[data-miles]') ? (valor ? valorMiles(valor) : '') : valor;
  });
  document.getElementById('tvc-oscurecer').value = estado.tv.oscurecer;
}

function dibujarConfiguracionTV() {
  const visible = id => (id === 'pozo' ? estado.config.recaudadoEnTV : !estado.tv.ocultos.includes(id));
  const lista = document.getElementById('tvc-datos');
  if (!lista.children.length) {
    lista.innerHTML = Object.entries(DATOS_TV).map(([id, nombre]) =>
      `<label class="opcion"><input type="checkbox" data-mostrar="${id}" /> ${nombre}</label>`).join('');
  }
  lista.querySelectorAll('[data-mostrar]').forEach(c => { c.checked = visible(c.dataset.mostrar); });
  document.getElementById('tvc-oscurecer-valor').textContent = `${estado.tv.oscurecer}%`;
  document.getElementById('btn-imagenes-conectar').hidden = nubeConectada;
  document.getElementById('btn-subir-logo').disabled = !imagenes;
  document.getElementById('btn-subir-fondo').disabled = !imagenes;
  dibujarGaleria('logo');
  dibujarGaleria('fondo');
}

function dibujarGaleria(tipo) {
  const enUso = estado.tv[tipo];
  const lista = [...IMAGENES_INCLUIDAS[tipo], ...(imagenes || []).filter(i => i.tipo === tipo)];
  // Sin conexión no hay miniaturas, pero la que está en uso se conoce igual
  if (!lista.some(i => i.id === enUso)) {
    const local = imagenLocal(tipo);
    lista.push({ id: enUso, nombre: 'La que está en uso', miniatura: local?.id === enUso ? local.datos : '', soloLocal: true });
  }
  document.getElementById(`galeria-${tipo}`).innerHTML = lista.map(i => `
    <div class="galeria-item ${i.id === enUso ? 'en-uso' : ''}">
      <div class="galeria-muestra ${tipo === 'fondo' ? 'cubrir' : ''} ${tipo === 'fondo' && esIncluida(tipo, i.id) ? `fondo-${i.id}` : ''}"
        ${i.miniatura ? `style="background-image:url('${escapar(i.miniatura)}')"` : ''}>${i.id === '' ? '<span class="muted">Sin logo</span>' : ''}</div>
      <strong>${escapar(i.nombre)}</strong>
      <div class="row">
        ${i.id === enUso ? '<span class="badge b-green">En uso</span>' : `<button type="button" class="small" data-usar="${escapar(i.id)}">Usar</button>`}
        ${esIncluida(tipo, i.id) || i.soloLocal ? '' : `<button type="button" class="danger small" data-borrar-imagen="${escapar(i.id)}">Borrar</button>`}
      </div>
    </div>
  `).join('');
}

async function cargarImagenes() {
  estadoImagenes('Cargando las imágenes…');
  try {
    imagenes = await llamarNube('torneo_imagenes_listar');
    estadoImagenes(`Conectado • ${imagenes.length} imagen(es) guardada(s)`);
    asegurarImagenes();
  } catch (error) {
    estadoImagenes(error.faltaSql ? 'Falta crear la tabla de imágenes en Supabase: ejecuta supabase/torneo_imagenes.sql y recarga la página.' : error.message, true);
  }
  dibujarConfiguracionTV();
}

// Deja la imagen guardada en este navegador, que es de donde la lee la TV
async function traerImagen(tipo, id, datos = null) {
  if (esIncluida(tipo, id) || imagenLocal(tipo)?.id === id) return;
  const completa = datos || await llamarNube('torneo_imagenes_obtener', { p_id: id });
  try {
    localStorage.setItem(CLAVE_IMAGEN + tipo, JSON.stringify({ id, datos: completa }));
  } catch {
    throw new Error('El navegador no tiene espacio para guardar la imagen.');
  }
}

// Si se cambió de computador, falta traer las imágenes que usa el torneo
async function asegurarImagenes() {
  if (!nubeConectada) return;
  for (const tipo of ['logo', 'fondo']) {
    try { await traerImagen(tipo, estado.tv[tipo]); } catch (error) { estadoImagenes(`No se pudo traer el ${tipo} en uso. ${error.message}`, true); }
  }
}

async function usarImagen(tipo, id, datos = null) {
  try {
    await traerImagen(tipo, id, datos);
  } catch (error) {
    await avisar('No se pudo usar la imagen', error.message);
    return;
  }
  estado.tv[tipo] = id;
  guardar();
  dibujarConfiguracionTV();
}

async function subirImagen(tipo, archivo) {
  const boton = document.getElementById(`btn-subir-${tipo}`);
  boton.disabled = true;
  try {
    estadoImagenes('Subiendo la imagen…');
    const { datos, miniatura } = await prepararImagen(archivo, tipo, document.getElementById('logo-quitar-blanco').checked);
    const nombre = archivo.name.replace(/\.[^.]+$/, '').trim().slice(0, 60).trim() || 'Sin nombre';
    const id = await llamarNube('torneo_imagenes_subir', { p_tipo: tipo, p_nombre: nombre, p_datos: datos, p_miniatura: miniatura });
    imagenes.push({ id, tipo, nombre, miniatura });
    estadoImagenes(`Conectado • ${imagenes.length} imagen(es) guardada(s)`);
    await usarImagen(tipo, id, datos);
  } catch (error) {
    estadoImagenes(error.message, true);
    await avisar('No se pudo subir la imagen', error.message);
  }
  dibujarConfiguracionTV();
}

['logo', 'fondo'].forEach(tipo => {
  const entrada = document.getElementById(`input-${tipo}`);
  document.getElementById(`btn-subir-${tipo}`).addEventListener('click', () => entrada.click());
  entrada.addEventListener('change', () => {
    const archivo = entrada.files[0];
    entrada.value = '';
    if (archivo) subirImagen(tipo, archivo);
  });
  document.getElementById(`galeria-${tipo}`).addEventListener('click', async e => {
    const { usar, borrarImagen } = e.target.dataset;
    if (usar !== undefined) { usarImagen(tipo, usar); return; }
    const imagen = imagenes?.find(i => i.id === borrarImagen);
    if (!imagen) return;
    const enUso = estado.tv[tipo] === imagen.id;
    if (!await confirmar(`¿Borrar “${imagen.nombre}”?`, `Se borrará de la nube y no se puede deshacer.${enUso ? ' Es la que se está mostrando en la TV.' : ''}`, 'Borrar imagen')) return;
    try {
      await llamarNube('torneo_imagenes_borrar', { p_id: imagen.id });
    } catch (error) {
      await avisar('No se pudo borrar', error.message);
      return;
    }
    imagenes = imagenes.filter(i => i !== imagen);
    estadoImagenes(`Conectado • ${imagenes.length} imagen(es) guardada(s)`);
    if (enUso) estado.tv[tipo] = IMAGENES_INCLUIDAS[tipo][0].id;
    guardar();
    dibujarConfiguracionTV();
  });
});

document.querySelectorAll('[data-tv]').forEach(campo => {
  campo.addEventListener('input', () => {
    estado.tv[campo.dataset.tv] = campo.matches('[data-miles]') ? leerMiles(campo) : campo.value;
    guardar();
  });
  campo.addEventListener('change', () => dibujar());
});

document.getElementById('tvc-datos').addEventListener('change', e => {
  const id = e.target.dataset.mostrar;
  if (id === 'pozo') {
    estado.config.recaudadoEnTV = e.target.checked;
    document.getElementById('cfg-recaudado-tv').checked = e.target.checked;
  } else {
    estado.tv.ocultos = estado.tv.ocultos.filter(x => x !== id);
    if (!e.target.checked) estado.tv.ocultos.push(id);
  }
  guardar();
});

document.getElementById('tvc-oscurecer').addEventListener('input', e => {
  estado.tv.oscurecer = Number(e.target.value);
  document.getElementById('tvc-oscurecer-valor').textContent = `${estado.tv.oscurecer}%`;
  guardar();
});

document.getElementById('btn-imagenes-conectar').addEventListener('click', () => document.getElementById('btn-ir-clientes').click());

function iniciarNube() {
  try { claveDirector = localStorage.getItem(CLAVE_NUBE) || ''; } catch {}
  if (claveDirector) cargarClientes();
}

// Pantalla de TV: solo lee lo guardado por el director, nunca escribe
document.getElementById('btn-tv').addEventListener('click', () => {
  const ofrecerEnlace = () => {
    const dialogo = document.getElementById('dialogo-tv');
    if (!dialogo.open) dialogo.showModal();
  };
  let tv = null;
  try {
    tv = window.open(`${location.href.split('#')[0]}#tv`, 'tv_torneo_holdem', 'popup,width=1280,height=720');
  } catch {}
  if (!tv) { ofrecerEnlace(); return; }
  tv.focus();
  // Algunos bloqueadores dejan abrir la ventana y la cierran enseguida
  setTimeout(() => { if (tv.closed) ofrecerEnlace(); }, 800);
});

document.getElementById('enlace-tv').addEventListener('click', () => document.getElementById('dialogo-tv').close());
document.getElementById('btn-cerrar-tv').addEventListener('click', () => document.getElementById('dialogo-tv').close());

const TV_POR_PAGINA = 5;
const TV_SEGUNDOS_PAGINA = 8;

// Normalmente muestra a los líderes. Al guardar un conteo recorre dos veces a
// todos los jugadores, de a 5, indicando quién subió o bajó de fichas.
function dibujarPosicionesTV(e, activos) {
  const orden = [...activos].sort((a, b) => b.fichas - a.fichas);
  const paginas = Math.ceil(orden.length / TV_POR_PAGINA);
  const conteo = e.conteos[e.conteos.length - 1];
  const paso = Math.floor((Date.now() - conteo?.en) / (TV_SEGUNDOS_PAGINA * 1000));
  const mostrarConteo = paso >= 0 && paso < paginas * 2;
  const desde = mostrarConteo ? (paso % paginas) * TV_POR_PAGINA : 0;
  const visibles = orden.slice(desde, desde + TV_POR_PAGINA);

  // Un conteo nuevo se muestra siempre, aunque los líderes estén ocultos
  document.getElementById('tv-posiciones').hidden = !mostrarConteo && e.tv.ocultos.includes('lideres');
  document.getElementById('tv-titulo-lideres').textContent = mostrarConteo
    ? `Nuevo conteo${paginas > 1 ? ` (${paso % paginas + 1}/${paginas})` : ''}` : 'Líderes en fichas';
  const cambio = j => {
    const antes = mostrarConteo ? conteo.detalle.find(d => d.id === j.id)?.antes : undefined;
    if (antes === undefined || antes === j.fichas) return '';
    return j.fichas > antes ? '<span class="txt-ok">▲</span> ' : '<span class="txt-error">▼</span> ';
  };
  let html = visibles.map((j, i) =>
    `<div class="tv-lider"><span class="nombre">${desde + i + 1}. ${escapar(j.nombre)}</span><strong>${cambio(j)}${formatoNumero(j.fichas)}</strong></div>`).join('');
  // Filas vacías para que el panel no cambie de tamaño en la última página
  if (mostrarConteo && paginas > 1) html += '<div class="tv-lider" style="visibility:hidden">&nbsp;</div>'.repeat(TV_POR_PAGINA - visibles.length);
  document.getElementById('tv-lideres').innerHTML = html || '<div class="tv-lider">Sin jugadores inscritos.</div>';
}

function formatoDuracion(segundos, conSegundos = true) {
  const dos = n => String(n).padStart(2, '0');
  const h = Math.floor(segundos / 3600);
  const m = Math.floor(segundos / 60) % 60;
  return conSegundos ? `${h}:${dos(m)}:${dos(Math.floor(segundos % 60))}` : `${h}:${dos(m)}`;
}

function segundosHastaBreak(e, r) {
  let total = r.segundos;
  for (let i = r.nivel + 1; i < e.niveles.length; i += 1) {
    if (e.niveles[i].descanso) return total;
    total += (e.niveles[i].minutos || 15) * 60;
  }
  return null;
}

// Logo y fondo: solo se tocan cuando cambian, porque son imágenes pesadas
const imagenesPuestas = {};
function dibujarImagenesTV(e) {
  const pantalla = document.getElementById('pantalla-tv');
  const oscuro = Math.min(90, Math.max(0, Number(e.tv.oscurecer) || 0)) / 100;
  pantalla.style.setProperty('--oscuro', oscuro);

  if (imagenesPuestas.logo !== e.tv.logo) {
    const local = e.tv.logo ? imagenLocal('logo') : null;
    const lista = !e.tv.logo || local?.id === e.tv.logo;
    const logo = document.getElementById('tv-logo');
    logo.hidden = !e.tv.logo || !lista;
    if (!logo.hidden) logo.src = local.datos;
    if (lista) imagenesPuestas.logo = e.tv.logo;
  }

  const clave = `${e.tv.fondo}|${oscuro}`;
  if (imagenesPuestas.fondo !== clave) {
    const incluido = esIncluida('fondo', e.tv.fondo);
    const local = incluido ? null : imagenLocal('fondo');
    const lista = incluido || local?.id === e.tv.fondo;
    pantalla.classList.toggle('fondo-liso', e.tv.fondo === 'liso');
    pantalla.classList.toggle('fondo-naipes', e.tv.fondo === 'naipes' || !lista);
    pantalla.style.backgroundImage = lista && !incluido
      ? `linear-gradient(rgba(0, 0, 0, ${oscuro}), rgba(0, 0, 0, ${oscuro})), url("${local.datos}")` : '';
    if (lista) imagenesPuestas.fondo = clave;
  }
}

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
  const nombre = e.tv.nombre || '♠ ♥ Torneo Texas Hold\'em ♦ ♣';
  poner('tv-nombre', nombre);
  document.getElementById('tv-nombre').style.fontSize = `min(2.6vw, 4.6vh, ${(61 / nombre.length / 0.72).toFixed(2)}vw)`;
  poner('tv-lugar', e.tv.lugar);
  poner('tv-precios', [['INSCRIPCIÓN', e.tv.valorInscripcion], ['REINGRESO', e.tv.valorReingreso], ['ADD-ON', e.tv.valorAddon]]
    .filter(([, valor]) => valor).map(([nombre, valor]) => `${nombre} $${formatoNumero(valor)}`).join('  •  '));
  document.querySelectorAll('#pantalla-tv [data-dato]').forEach(el => { el.hidden = e.tv.ocultos.includes(el.dataset.dato); });
  dibujarImagenesTV(e);

  const ahora = new Date();
  poner('tv-hora', `${ahora.getHours() % 12 || 12}:${String(ahora.getMinutes()).padStart(2, '0')}:${String(ahora.getSeconds()).padStart(2, '0')} ${ahora.getHours() < 12 ? 'am' : 'pm'}`);
  poner('tv-tiempo', formatoDuracion(tiempoJugado(e) / 1000, false));
  const paraBreak = segundosHastaBreak(e, r);
  poner('tv-break', enBreak ? 'Ahora' : paraBreak === null ? 'Sin break' : formatoDuracion(paraBreak));
  poner('tv-ronda', e.niveles.slice(0, r.nivel + 1).filter(n => !n.descanso).length);
  poner('tv-inscripciones', formatoNumero(e.jugadores.length));
  poner('tv-recompras', formatoNumero(e.jugadores.reduce((acc, j) => acc + Number(j.recompras || 0), 0)));
  poner('tv-addons', formatoNumero(e.jugadores.reduce((acc, j) => acc + Number(j.addons || 0), 0)));
  poner('tv-estado', !corriendo ? 'EN PAUSA' : enBreak ? 'DESCANSO' : 'EN JUEGO');
  document.getElementById('tv-estado').className = `tv-estado badge ${corriendo ? 'b-green' : 'b-warn'}`;
  const ciegas = `${formatoNumero(lvl.ciegaMenor)} / ${formatoNumero(lvl.ciegaMayor)}`;
  poner('tv-ciegas', ciegas);
  document.getElementById('tv-ciegas').style.fontSize = `min(5.6vw, 9.5vh, ${(48 / ciegas.length / 0.62).toFixed(2)}vw)`;
  poner('tv-ante', formatoNumero(lvl.ante));
  poner('tv-siguiente', describirNivel(sig));

  const activos = e.jugadores.filter(j => j.activo);
  const total = activos.reduce((acc, j) => acc + Number(j.fichas || 0), 0);
  poner('tv-jugadores', formatoNumero(activos.length));
  poner('tv-mesas', e.mesas.length);
  poner('tv-fichas', formatoNumero(total));
  poner('tv-promedio', formatoNumero(activos.length ? Math.round(total / activos.length) : 0));

  document.getElementById('tv-caja-recaudado').hidden = !e.config.recaudadoEnTV || !montoRecaudado(e);
  poner('tv-recaudado', `$${formatoNumero(montoRecaudado(e))}`);

  dibujarPosicionesTV(e, activos);

  const valores = e.denominaciones.filter(fichaVisible);
  document.getElementById('tv-panel-valores').hidden = !valores.length || e.tv.ocultos.includes('fichas');
  // El tamaño depende del espacio libre, de cuántas fichas hay y del número más largo, para que siempre quepan
  const cajaValores = document.getElementById('tv-valores');
  const columnas = valores.length > 6 ? 2 : 1;
  const filas = Math.max(1, Math.ceil(valores.length / columnas));
  const largo = Math.max(1, ...valores.map(d => formatoNumero(d.valor).length));
  const alto = Math.min(cajaValores.clientHeight / filas, innerHeight * 0.075);
  const anchoTexto = cajaValores.clientWidth / columnas - alto * 0.88 - innerWidth * 0.014;
  cajaValores.style.setProperty('--columnas', columnas);
  cajaValores.style.setProperty('--filas', filas);
  cajaValores.style.setProperty('--alto', `${alto.toFixed(1)}px`);
  cajaValores.style.setProperty('--letra', `${Math.min(alto * 0.6, anchoTexto / largo / 0.62).toFixed(1)}px`);
  cajaValores.innerHTML = valores
    .map(d => `<div class="tv-ficha"><div class="ficha-poker" style="--ficha:${escapar(d.color)};--detalle:${detalleFicha(d.color)}"></div><strong>${formatoNumero(d.valor)}</strong></div>`)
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
    guardar();
  });

  tomarControl();
  navigator.storage?.persist?.().catch(() => {});  // pide al navegador no borrar los datos
  const alCerrar = { nivel: estado.nivelActual, segundos: estado.segundosRestantes, hora: estado.guardadoEn, jugado: estado.jugado };
  const seguiaCorriendo = Boolean(estado.enMarcha && estado.finNivel);
  if (seguiaCorriendo) {
    enMarcha = true;
    idTemporizador = setInterval(latido, 1000);
    latido();
  }
  ponerConfiguracion();
  ponerCamposTV();
  guardar();
  dibujar();
  if (seguiaCorriendo) avisarReanudacion(alCerrar);
  iniciarNube();
}

// Uso sin internet e instalación como app (solo cuando se abre desde una web)
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
