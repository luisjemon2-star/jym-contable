/* ---------- Instalar la app ---------- */
/* Al publicar un APK nuevo, cambia aquí su enlace. */
var APK = 'https://github.com/luisjemon2-star/jym-contable/releases/download/pantallas-v1.0.0/Pantallas-Streaming-1.0.0.apk';
function vistaApp() {
  var so = document.documentElement.classList, ios = so.contains('so-ios'), dentro = typeof window.atras === 'function';
  var paso = function (n, t, items) {
    return '<div class="paso"><span class="num">' + n + '</span><div><h4>' + t + '</h4><ol>' + items.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ol></div></div>';
  };
  var android = '<div class="glass card"><h3 style="margin:0 0 4px">Android</h3><p class="mut" style="margin:0 0 14px">Para Android 7 o superior. Pesa menos de 1 MB.</p>' +
    (dentro ? '<p style="margin:0 0 14px">Ya estás usando la app. Copia el enlace si quieres compartirla.</p>' : '<a class="btn baja" href="' + APK + '" target="_blank" rel="noopener">' + ico('descarga') + 'Descargar app para Android</a>') +
    '<div class="fila" style="margin-top:10px"><button onclick="copiar(APK)">' + ico('copiar') + 'Copiar enlace de descarga</button></div>' +
    '<div class="guia" style="margin-top:18px">' +
    paso(1, 'Descarga', ['Abre esta sección desde tu Android y toca <b>Descargar app para Android</b>.', 'Si el navegador avisa que el archivo puede ser dañino, toca <b>Descargar de todos modos</b>. Sale con las apps que no vienen de Play Store.']) +
    paso(2, 'Abre el archivo', ['Toca <b>Abrir</b> cuando termine, o búscalo en <b>Descargas</b>. Se llama Pantallas-Streaming.', 'Si Android no te deja, toca <b>Configuración</b>, activa <b>Permitir de esta fuente</b> y vuelve atrás.']) +
    paso(3, 'Instala', ['Toca <b>Instalar</b>. Si aparece Play Protect, abre <b>Más detalles</b> y elige <b>Instalar de todas formas</b>.', 'Al terminar, vuelve a desactivar el permiso del paso 2.']) +
    paso(4, 'Entra', ['Abre <b>Pantallas Streaming</b> y entra con tu mismo usuario y contraseña.', 'Los cambios de la tienda llegan solos a la app.']) + '</div></div>';
  var iphone = '<div class="glass card"><h3 style="margin:0 0 4px">iPhone</h3><p class="mut" style="margin:0 0 14px">El archivo de Android no funciona en iPhone. Agrega la tienda a tu pantalla de inicio:</p><ol style="margin:0;padding-left:20px;display:grid;gap:8px">' +
    '<li>Abre la tienda en <b>Safari</b>.</li><li>Toca <b>Compartir</b>, el cuadro con la flecha hacia arriba.</li><li>Elige <b>Agregar a inicio</b> y toca <b>Agregar</b>.</li></ol></div>';
  return '<div class="cab"><div><h2>Instalar la app</h2><p class="mut" style="margin:0">Lleva la tienda en tu celular y ábrela con un toque.</p></div></div><div class="dos">' + (ios ? iphone + android : android + iphone) + '</div>';
}

