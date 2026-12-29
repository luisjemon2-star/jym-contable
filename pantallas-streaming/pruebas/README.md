# Pruebas de la tienda
- `diseno.py` descarga la página publicada y recorre cada sección en Android, iPhone (vertical y horizontal) y computador con datos inventados. También usa los filtros, los avisos de WhatsApp y Agregar cuenta como lo haría una persona. Si la página publicada es la anterior, le aplica antes los cambios de `parche.py`.
- `enlaces.sh` comprueba en un Android simulado que WhatsApp y los enlaces se abran fuera de la app.
- También abre la tienda dentro de la app de Android, con la app actual y con la 1.0.0 (`app-1.0.0.js`), la primera vez y las siguientes.
- `parche.py` tiene los cambios de la 2.9; los de la 2.7 y la 2.8 quedaron con ese número en el nombre.
