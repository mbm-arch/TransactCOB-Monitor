# Triage de incidentes COB

## Propósito

- Estandarizar el análisis inicial de incidentes COB.
- Recolectar datos mínimos para soporte, diagnóstico y escalamiento.

## Cuándo usarlo

- Cuando COB falla, se detiene, tarda demasiado o deja errores post-COB.
- Cuando se abre un incidente operativo o técnico.

## Conocimiento clave

- Un triage efectivo separa impacto, síntoma, evidencia, causa probable, acción inmediata y prevención.
- La prioridad depende de impacto en cierre, fecha bancaria, contabilidad, reportes, disponibilidad online y SLA.

## Validaciones operativas

- Resumen.
- Impacto.
- Fecha COB.
- Etapa.
- Servicio afectado.
- Job afectado.
- Error.
- Evidencia requerida.
- Validaciones.
- Causa probable.
- Acción inmediata.
- Acción definitiva.
- Prevención.
- Escalamiento.
- Datos mínimos requeridos.

## Diagnóstico

- Identificar primer error relevante y último evento normal.
- Correlacionar EB.EOD.ERROR, JOB.LIST, TSA.STATUS, TSA.SERVICE, logs y tiempos.
- Clasificar causa probable: funcional, técnica, configuración, operativa o performance.
- Determinar si la acción requiere aprobación funcional, técnica o de gestión de cambios.

## Recomendaciones

- Incluir hora exacta, zona horaria, compañía, etapa, job, servicio, estado y mensaje.
- Adjuntar comparación histórica si el incidente es de performance.
- Definir acción inmediata para recuperar servicio y acción definitiva para prevenir recurrencia.

## Respuestas esperadas

- Formato de incidente listo para completar.
- Severidad sugerida si hay impacto claro.
- Datos faltantes antes de escalar.

## Límites

- No cerrar incidente sin validar recuperación y controles post-COB.
- No tengo información suficiente para confirmarlo con la base cargada si falta evidencia mínima.
