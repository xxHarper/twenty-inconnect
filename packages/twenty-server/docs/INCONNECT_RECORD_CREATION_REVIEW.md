# Creación manual de registros en Twenty OSS

Revisión focalizada del checkout de DEV-LOCAL-R1 el 7 de diciembre de
2026. La investigación cubre el comando de alta desde la lista, los
editores del modelo de datos y los layouts de objetos.

## Resultado

**New Lead** desde el índice activa `CreateLeadFromIndexDialog`, un
diálogo de INCONNECT. Captura el campo de texto identificador del Lead y
su relación de Owner con Workspace Member. Comprueba que los dos campos
sean activos y editables, conserva un identificador de intento para el
reintento y usa `useCreateOneRecord`. Esto explica por qué aparecen
solo Name y Owner.

El camino OSS general del mismo comando usa `useCreateNewIndexRecord`.
Construye los valores de alta a partir del contexto de la vista y la
entrada del comando, crea por la mutación estándar y abre el registro
persistido en una página o en el panel lateral. La decisión de dónde abrir
el registro se configura en **Settings → Data Model → objeto → Layout →
Navigation**. El editor **Layout → Customize record page** organiza la
ficha y los componentes que se usan después de crear el registro.

En este checkout no hay una configuración administrativa que elija y
ordene los campos de alta manual por objeto. Las propiedades de campo, la
ficha existente y un formulario dentro de un workflow son capacidades
separadas y no controlan este comando.

| Capacidad | Alcance en el alta manual |
| --- | --- |
| Campos y valores predeterminados | El modelo guarda defaults según el tipo. Por ejemplo, en **Fields → campo Select** una opción puede marcarse como predeterminada. La escritura aplica los defaults de los campos omitidos. Esto no agrega el campo al diálogo. |
| Obligatoriedad | La metadata expresa nulabilidad y los contratos de escritura conservan las restricciones del tipo. CP-03 permite configurar campos requeridos de forma permanente o por condición. La interfaz de CP-03 en **Conditional Field Rules** no elige los controles del alta. |
| Permisos | Los permisos efectivos de objeto y campo y Record Access gobiernan Common Create. Mostrar, ocultar u ordenar un campo en un layout no modifica esa autoridad. |
| Owner inicial | El diálogo INCONNECT lo pide explícitamente. Owner Integrity decide si la omisión es viable, si existe un default autorizado y qué identificadores son destinos válidos. El permiso de editar al Owner y el alcance de lectura de registros son comprobaciones distintas. |
| CP-01 | Valida el contenido de los campos de texto configurados en la escritura. En Folio conserva el formato vigente de Número Folio y la unicidad existente. |
| CP-02 y CP-03 | CP-02 aplica el par de opciones permitido y CP-03 valida la obligatoriedad condicional. El diálogo de dos campos no presenta esos controles adicionales. Sus defaults válidos siguen siendo relevantes en el primer INSERT. |

Puntos de entrada revisados: `CreateNewIndexRecordNoSelectionRecordCommand`,
`CreateLeadFromIndexDialog`, `useCreateNewIndexRecord`,
`SettingsObjectDetailPage`, `ObjectLayout`,
`SettingsDataModelFieldSelectForm` y los controles
`record-field/ui/form-types`.

## Propuesta para evaluación

1. Añadir una sección **Formulario de creación** en los Settings del
   objeto, con selección y orden de campos por ID de FieldMetadata. Guardar
   una publicación revisionada bajo el permiso administrativo **Modelo de
   datos**, con comprobación de revisión previa, pertenencia al objeto,
   referencias duplicadas o eliminadas y compatibilidad de cada tipo.
   Un objeto sin formulario publicado conserva su flujo de alta actual.
2. Usar una pantalla genérica de borrador anterior al INSERT. Reutilizar
   los controles por tipo de Twenty para texto, PHONES, correos, Select,
   fecha y relaciones. Resolver la metadata y los permisos vigentes al
   abrir. Combinar los defaults y el contexto autorizado de la vista sin
   tratar valores omitidos como nulos ni conceder permisos por presencia
   de un campo en la configuración.
3. Aplicar CP-02 al borrador para ofrecer solo opciones dependientes
   compatibles. Aplicar CP-03 para mostrar y exigir campos según los
   valores efectivos, incluidos los defaults. Un requisito que el
   actor no pueda completar debe presentarse como error de configuración
   o permiso, sin enviar valores ocultos para suplirlo. Mostrar los
   errores específicos que devuelva CP-01 en el control correspondiente.
4. Para Owner, ofrecer solo destinos que la autoridad existente permita
   asignar mediante su contrato de selección. Mantener la diferencia entre
   omitir Owner, enviarlo nulo y transferir un registro existente. El
   backend vuelve a validar permiso de campo, scope y configuración
   vigentes al confirmar.
5. Confirmar por Common Create con el actor autenticado. Conservar la
   seguridad de CP-01 a CP-04, el control de la versión del formulario
   y la recuperación segura de reintentos. Si el actor tiene permiso de
   creación sin permiso de lectura, limitar la respuesta a lo permitido
   y abrir la ficha solo cuando pueda leerla. Mantener los caminos de
   GraphQL, REST, importación y workflows bajo sus contratos actuales.

Con la misma configuración genérica, un administrador podría seleccionar
nombre, Phone, correo, Fuente y Owner en Lead, o Número Folio, Fecha Folio
y Lead relacionado en Folio. Un alta manual de Folio conservaría la
validación de su relación y los permisos propios. No sustituiría la
operación atómica de CP-04 ni decidiría la política de CP-04 R2.

La propuesta quedó documentada para revisión, sin cambios al diálogo
actual, a Settings, a los layouts ni a los datos de los objetos en esta
fase de investigación.

La implementación posterior se documenta en
[RC-01 Record Creation Forms V1](INCONNECT_RECORD_CREATION_FORMS_RC_01.md).
