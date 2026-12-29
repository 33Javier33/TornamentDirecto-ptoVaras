# TornamentDirecto-ptoVaras
Pantalla para realizar torneos de Texas Hold'em, con pantalla proyectada en TV.

## Archivos
- `index.html`: estructura del panel del director y de la pantalla de TV
- `styles.css`: diseño
- `importar.js`: lectura de clientes desde Excel/CSV y validación de RUT
- `imagenes.js`: prepara los logos y fondos de la TV antes de subirlos
- `script.js`: lógica (reloj, mesas, jugadores, ciegas y TV)
- `supabase/torneo_clientes.sql`: tabla de clientes en la nube (se ejecuta una vez en Supabase)
- `supabase/torneo_imagenes.sql`: tabla de logos y fondos de la TV (se ejecuta una vez, después de la anterior)
- `manifest.webmanifest`, `sw.js`, `icons/`: instalación como app y uso sin internet

No usa librerías externas ni requiere compilación: se abre `index.html` y funciona.
La TV es la misma página abierta con `#tv`; lee los datos que guarda el director en
`localStorage` (incluida una copia del logo y del fondo en uso), por lo que ambas ventanas deben estar en el mismo equipo y navegador.

## A futuro: APK o .exe
- **Windows (.exe):** Electron puede cargar `index.html` tal cual. La ventana de TV se abre con `window.open`.
- **Android (APK):** Capacitor puede empaquetar estos archivos. Un WebView no abre una segunda
  ventana en la TV: habrá que reemplazar la acción del botón `btn-tv` por una pantalla secundaria
  nativa (API `Presentation` de Android) y pasarle los datos del torneo.
- El respaldo se descarga con un enlace `blob:`; en el APK habrá que guardarlo con un plugin de archivos.
