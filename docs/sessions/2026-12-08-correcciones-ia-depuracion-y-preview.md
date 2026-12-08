# Correcciones de IA, depuración y preview

- Período: 2026-12-08

## Resumen

Se revisaron y corrigieron varias decisiones de la inteligencia artificial en partidas individuales y por parejas, con especial foco en escaleras que compiten entre ellas, valoración del pozo según la modalidad y ejecución de extensiones con comodines. Además, se amplió el utilitario de depuración del estado de partida y se incrementó el contraste visual de las fichas destacadas en el preview.

## Consolidacion tactica de la IA

- Se corrigio el comportamiento de perfiles con manipulacion tactica que evitaban extender una escalera pura de cuatro fichas: ahora reservan las fichas que forman una extension propia antes de bajar una escalera competidora. Los perfiles sin esa preferencia siguen extendiendo normalmente.
- Se separó la valoración del pozo según la modalidad. En partidas por puntos, la primera canasta tiene prioridad y las canastas adicionales siguen siendo valiosas; en partidas por corte no se otorga un bono especial a una canasta extra ni a purificarla si el equipo ya tiene canasta.
- Cuando se levanta el pozo despues de bajar un juego o descartar, las extensiones largas pueden aplicarse en bloque si no pueden ejecutarse legalmente de a una ficha. La ejecucion permite atravesar estados intermedios y conserva como resultado final una combinacion valida.
- Se identifico y corrigio una inconsistencia entre la prediccion tactica y la ejecucion de escaleras con comodines en parejas. La preferencia de ubicar comodines en el interior sigue vigente para bajadas normales, pero cede cuando la jugada permite tomar el muerto directamente o cerrar.
- Los predictores y el ejecutor ahora reconocen esos casos prioritarios de manera consistente, con pruebas independientes para toma directa del muerto y cierre.

## Depuración y presentación

- Se amplio `burakoDebug` con `getState()` y `setState(json)`.
- `getState()` imprime solamente el JSON serializado del estado activo, para copiarlo y reutilizarlo.
- `setState()` acepta un objeto o un string JSON, valida el formato y la cantidad de jugadores, cancela el turno actual de la computadora y reinicia la interaccion antes de restaurar el escenario.
- El uso quedo documentado en el README.
- El preview de fichas conserva el glow actual y ahora incorpora un borde coral visible, igual al usado para las fichas seleccionadas del atril. Tambien se mantuvo un contorno coral con movimiento reducido.

## Cobertura y verificacion

- Se agregaron pruebas para perfiles con y sin manipulación de escaleras, valoración del pozo por modalidad, restauración de tests previos de pozos rentables y escenarios de extensión en bloque.
- Se agregaron regresiones para tomar el muerto directamente y cerrar desde escaleras con comodin cuando esas jugadas son tacticamente prioritarias.
- La sesion registro `148` pruebas aprobadas despues de incorporar el helper de depuracion.
- Se ejecutaron `npm test`, `npm run build` y `git diff --check` en las correcciones verificadas.

## Decisiones

- La preferencia estratégica de evitar comodines extremos en parejas queda subordinada a jugadas legales prioritarias que permiten tomar el muerto directamente o cerrar.
- No se adopta una decisión técnica nueva para depuración ni para el preview: ambos amplían capacidades existentes sin modificar el stack, el formato persistido ni la arquitectura de la aplicación.
- La búsqueda táctica acotada y el comportamiento de fallback siguen registrados en [0006](../decisions/0006-busqueda-tactica-ia.md).
