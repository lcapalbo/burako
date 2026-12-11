# Animaciones de cierre y simplificacion de dialogos

- Periodo: 2026-12-11

## Resumen

Se completaron ajustes de interfaz derivados del uso de la mesa:

- Se hizo mas visible la animacion de final de mano y final de partida.
- Se aumentó el peso de los números en las fichas otorgando más visibilidad al color.
- Se redujo el contenido auxiliar de los dialogos de puntos y reglas.

Ambos cambios quedaron separados en commits independientes y no modificaron las reglas de Burako ni la logica de juego.

## Animacion del corte y del cierre

- El banner de resultado aparece con una entrada breve de desplazamiento y crecimiento.
- Los avatares que cortan reciben un rebote de escala, desde el valor habitual del turno activo `1.14` hasta `1.5`.
- El rebote dura `1.1 s` y se repite dos veces antes de volver a la escala normal.
- El cambio conserva el brillo y el resaltado existentes del avatar activo o cortador.
- El efecto sigue deshabilitado mediante `prefers-reduced-motion`.
- La modificacion esta concentrada en [`src/styles.css`](../../src/styles.css).

## Simplificacion de dialogos

- Se elimino el eyebrow `Resumen de la partida` del dialogo de puntos, junto con su markup y sus estilos asociados.
- Se elimino el encabezado `Guia rapida` del dialogo de reglas.
- Se elimino el boton inferior `Cerrar` del dialogo de puntos. El cierre continua disponible mediante la cruz del encabezado y al tocar fuera del dialogo.
- Las clases CSS sobrantes se retiraron junto con los elementos que ya no se renderizan.
- Los cambios afectan a [`src/components/PointsDialog.tsx`](../../src/components/PointsDialog.tsx), [`src/components/RulesDialog.tsx`](../../src/components/RulesDialog.tsx) y [`src/styles.css`](../../src/styles.css).

## Cobertura y verificacion

- Los cambios de animacion se registraron en el commit `d31618f`.
- La simplificacion de dialogos se registro en el commit `4d711eb`.
- La iteracion inicial de animacion ejecuto `npm test`, `npm run build` y `git diff --check` sin errores.
- Los ajustes posteriores de duracion y dialogos verificaron el build de produccion correctamente.

## Decisiones

- No se modifica ninguna decision tecnica vigente:
  - [0004](../decisions/0004-renderizado-reglas.md) sigue cubriendo el renderizado de reglas desde el Markdown.
  - Las animaciones permanecen como presentacion CSS local y no agregan estado persistido ni cambios de arquitectura.
