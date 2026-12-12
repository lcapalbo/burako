# SEO para Burako (2026-12-12)

Se mejoraron los metadatos de la portada y se agregó una página estática de reglas para búsquedas. La página menciona de forma natural Burako/Buraco y su relación con la canasta y la familia del rummy, aclarando que las variantes pueden tener reglas distintas.

Para evitar mantener las reglas duplicadas, Vite genera el contenido HTML de `/reglas/` durante el build desde `reglas-burako.md`, con el mismo renderizador Markdown usado por la aplicación. Se configuraron el sitemap, `robots.txt` y una decisión técnica para páginas públicas indexables. Se recomendó mantener el diálogo como acceso principal y dejar que los buscadores descubran `/reglas/` mediante el sitemap.

Verificación: `npm test`, `npm run build` y `git diff --check` pasaron. Se comprobó que la página generada incluye las secciones y tablas de las reglas completas.
