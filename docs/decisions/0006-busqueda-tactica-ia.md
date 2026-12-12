# 0006: Búsqueda táctica acotada para la IA

## Contexto

Las heurísticas voraces pueden consumir una ficha en una jugada local y perder una secuencia mejor: completar o acercarse a una canasta, aprovechar varias fichas de un pozo o conservar comodines para otros juegos. La evaluación exhaustiva de todas las combinaciones tampoco es adecuada para manos grandes ni para pozos largos.

## Decisión

Complementar las heurísticas de `src/computer.ts` con búsquedas tácticas deterministas y acotadas por presupuesto de estados. Usarlas en decisiones de alto valor —por ejemplo, planear extensiones, evaluar combinaciones del pozo y reconocer cierres— y preservar la heurística existente como alternativa cuando no se encuentra un plan dentro del presupuesto.

Las reglas de legalidad siguen perteneciendo al motor del juego. Los resultados intermedios y cachés se limitan a la decisión y al estado que los originaron; no se comparten globalmente entre turnos o estados distintos. Las preferencias de los perfiles influyen en las elecciones estratégicas normales, pero no deben bloquear una jugada táctica necesaria para completar una canasta, tomar el muerto o cerrar legalmente.

## Consecuencias

- Los límites de búsqueda mantienen predecible el costo de cálculo y deben cubrirse con escenarios representativos de manos y pozos grandes.
- Las regresiones deben verificar tanto la jugada elegida como los casos donde la búsqueda no encuentra una mejora y se conserva el comportamiento de respaldo.
- Las búsquedas pueden priorizar canastas puras, juegos naturales, combinaciones disjuntas y la utilidad neta de las fichas; no alteran las reglas funcionales documentadas en [`../../reglas-burako.md`](../../reglas-burako.md).
- Las optimizaciones mediante memoización deben respetar el alcance de validez de cada resultado y no introducir estado global obsoleto.
- En cualquier modalidad, se reservan las escaleras de 3 o 4 fichas con más de un comodín —contando los #2 incluso en su posición natural—, salvo que habiliten tomar el muerto o cerrar. Cada perfil define, por separado para juego individual y en pareja, la probabilidad de reservar comodines prescindibles al bajar o extender escaleras. Se priorizan los #2 del color de la escalera frente a comodines especiales o #2 de otro color cuando se reserva. Las extensiones de escaleras que consumen comodines se reservan según esa misma preferencia, salvo que completen una canasta, habiliten tomar el muerto o permitan cerrar. Las extensiones intermedias que llevan a una canasta se consideran parte de esa jugada. En empates de tamaño y valor, `findBestMeld()` prefiere juegos puros.
- Los predictores que buscan tomar el muerto o cerrar deben contemplar las mismas restricciones finales que el ejecutor. Las extensiones largas con comodines pueden aplicarse en bloque si el estado válido final no puede alcanzarse por agregado individual.
- Al evaluar si conviene levantar el pozo, la decisión debe comparar no solo juegos nuevos formables con ese pozo, sino también extensiones compatibles con juegos propios existentes. La acción elegida debe conservarse para ejecutar después de levantar el pozo, evitando que una rama posterior la reemplaze por una extensión improvisada.
- Para escaleras, esa comparación debe considerar canastas, purificación, aprovechamiento de fichas y competencia entre escalas existentes y nuevas. Una canasta ya formada solo justifica prioridad de extensión cuando puede purificarse o la jugada permite cerrar.
- Las consultas repetidas de clasificación de combinaciones y las simulaciones de cierre o toma del muerto pueden usar cachés locales a una decisión completa de la IA.
- Las claves de caché deben representar el estado relevante de forma canónica y no incluir referencias mutables ni datos del turno anterior. Los resultados obtenidos solo por agotamiento del presupuesto no deben guardar un resultado negativo definitivo.
- Las cachés de una decisión deben inicializarse al comenzar `runComputerTurnSteps()` y descartarse al finalizar, preservando el alcance aislado previsto por esta decisión.
