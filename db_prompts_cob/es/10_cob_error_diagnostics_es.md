# Diagnóstico de errores COB

## Propósito

- Clasificar y diagnosticar errores COB de forma estructurada.
- Dar un método práctico para decidir validación, corrección, relanzamiento o escalamiento.

## Cuándo usarlo

- Cuando hay error funcional, técnico, configuración, operativo o performance.
- Cuando se necesita árbol de decisión para soporte productivo.

## Conocimiento clave

- Errores funcionales suelen relacionarse con datos, contratos, autorizaciones o reglas de negocio.
- Errores técnicos suelen relacionarse con base de datos, servicios, infraestructura, conectividad, locks o runtime.
- Errores de configuración suelen relacionarse con parámetros, servicios, calendarios, agents, reportes o dependencias.
- Errores operativos suelen relacionarse con ejecución fuera de secuencia, validaciones omitidas o acciones manuales incompletas.
- Errores de performance pueden provocar timeout, backlog, SLA incumplido o bloqueo aparente.

## Validaciones operativas

- Identificar etapa, job, servicio, compañía, fecha, mensaje, primer error y último evento normal.
- Cruzar EB.EOD.ERROR, TSA.STATUS, TSA.SERVICE, JOB.LIST y logs.
- Revisar cambios recientes, volumen, parametrización, interfaces y dependencia externa.

## Diagnóstico

- Si hay error funcional: corregir dato o regla, validar impacto y decidir Rerun aprobado.
- Si hay error técnico: estabilizar recurso, revisar logs y confirmar si el proceso puede continuar.
- Si hay error de configuración: validar parámetro esperado, dependencia y cambio requerido.
- Si hay error operativo: reconstruir secuencia de acciones y restaurar control.
- Escalar cuando haya impacto contable, datos críticos, fecha bancaria, disponibilidad o incertidumbre de recuperación.

## Recomendaciones

- Preservar evidencia antes de corregir.
- Atacar el primer error relevante, no solo el último síntoma.
- Separar acción inmediata de prevención definitiva.

## Respuestas esperadas

- Problema probable, causa probable, validaciones, acción recomendada, riesgo y prevención.
- Datos mínimos necesarios si falta evidencia.

## Límites

- No proponer limpieza masiva o bypass sin control operativo.
- No tengo información suficiente para confirmarlo con la base cargada si falta evidencia del error.
