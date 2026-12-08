# CI-01 · Create Integrity

Implementado e instalado en **DEV-LOCAL-R1** el **8 de diciembre de 2026**.
Las comprobaciones de fuente y la integración por API concluyeron. La
aceptación personal en navegador sigue pendiente.

## Brecha reproducida

El guard de INSERT de CP-04 rechazaba las etapas terminales, pero
admitía los pares no terminales permitidos por CP-02. Antes de
instalar CI-01, una mutación GraphQL ordinaria guardó un Lead
sintético directamente en **Intento de contacto → En espera de
respuesta**. Se comprobó que persistió y se retiró la muestra.
RC-01 ya reservaba Etapa y Fase en su formulario. La brecha estaba
en el INSERT genérico, compartido por las demás entradas.

## Política de alta ordinaria

- Para cada proceso publicado, CI-01 resuelve los campos de Etapa y
  Fase por sus IDs de metadata. Obtiene el par inicial de los
  defaults vigentes y valida las identidades de opción y la matriz
  CP-02. Con CP-06 activo, la etapa inicial debe coincidir con el
  origen publicado del requisito de contacto.
- Omitir los dos campos deja que PostgreSQL aplique sus defaults.
  También se acepta el par inicial explícito. Se rechazan con un
  error de dominio los pares avanzados, incompatibles o parciales,
  los nulos y los valores vacíos. Una publicación con un estado
  inicial inconsistente detiene el alta. Los valores explícitos
  rechazados se devuelven al usuario como error.
- En Lead, la combinación vigente en DEV-LOCAL-R1 es
  **Pendiente de contactar → En la cola**, con **Tipo → Nuevo**
  por el default administrativo de Tipo. La validación de CI-01
  se limita a Etapa y Fase. Los demás campos conservan sus
  defaults y reglas vigentes.
