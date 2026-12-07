# Mejoras de IA y avatares

- Período: 2026-12-03 a 2026-12-06

## Resumen

Se corrigieron decisiones tácticas de distintos perfiles de computadora, se acotaron búsquedas para evaluar combinaciones y pozos grandes, y se incorporó la selección persistente de avatar del jugador con ajustes visuales relacionados. Los cambios conservaron la legalidad del motor y se acompañaron con regresiones en los escenarios reportados.

## IA y decisiones de juego

- Se corrigieron secuencias en las que la IA gastaba fichas útiles en la primera extensión disponible en vez de completar —o acercarse a— una canasta. El planificador ahora puede reservar fichas para una extensión de mayor valor, con presupuesto determinista y retorno a la heurística existente si no encuentra un plan.
- Se mejoró el uso del pozo para priorizar canastas propias ya bajadas, permitir reubicar comodines al extender escaleras y completar tanto la primera como una canasta posterior con fichas del pozo y comodines. Se corrigió también la clasificación de los doses: un `#2` del color de una escalera puede ser natural; en otros colores puede actuar como comodín.
- El evaluador del pozo compara combinaciones disjuntas, juegos grandes y mejoras de canastas, considera comodines liberados o preservados y penaliza las fichas que quedarían sin aprovechar. Al agotarse el montón, la decisión compara el valor neto de las jugadas con el costo de las fichas que quedarían en el atril; si no resulta rentable, la mano puede terminar normalmente.
- En manos grandes, Multivac prioriza bajar canastas puras y juegos naturales, puede bajar el tramo central de escaleras largas y evita volver impuras las canastas con comodines o doses salvo cuando la jugada permite tomar el muerto o cerrar.
- Se repararon secuencias de cierre que encadenan varias combinaciones y extensiones, incluidas las que usan comodines, sin dejar de considerar escenarios de primera y segunda canasta.
- Se redujeron cálculos redundantes al puntuar descartes, comparar extensiones, validar jugadas y buscar canastas desde la mano. Las cachés se mantienen dentro de la decisión correspondiente; no se reportaron benchmarks de tiempo para estas optimizaciones.

## Avatar y presentación

- Se agregó a la pantalla de bienvenida un selector flotante con cinco avatares de jugador. La opción elegida se guarda localmente, se restaura al volver y se valida al cargar; un valor inválido vuelve al avatar predeterminado.
- El selector quedó junto al modo de juego, alineado y usable en pantallas pequeñas. El avatar seleccionado se muestra también durante la partida y en la vista previa con el mismo fondo circular.
- El color de fondo del avatar se trasladó a una capa HTML para no alterar el arte SVG al diferenciar a la pareja superior. También se aumentó su tamaño en pantallas grandes y se ajustó el contraste del reverso de las fichas.
- Al iniciar o reiniciar una partida, las mesas y el pozo vuelven al modo de visualización normal.

## Cobertura y verificación registradas

Se agregaron o ajustaron pruebas de regresión para los escenarios concretos de Data, Multivac, Bender y NPC, además de casos de pozos rentables y no rentables, búsqueda en manos grandes, escaleras puras, uso de comodines y cierres. Las sesiones reportaron ejecuciones exitosas de `npm test` y `npm run build`; algunas también verificaron `git diff --check`. Los conteos de pruebas variaron entre sesiones a medida que se incorporaron más casos.

## Decisiones

La búsqueda determinista con presupuesto y fallback queda registrada en [0006](../decisions/0006-busqueda-tactica-ia.md). La preferencia de avatar amplía la persistencia local establecida en [0003](../decisions/0003-persistencia-local.md); no se incorporaron backend, cuentas ni sincronización.
