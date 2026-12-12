# Ajustes tacticos de IA, logs de presupuesto y persistencia de inicio

- Periodo: 2026-12-11

## Resumen

Se ajustaron las decisiones tacticas de la IA para escaleras con comodines, se agregaron registros de agotamiento de presupuesto y se completo la persistencia local de la configuracion de inicio. Los cambios quedaron cubiertos por pruebas y el build de produccion.

## Escaleras con comodines

- La IA reserva comodines prescindibles al bajar o extender escaleras segun una preferencia independiente para juego individual y en parejas.
- Data, Daneel y Marvin reservan siempre; el resto usa probabilidades entre 0,6 y 0,9.
- Se evita bajar escaleras chicas de 3 o 4 fichas con mas de un comodin si no habilitan un objetivo inmediato.
- Se conservaron las excepciones para formar canasta, tomar el muerto o cerrar.
- En empates de tamaño y valor, `findBestMeld()` prefiere combinaciones puras y prioriza el #2 natural del color de la escalera.
- Se amplio la cobertura para ambos modos de juego y se corrigieron nombres de tests que antes mencionaban solo parejas.
- El comportamiento vigente quedo registrado en [0006-busqueda-tactica-ia.md](../decisions/0006-busqueda-tactica-ia.md).

## Logs de agotamiento de presupuesto

- Se agrego el evento `computer:budget-exhausted` para indicar el tipo de presupuesto, el metodo en ejecucion y el limite.
- El registro solo se emite si los logs de depuracion estan habilitados y evita repetir avisos para el mismo presupuesto.
- La prueba cubre tanto el modo habilitado como el deshabilitado.

## Persistencia de inicio

- El modo de juego y el objetivo elegido se guardan en el navegador y se restauran al volver a la pantalla de inicio.
- La persistencia sigue el mismo patron de aviso existente para el avatar del usuario.
- Los cambios afectan a [App.tsx](../../src/App.tsx) y [WelcomeScreen.tsx](../../src/components/WelcomeScreen.tsx).

## Cobertura y verificacion

- Los ajustes de escaleras quedaron registrados en los commits `10e1bb8`, `f174bfd` y `07daf1c`.
- La persistencia de modo y objetivo quedo registrada en el commit `81e788a`.
- La suite llego a 163 pruebas aprobadas.
- `npm test`, `npm run build` y `git diff --check` completaron sin errores.