- Las transiciones conservan el recibo y las comprobaciones de
  CP-04 y CP-06. La fuente exenta y el Folio relacionado pueden
  satisfacer CP-06 al pasar de etapa. El alta ordinaria conserva
  el mismo par inicial para todas las fuentes.
  [Transiciones de CP-04](INCONNECT_COMMERCIAL_PROCESS_CP_04.md#escritura-autorización-e-historial)
  · [Excepción de CP-06](INCONNECT_COMMERCIAL_PROCESS_CP_06.md#excepción-por-folio-existente)

## Frontera de escritura y rutas

`WorkspaceInsertQueryBuilder` aplica la regla en la transacción de
escritura con el workspace del contexto autenticado. Toma el bloqueo
de la tabla antes de consultar la publicación, comprueba que la
lectura usa `READ COMMITTED` y resuelve los dos campos de la
metadata vigente. Valida las entradas y confirma el par persistido
en el `RETURNING` del mismo INSERT antes del commit y de los
eventos. Si el default físico difiere de lo publicado, revierte la
escritura. En una transacción ya abierta usa un savepoint para
revertir el INSERT. RC-01 reutiliza el mismo resolvedor del par
inicial y conserva su recibo de idempotencia.

Las consultas de configuración se acotan por workspace y objeto.
La escritura conserva las comprobaciones de permisos de objeto y
campo, Record Access, Owner Integrity, Commercial Teams, CP-01,
CP-02, CP-03 y Unique. En los objetos sin proceso publicado, los
valores siguen la ruta normal del ORM. La regla de alta aplica
también a actores técnicos que usen Common Create.
[Common ORM y F13](INCONNECT_F13_AND_ORM_CONTRACT.md)
· [Record Access y Owner Integrity](INCONNECT_SECURITY_CONTRACT.md)

| Ruta | Aplicación y estado de la evidencia |
| --- | --- |
| Common Create y Create Many por GraphQL y REST | Llegan al INSERT común. Comprobados por API en DEV-LOCAL-R1. |
| Creación nativa y RC-01 hasta R3 | Llegan a Common Create. El recibo y los defaults de RC-01 se verificaron por API. La validación personal de CI-01 en navegador sigue pendiente. |
| Importación de hojas | Envía lotes al upsert común. La rama compartida se comprobó por API. El recorrido del asistente sigue pendiente. El rollback se aplica a la petición que falla. Los lotes anteriores ya confirmados se conservan. |
| Acciones de workflow de creación y upsert | Los servicios CRUD llegan a Common Create o al upsert común. La ejecución de un workflow sigue pendiente. |
| Upsert común | La rama INSERT aplica CI-01 y la rama UPDATE conserva CP-04 y CP-06. La API comprobó ambas ramas y el rollback de un lote mixto. |
| Servicios internos y persistencia nativa | Common Create aplica la misma regla. El `save` nativo y el INSERT con `ON CONFLICT` que no distingue con seguridad creación de actualización se rechazan si el objeto tiene un proceso publicado. Las rutas admitidas de Common Update conservan su contrato. |

## Instalación y comprobaciones completadas

Se reconstruyeron y verificaron **cinco módulos de Nest**. El overlay
instaló estos archivos y su correspondiente `.js.map`, para un total
de **diez artefactos** bajo `packages/twenty-server/dist`:

- `engine/core-modules/inconnect-commercial-process/commercial-initial-state.js`
- `engine/core-modules/inconnect-record-creation-form/record-creation-form-definition.js`
- `engine/twenty-orm/utils/with-commercial-create-guard.util.js`
- `engine/twenty-orm/repository/workspace-insert-query-builder.js`
- `engine/twenty-orm/entity-manager/workspace-entity-manager.js`

Se respaldó el build anterior y se reinició únicamente Nest, sin
migraciones. Nest y Vite respondieron `200`. Vite, PostgreSQL y Redis
conservaron sus procesos durante la instalación. La comprobación de
solo lectura posterior confirmó las huellas de los diez artefactos y
las publicaciones de Lead 4, Folio 6 y proceso comercial 11.

| Comprobación | Resultado registrado |
| --- | --- |
| Fuente | **103 pruebas aprobadas en 12 suites**. TypeScript acotado a nueve archivos y comprobación de formato aprobados. La primera ejecución quedó interrumpida por el apagado y carece de evidencia de aprobación. La cifra corresponde a la ejecución final completa. |
| GraphQL y REST | Se aceptaron la omisión y el par inicial explícito. Se conservaron Tipo y Owner. Se rechazaron avances, combinaciones incompatibles, nulos, vacíos y pares parciales. Una fuente exenta no habilitó un alta adelantada. |
| Operaciones por lotes | Create Many rechazó la petición con un registro inválido. El upsert común permitió el alta válida y la actualización legítima, rechazó la escritura comercial directa y revirtió la actualización previa en el lote mixto fallido. |
| RC-01, CP-04 y CP-06 | El reintento de RC-01 devolvió el mismo recibo. Un Folio manual válido pasó el requisito de contacto del Lead sintético y permitió una transición legítima a un par avanzado. El Owner nulo siguió denegado. |
| Limpieza y preservación | Se retiraron los siete Leads y el Folio del recorrido final de integración. La API confirmó la ausencia de las muestras y las mismas publicaciones y metadata. La muestra de la reproducción previa se había retirado por separado. |

La evidencia privada local incluye la línea base y los resultados de Jest,
TypeScript, instalación e integración, junto con el registro del recorrido
final.

## Comprobaciones pendientes

- Validación personal en navegador sobre CI-01 instalado, incluida la
  convivencia con RC-01 R3 y CP-04 R2.1.
- Pruebas con usuarios limitados mediante sesiones ya autorizadas.
- Recorrido del asistente de importación de Twenty.
- Ejecución de workflows de creación y upsert.
- Aislamiento físico entre dos workspaces. La comprobación de fuente
  cubrió el rechazo de metadata cruzada, sin una prueba física con
  dos workspaces.

## Migración histórica desde Salesforce

Requerimiento futuro. La importación histórica necesita una operación
propia que conserve Etapa, Fase, Owner, fechas y demás datos del Lead.
La propuesta requiere autorización específica para el workspace, el
lote y la identidad ejecutora. Antes de escribir se deberá validar el
mapeo desde Salesforce a las referencias vigentes de metadata,
comprobar unicidad y resolver Owners con una correspondencia aprobada.

Una simulación previa deberá producir resultados por fila y señalar
conflictos, referencias ausentes y filas fuera del alcance. La
ejecución deberá registrar el identificador de origen, el lote, el
actor, las revisiones y el resultado, con reintentos idempotentes y
conciliación posterior. Las altas comerciales ordinarias siguen
sujetas a CI-01. El mecanismo histórico queda pendiente de diseño y
autorización de implementación.
