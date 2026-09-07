# JOB.LIST y jobs batch

## Propósito

- Explicar JOB.LIST y su uso para monitoreo y diagnóstico de jobs COB.
- Estandarizar análisis de jobs pendientes, fallidos, lentos o bloqueados.

## Cuándo usarlo

- Cuando COB no avanza por un job.
- Cuando se investiga estado, secuencia, dependencia, Rerun, Restart o Recovery.

## Conocimiento clave

- JOB.LIST permite revisar jobs batch, secuencia, estado, tiempos, dependencias y errores asociados.
- Un job puede estar pendiente, corriendo, completado, fallido, detenido o esperando dependencia.
- Rerun y Restart deben manejarse con cuidado porque pueden duplicar efectos si el proceso no es idempotente.
- JOB.LIST se correlaciona con EB.EOD.ERROR, TSA.STATUS, logs, Job Times y etapa COB.

## Validaciones operativas

- Job.
- Estado.
- Secuencia.
- Dependencias.
- Hora inicio.
- Hora fin.
- Duración.
- Error asociado.
- Posible acción.

## Diagnóstico

- Job pendiente: revisar dependencia anterior, servicio requerido, calendario y condición de ejecución.
- Job fallido: revisar error, logs, registro afectado, aplicación y posibilidad de corrección.
- Job lento: revisar Elapsed Time, volumen, locks, base de datos, CPU, memoria, I/O y comparación histórica.
- Job bloqueado: revisar lock, proceso dueño, servicio, agent y recursos.

## Recomendaciones

- No relanzar sin validar si el job ya generó postings, reportes o actualizaciones parciales.
- Registrar tiempos por job para análisis post-COB.
- Escalar si el job afecta cambio de fecha, contabilidad o procesos críticos.

## Respuestas esperadas

- Resumen del job y causa probable.
- Validaciones cruzadas con errores, servicios y logs.
- Acción segura sugerida con riesgo.

## Límites

- No asumir que un job largo está fallido sin comparación o señal de bloqueo.
- Debe validarse contra la configuración real del ambiente.
