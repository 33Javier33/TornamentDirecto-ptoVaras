// Prepara los logos y fondos antes de subirlos: los achica, los comprime y,
// si se pide, le quita al logo el fondo blanco.

function cargarArchivoImagen(archivo) {
  return new Promise((resolver, rechazar) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolver(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rechazar(new Error('El archivo no es una imagen que el navegador pueda leer. Usa PNG, JPG o WebP.')); };
    img.src = url;
  });
}

function dibujarEnLienzo(origen, maxAncho, maxAlto) {
  const ancho = origen.naturalWidth || origen.width;
  const alto = origen.naturalHeight || origen.height;
  const escala = Math.min(1, maxAncho / ancho, maxAlto / alto);
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.max(1, Math.round(ancho * escala));
  lienzo.height = Math.max(1, Math.round(alto * escala));
  lienzo.getContext('2d').drawImage(origen, 0, 0, lienzo.width, lienzo.height);
  return lienzo;
}

// Borra solo el blanco que toca los bordes de la imagen; el blanco de adentro del logo queda igual
function quitarFondoBlanco(lienzo) {
  const { width: w, height: h } = lienzo;
  const ctx = lienzo.getContext('2d');
  const imagen = ctx.getImageData(0, 0, w, h);
  const px = imagen.data;
  const esBlanco = i => px[i * 4 + 3] === 255 && Math.min(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) > 225;
  const fuera = new Uint8Array(w * h);
  const pendientes = [];
  const visitar = i => { if (!fuera[i] && esBlanco(i)) { fuera[i] = 1; pendientes.push(i); } };
  const vecinos = (i, accion) => {
    const x = i % w;
    if (x > 0) accion(i - 1);
    if (x < w - 1) accion(i + 1);
    if (i >= w) accion(i - w);
    if (i < w * (h - 1)) accion(i + w);
  };
  for (let x = 0; x < w; x += 1) { visitar(x); visitar((h - 1) * w + x); }
  for (let y = 0; y < h; y += 1) { visitar(y * w); visitar(y * w + w - 1); }
  while (pendientes.length) vecinos(pendientes.pop(), visitar);

  // El contorno quedó mezclado con blanco: se vuelve translúcido para que no se note un borde claro
  const contorno = new Set();
  for (let i = 0; i < w * h; i += 1) if (fuera[i]) vecinos(i, v => { if (!fuera[v]) contorno.add(v); });
  [...contorno].forEach(i => vecinos(i, v => { if (!fuera[v]) contorno.add(v); }));
  contorno.forEach(i => {
    const p = i * 4;
    if (px[p + 3] !== 255) return;
    const alfa = 1 - Math.min(px[p], px[p + 1], px[p + 2]) / 255;
    for (let c = 0; c < 3; c += 1) px[p + c] = alfa ? Math.round((px[p + c] - 255 * (1 - alfa)) / alfa) : 0;
    px[p + 3] = Math.round(alfa * 255);
  });
  for (let i = 0; i < w * h; i += 1) if (fuera[i]) px[i * 4 + 3] = 0;
  ctx.putImageData(imagen, 0, 0);
}

// Devuelve { datos, miniatura } listos para guardar
async function prepararImagen(archivo, tipo, quitarBlanco) {
  const img = await cargarArchivoImagen(archivo);
  const esLogo = tipo === 'logo';
  const formato = esLogo ? 'image/webp' : 'image/jpeg';  // el logo necesita transparencia
  const maximo = esLogo ? 500000 : 900000;
  let lienzo = esLogo ? dibujarEnLienzo(img, 700, 700) : dibujarEnLienzo(img, 1920, 1920);
  if (esLogo && quitarBlanco) quitarFondoBlanco(lienzo);
  let calidad = 0.9;
  let datos = lienzo.toDataURL(formato, calidad);
  while (datos.length > maximo && lienzo.width > 100) {
    if (calidad > 0.6) calidad -= 0.15;
    else lienzo = dibujarEnLienzo(lienzo, lienzo.width * 0.8, lienzo.height * 0.8);
    datos = lienzo.toDataURL(formato, calidad);
  }
  return { datos, miniatura: dibujarEnLienzo(lienzo, 240, 240).toDataURL(formato, 0.8) };
}
