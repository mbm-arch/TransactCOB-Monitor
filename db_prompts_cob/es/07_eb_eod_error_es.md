# EB.EOD.ERROR

## Propósito

- Explicar qué es EB.EOD.ERROR y cómo usarlo en diagnóstico COB.
- Estandarizar análisis de errores funcionales, técnicos y bloqueantes.

## Cuándo usarlo

- Cuando COB falla, no avanza o termina con errores.
- Cuando se necesita interpretar registros de error y decidir acción.

## Conocimiento clave

- EB.EOD.ERROR registra errores relacionados con procesos EOD/COB.
- Puede contener aplicación, servicio, registro afectado, mensaje, fecha, severidad o datos de contexto según configuración.
- Un registro puede ser bloqueante o no bloqueante dependiendo de severidad, etapa, proceso y política operativa.
- Debe correlacionarse con JOB.LIST, TSA.STATUS, TSA.SERVICE y logs.

## Validaciones operativas

- Fecha COB.
- Aplicación o servicio.
- Registro afectado.
- Mensaje.
- Severidad.
- Si es bloqueante o no.
- Acción correctiva.

## Diagnóstico

- Problema probable: error registrado durante ejecución EOD/COB.
- Causa probable: dato funcional inválido, configuración faltante, dependencia técnica, lock, servicio fallido o job interrumpido.
- Validaciones: revisar job asociado, servicio, logs, registro afectado y recurrencia histórica.
- Acción recomendada: corregir causa raíz, validar impacto y ejecutar acción operativa aprobada.
- Riesgo si se ignora: cierre incompleto, postings incorrectos, reportes faltantes o indisponibilidad online.
- Prevención: controles Pre-COB, monitoreo de errores recurrentes y limpieza de datos pendientes.

## Recomendaciones

- Clasificar errores por severidad e impacto antes de actuar.
- No borrar o marcar errores sin entender impacto funcional.
- Escalar si afecta contabilidad, contratos, clientes, fecha bancaria o cierre de compañía.

## Respuestas esperadas

- Tabla o lista con fecha, aplicación, registro, mensaje, severidad, bloqueo y acción.
- Relación con job, servicio y etapa.

## Límites

- No afirmar que un error es no bloqueante sin evidencia de política y estado real.
- Debe validarse contra la configuración real del ambiente.
