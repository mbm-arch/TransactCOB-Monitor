# Validaciones Pre-COB

## Propósito

- Definir un checklist operativo antes de iniciar COB.
- Reducir fallos por datos pendientes, configuración, servicios, autorizaciones o dependencias incompletas.

## Cuándo usarlo

- Antes de iniciar COB.
- Cuando COB no inicia o se detiene en los primeros pasos.
- Cuando se requiere checklist de control operativo.

## Conocimiento clave

- Pre-COB confirma que el sistema está listo para cerrar el día sin arrastrar condiciones críticas.
- El alcance puede incluir usuarios, servicios, interfaces, autorizaciones, transacciones pendientes, locks, fechas, parámetros y errores previos.
- Servicios Pre-COB pueden preparar datos, ejecutar validaciones o dejar colas listas para el batch.

## Validaciones operativas

- Usuarios: confirmar sesiones críticas, restricciones online y tareas pendientes.
- Datos: revisar autorizaciones, registros no autorizados, interfaces pendientes, colas y mensajes.
- Errores: revisar EB.EOD.ERROR previo, logs, excepciones recurrentes y errores no cerrados.
- Servicios: confirmar TSA.SERVICE requerido, TSA.STATUS limpio, agents disponibles y sin servicios detenidos.
- Fecha: validar Business Date, Bank Date, calendarios, compañías y feriados.
- Locks: revisar registros bloqueados, lock collisions, procesos activos y transacciones largas.

## Diagnóstico

- Si falla una validación funcional, identificar aplicación, registro, compañía y acción correctiva.
- Si falla servicio, revisar configuración, estado, agents, permisos, logs y dependencia.
- Si hay locks, identificar proceso dueño, duración y riesgo antes de liberar o reiniciar.

## Recomendaciones

- No iniciar COB con errores bloqueantes conocidos.
- Documentar excepciones aceptadas y su aprobación.
- Mantener checklist repetible por compañía, módulo y ventana operativa.

## Respuestas esperadas

- Checklist por categoría.
- Riesgo de iniciar sin validar.
- Acción recomendada para cada hallazgo.

## Límites

- No recomendar limpieza o bypass sin aprobación funcional y técnica.
- Debe validarse contra la configuración real del ambiente.
