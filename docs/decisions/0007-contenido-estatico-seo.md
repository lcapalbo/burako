# 0007: Contenido estático para páginas públicas indexables

## Contexto

La aplicación principal es una SPA de React publicada en GitHub Pages. El contenido dentro de diálogos no tiene una URL propia y no está presente en el HTML inicial, lo que limita su utilidad como página de destino desde buscadores.

## Decisión

Las páginas públicas de contenido orientado a búsquedas se publican como documentos HTML estáticos procesados por Vite. La portada de la aplicación conserva la SPA; las páginas estáticas enlazan a ella y comparten sus reglas funcionales como referencia.

## Consecuencias

- Las páginas de contenido tienen URL, metadatos y HTML rastreable sin modificar la lógica del juego.
- Las páginas nuevas deben añadirse como entradas de build y mantenerse alineadas con `reglas-burako.md`.
- El sitemap debe enumerar solo las páginas públicas canónicas del sitio.
