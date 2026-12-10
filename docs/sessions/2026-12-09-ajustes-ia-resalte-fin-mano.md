# Ajustes de IA al levantar el pozo y resalte del fin de mano

- Período: 2026-12-09

## Resumen

Se revisaron dos escenarios distintos encontrados durante el uso: una decisión incorrecta de la IA al levantar el pozo y la falta de énfasis visual al terminar una mano o una partida. También se confirmó y reforzó que la evaluación del pozo compara extensiones propias con juegos nuevos, incluyendo escaleras competidoras y canastas.

## Evaluación del pozo y prioridades tácticas

- Se detectó que HAL levantaba el pozo, pero después bajaba como juego nuevo una pierna que podía extender una pierna propia ya visible.
- Se corrigió la decisión para priorizar las fichas compatibles con juegos propios existentes antes de sustituirlas por una combinación nueva.
- Después se amplió la corrección al caso general: al levantar el pozo, la IA ahora compara extensiones posibles, juegos nuevos y opciones de la mano antes de guardar la acción que ejecutará.
- Se incorporó a la evaluación la utilidad de extensiones a escaleras, su cercanía o transformación en canasta, la posibilidad de purificarlas y la cantidad de fichas del pozo que se pueden aprovechar.
- Una canasta de escalera ya formada solo recibe prioridad de extensión si puede purificarse o si la jugada permite cerrar.
- Se eliminó el reemplazo tardío de la acción planeada por una extensión improvisada; la acción elegida tras el análisis se conserva para la ejecución.
- Se agregaron casos para piernas, escaleras purificables, escaleras que no pueden purificarse y escaleras no canasta que compiten con una escalera nueva.

## Resalte del cierre

- Cuando termina una mano, se resalta y agranda el avatar del jugador o equipo que cortó. En parejas se destacan ambos integrantes.
- El volumen del efecto coincide con el tamaño usado durante el turno del jugador (`scale(1.14)`).
- No se destaca al equipo ganador por puntos si no fue quien cortó, y tampoco se aplica resaltado cuando la mano termina por agotarse el montón.
- Se agregó una animación breve al aparecer el `result-banner` para hacer más visible el final de la mano.
- Ambos efectos respetan `prefers-reduced-motion`.

## Cobertura y verificación

- Los commits relacionados con estas mejoras fueron `73687bc`, `608822b`, `f30df70` y `e0e6c25`.
- La exploración y depuración confirmó que faltaban pruebas específicas de escaleras tras levantar el pozo y que el motor ya debía usar una única decisión coherente entre selección y ejecución.
- Al finalizar los escenarios revisados se verificaron **153 pruebas** aprobadas de la lógica de IA y juego.
- Se ejecutaron `npm test` y `npm run build` con éxito en la sesión de IA.
- La modificación visual pendiente conserva `git diff --check` sin errores y se verificó con el build del proyecto.

## Decisiones

- Al levantar el pozo, las extensiones existentes deben participar en la comparación estratégica junto con los juegos nuevos y no solo ejecutarse por el orden de primera ficha encontrada.
- La acción elegida después de levantar el pozo debe ser coherente con la evaluación que decidió levantarlo.
- La preferencia por evitar comodines extremos en escaleras se mantiene como criterio normal, pero cede ante prioridades legales como cerrar, tomar el muerto o purificar una canasta.
- La búsqueda táctica de la IA sigue bajo [0006](../decisions/0006-busqueda-tactica-ia.md); no se introduce una nueva arquitectura ni cambia el formato persistido.
