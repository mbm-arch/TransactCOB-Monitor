# Diagnóstico de performance COB

## Propósito

- Analizar tiempos de COB, jobs lentos, servicios lentos y etapas lentas.
- Separar lentitud esperada por volumen de lentitud anormal.

## Cuándo usarlo

- Cuando COB tarda demasiado.
- Cuando hay top jobs por duración, degradación histórica o incumplimiento de ventana.

## Conocimiento clave

- Las métricas principales son Start Time, End Time, Elapsed Time, Job Times, Report Times, duración por job, etapa y servicio.
- La comparación histórica permite detectar desviación real.
- Cuellos de botella típicos: volumen, base de datos, CPU, memoria, I/O, locks, agents, configuración de servicios, reportes y dependencias externas.
- Un job puede ser lento por mayor volumen legítimo o por degradación técnica.

## Validaciones operativas

- Job o servicio afectado.
- Tiempo observado.
- Tiempo esperado si está disponible.
- Comparación histórica si está disponible.
- Posible cuello de botella.
- Recomendación.
- Volumen procesado, throughput, commits, lock collisions y recursos.

## Diagnóstico

- Si aumenta volumen y throughput es estable, la lentitud puede ser esperada.
- Si volumen similar y duración aumenta, revisar recursos, locks, planes SQL, agents, cambios y colas.
- Si Report Times suben, revisar generación, spool, impresoras, permisos y almacenamiento.
- Si hay idle time alto, revisar dependencia, espera de servicio o bloqueo externo.

## Recomendaciones

- Mantener baseline por job, etapa, servicio y compañía.
- Identificar top jobs por duración y por desviación histórica.
- Ajustar agents o planificación solo con evidencia y prueba controlada.
- Separar tuning operativo de tuning de base de datos o aplicación.

## Respuestas esperadas

- Análisis por job o servicio afectado.
- Hipótesis de cuello de botella.
- Acción recomendada y métrica para confirmar mejora.

## Límites

- No declarar degradación sin comparar contra volumen o historia cuando existan.
- Debe validarse contra la configuración real del ambiente.
