# INCONNECT — CP-01 Field Validation V1

Incremento del 2 de diciembre de 2026. [Backlog Commercial Process V1](INCONNECT_PRODUCT_BACKLOG.md#commercial-process-v1)

El 3 de diciembre de 2026, el operador confirmó que CP-01 está instalado y
activo en DEV-LOCAL-R1 y que validó su funcionamiento desde el navegador.
La comprobación específica con una sesión autenticada sin permiso Modelo de
datos y la comprobación con alcance limitado por Record Access siguen
pendientes de evidencia independiente.
La regresión de fuente del 3 de diciembre verificó la denegación del guard
Modelo de datos en `updateOneField`, junto con las suites del ORM. Tras
instalar CP-02, la lectura autenticada confirmó el patrón y el indicador
Unique de Número Folio. La sesión de alcance limitado no pudo autenticarse
con su credencial guardada. Las dos comprobaciones con sesiones reales
quedan pendientes.

## Revisión focalizada y diseño

Twenty ya administra ajustes específicos por tipo, opciones de selección y
unicidad con el editor de campos. Los ajustes y las opciones viven en JSONB de
`FieldMetadata`. El formulario de selección usa las opciones reales de metadata.
La revisión de `FieldMetadataResolver`, de los validadores por tipo y de los
builders de escritura OSS no encontró un patrón configurable de texto aplicado
a las rutas comunes. CP-01 incorpora `settings.textValidation` a ese mismo flujo.
`createOneField` y `updateOneField` conservan el guard de Settings `DATA_MODEL` y
el workspace autenticado. El validador de metadata rechaza la configuración
incompatible antes de persistirla. Los tipos GraphQL y columnas físicas son los
mismos. La regla se configura en el campo existente sin un comando de upgrade.

La regla aplica a campos `TEXT` ajenos al sistema con default vacío. Se guarda
el patrón y el mensaje. Desactivar guarda el ajuste como `null`. Para reactivar
se capturan ambos de nuevo. El patrón coincide con el texto completo, con
distinción de mayúsculas y minúsculas. V1 admite literales, clases de caracteres,
alternativas, un grupo sin anidar y repeticiones exactas de un átomo hasta 64.
El patrón admite hasta 256 unidades UTF-16, el mensaje hasta 240 y el valor
hasta 1024. El compilador rechaza cuantificadores variables, grupos repetidos,
referencias inversas, aserciones configurables y flags. Estos límites acotan
el costo de una regla por coincidencia y permiten el patrón de Número Folio.

## Cobertura de escritura

| Entrada | Punto de validación |
| --- | --- |
| GraphQL y REST, CreateOne y CreateMany | INSERT común antes de ejecutar la escritura. |
| GraphQL y REST, UpdateOne y UpdateMany con el mismo valor | UPDATE común antes de ejecutar la escritura. |
| Actualización por ID con valores distintos | `executeMany` valida el lote antes de la primera escritura. |
| CreateMany con upsert común | Valida por adelantado las inserciones de un lote mixto. Cada grupo pasa también por su builder de escritura. |
| Importación de Twenty y acciones CRUD de workflows | Cuando pasan por las mutaciones comunes, reciben la misma validación. Las capacidades restringidas conservan sus restricciones. |
| Escritura ORM directa | Los builders de inserción y actualización aplican la regla. `save` valida valores explícitos si la autorización previa admite esa ruta. Se rechaza un `ON CONFLICT` SQL libre en objetos con una regla activa. |

Los builders conservan sus controles de permisos, Record Access, Owner
Integrity, transacciones, resultados y eventos. El valor que se comprueba es el
de la escritura, sin recortar espacios en campos con regla activa. Unique sigue
siendo responsabilidad del índice existente. Una escritura de otro campo puede
actualizar un registro con un valor histórico fuera de formato. La activación
no escanea ni modifica registros históricos.

La importación estándar envía varios lotes. El rechazo de uno de ellos puede
coexistir con lotes anteriores ya guardados.

En la vista de tabla, `useCreateNewIndexRecord` llama a `createOneRecord` antes
de abrir la ficha. Omitir el campo, enviar `null` o enviar texto vacío conserva
la semántica normal de Twenty. El valor de sólo espacios pasa por la regla.
Si se exige un número desde el primer INSERT en una fase posterior, la captura
deberá pedirlo antes de llamar a Create y el backend deberá aplicar por separado
la obligación de presencia a todas las entradas soportadas.

## Configuración y comprobación en el CRM

1. Con una sesión que tenga **Modelo de datos**, abrir **Settings → Data model**,
   elegir el objeto **Folio**, entrar a **Fields** y editar **Número Folio**.
2. En **Valores**, activar **Validación por patrón**. En **Patrón de validación**
   capturar `^(ISO|INC)-[0-9]{6}$` y en **Mensaje de error** capturar
   `El número de folio debe tener el formato ISO-000000 o INC-000000.`
3. Confirmar que **Unique** continúa activado, guardar y volver a abrir el campo
   tras recargar. Verificar que la regla y su mensaje siguen presentes.
4. Usar registros de prueba autorizados. Desde la tabla y la ficha, guardar un
   folio ISO y otro INC que estén libres. Intentar una edición inválida y
   verificar el mensaje personalizado y el valor anterior después de recargar.
   Intentar guardar un número válido presente en otro registro y comprobar el
   error de unicidad existente.
5. Verificar los demás casos de la matriz. Confirmar que un patrón incompleto
   como `[` no se admite, que una cuenta sin Modelo de datos no puede publicar
   una regla y que una mutación autorizada de registros recibe el error de
   entrada cuando el número es inválido.

| Resultado esperado | Valores |
| --- | --- |
| Aceptado si está libre | `ISO-000000`, `ISO-123456`, `INC-000001`, `INC-999999` |
| Rechazado por formato | `ISO123456`, `INC-12345`, `ISO-1234567`, `iso-123456`, `ABC-123456`, `ISO-ABCDEF`, ` ISO-123456`, `ISO-123456 ` |
| Rechazado por unicidad | Un folio válido ya presente en otro registro |

La configuración del campo real, las pruebas en navegador y la instalación de
los builds requieren sus respectivas autorizaciones en DEV-LOCAL-R1. Consultar
el [procedimiento de reconstrucción del entorno](INCONNECT_OPERATIONS_AND_UPGRADES.md#dev-local-r1--operación-del-crm-real).
