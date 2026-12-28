# Pantallas Streaming (app)

App de Android y versión instalable para iPhone de la tienda. Es independiente de JyM Contable: vive en la rama `pantallas-streaming`.

- `web/`: contenedor que descarga la página publicada en Apps Script y conecta sus llamadas con `doPost`. Sirve igual para el APK y para una página web.
- `android/`: app nativa (`co.jym.pantallas`) que lleva `web/` por dentro.
- `logo/`: logo e iconos. `python3 logo/hacer_iconos.py` los genera de nuevo.

Los cambios de la tienda se publican en Apps Script y llegan solos a la app. Solo hace falta un APK nuevo al cambiar algo de esta carpeta: sube `versionCode` y `versionName` en `android/app/build.gradle`.

Aquí no van claves ni datos de clientes: el repositorio es público.
