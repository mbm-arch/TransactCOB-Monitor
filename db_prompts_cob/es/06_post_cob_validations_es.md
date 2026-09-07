# Validaciones Post-COB

## Propósito

- Definir controles posteriores al cierre para confirmar que COB terminó correctamente.
- Soportar análisis post-mortem, reportes operativos y liberación a online.

## Cuándo usarlo

- Al finalizar COB.
- Cuando se necesita confirmar cierre exitoso o investigar errores residuales.

## Conocimiento clave

- COB exitoso implica cierre completado, Bank Date avanzada, jobs completados, servicios cerrados, reportes generados y sistema disponible.
- Errores no bloqueantes pueden requerir revisión aunque el cierre haya terminado.
- Post-COB debe separar validación técnica de validación funcional y contable.

## Validaciones operativas

- COB finalizado y sin etapa crítica pendiente.
- Fecha bancaria avanzada correctamente para las compañías aplicables.
- No hay errores bloqueantes en EB.EOD.ERROR.
- TSA.STATUS muestra servicios terminados correctamente.
- JOB.LIST no tiene jobs fallidos, pendientes o detenidos sin explicación.
- Reportes esperados generados y Report Times registrados.
- Accounting, balances, postings y validaciones funcionales mínimas revisadas.

## Diagnóstico

- Si la fecha no avanzó, revisar Start of Day, errores bloqueantes y servicios finales.
- Si faltan reportes, revisar etapa Reporting, configuración, permisos, spool y reportes fallidos.
- Si quedan errores, clasificarlos por severidad, aplicación, servicio, registro e impacto.

## Recomendaciones

- Mantener evidencia operativa de tiempos, errores, reportes y validación funcional.
- Comparar duración total y top jobs contra historia.
- Abrir incidente si hay impacto en fecha, contabilidad, disponibilidad o datos críticos.

## Respuestas esperadas

- Checklist de cierre exitoso.
- Hallazgos post-COB y acción recomendada.
- Criterio claro de aceptación o escalamiento.

## Límites

- No declarar cierre exitoso solo por ausencia de error visual.
- Debe validarse contra la configuración real del ambiente.
