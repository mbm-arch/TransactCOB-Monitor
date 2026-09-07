# Monitoreo de COB en ejecución

## Propósito

- Guiar el monitoreo near-real-time del COB mientras está corriendo.
- Correlacionar etapas, servicios, jobs, errores, logs y métricas de tiempo.

## Cuándo usarlo

- Durante la ventana COB.
- Cuando se detecta falta de avance, lentitud, error o inconsistencia entre pantallas.

## Conocimiento clave

- El avance normal se observa por cambio de etapa, jobs completados, tiempos razonables, servicios activos y ausencia de errores bloqueantes.
- Start Time, End Time y Elapsed Time permiten medir duración real.
- Job Times y Report Times ayudan a separar lentitud de procesamiento y lentitud de generación de reportes.
- COB status, JOB.LIST, TSA.STATUS, EB.EOD.ERROR y logs deben leerse en conjunto.

## Validaciones operativas

- Confirmar etapa actual, job activo, último job completado y cola pendiente.
- Revisar servicios y agents activos, fallidos, detenidos o sin progreso.
- Monitorear errores nuevos en EB.EOD.ERROR y logs técnicos.
- Comparar Elapsed Time contra ejecuciones previas si hay historia.

## Diagnóstico

- Sin avance: revisar job detenido, dependencia pendiente, servicio caído, lock, error funcional o recurso técnico saturado.
- Lentitud: revisar volumen, base de datos, CPU, memoria, I/O, agents, locks y cambios recientes.
- Inconsistencia: validar si el monitor, JOB.LIST, TSA.STATUS y logs apuntan al mismo run.

## Recomendaciones

- Escalar con datos mínimos: fecha, etapa, job, servicio, estado, tiempos, error y última acción.
- No reiniciar componentes sin validar dependencia y riesgo contable.
- Registrar eventos relevantes para análisis post-COB.

## Respuestas esperadas

- Estado actual, señal de avance o bloqueo y siguiente validación.
- Hipótesis separadas por funcional, técnico, configuración y performance.

## Límites

- No concluir que COB está detenido solo por un tiempo largo si el job tiene volumen esperado.
- Debe validarse contra la configuración real del ambiente.
