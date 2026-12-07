# Indicador del muerto, terminologia y persistencia compatible

- Periodo: 2026-12-07

## Resumen

Se agregaron indicadores compactos y animados del muerto en las mesas, se unifico la terminologia funcional de canasta pura e impura y se hizo mas robusta la restauracion de partidas guardadas. El resultado mantiene una interfaz utilitaria sin ampliar el alcance de la aplicacion ni incorporar servicios externos.

## Muerto en mesa y animacion

- Cada mesa muestra un dibujo compacto del muerto pendiente antes del texto de estado.
- Al levantar el muerto, las fichas se desplazan visualmente desde el indicador hasta el atril correspondiente.
- Tras levantarlo, el indicador se reemplaza por el placeholder punteado de un muerto tomado.
- Los textos del encabezado quedaron verticalmente centrados con el indicador y se ajusto su separacion respecto de los juegos para evitar superposiciones o un exceso de padding.
- Se estandarizaron las denominaciones de mesa como "Tu mesa" y "Mesa oponente".

## Terminologia de canastas

- Se reemplazaron todas las referencias visibles, internas y documentales de "canasta limpia" por "canasta pura", y de "canasta sucia" por "canasta impura".
- Se actualizaron nombres de funciones, campos, clases CSS, badges, perfiles de IA, pruebas y reglas documentadas.
- La representacion funcional continua distinguiendo canastas segun el uso de comodines.

## Persistencia compatible

- Al reportarse un estado guardado viejo que producia `toLocaleString` sobre puntajes indefinidos, se fortalecio la carga del guardado local.
- La clave paso de `burako-local-game-v1` a `burako-local-game-v2`, junto con `SAVE_VERSION = 2`.
- La carga valida version, modo, jugadores y estructura minima; ante datos incompatibles elimina el guardado y deja iniciar una partida nueva.
- El cambio tambien evita restaurar escenarios viejos de depuracion que puedan tener atributos incompatibles.

## Cobertura y verificacion

- Se ejecutaron las pruebas de logica y la compilacion de produccion; las sesiones registraron 140 pruebas aprobadas y un build exitoso.
- Los ajustes quedaron cubiertos por los commits existentes de indicador y restauracion de estado.

## Decisiones

- La recuperacion segura queda registrada como extension de [0003](../decisions/0003-persistencia-local.md): el formato local queda versionado y los datos incompatibles se descartan en vez de intentar una migracion parcial.
- No se adopto una decision tecnica nueva ni cambios de backend, cuentas o sincronizacion.
