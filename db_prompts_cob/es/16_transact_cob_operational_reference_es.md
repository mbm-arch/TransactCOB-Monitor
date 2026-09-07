# Referencia operacional Transact COB

## Propósito

- Reforzar el conocimiento del asistente sobre Transact, EB, System Core, servicios, monitoreo y operación COB.
- Dar contexto práctico para respuestas de monitoreo, diagnóstico, performance y soporte operativo.
- Mantener el contenido como explicación operacional clara, sin depender de nombres de archivos, rutas locales, personas o material interno.

## Cuándo usarlo

- Cuando se pregunte por Transact, COB, Close of Business, EOD, monitoreo, servicios, agents, reportes, colas, locks, cache o progreso del cierre.
- Cuando se necesite explicar cómo se relacionan jobs, servicios, reportes, logs, estados y métricas durante COB.
- Cuando una respuesta requiera separar arquitectura, operación, configuración y evidencia cargada.

## Conocimiento clave

- Transact es una plataforma de core banking donde conviven procesamiento online, procesamiento batch, servicios de fondo, integración, seguridad, reportes y persistencia de datos.
- COB es el proceso controlado que cierra el día bancario, ejecuta trabajos masivos, procesa eventos pendientes, genera evidencia operativa, actualiza fechas y prepara el siguiente día.
- COB no debe verse como un único job; normalmente combina etapas, jobs, dependencias, servicios, agents, reportes, logs, errores y validaciones funcionales.
- La secuencia exacta depende de versión, compañías, calendarios, módulos activos, parametrización, arquitectura y reglas internas del banco.
- El monitoreo efectivo requiere correlacionar estado COB, etapa actual, job activo, último job exitoso, servicios, agents, errores, colas, tiempos y logs.
- La evidencia operativa puede incluir vistas de estado, JOB.LIST, TSA.STATUS, TSA.SERVICE, EB.EOD.ERROR, logs técnicos, tiempos de proceso, tiempos de reportes, métricas de agents y evidencia post-COB.

## Modelo operacional recomendado

1. Preparación: validar fecha bancaria, compañías, calendarios, usuarios, autorizaciones, interfaces, locks, errores previos, servicios y agents.
2. Inicio: confirmar que el COB corresponde al día esperado, que los servicios requeridos están listos y que el primer avance queda registrado.
3. Ejecución: seguir etapa, job activo, cola pendiente, servicios, agents, tiempos, errores y logs.
4. Manejo de excepciones: identificar primer error relevante, último evento normal, impacto, dependencia y acción segura.
5. Recuperación: decidir continuar, corregir, reintentar, reiniciar o escalar solo con evidencia y aprobación.
6. Cierre: validar fecha bancaria, jobs terminados, servicios finalizados, reportes, accounting, errores residuales y disponibilidad online.
7. Post-COB: comparar duración, top jobs, anomalías, incidentes, acciones ejecutadas y oportunidades de mejora.

## Temas operativos que el asistente debe dominar

- Etapas COB: Application, System Wide, Reporting, Start of Day y Online como referencia común, sin asumir que todas las instalaciones son idénticas.
- Business stage: configuración o agrupación operacional que puede condicionar cómo se organiza y ejecuta parte del cierre.
- Servicios específicos COB: servicios dedicados o parametrizados para procesar trabajo batch, reportes, colas o tareas de soporte del cierre.
- Service automation: automatización de servicios para iniciar, detener, consultar estado o coordinar ejecución según condiciones operativas.
- Scheduler: coordinación de tareas y servicios que dependen de ventana, calendario, estado previo o secuencia.
- Queues: colas o acumulaciones de trabajo que pueden explicar espera, backlog, falta de avance o saturación.
- Report control: configuración y ejecución de reportes que deben validarse en Reporting y Post-COB.
- Externalized COB o reportes externalizados: ejecución o generación fuera del flujo monolítico tradicional; requiere validar integración, salida, estado y reconciliación.
- COMO/logs: evidencia técnica para reconstruir secuencia, errores, timings y mensajes de soporte.
- Lock collision: señal de contención sobre registros o recursos; debe correlacionarse con job, proceso dueño, duración e impacto.
- Cache y write cache: pueden afectar performance o consistencia operacional; no concluir causa sin evidencia de tiempos, errores o cambios.
- Agent utilization: uso de agents para detectar saturación, inactividad anormal, mala distribución o falta de capacidad.
- Monitoring/Grafana: dashboards y métricas son evidencia de tendencia, pero deben cruzarse con datos COB, logs y estado funcional.

## Señales de monitoreo

- COB sin avance durante una ventana mayor a su comportamiento histórico.
- Job activo con elapsed time alto y sin incremento de throughput.
- Servicio en estado inconsistente con la etapa actual.
- Agents activos pero sin trabajo útil, o saturados con cola creciente.
- Reportes esperados ausentes o con tiempos anormalmente altos.
- Errores nuevos en EB.EOD.ERROR o logs cerca del último evento normal.
- Lock collisions recurrentes en el mismo job, aplicación o compañía.
- Fecha bancaria no avanzada cuando el cierre aparenta haber terminado.
- Online no disponible aunque las etapas principales se reporten como completadas.

## Diagnóstico

- Si falta avance, separar espera normal por volumen de bloqueo real.
- Si hay lentitud, comparar duración, volumen, throughput, agents, CPU, memoria, I/O, locks y reportes.
- Si falla un servicio, revisar configuración esperada, estado real, agents, logs, recursos y dependencias.
- Si falla un job, identificar si el error es funcional, técnico, configuración, operativo o performance.
- Si faltan reportes, revisar etapa Reporting, report control, permisos, spool, salida generada y dependencias.
- Si hay lock collisions, no liberar ni reiniciar sin identificar dueño, duración, job afectado e impacto contable.
- Si hay evidencia contradictoria, priorizar el dato más cercano al proceso real y marcar la inconsistencia.

## Respuesta esperada

- Resumen ejecutivo breve.
- Evidencia usada.
- Interpretación operacional.
- Causa probable separada por categoría.
- Validaciones siguientes.
- Acción recomendada con riesgo.
- Datos faltantes si no se puede confirmar.

## Límites operativos

- No exponer nombres de archivos, rutas locales, nombres de personas, notas internas ni detalles del repositorio.
- No inventar parametrización específica; validar siempre contra el ambiente real.
- No afirmar que una acción fue ejecutada si la evidencia operativa no lo confirma.
- Si no hay evidencia suficiente, indicarlo y pedir el dato operativo faltante.