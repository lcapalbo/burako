# 0003: Persistencia local de la partida

- Estado: Aceptada
- Fecha: 2026-10-30

## Contexto

La aplicación está planteada como una partida local en navegador y no cuenta con backend ni autenticación.

## Decisión

Guardar y recuperar el estado de la partida en `localStorage` del navegador. Guardar también las preferencias locales de interfaz que deban sobrevivir una visita, como el avatar del jugador, en claves separadas del estado de la partida. No sincronizar datos entre dispositivos ni incorporar servicios remotos mientras el alcance siga siendo local.

## Consecuencias

- El guardado depende del navegador y del dispositivo en uso.
- Los cambios en el formato persistido deben considerar compatibilidad y versionado.
- El estado automático de la partida usa una clave versionada y valida explícitamente la versión, el modo y la estructura mínima antes de restaurarlo.
- Al detectar un formato incompatible, la aplicación elimina el guardado automático inválido y comienza sin una partida restaurada, en vez de dejar una interfaz parcialmente cargada o con errores al leer datos antiguos.
- La clave del formato incompatible anterior se elimina al cargar; las claves actuales y anteriores no se reutilizan con datos estructuralmente distintos.
- La selección del avatar se guarda con una clave propia, se valida contra las opciones disponibles y vuelve al avatar predeterminado si el dato guardado ya no es válido.
- La identidad de la IA se guarda como un identificador de perfil estable y se conserva entre manos; partidas existentes sin ese dato reciben un perfil al cargarse.
- El estado guarda la modalidad y los perfiles asignados a cada asiento. Las partidas anteriores de dos jugadores se interpretan como individuales; los perfiles de una pareja deben ser distintos.
- Los escenarios guardados manualmente para depuración usan una clave de `localStorage` independiente del guardado automático; restaurar un escenario no modifica la partida guardada ni el escenario original.
- Si el plan incorpora cuentas o sincronización, se debe revisar esta decisión antes de añadir infraestructura.