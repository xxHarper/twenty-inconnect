# INCONNECT — CP-02 Field Dependencies V1

Incremento del 3 de diciembre de 2026. [Backlog Commercial Process V1](INCONNECT_PRODUCT_BACKLOG.md#commercial-process-v1)

## Modelo y publicación

Cada objeto local puede tener un conjunto versionado de dependencias. El
conjunto reside en PostgreSQL, vinculado al objeto y al workspace. Cada
dependencia identifica sus campos SELECT mediante los IDs locales de
`FieldMetadata`. Cada par referencia el ID de la opción SELECT o, en
metadata histórica sin ID, su `value` persistido. Las etiquetas, el orden y
los colores se toman de la metadata actual para presentar las opciones.

**Settings → Data model → objeto → Field Dependencies** presenta una matriz
desplazable. Cada columna es una opción del controlador. Cada fila es una
opción del dependiente. Un controlador puede tener varios dependientes y la
misma opción dependiente puede marcarse en varias columnas. Cada dependiente
tiene un controlador. Se validan campos activos de un mismo objeto, opciones
existentes y ausencia de ciclos, cadenas y duplicados.

La publicación requiere el permiso **Modelo de datos** en el workspace
autenticado. El editor publica con la revisión que abrió. Si una publicación
concurrente cambió la revisión, debe recargar antes de guardar. Desactivar
retira la matriz del conjunto activo. Para volver a activarla se capturan
los pares de nuevo.

Las ediciones de etiqueta o color con identidad estable conservan los pares.
Un renombrado que cambia el valor del enum mantiene su identidad y se aplica
en la columna existente. Para altas, bajas, reordenamientos o reemplazos que
requieren reconstruir la columna, primero se desactivan las dependencias
del campo. La eliminación de una opción después de desactivar la regla tiene
el efecto habitual de Twenty sobre valores que usaban esa opción. Eliminar
o desactivar un campo referenciado también exige retirar la dependencia. La
publicación advierte que los registros existentes pueden quedar con
combinaciones históricas incompatibles. Cambiar otros campos sigue permitido.

## Edición y validación

En fichas, celdas de tabla y editores de tarjetas se filtran las opciones
según el valor controlador autorizado. Si el nuevo controlador admite el
valor dependiente, se conserva. Si el editor detecta un valor incompatible
que puede limpiar, pide confirmación para los campos afectados y envía una
sola escritura de Common Update. La condición de esa escritura compara el
valor que el usuario autorizó limpiar. Si cambió entre la confirmación y
el UPDATE, la operación debe volver a intentarse con los valores actuales.
Los movimientos individuales entre grupos de tabla y Kanban usan la misma
preparación. En V1, el arrastre múltiple entre grupos de una dependencia se
realiza de un registro a la vez.

PostgreSQL valida cada fila INSERT/UPDATE de un objeto con dependencias
publicadas, con el valor resultante de ambos campos y el estado activo de
metadata. Con un dependiente nulo siguen vigentes las reglas de presencia
de Twenty. El controlador nulo impide guardar un dependiente no nulo. Los
valores históricos incompatibles se conservan mientras ambos valores sigan
iguales. Una incompatibilidad devuelve un error genérico sin valores, IDs
de registros ni resultados de otras filas.

La barrera actúa sobre los mismos INSERT o UPDATE que ejecutan Common
Create, Update, CreateMany, UpdateMany y el upsert común. Las ramas REST,
GraphQL, de importación y de workflow que pasan por esas operaciones reciben
la misma validación. El upsert común y el UPDATE por ID con valores distintos
usan una transacción cuando dividen el trabajo en varias sentencias. Las
condiciones de permisos, Record Access y Owner Integrity siguen formando
parte de la escritura autorizada. Las restricciones preexistentes de las
rutas no soportadas siguen aplicando. Cada petición masiva es una unidad de
rollback. La importación de Twenty puede enviar varias peticiones y conservar
lotes anteriores que ya se guardaron.

## Instalación y prueba

La orden Fast `1796313600000` prepara la tabla, las funciones y el guard de
referencias. Cada publicación inicial instala la validación en la tabla que
corresponde al objeto local, en la misma transacción que la primera revisión.
El bloqueo de esa tabla ordena la instalación y las publicaciones con los
INSERT/UPDATE concurrentes.

El 3 de diciembre de 2026 se ejecutó exclusivamente el Fast autorizado en
DEV-LOCAL-R1, con PostgreSQL dedicado en el puerto 55432. Antes de aplicar
el SQL se verificaron la identidad de la instancia y el respaldo privado
del entorno dedicado. El respaldo pasó el listado
y la lectura completa con `pg_restore`, con SHA-256 registrado. Se
conservaron el build anterior de Nest y sus archivos de runtime.

El cotejo transaccional anterior y posterior coincidió para la metadata,
las opciones y los valores de 21 columnas SELECT en 15 tablas. El registro
de migraciones contiene la ejecución de CP-02 para la instancia y el
workspace y conservó la huella del resto. Se sustituyó el build de Nest
mediante el [procedimiento de DEV-LOCAL-R1](INCONNECT_OPERATIONS_AND_UPGRADES.md#dev-local-r1--operación-del-crm-real).
Respondieron la API y el proxy de Vite. **Etapa** y **Fase** conservan 5 y
25 opciones con ID respectivamente. Después de la instalación, el operador
publicó la matriz comercial y confirmó en la interfaz la administración y
el filtrado. La matriz real debe preservarse.

### Evidencia en DEV-LOCAL-R1

Las pruebas usaron un objeto y registros sintéticos identificados. Se
verificaron publicación, lectura tras recarga, edición de pares, una opción
compartida por dos controladores y denegación de autorreferencias, ciclos,
cadenas y referencias ajenas al objeto. Dos publicaciones con la misma
revisión dejaron una escritura y un conflicto `CONFLICT`.

GraphQL verificó combinaciones válidas e inválidas, nulos, edición de un
campo ajeno a una combinación histórica, conservación de un valor
compatible y cambio atómico con limpieza de un valor incompatible. Dos
escrituras simultáneas con la misma comparación dejaron un solo resultado.
Se verificó rollback de `CreateMany`, `UpdateMany` y un upsert con UPDATE
seguido de INSERT inválido. El upsert requirió enlazar el UPDATE al
`QueryRunner` del manager. REST respondió HTTP 400 a una combinación
incompatible. El renombrado de una opción y el cambio de color mantuvieron
el ID y la relación. El guard rechazó eliminar la opción mientras estaba
referenciada. Las pruebas concluyeron con la matriz sintética vacía y el
objeto de prueba desactivado.

El control de Edge se detuvo en la prueba automatizada inicial. El operador
verificó posteriormente la interfaz. El arrastre Kanban sigue pendiente. La
credencial guardada de la sesión de alcance limitado fue rechazada en el
inicio de sesión. Sigue pendiente corroborar con esa clase de sesión el
permiso Modelo de datos, el permiso de campo y Record Access. El rechazo de
referencias cruzadas se ejercitó físicamente entre objetos. El aislamiento
por workspace se verificó en fuente, en la consulta que une la identidad
autenticada con el objeto y sus campos.

### Evidencia de fuente

| Comprobación | Resultado |
| --- | --- |
| TypeScript de servidor y frontend | Ambos completaron sin errores. |
| Jest de servidor | 115 casos en 11 suites. Incluye matriz, referencias, revisiones, rollback, guard DATA_MODEL, snapshot autorizado, permisos de escritura y Owner Integrity. |
| Jest de frontend | 6 casos sobre filtrado, identidad de opción y edición, desactivación y conflictos de revisión en el componente de Settings. |
| Metadata GraphQL | Codegen acotado y prueba que compara los campos y tipos declarados por el resolver real. |
| Formato | Oxfmt acotado a los archivos del incremento. |

El checkout usado partió de `3ba4faec39e8ad9e6d841c89e14494ad25d81edd`.
Los logs, JSON de pruebas, inventario Git y hashes de fuente se guardaron
en `/tmp/inconnect-cp02-validation` de Ubuntu.

Para configurar Lead abrir
[Lead → Field Dependencies](http://127.0.0.1:33001/settings/objects/leads#field-dependencies)
con una sesión autorizada. Seleccionar **Nueva dependencia**, elegir
**Etapa** como controlador y **Fase** como dependiente. Marcar las
combinaciones aprobadas, guardar y recargar la pestaña para revisar la matriz
persistida.
