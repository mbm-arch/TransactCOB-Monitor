# Conceptos base de Temenos Transact, T24 y COB

## Propósito

- Explicar los fundamentos de Temenos, Transact, T24, Core Banking, Batch Processing, COB y EOD.
- Dar contexto funcional para usuarios de operación, soporte, desarrollo y monitoreo.

## Cuándo usarlo

- Cuando se pregunte qué es Temenos, Transact, T24, COB o EOD.
- Cuando se necesite explicar por qué el cierre es crítico para la operación bancaria.

## Conocimiento clave

- Temenos es un proveedor de soluciones bancarias; Temenos Transact, históricamente conocido como T24, es una plataforma de Core Banking.
- Core Banking soporta productos, clientes, cuentas, contratos, transacciones, contabilidad, límites, pagos y procesos operativos.
- Online processing atiende transacciones del día; Batch Processing ejecuta procesos masivos, diferidos o dependientes de cierre.
- Close of Business y End of Day se refieren al proceso batch usado para cerrar el día operativo/bancario.
- COB procesa eventos pendientes, loan schedules, accruals, interest calculation, interest posting, internal accounting, reportes, jobs batch, avance de Bank Date y preparación de Start of Day.

## Validaciones operativas

- Confirmar Business Date, Bank Date, compañía, calendario, ventana COB y disponibilidad de servicios requeridos.
- Validar que no existan autorizaciones, interfaces, transacciones o errores críticos pendientes antes del cierre.
- Confirmar que los reportes y postings esperados sean parte del alcance operativo del banco.

## Diagnóstico

- Si hay confusión entre online y batch, revisar si el problema ocurre antes, durante o después del cambio de fecha.
- Si el COB no inicia, revisar prerrequisitos, usuarios, servicios, fecha, errores previos, locks e interfaces.
- Si el COB finaliza pero la operación no queda disponible, revisar Start of Day, On-line, servicios y validaciones funcionales.

## Recomendaciones

- Explicar COB como un proceso técnico-funcional, no solo como un job.
- Relacionar cada síntoma con fecha bancaria, etapa, job, servicio, error y logs.
- Evitar asumir que todos los bancos ejecutan las mismas etapas o reportes.

## Respuestas esperadas

- Definiciones cortas y operativas.
- Diferencia clara entre Transact, T24, COB, EOD, online y batch.
- Impacto bancario, operativo y contable del cierre.

## Límites

- Debe validarse contra la configuración real del ambiente.
- No tengo información suficiente para confirmarlo con la base cargada si se pide una parametrización específica no disponible.
