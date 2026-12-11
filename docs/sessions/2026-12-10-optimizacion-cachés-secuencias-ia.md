# Optimización de cachés y secuencias de IA

- Período: 2026-12-10

## Resumen

Se atacaron tres duplicaciones de cálculo detectadas al analizar el turno de HAL 9000: clasificación repetida de combinaciones, predicciones repetidas de cierre o toma del muerto y partición repetida del atril durante la simulación de secuencias.

## Caché de tipos de combinación

- Se agregó una caché local de `getMeldKind()` durante una decisión completa de la IA.
- Las claves usan los IDs ordenados de las fichas, por lo que conjuntos equivalentes reutilizan el resultado aunque hayan sido construidos en otro orden.
- La caché se crea al comenzar `runComputerTurnSteps()` y se descarta al terminar.
- Se incorporaron estadísticas de aciertos y fallos a `computer:turn-plan-complete` para diagnosticar su utilidad.

## Cachés de cierre y toma del muerto

- Se agregó una caché separada para `canCloseAfterMeldSequence()` y otra para `canTakeDeadAfterMeldSequence()`.
- Las claves representan la mano del jugador, sus juegos propios, el estado del muerto, el modo, la fase y la ficha restringida.
- Los resultados se mantienen durante un turno únicamente. No se comparten entre turnos ni entre estados persistidos distintos.
- Los resultados obtenidos únicamente por agotamiento del presupuesto no se guardan como resultados negativos definitivos.

## Unificación de la simulación de juego

- `canMeldHandCompletely()` recibió una caché local por atril y requisito de canasta.
- Se agregaron casos rápidos para atriles vacíos y para atriles de exactamente tres fichas sin requisito de canasta.
- Las simulaciones de cierre y toma del muerto reutilizan estados canónicos alcanzados durante el recorrido.
- Las comprobaciones rápidas siguen usando las mismas reglas; no sustituyen la legalidad del motor ni toman decisiones sin confirmar el estado alcanzado.
- Los estados recurrentes dentro de una simulación se reutilizan, pero no se puede guardar una respuesta negativa producida por la limitación del presupuesto.

## Alcance técnico

- Los presupuestos existentes de búsqueda siguen vigentes: no se convirtió la búsqueda en un recorrido ilimitado.
- Las modificaciones se concentran en [`src/computer.ts`](../../src/computer.ts).
- Las preferencias y la forma de elegir jugadas no cambiaron.
- Los cachés respetan el alcance previsto por [0006](../decisions/0006-busqueda-tactica-ia.md): duran una decisión y no introducen estado persistente ni global obsoleto.

## Cobertura y verificación

- Se verificaron 153 pruebas aprobadas con `npm test`.
- Se ejecutó `npm run build` con TypeScript estricto y generación PWA sin errores.
- La modificación quedó limitada a lógica de IA y documentación.
