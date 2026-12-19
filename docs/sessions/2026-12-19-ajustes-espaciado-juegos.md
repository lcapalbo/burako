# Espaciado de juegos y vistas previas (2026-12-19)

Se corrigieron dos problemas de espaciado en los juegos de la mesa:

- En densidad mínima, la ficha posterior a un comodín de escalera ya no recibe margen adicional cuando es la última ficha; así no aumenta la separación con el juego siguiente.
- Se agregó compensación al contenedor de las vistas previas de agregar y bajar un juego. La compensación varía con la densidad y el tamaño de pantalla para neutralizar el margen negativo de las fichas y mantener el espaciado normal entre juegos.

Los cambios afectan a [`src/components/GameTable.tsx`](../../src/components/GameTable.tsx) y [`src/styles.css`](../../src/styles.css). No cambian las reglas de juego ni la lógica de las jugadas.

Verificación: `npm test` (163 pruebas), `npm run build` y `git diff --check` pasaron.
