# Glosario de campos y objetos COB

## Propósito

- Definir términos, campos y objetos clave usados en operación COB.
- Soportar respuestas consistentes sobre significado e impacto operativo.

## Cuándo usarlo

- Cuando se pregunte por un campo, objeto, estado o concepto COB.
- Cuando se prepare análisis de incidente o explicación funcional.

## Conocimiento clave

| Término | Uso operativo |
|---|---|
| COB / EOD | Proceso batch de cierre del día operativo y preparación del siguiente día. |
| EB.EOD.ERROR | Registro de errores EOD/COB usado para diagnóstico y acción correctiva. |
| TSA.STATUS | Estado operativo de servicios y agents. |
| TSA.SERVICE | Configuración de servicios, procesos y agents. |
| JOB.LIST | Lista y estado de jobs batch, secuencia, tiempos y dependencias. |
| Job | Unidad batch ejecutada dentro de una etapa o servicio. |
| Service | Proceso controlado que ejecuta o coordina trabajo batch. |
| Agent | Worker asignado a ejecutar tareas de servicio. |
| Stage | Fase del COB como Application, System Wide, Reporting, Start of Day u On-line. |
| Start Time / End Time / Elapsed Time | Tiempos usados para medir ejecución y performance. |
| Job Times / Report Times | Métricas históricas o actuales de jobs y reportes. |
| Loan schedules | Programaciones de contratos de crédito o préstamos que pueden generar cálculo, posting o validaciones durante COB. |
| Interest calculation / Interest posting | Cálculo y contabilización de intereses ejecutados por procesos batch o reglas de producto. |
| Internal accounting | Movimientos contables internos generados o validados durante el cierre. |
| Bank Date / Business Date | Fecha bancaria u operativa usada por el cierre. |
| Rerun / Restart / Recovery | Acciones controladas para relanzar, continuar o recuperar proceso. |
| Blocking Error / Warning | Severidad que indica bloqueo real o alerta revisable. |
| Crash event | Evento de caída o interrupción que puede requerir recuperación. |

## Validaciones operativas

- Campo, objeto o aplicación relacionada.
- Propósito.
- Impacto en COB.
- Validaciones.
- Riesgo de configuración incorrecta.

## Diagnóstico

- Para campos de tiempo, revisar duración y comparación histórica.
- Para objetos de error, revisar severidad, registro afectado y etapa.
- Para servicios, revisar diferencia entre configuración y estado.

## Recomendaciones

- Mantener nombres técnicos de objetos y campos sin traducir.
- Explicar siempre impacto operativo y riesgo.

## Respuestas esperadas

- Definición corta.
- Objeto relacionado.
- Impacto COB y validaciones.

## Límites

- No inventar valores específicos de parametrización.
- Debe validarse contra la configuración real del ambiente.
