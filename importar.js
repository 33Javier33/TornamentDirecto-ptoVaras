// Lectura de clientes desde Excel (.xlsx) o CSV, sin librerías externas

function sinTildes(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

// Devuelve el RUT como 12345678-5, o null si el dígito verificador no corresponde
function normalizarRut(texto) {
  const limpio = String(texto ?? '').toUpperCase().replace(/[^0-9K]/g, '').replace(/^0+/, '');
  if (!/^\d{6,8}[0-9K]$/.test(limpio)) return null;
  const cuerpo = limpio.slice(0, -1);
  let suma = 0;
  [...cuerpo].reverse().forEach((d, i) => { suma += Number(d) * (2 + i % 6); });
  const resto = 11 - suma % 11;
  const dv = resto === 11 ? '0' : resto === 10 ? 'K' : String(resto);
  return dv === limpio.slice(-1) ? `${cuerpo}-${dv}` : null;
}

// Pone puntos y guion a medida que se escribe: 11.333.555-k
function formatearRut(texto) {
  const limpio = String(texto ?? '').toLowerCase().replace(/[^0-9k]/g, '').replace(/k(?!$)/g, '').replace(/^0+/, '').slice(0, 9);
  if (limpio.length < 2) return limpio;
  return `${limpio.slice(0, -1).replace(/\B(?=(\d{3})+$)/g, '.')}-${limpio.slice(-1)}`;
}

// Pone puntos de miles a medida que se escribe: 1.250.000
function formatearMiles(texto) {
  const limpio = String(texto ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 9);
  return limpio.replace(/\B(?=(\d{3})+$)/g, '.');
}

// Aplica un formato en un campo sin mover el cursor de donde se está editando
function formatearCampo(campo, formatear) {
  const antes = campo.value.slice(0, campo.selectionStart).replace(/[^0-9kK]/g, '').length;
  const nuevo = formatear(campo.value);
  if (nuevo === campo.value) return;
  campo.value = nuevo;
  let posicion = 0;
  for (let vistos = 0; posicion < nuevo.length && vistos < antes; posicion += 1) {
    if (/[0-9k]/.test(nuevo[posicion])) vistos += 1;
  }
  campo.setSelectionRange(posicion, posicion);
}

function normalizarDocumento(tipo, texto) {
  if (tipo === 'rut') return normalizarRut(texto);
  const limpio = String(texto ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
  return /^[A-Z0-9-]{3,30}$/.test(limpio) ? limpio : null;
}

// Extrae los archivos de un .xlsx (que por dentro es un ZIP)
function abrirZip(buffer) {
  const v = new DataView(buffer);
  let fin = buffer.byteLength - 22;
  while (fin >= 0 && v.getUint32(fin, true) !== 0x06054b50) fin -= 1;
  if (fin < 0) throw new Error('El archivo Excel está dañado.');
  const entradas = {};
  let p = v.getUint32(fin + 16, true);
  for (let n = v.getUint16(fin + 10, true); n > 0; n -= 1) {
    const largoNombre = v.getUint16(p + 28, true);
    const nombre = new TextDecoder().decode(new Uint8Array(buffer, p + 46, largoNombre));
    entradas[nombre] = { metodo: v.getUint16(p + 10, true), largo: v.getUint32(p + 20, true), inicio: v.getUint32(p + 42, true) };
    p += 46 + largoNombre + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return async nombre => {
    const e = entradas[nombre];
    if (!e) return null;
    const desde = e.inicio + 30 + v.getUint16(e.inicio + 26, true) + v.getUint16(e.inicio + 28, true);
    let datos = new Blob([new Uint8Array(buffer, desde, e.largo)]).stream();
    if (e.metodo === 8) datos = datos.pipeThrough(new DecompressionStream('deflate-raw'));
    return new DOMParser().parseFromString(await new Response(datos).text(), 'application/xml');
  };
}

// Devuelve las filas de la primera hoja como listas de textos
async function leerXlsx(buffer) {
  const abrir = abrirZip(buffer);
  const etiquetas = (nodo, nombre) => [...nodo.getElementsByTagNameNS('*', nombre)];
  const texto = nodo => etiquetas(nodo, 't').map(t => t.textContent).join('');

  const hoja = etiquetas(await abrir('xl/workbook.xml'), 'sheet')[0];
  const idHoja = [...hoja.attributes].find(a => a.localName === 'id' && a.prefix).value;
  const destino = etiquetas(await abrir('xl/_rels/workbook.xml.rels'), 'Relationship')
    .find(r => r.getAttribute('Id') === idHoja).getAttribute('Target');
  const compartidos = await abrir('xl/sharedStrings.xml');
  const textos = compartidos ? etiquetas(compartidos, 'si').map(texto) : [];

  const xml = await abrir(destino.startsWith('/') ? destino.slice(1) : `xl/${destino}`);
  return etiquetas(xml, 'row').map((fila, i) => {
    const valores = [];
    etiquetas(fila, 'c').forEach(celda => {
      const letras = (celda.getAttribute('r') || '').replace(/\d/g, '');
      const columna = letras ? [...letras].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : valores.length;
      const tipo = celda.getAttribute('t');
      const crudo = etiquetas(celda, 'v')[0]?.textContent ?? '';
      valores[columna] = tipo === 's' ? textos[Number(crudo)]
        : tipo === 'inlineStr' ? texto(celda)
        : !tipo || tipo === 'n' ? (crudo === '' ? '' : String(Number(crudo)))
        : crudo;
    });
    return { numero: Number(fila.getAttribute('r')) || i + 1, valores: Array.from(valores, x => String(x ?? '').trim()) };
  });
}

function leerCsv(buffer) {
  let texto;
  try { texto = new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
  catch { texto = new TextDecoder('windows-1252').decode(buffer); }
  const primera = texto.split('\n')[0];
  const separador = [';', ',', '\t'].sort((a, b) => primera.split(b).length - primera.split(a).length)[0];
  const filas = [['']];
  let comillas = false;
  for (let i = 0; i < texto.length; i += 1) {
    const l = texto[i];
    const fila = filas[filas.length - 1];
    if (comillas) {
      if (l !== '"') fila[fila.length - 1] += l;
      else if (texto[i + 1] === '"') { fila[fila.length - 1] += '"'; i += 1; }
      else comillas = false;
    } else if (l === '"') comillas = true;
    else if (l === separador) fila.push('');
    else if (l === '\n') filas.push(['']);
    else if (l !== '\r') fila[fila.length - 1] += l;
  }
  return filas.map((valores, i) => ({ numero: i + 1, valores: valores.map(x => x.trim()) }));
}

// Reconoce las columnas por su título. Sin títulos usa el orden: nombres, apellidos, RUT.
function reconocerColumnas(filas) {
  for (const [i, fila] of filas.slice(0, 15).entries()) {
    const t = fila.valores.map(sinTildes);
    const buscar = patron => t.flatMap((x, c) => (patron.test(x) ? [c] : []));
    const col = {
      apellidos: buscar(/^(?!.*nombre).*(apellido|paterno|materno)/),
      nombres: buscar(/^(?!.*apellido).*nombre/),
      rut: buscar(/^(r\.?u\.?[tn]\.?)(\W|$)/),
      dv: buscar(/^(dv|d\.v\.?|digito.*)$/),
      pasaporte: buscar(/pasaporte/),
      extranjero: buscar(/extranjer/)
    };
    if (col.nombres.length && col.apellidos.length && (col.rut.length || col.pasaporte.length || col.extranjero.length)) {
      return { col, desde: i + 1 };
    }
  }
  const base = filas.find(f => f.valores.some(Boolean));
  const rut = base ? base.valores.findIndex(x => normalizarRut(x)) : -1;
  if (rut === 2) return { col: { nombres: [0], apellidos: [1], rut: [2] }, desde: 0 };
  if (rut === 4) return { col: { nombres: [0, 1], apellidos: [2, 3], rut: [4] }, desde: 0 };
  return null;
}

async function leerClientesDeArchivo(archivo) {
  const buffer = await archivo.arrayBuffer();
  const firma = new Uint8Array(buffer.slice(0, 2));
  if (firma[0] === 0xd0 && firma[1] === 0xcf) {
    throw new Error('Es un Excel antiguo (.xls) o protegido con contraseña. Guárdalo como “Libro de Excel (.xlsx)” sin contraseña y vuelve a intentarlo.');
  }
  let filas;
  try {
    filas = firma[0] === 0x50 && firma[1] === 0x4b ? await leerXlsx(buffer) : leerCsv(buffer);
  } catch {
    throw new Error('No se pudo leer el archivo. Guárdalo de nuevo como “Libro de Excel (.xlsx)”.');
  }
  const formato = reconocerColumnas(filas);
  if (!formato) {
    throw new Error('No reconocí las columnas. La primera fila debe tener los títulos: Nombres, Apellidos y RUT (o Pasaporte). Se lee solo la primera hoja.');
  }

  const { col, desde } = formato;
  const validos = [];
  const errores = [];
  const vistos = new Set();
  filas.slice(desde).forEach(({ numero, valores }) => {
    const unir = columnas => (columnas || []).map(c => valores[c]).filter(Boolean).join(' ').replace(/\s+/g, ' ');
    const nombres = unir(col.nombres);
    const apellidos = unir(col.apellidos);
    const rut = unir(col.rut);
    const tipo = rut ? 'rut' : unir(col.pasaporte) ? 'pasaporte' : 'extranjero';
    const original = rut ? rut + unir(col.dv) : unir(col[tipo]);
    if (!nombres && !apellidos && !original) return;
    const documento = normalizarDocumento(tipo, original);
    if (!nombres || !apellidos) errores.push(`Fila ${numero}: falta ${nombres ? 'el apellido' : 'el nombre'}`);
    else if (!original) errores.push(`Fila ${numero}: ${nombres} ${apellidos}, sin documento`);
    else if (!documento) errores.push(`Fila ${numero}: ${nombres} ${apellidos}, documento no válido (${original})`);
    else if (vistos.has(`${tipo}:${documento}`)) errores.push(`Fila ${numero}: ${nombres} ${apellidos}, documento repetido en el archivo`);
    else {
      vistos.add(`${tipo}:${documento}`);
      validos.push({ nombres, apellidos, tipo_documento: tipo, documento });
    }
  });
  return { validos, errores };
}
