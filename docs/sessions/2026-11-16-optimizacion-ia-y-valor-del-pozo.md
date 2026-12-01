# Optimizacion de IA y valor del pozo

## Resumen

Se trabajó con el comportamiento de la IA: se optimizaron las evaluaciones de combinaciones y se corrigió la decisión de levantar el pozo.

## Optimizacion de busquedas de combinaciones

Se reviso la mejora aplicada en `canCompleteWithDiscard` para priorizar las fichas del pozo al iniciar la busqueda. Esta poda conserva la posibilidad de combinar fichas del pozo con fichas de la mano porque las llamadas recursivas vuelven a incluir todos los candidatos restantes.

Tambien se evaluaron y aplicaron podas similares en otros metodos:

- En `canFormCanastaWithDiscard`, la busqueda comienza por fichas compatibles del pozo y luego sigue considerando la mano y el resto de candidatos, tanto al formar una canasta nueva como al extender un juego propio.
- En `canStillFormMeld`, la candidata se procesa primero y se agrega una salida temprana cuando pierna y escalera ya son estructuralmente imposibles.
- En `canExtendMeldWithDiscardTiles`, las fichas seleccionadas se pasan primero a `canStillFormMeld`, seguidas por las fichas del juego existente, para permitir fallar antes cuando el juego no puede completarse.

Se conservaron las reglas especiales de doses y comodines y se amplio la comparacion contra la busqueda exhaustiva. La mejora redujo trabajo redundante sin cambiar las combinaciones validas detectadas.

## Decision de levantar el pozo

Al detectar que la IA levantaba el pozo con frecuencia, se preparo una reproduccion con el estado completo de una partida individual. La combinacion amarilla 11-12-13 era posible al usar un dos azul como comodin, pero la IA ya tenia otras formas inmediatas de aprovechar ese comodin y recoger todo el pozo podia agrandar innecesariamente su mano.

La evaluacion de `shouldLift` se cambio para comparar el mejor juego legal que puede lograr con el pozo contra las opciones disponibles con el atril actual. La decision requiere una mejora clara y considera prioridades como:

- Tomar el muerto directamente o indirectamente.
- Completar una canasta existente.
- Aprovechar una oportunidad clara de cierre.
- Penalizar comodines gastados y fichas del pozo que quedarian sin usar.
- Valorar correctamente los comodines obtenidos desde el pozo, sin tratarlos como comodines perdidos.

Si levantar no mejora claramente el plan, la IA prefiere robar del montón. Cuando si levanta por una jugada inmediata, el juego planeado se ejecuta en vez de quedar sujeto a la probabilidad habitual del perfil.

Se adaptaron y agregaron regresiones para pozos largos, combinaciones claramente utiles, robo del mazo, ejecucion del juego planeado y conservacion de comodines ganados desde el pozo.

## Confirmacion final

- `npm test`: 122 pruebas aprobadas.
- `npm run build`: compilacion aprobada.
- `git diff --check`: sin problemas.
- No se modificaron las reglas funcionales ni se adopto una decision tecnica nueva.
