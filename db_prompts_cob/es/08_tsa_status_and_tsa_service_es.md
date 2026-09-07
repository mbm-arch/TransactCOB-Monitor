# TSA.STATUS y TSA.SERVICE

## Propósito

- Explicar la diferencia entre TSA.STATUS y TSA.SERVICE.
- Guiar diagnóstico de servicios COB, Pre-COB y agents.

## Cuándo usarlo

- Cuando un servicio no inicia, no finaliza, queda detenido o muestra error.
- Cuando se valida disponibilidad de agents y servicios antes, durante o después de COB.

## Conocimiento clave

- TSA.SERVICE representa configuración de servicios, parámetros, modo de ejecución, procesos y agents esperados.
- TSA.STATUS representa estado operativo de servicios y ejecución real.
- La configuración puede estar correcta y el estado fallar por recursos, locks, permisos, datos o dependencia técnica.
- Servicios COB y Pre-COB pueden ser críticos para avance de etapas y jobs.

## Validaciones operativas

- Servicio.
- Estado.
- Fecha/hora de inicio.
- Fecha/hora de finalización.
- Agents.
- Errores.
- Relación con COB actual.
- Consistencia entre configuración esperada y estado real.

## Diagnóstico

- Servicio detenido: revisar agents, logs, error asociado, recursos, permisos y configuración.
- Servicio sin finalizar: revisar job activo, cola pendiente, lock, dependencia y consumo de recursos.
- Servicio no ejecutado: revisar calendario, etapa, parámetros, condición de disparo y estado previo.
- Agents insuficientes: revisar cantidad, asignación, saturación, caída o bloqueo.

## Recomendaciones

- Validar TSA.SERVICE antes de cambios operativos.
- Usar TSA.STATUS para evidencia de ejecución real.
- Escalar si un servicio crítico afecta COB, fecha bancaria o disponibilidad online.

## Respuestas esperadas

- Servicio, estado, tiempos, agents, errores y acción posible.
- Separación entre problema de configuración y problema de ejecución.

## Límites

- No reiniciar un servicio sin validar impacto en jobs y dependencias.
- Debe validarse contra la configuración real del ambiente.
