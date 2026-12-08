# CP-04 — Commercial Process V1

## Estado en DEV-LOCAL-R1

Instalado el 3 de diciembre de 2026. El operador publicó después el proceso
de Lead y confirmó desde el navegador la barra, el cambio de etapa y fase,
el descarte y la reactivación, el historial, la creación de Folios, la fecha
predeterminada y la relación Lead → Folios.
La configuración de pruebas se retiró en CP-04, CP-03 y CP-02. Los dos objetos
sintéticos quedaron archivados. Se conservan sus recibos para verificar la
prueba de idempotencia. Se preservaron las configuraciones, registros y
layouts comerciales existentes.

## Configurar y probar desde Twenty

1. Abrir [Settings → Data Model → Lead → Commercial Process](http://127.0.0.1:33001/settings/objects/leads#commercial-process)
   con una sesión humana que tenga permiso **Data Model**.
2. Elegir **Etapa** y **Fase**. En las opciones especiales seleccionar
   **Descartado** y **Concretado**. En los campos de descarte seleccionar
   **Descripción de Descarte** y **Giro descartado**. La publicación valida
   las reglas CP-03 que los muestran y exigen en Descartado y los pares
   existentes de CP-02 para ambas etapas especiales.
3. Seleccionar el objeto **Folio**, **Número Folio**, **Fecha Folio** y la
   relación existente **Lead** desde Folio. Twenty resuelve su inversa
   **Folios ISO** de uno a muchos. La publicación exige una validación de texto
   CP-01 y un índice único físico incondicional para el número.
4. Pulsar **Publish** y comprobar **Published** después de **Reload**.
   Para retirar la configuración y el guard de ese objeto, pulsar
   **Deactivate**. El historial se conserva.
5. En la ficha de un registro sintético del objeto configurado, abrir
   **Cambiar etapa y fase**. Cambiar a una etapa normal para probar fase
   compatible y cancelación. Descartar con descripción y giro nuevos,
   reactivar y comprobar que siguen conservados. Elegir Concretado,
   confirmar un Folio de prueba y comprobar el historial en la ficha.
   En DEV-LOCAL-R1 el operador ya publicó la configuración real.

La barra utiliza el orden, el color y las etiquetas de las opciones reales.
Solo destaca como actual la etapa correspondiente. El modal muestra el par
actual y usa la matriz CP-02 para filtrar Fase. Una única fase compatible en
el destino se selecciona de forma visible. Cuando hay varias, la selección
queda vacía hasta que el usuario elige. Las reglas CP-03 determinan valores
adicionales. Para un descarte los motivos deben introducirse en ese intento.
Las opciones de Fase en Descartado incluyen los motivos comerciales. La
metadata inspeccionada carece de un campo independiente Razón de descarte.

## Escritura, autorización e historial

- La publicación usa IDs de objeto y campo y claves de opción de CP-02.
  Verifica tipo y pertenencia al workspace, relación recíproca, dependencia,
  reglas condicionales, formato de Número Folio y unicidad. La revisión
  evita sobrescribir una publicación posterior. El Fast crea la
  infraestructura vacía. Publicar instala el trigger en el objeto elegido.
- La transición bloquea el Lead por el repositorio autorizado. Compara un
  token del estado físico del registro y las revisiones de CP-02, CP-03 y
  CP-04. Common Create inserta el Folio con número, fecha DATE y la relación
  con el Lead actual, bajo el actor de la solicitud. El servicio omite el
  propietario. La política existente determina el tratamiento de Owner. En
  DEV-LOCAL-R1, Lead exige Owner mediante Record Access. La metadata actual
  de Folio carece de un campo Owner activo y Folio queda fuera de los objetos
  administrados por Record Access. Sus permisos estándar siguen vigentes.
- Common Update modifica el Lead en el mismo QueryRunner. El trigger exige
  un recibo del mismo registro, par anterior y nuevo, y transacción.
  Un rechazo de CP-01, CP-02, CP-03, permisos, Record Access, Owner Integrity
  o unicidad revierte todo, incluido el recibo. Se conserva el ciclo de
  eventos del Common ORM.
- El recibo es también el historial. Persiste fecha y hora, actor,
  etapa y fase anterior y nueva, e identidad del Folio si se creó.
  La ficha lista las últimas 30 transiciones del proceso activo.
  Valida acceso actual al Lead, a Etapa y Fase y, antes de mostrar un enlace al
  Folio, acceso actual al Folio. El recibo se escribe en la transacción del
  cambio. El timeline genérico de Twenty es posterior al commit y los
  objetos administrados por Record Access tienen restricciones de
  distribución. Por eso se usa este historial comercial acotado.
- El identificador de intento y el hash del contenido retienen un resultado
  idempotente. Una respuesta perdida se puede recuperar enviando el mismo
  intento. Una solicitud con un cambio de contenido o con una versión vencida
  recibe conflicto. Dos intentos distintos sobre la misma versión dejan un
  solo ganador. Un duplicado de número se rechaza sin vincular ni reasignar
  un Folio.
- Las actualizaciones directas que cambian Etapa o Fase se rechazan a nivel
  de PostgreSQL para el proceso publicado. Incluye tablas, Kanban, API y los
  importadores o workflows que escriben por esas rutas. La edición directa
  en la ficha lleva al modal. La confirmación genérica de CP-02 se conserva
  para objetos y campos sin proceso comercial. Las ediciones ajenas siguen
  su ruta común. CI-01 exige el par inicial vigente en el INSERT
  ordinario. La rama UPDATE del upsert conserva el guard y el recibo
  de CP-04.
  [Política de alta y pruebas de CI-01](INCONNECT_CREATE_INTEGRITY_CI_01.md)

## Comportamientos de V1

- El modal registra un nuevo Folio al entrar en Concretado. Fecha Folio es
  obligatoria para esa operación. El valor inicial es el día en
  `America/Mexico_City` y se transmite como fecha ISO sin hora. La política
  definitiva para reutilizar un Folio relacionado al volver a Concretado
  sigue pendiente. La ruta disponible conserva todas las relaciones previas
  y crea un Folio adicional mediante una confirmación explícita.
- Se permite saltar, reactivar y retroceder dentro de los permisos del actor.
  Se preservan los motivos al salir de Descartado. Una nueva visita a
  Descartado requiere información actual. Con CP-06 activo, la salida
  de la etapa de origen publicada evalúa el requisito de contacto y
  sus excepciones. [Requisitos de contacto](INCONNECT_COMMERCIAL_PROCESS_CP_06.md)
- Las opciones, los roles comerciales reales y los datos históricos quedan
  intactos al instalar y durante la corrección R1. Las
  transiciones previas a la publicación carecen de recibo CP-04.

## Evidencia

- Se verificaron el identificador del clúster, la base y el puerto de
  DEV-LOCAL-R1. También se verificaron CP-01, CP-02 y CP-03 antes del
  cambio. Se aplicó únicamente el Fast
  `1796320800000`. El plan revisado creó dos tablas vacías, un índice,
  dos funciones y la protección de referencias de metadata.
- Respaldo PostgreSQL custom con inventario, lectura completa vía
  `pg_restore` y SHA-256. El respaldo y su huella se conservan en la
  evidencia privada.
  Se compararon 55 tablas protegidas, incluidas las tablas de configuración
  y las del workspace con campos SELECT. El primer arranque requirió
  incorporar el SDK ya usado por la instalación. El build corregido arrancó
  y se verificó con sesión autenticada. El Fast se ejecutó una sola vez.
- API física con datos sintéticos. Defaults, descarte, reactivación,
  Folio ISO e INC, fecha editable, relación existente, colisión de folio,
  formato inválido, fallo del UPDATE tras INSERT, rollback de eventos
  persistidos del proceso, historial, versión vencida, publicación y
  transiciones concurrentes, reintento con el mismo intento y rechazo
  directo por GraphQL, REST, alta especial, UpdateMany y Upsert mixto.
- Fuente. 98 pruebas focalizadas de backend y 8 de frontend. Las pruebas
  cubren contrato GraphQL, determinismo de intentos, fecha en Ciudad de
  México, fase única y múltiple, cancelación, permiso estándar de escritura,
  Owner Integrity, eventos y regresiones de CP-02 y CP-03.
- El operador comprobó el flujo completo en navegador después de publicar
  el proceso. Quedan pendientes la sesión autenticada con permisos limitados
  y pruebas independientes de Kanban, importaciones y workflows. La evidencia anterior
  de autorización real de CP-01 a CP-03 conserva su estado.

## CP-04 R1 · Actualización de la ficha

Folios ISO en el layout publicado usa una tarjeta de relación que se alimenta
del registro devuelto por la consulta de la ficha. Al confirmar una transición,
la interfaz cierra el modal y vuelve a consultar esa ficha en el cliente Core
de Apollo, junto con el estado comercial y el historial si está abierto.
La sincronización estándar entrega a la ficha el par Etapa y Fase vigente, los
valores usados por las reglas de visibilidad y la relación autorizada. Una
transición rechazada conserva el modal abierto y la ficha previa.

El 4 de diciembre de 2026, una transición sintética sobre la configuración
publicada de DEV-LOCAL-R1 confirmó el rechazo sin cambios, la creación y el
reintento idempotente. La consulta de la ficha devolvió exactamente un Folio
y el historial una transición. Seis pruebas focalizadas de frontend cubrieron
cierre del modal, alcance de la recarga de datos, actualización de la relación,
visibilidad, historial y rechazo. Vite sirvió la corrección con el backend
existente. La automatización de Edge no pudo verificar la URL activa. El
operador confirmó posteriormente ese mismo día que R1 funciona correctamente
desde su navegador. La comprobación con sesión limitada sigue pendiente.

## Aceptación funcional del 8 de diciembre de 2026

El operador validó personalmente el flujo comercial saliente en
DEV-LOCAL-R1 con un Lead del piloto. RC-01 creó el Lead, actualizó la tabla
de inmediato y abrió la vista rápida. La llamada saliente real se
contabilizó una sola vez, con 12 segundos de duración confirmada. El
operador verificó el Toque en CP-05 y el cumplimiento de CP-06. Después
pasó a **Contactado → En espera de Folio ISO** y a **Concretado → Con Folio
ISO**. Se creó y relacionó un Folio ISO. Se comprobaron el historial
comercial, la relación actualizada y el calendario de RC-01 R3.

Quedan pendientes la prueba entrante de Voice y la comprobación con
usuarios limitados. Esta prueba corresponde a la transición CP-04 con
creación de Folio. El alta de Folios adicionales se comprobó en un
recorrido sintético separado.

## CP-04 R2 · Folios adicionales

En la sección **Folios ISO** de un Lead en **Concretado**, **Nuevo Folio**
abre el formulario publicado de RC-01. Incluye Número Folio, Fecha Folio
y el Lead fijo, además de los demás campos publicados que estén
autorizados. La fecha es editable y parte del default literal vigente
si es aplicable o de la fecha actual en `America/Mexico_City`.

El botón nativo **+** abre el selector de registros existentes y se
oculta si la relación se presenta en modo de solo lectura. Su alta
genérica por FK podía precargar el Lead solo como campo editable cuando
estaba en el formulario. Tras guardar, esa ruta refrescaba la búsqueda y
abría el Folio, pero omitía la recarga de la relación de origen. En la
relación comercial publicada, la creación se ofrece con la acción
dedicada, tanto en el widget de tarjeta como en la sección de relaciones
de la ficha. Después del recibo de RC-01 se vuelve a consultar la ficha
y, donde existe un contador, se actualiza con permisos vigentes. La
página permanece abierta.

El estado comercial entrega un contexto firmado para el Lead concretado.
El servidor lo vincula al workspace, actor, aplicación cuando corresponda,
Lead, objeto Folio y revisión comercial. La mutación revalida la
publicación y la relación recíproca de la metadata. Selecciona y bloquea
al Lead vigente en Concretado con el repositorio autorizado. El servidor
inyecta el vínculo y exige número y fecha válidos. Common Create aplica
CP-01, Unique, permisos y Owner Integrity dentro de la transacción de
RC-01. Un duplicado se rechaza sin vincular ni reasignar otro Folio.
El contexto participa en la identidad del reintento de RC-01.

La operación crea únicamente el nuevo Folio y su vínculo. Los campos
del Lead, sus Folios anteriores y su historial comercial se conservan.
Los eventos nativos de alta siguen el ciclo de Common ORM. La transición
**Concretar y crear Folio** conserva su flujo. La política de reutilización
al volver a Concretado y las altas manuales desde el objeto Folio
conservan su alcance.

Véanse [RC-01](INCONNECT_RECORD_CREATION_FORMS_RC_01.md),
[Common ORM](INCONNECT_F13_AND_ORM_CONTRACT.md) y
[la excepción de CP-06](INCONNECT_COMMERCIAL_PROCESS_CP_06.md#excepción-por-folio-existente).

### Instalación y validación de R2 en DEV-LOCAL-R1 · 8 de diciembre de 2026

Se reconstruyeron los seis módulos de Nest afectados y se guardó una
copia de los artefactos reemplazados. Se reinició únicamente Nest con
el entorno dedicado vigente. La ruta de salud directa y la de Vite
respondieron `200`. Vite sirvió el cambio con su mismo proceso.
PostgreSQL y Redis conservaron sus procesos. La instalación se hizo
sin migraciones. Las publicaciones de Lead 4, Folio 6 y proceso
comercial 11 conservaron su definición y revisión.

| Comprobación en Chrome autenticado | Resultado |
| --- | --- |
| RC-01 R3 y CP-04 original | El Lead sintético apareció en la tabla y abrió la vista rápida. **Concretar y crear Folio** guardó el primer ISO y una entrada de historial. |
| Formulario contextual | Lead precargado sin selector editable. Fecha inicial `2026-12-08` de Ciudad de México. Se abrió el calendario sobre el modal y se guardó la fecha editada `2026-12-15`. |
| Formato y unicidad | CP-01 rechazó el número inválido y Unique rechazó el número del primer Folio. El borrador permaneció abierto y se conservó el Folio previo. |
| Segundo y tercer Folio | Se guardaron un INC y un ISO. Los dos aparecieron en la tarjeta conservando el mismo documento del navegador. |
| Cancelación, doble clic y reintento | Cancelar no envió una mutación. El doble clic envió una sola creación. Tras perder la respuesta de un alta confirmada, el reintento con el mismo contenido e intento recuperó el mismo Folio. |
| Datos del Lead | Se compararon antes y después Etapa, Fase, Tipo, Owner, Reingresos, fechas de entrada e IU, última modificación, Folio previo e historial. Se conservaron todos. |
| Identidad y alta manual | El servidor rechazó sustituir el Lead en el contexto firmado. Un Folio creado desde la tabla conservó el selector editable y satisfizo CP-06 para un Lead sintético de Meta. |

Se corrigió el indicador duplicado de campo obligatorio en el editor
de texto compartido por RC-01. Se retiraron los dos Leads y cuatro
Folios del recorrido final y se verificó su ausencia. Se conservaron
los recibos técnicos según el contrato de idempotencia.

La validación automatizada se realizó con la sesión administrativa
local. Las bitácoras de instalación y navegador se conservan como evidencia
privada.

### Aceptación funcional del operador

El operador aceptó CP-04 R2 en DEV-LOCAL-R1 el 8 de diciembre de
2026. Creó tres Folios adicionales de tipo ISO para el Lead del piloto. Los
tres aparecieron de inmediato en Folios ISO.
Confirmó que el Lead siguió en **Concretado → Con Folio ISO**, que
la fecha inicial fue correcta y que el Lead de origen quedó fijo.
Después de crear el tercer Folio apareció un aviso de actualización fallida
aunque la tarjeta ya mostraba el Folio. La comprobación con usuarios
limitados sigue pendiente.

## CP-04 R2.1 · Actualización posterior al alta

El aviso se disparaba al rechazar cualquiera de las promesas de
actualización posteriores al recibo. Se reprodujo con la versión
de Apollo del proyecto y dos observadores de la misma ficha. Cuando
uno se desmontaba durante el refetch, su promesa rechazaba con
`AbortError`. El observador que permanecía montado completaba la
lectura y mostraba el nuevo Folio. El problema estaba en el ciclo
de vida del refetch, independiente del guardado y del contenido
devuelto por el servidor.

La ficha devuelve a Apollo la decisión de refrescar cada consulta
activa del Lead exacto. Así Apollo retiene la operación aunque se
cierre uno de sus observadores. Cuando la sección incluye un
contador activo, su consulta se retiene de la misma manera. Si
falla la lectura de la ficha, se conserva el aviso de la relación.
Un fallo aislado del contador identifica ese contador en el aviso.
Ambos avisos confirman que el Folio ya se creó.

Vite sirvió R2.1 en DEV-LOCAL-R1 el 8 de diciembre de 2026 con
los procesos existentes. Chrome autenticado comprobó tres altas
consecutivas en la misma ficha, dos ISO y un INC. Los tres Folios
aparecieron sin recarga ni aviso. Se provocó un fallo únicamente
en la consulta de ficha posterior a una cuarta alta. Apareció el
aviso y, al recargar, la tarjeta mostró el mismo Folio ya guardado
sin emitir otra mutación. Se preservaron Etapa, Fase, Owner, el
Folio original y el historial. Se retiraron el Lead y los cinco
Folios sintéticos. Las publicaciones de Lead, Folio y proceso
comercial conservaron su revisión y definición.

Pasaron 27 pruebas focalizadas, incluida la reproducción con dos
observadores de la ficha y los avisos por fallos de la ficha o del
contador. La bitácora se conserva como evidencia privada local.
