# JyM Contable

App Android de contabilidad personal de JyM Contables, construida con Vite + Capacitor.

- `src/engine.js`: motor contable (misma lógica de las hojas BANCOS, P&G, CXP y CXC del Excel).
- `src/main.js`: interfaz.
- Cada etiqueta `vX.Y.Z` compila la APK firmada en GitHub Actions y la publica en *Releases*. La app consulta la última versión publicada y ofrece actualizar.

Los datos financieros **no** están en este repositorio: viven en el celular y se cargan desde un archivo de respaldo.
