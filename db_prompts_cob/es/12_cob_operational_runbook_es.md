# Runbook operativo COB

## Propósito

- Proveer una guía de operación COB de punta a punta.
- Estandarizar acciones antes, durante, ante fallas y después del cierre.

## Cuándo usarlo

- Durante operación productiva.
- Cuando se requiere una secuencia clara de validación y escalamiento.

## Conocimiento clave

- El runbook debe cubrir Pre-COB, inicio, monitoreo, incidentes, cierre y post-COB.
- Cada acción debe tener criterio de avance, evidencia mínima y punto de escalamiento.

## Validaciones operativas

- Antes: usuarios, autorizaciones, interfaces, errores, locks, fecha, servicios y agents.
- Inicio: confirmar arranque, run actual, etapa inicial y servicios requeridos.
- Durante: monitorear etapa, job activo, errores, servicios, logs y tiempos.
- Detención: identificar primer punto sin avance, dependencia, error o recurso saturado.
- Después: fecha bancaria, jobs, servicios, reportes, accounting, errores residuales y online.

## Diagnóstico

- Si COB se detiene: revisar JOB.LIST, TSA.STATUS, EB.EOD.ERROR y logs.
- Si un job falla: clasificar error, corregir causa, validar impacto y decidir acción aprobada.
- Si un servicio falla: revisar configuración, agents, recursos y dependencia.
- Si COB tarda: analizar top jobs, etapas, servicios, volumen y comparación histórica.

## Recomendaciones

- Mantener bitácora con hora, síntoma, validación, decisión y responsable.
- Definir criterios de escalamiento por tiempo, impacto, severidad y riesgo.
- Conservar datos mínimos: fecha COB, compañía, etapa, job, servicio, error, logs, tiempos y acción previa.

## Respuestas esperadas

- Pasos numerados para ejecutar o diagnosticar.
- Criterio de cierre exitoso.
- Criterio de escalamiento.

## Límites

- No sustituye controles internos, aprobación funcional ni control de cambios.
- Debe validarse contra la configuración real del ambiente.
