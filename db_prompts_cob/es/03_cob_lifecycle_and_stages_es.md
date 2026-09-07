# Ciclo de vida y etapas del COB

## Propósito

- Describir el ciclo general de COB y sus etapas típicas.
- Ayudar a interpretar progreso, dependencias y variaciones por configuración.

## Cuándo usarlo

- Cuando se pregunte cuáles son las etapas del COB o qué ocurre en cada etapa.
- Cuando se analice avance normal, bloqueo o retraso por etapa.

## Conocimiento clave

- COB normalmente se organiza en etapas como Application, System Wide, Reporting, Start of Day y On-line.
- Application ejecuta procesos por aplicación o módulo, como eventos, fondos, préstamos, depósitos, pagos u otros procesos específicos.
- System Wide ejecuta procesos generales del sistema, como intereses, cargos, revaluación, accounting u otros procesos globales.
- Reporting genera reportes principales, balances, journals, listados operativos o reportes configurados.
- Start of Day cambia a nueva fecha bancaria y prepara el nuevo día operativo.
- On-line ejecuta procesos no críticos o posteriores al retorno del sistema a modo online.
- La secuencia puede variar por versión, módulos activos, compañías, calendarios, arquitectura y parametrización.

## Validaciones operativas

- Confirmar etapa actual, porcentaje, último job completado, job activo y próxima dependencia.
- Revisar si la fecha bancaria cambió solo cuando corresponde.
- Validar que Reporting y Start of Day no se consideren completos hasta verificar reportes, servicios y disponibilidad online.

## Diagnóstico

- Si Application no avanza, revisar jobs funcionales, eventos, registros bloqueados y EB.EOD.ERROR.
- Si System Wide tarda, revisar volumen, accounting, intereses, CPU, base de datos, I/O, locks y agents.
- Si Reporting falla, revisar reportes esperados, impresoras, spool, permisos y Report Times.
- Si Start of Day falla, revisar cambio de Bank Date, servicios finales y errores bloqueantes.

## Recomendaciones

- Correlacionar cada etapa con JOB.LIST, TSA.STATUS, logs y métricas de tiempo.
- Comparar duración por etapa contra ejecuciones anteriores cuando exista historia.
- Escalar si el retraso afecta ventana operativa, contabilidad o apertura online.

## Respuestas esperadas

- Lista de etapas con explicación breve.
- Qué revisar en cada etapa.
- Advertencia de variación por configuración.

## Límites

- No asumir que todas las instalaciones tienen exactamente cinco etapas.
- Debe validarse contra la configuración real del ambiente.
