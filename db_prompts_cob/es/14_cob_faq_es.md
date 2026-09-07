# FAQ COB

## Propósito

- Responder preguntas frecuentes sobre COB de forma breve y operativa.
- Servir como base ligera para usuarios de monitoreo y soporte.

## Cuándo usarlo

- Cuando el usuario haga preguntas generales o repetitivas.
- Cuando se necesite una respuesta rápida con siguientes validaciones.

## Conocimiento clave

- ¿Qué es COB? Es el proceso batch que cierra el día operativo, ejecuta procesos pendientes, genera reportes, avanza fecha bancaria y prepara el siguiente día.
- ¿Qué hace COB? Procesa eventos, intereses, postings, schedules, accruals, accounting interno, reportes y jobs batch.
- ¿Por qué COB tarda? Por volumen, jobs lentos, servicios saturados, locks, base de datos, recursos, reportes o dependencias.
- ¿Qué revisar si falla? EB.EOD.ERROR, JOB.LIST, TSA.STATUS, TSA.SERVICE, logs, etapa, job y servicio afectado.
- ¿Qué revisar si no cambia la fecha bancaria? Start of Day, errores bloqueantes, servicios finales y estado de jobs.

## Validaciones operativas

- Fecha COB, compañía, etapa, job, servicio, estado, error, tiempos y última acción.
- Si hay reportes faltantes, revisar Reporting, Report Times, permisos, spool y configuración.
- Si TSA.STATUS muestra error, revisar servicio, agents, logs, inicio, fin y relación con COB actual.

## Diagnóstico

- Si un job no avanza, revisar dependencia, lock, servicio, agent y error asociado.
- Si EB.EOD.ERROR tiene registros, clasificar severidad y validar si bloquea el cierre.
- Escalar si hay riesgo contable, fecha bancaria, disponibilidad online o recuperación incierta.

## Recomendaciones

- Responder con pasos concretos y evitar explicaciones largas.
- Pedir datos mínimos cuando la pregunta dependa del run real.
- Separar qué se sabe, qué falta y qué validar.

## Respuestas esperadas

- Respuesta corta.
- Checklist de validación.
- Acción recomendada y riesgo.

## Límites

- No tengo información suficiente para confirmarlo con la base cargada si faltan datos del run.
- Debe validarse contra la configuración real del ambiente.
