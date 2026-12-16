# CC-03 · Multi-sender Messaging

CC-03 quedó instalado en **DEV-LOCAL-R1** el **9 de diciembre de 2026**.
El operador aceptó la fuente y autorizó el Fast y la instalación dedicados.
Messaging quedó en modo **legacy**. La activación del modelo multicanal y
la prueba real conservan su autorización separada.
[Estado del proyecto](INCONNECT_PROJECT_STATUS.md)

La decisión del operador del 14 de diciembre mantiene suspendida la
activación de Twilio WhatsApp. El piloto previsto usa la integración directa
de Meta como proveedor adicional del mismo CC-03.
[Extensión CC-03-META](INCONNECT_COMMUNICATION_CHANNELS_CC_03_META.md)

## Instalación del 9 de diciembre de 2026

Se confirmó **PostgreSQL 18.7**, puerto **55432**, base y clúster dedicados de DEV-LOCAL-R1. La identidad exacta queda en el
expediente privado.
A las **16:57 CDMX** se tomó un respaldo lógico del estado posterior a
CC-02 + R1 por el procedimiento dedicado de `pg_dump`. El tamaño y el SHA-256 del respaldo quedan en el
expediente privado.
Se verificaron la identidad antes y después, el catálogo y la lectura
completa con `pg_restore`, sin restaurar sobre una base.

A las **17:00:51 CDMX** se confirmó exclusivamente
`2.32.0_AddInconnectMessagingChannelsFastInstanceCommand_1796842800000`.
El DDL, el grant y el seguimiento quedaron en una transacción. La lectura
independiente confirmó **dos filas completed en intento 1**, **12 columnas**,
**7 restricciones de clave o CHECK**, **4 índices** y el trigger que protege
la identidad del remitente. Las huellas de 14 relaciones protegidas
coincidieron antes y después, incluido el seguimiento anterior. El primer
intento revirtió antes de commit al contar las restricciones NOT NULL de
PostgreSQL 18 junto con las de clave o CHECK.

El único grant aplicado fue:

```sql
GRANT SELECT, INSERT ON TABLE core."inconnectMessagingChannelActivation"
  TO "twenty_inconnect_dev_local_r1_app";
```

Ambos privilegios quedaron sin grant option. Los permisos de tabla anteriores
cubren las columnas nuevas de ProviderConnection, Message y OutboundUpload.

A las **17:07:48 CDMX** se instaló la compilación focal de Nest de **33
fuentes y 66 artefactos** y respondieron el backend y el proxy Vite. Vite
sirvió las transformaciones de Settings, inbox y acción CRM con su proceso
existente. PostgreSQL y Redis conservaron sus procesos. El control de parada
se ajustó a `status = 'finished'` porque siete llamadas históricas cerradas
carecían de `endedAt`. En el arranque se conservó el mismo archivo privado
por huella, `Voice channels` y las configuraciones dedicadas. Messaging
conservó cero activaciones, conexiones, conversaciones y configuraciones
CRM durante la instalación.

El cotejo con el respaldo conservó **65 llamadas**, **112 legs**, **9
grabaciones**, **12 Leads** y **12 Folios** del objeto principal. También
coincidieron los cuatro registros del objeto de validación CP-04 y los
conteos de Commercial Teams y publicación comercial. Canal Digital
conservó su equipo y dos asignaciones individuales.

La primera sesión autenticada detectó un HTTP 500 en el directorio de
remitentes. Las rutas REST de CC-03 ahora derivan el contexto humano de la
petición autenticada y ejecutan los servicios dentro de ese contexto.
A las **17:30:11 CDMX** se instaló la corrección y se reinició solo Nest.
Prettier y Oxlint con el perfil de twenty-server pasaron para el
controlador. `tsgo --noEmit` de twenty-server terminó sin diagnósticos.
La comprobación posterior en Chrome confirmó Settings
→ Canal Digital → WhatsApp senders vacío, el inbox en legacy y el
softphone con 20 registros en Recientes. Línea principal Digital
conservó sus estados de entrada y salida, ambas disponibles.

En un contexto separado de Chrome, los mocks permitieron crear y editar
dos remitentes en Canal Digital, pausar y reactivar uno y abrir su historial
durante la pausa. Los filtros distinguieron dos conversaciones para el
mismo teléfono. Una conversación mostró la ventana cerrada y el catálogo
de su remitente. La otra admitió texto libre en la ventana abierta,
mediante una mutación interceptada en el navegador. Desde una ficha Lead
abierta en lectura, el recorrido simulado seleccionó el único remitente
elegible y reutilizó la misma conversación en una segunda apertura.
Con dos remitentes elegibles, la interfaz pidió una selección y confirmó
la vinculación antes de abrir la conversación previa del segundo remitente.
Las muestras vivieron en memoria hasta cerrar cada contexto de prueba
y el navegador bloqueó las escrituras ajenas a esos mocks.

La evidencia se conserva en el directorio privado
`backups/postgres-cc03-20261209T165720-0600-5h4eqini` de DEV-LOCAL-R1.
Incluye el inventario selectivo de 72 rutas de CC-03 y las 19 exclusiones.
HEAD permaneció en `dd87a5e1fe`.

## Modelo y autoridades

- `ProviderConnection.id` es la identidad local opaca del remitente. Conserva
  nombre, workspace, cuenta o subcuenta, número E.164, clave de routing y
  credenciales versionadas. La asociación al canal usa una FK compuesta.
  El mismo canal admite varios remitentes y cada remitente tiene su propia
  conexión. La combinación cuenta y número de remitentes asociados es única
  en la instalación. La edición y adopción también detectan conflictos con
  conexiones anteriores.
- Settings → Communication Channels → WhatsApp senders requiere **Security**
  y un miembro vigente. Permite preparar una conexión Twilio, asociar una
  existente, editar nombre, capacidades y estado, y rotar el token de su
  cuenta. El token usa `SecretEncryptionService` con binding al workspace.
  Settings devuelve el nombre, número, estados y la ruta local de recepción
  a administradores. Los SID de cuenta y los tokens quedan en servidor.
- La comprobación local de preparación requiere credenciales válidas para
  la cuenta exacta, confirmación explícita de configuración WhatsApp, canal y
  remitente activos y capacidad por dirección. La confirmación se basa en
  la verificación del operador en Twilio. La interfaz no consulta ni cambia
  el estado remoto de Twilio. Una configuración local preparada todavía
  requiere una prueba del ingress y del proveedor.
- Desde la asociación se conserva el canal, workspace, adaptador, cuenta,
  número y clave de routing del remitente. Para una identidad distinta se
  crea otra conexión. Un número con historial conserva su asociación.
  La desactivación del remitente pausa la operación y conserva la historia
  bajo la elegibilidad vigente del canal. Desactivar el canal o revocar
  todas las vías de elegibilidad retira también el acceso a su historia.
- La activación por workspace es persistente y explícita. Antes del corte las
  conexiones existentes conservan su operación anterior, incluso durante su
  asociación. Una conexión creada en Settings espera la activación. Después
  del corte todo acceso humano a conversaciones exige elegibilidad CC-01.
  La activación exige asociar toda conexión habilitada o con conversaciones y
  contar con un remitente preparado en un canal activo.

[CC-01](INCONNECT_COMMUNICATION_CHANNELS_CC_01.md) ·
[Autoridad de Messaging](INCONNECT_MESSAGING_AUTHORITY_CONTRACT.md)

## Inbox, CRM y transporte

Mensajes, intentos, recibos, plantillas y adjuntos siguen vinculados a la
conexión persistida. Dos remitentes tienen conversaciones y ventanas distintas
para el mismo contacto. Los filtros por canal y remitente se aplican en SQL
junto con la autorización de Conversation, antes de búsqueda, conteo y
paginación. Favoritos y Unread siguen siendo por persona. Pending es compartido.
El publicador realtime revalida a cada destinatario con esa misma autoridad.

La ficha CRM ofrece WhatsApp para el anchor publicado, sujeto a lectura del
registro, del campo PRIMARY de Phone Identity y Record Access. Elige
automáticamente el único remitente elegible o pide elegir entre varios. La
creación contextual exige Triage y Send. Reutiliza la conversación que ya
pertenece al mismo registro. Si ya existe una conversación sin vínculo, la
ficha pide confirmación y revalida Triage antes de vincularla. Un vínculo a
otro registro impide el recorrido contextual. El alta abre el
inbox, sin enviar un mensaje ni iniciar una ventana de 24 horas. No cambia
estado ni propietario en CRM. La deduplicación de F13 mantiene su lock por
workspace, anchor y teléfono en todas las conexiones y su autoridad propia.
Toques conserva su asociación al registro CRM exacto, sus filtros y su
agregación comercial. La lectura de mensajes compone la autorización de
Conversation.

El envío sigue Message → DispatchAttempt → Outbox → Twilio. En modo canales
el mensaje conserva el Workspace Member remitente y Dispatch revalida sus
permisos y elegibilidad vigentes antes de la marca durable de solicitud.
Una revocación previa a esa marca cancela el envío por esa conexión.
Una solicitud ya admitida conserva el tratamiento de resultado incierto.
La preparación de adjuntos en modo canales exige la Conversation exacta y
el Send solo consume archivos preparados para esa Conversation. El catálogo
usa la conexión original, sus identificadores locales, aprobación, variables
y huella. La disponibilidad de texto libre y medios en su ventana sigue
siendo independiente del catálogo.

El webhook sigue usando la clave opaca de la conexión. Tras comprobar firma,
contrasta cuenta y destino de entrada, o el origen saliente del callback
cuando viene en el formulario. Se mantiene WebhookReceipt y sus claves
idempotentes. El worker vuelve a comprobar la entrada antes de su efecto.
En modo canales, una entrada nueva para un remitente pausado o para un
canal inactivo se rechaza como conexión no disponible. Un callback histórico
puede actualizar el mensaje original aun con el remitente pausado. Attention
tracked conserva su gate y su despliegue separado.

[Entrega](INCONNECT_MESSAGING_DELIVERY_CONTRACT.md) ·
[CRM context](INCONNECT_MESSAGING_CRM_CONTEXT_CONTRACT.md) ·
[Work State](INCONNECT_MESSAGING_WORK_STATE_CONTRACT.md) ·
[F13](INCONNECT_F13_AND_ORM_CONTRACT.md)

## Fast Instance Command

**1796842800000 · 2.32.0 · `AddInconnectMessagingChannelsFastInstanceCommand`**.
[Comando](../src/database/commands/upgrade-version-command/2-32/2-32-instance-command-fast-1796842800000-add-inconnect-messaging-channels.ts) ·
[Registro](../src/database/commands/upgrade-version-command/instance-commands.constant.ts)

| Relación de core | Cambios |
| --- | --- |
| `inconnectMessagingChannelActivation` | Tabla nueva y vacía. PK/FK workspace, fecha y Workspace Member que activó. |
| `inconnectMessagingProviderConnection` | `communicationChannelId`, `channelLegacyEligible`, `channelActive`, `channelInbound`, `channelOutbound`, `channelVerified`, `channelRevision`. FK compuesta de canal, check de identidad Twilio WhatsApp y revisión, índice parcial por workspace/canal y único parcial por cuenta normalizada/número. Trigger de identidad inmutable tras asociación. |
| `inconnectMessagingMessage` | `senderWorkspaceMemberId` UUID nullable para nuevas admisiones humanas. Check de dirección saliente. No se asigna un actor a mensajes históricos. |
| `inconnectMessagingOutboundUpload` | `conversationId` UUID nullable con FK compuesta a Conversation e índice parcial. Los uploads históricos quedan sin asociación. |

`up` requiere las tablas base de Messaging y CC-01. Añade estado por
defecto inactivo y referencias nulas, sin semillas ni reasignaciones.
`down` bloquea las relaciones afectadas y se detiene cuando existen
asociaciones, activación o atribución histórica de actor o upload.
Con las relaciones adicionales vacías, retira la función, trigger,
columnas y tabla nueva. Se requiere ejecución transaccional.

El principal de migración necesita privilegios de DDL sobre las tablas
modificadas, creación de tabla y función en core y referencias a las claves
existentes. El principal de la aplicación conserva los permisos de Messaging,
lectura de configuración y asignaciones CC-01, y requiere `SELECT, INSERT`
sobre la tabla de activación y `SELECT, INSERT, UPDATE` sobre las columnas
operativas correspondientes de ProviderConnection. No requiere
`UPDATE` ni `DELETE` sobre activación, ni `DELETE` sobre las conexiones
para administrar remitentes. Revisar grants efectivos y privilegios por
defecto. El Fast no concede grants.

## Instalación y activación posterior en DEV-LOCAL-R1

1. Confirmar autorización, respaldo recuperable, identidad del entorno y
   prerrequisitos de catálogo. Aplicar y registrar exclusivamente el Fast
   `1796842800000`, verificar DDL y grants, e instalar los builds del mismo
   checkout. Instalar la DDL antes de servir el backend nuevo. Coordinar Nest,
   consumidores y colas de Messaging del mismo build.
2. Antes de activar, resolver las colas de envíos y el staging abierto de la
   ruta anterior. Los envíos históricos que carezcan de actor quedan
   bloqueados antes de despacho en modo canales. Los archivos históricos
   sin conversación deben volver a prepararse desde el compositor.
3. En **Canal Digital → WhatsApp senders**, asociar una conexión existente
   verificada o preparar un número exclusivo de desarrollo con la cuenta o
   subcuenta exacta y su Auth Token. Mantener las asignaciones CC-01 existentes.
   Incorporar los demás remitentes históricos al canal autorizado que les
   corresponda antes del corte. La adopción exige cuenta y número canónicos.
   Una conexión histórica incompleta o ambigua requiere revisión específica
   antes de activar el workspace.
4. Configurar manualmente en Twilio el webhook inbound POST que muestra
   Settings, usando el origen HTTPS de desarrollo que recibe Nest y respeta
   la URL firmada. Dispatch añade la ruta de estado del mensaje a sus
   solicitudes. Comprobar alcance de ingress, firma, receptor y callbacks.
   Confirmar la preparación WhatsApp y habilitar solo las capacidades
   aprobadas para la prueba.
5. Activar multichannel Messaging desde Settings. Confirmar que un miembro
   directo o de equipo con permisos de Messaging accede al remitente y que
   las revocaciones retiran el acceso. Si continúa ausente el anchor
   publicado, el recorrido CRM queda pendiente hasta que el operador publique
   el anchor y Phone Identity autorizados. Mantener Auto-create en su
   configuración actual.
6. Con autorización separada, validar entrada real, respuesta dentro de la
   ventana, callback tardío, envío de plantilla fuera de ventana si hay
   una aprobada, adjuntos y acceso limitado. Repetir con otra cuenta de
   desarrollo y un contacto de prueba común para verificar la separación.

Para la prueba real se necesita una cuenta o subcuenta de desarrollo,
Auth Token, sender WhatsApp registrado o Sandbox habilitado y un teléfono
de prueba inscrito en ese Sandbox. Para plantillas fuera de ventana se
necesita contenido aprobado y disponible para la conexión probada. El
Sandbox limita el catálogo a sus plantillas preaprobadas. El origen HTTPS
debe servir los endpoints del sender y permanecer estable durante la prueba.
[Sandbox de Twilio](https://www.twilio.com/docs/whatsapp/sandbox) ·
[Guía de WhatsApp de Twilio](https://www.twilio.com/docs/whatsapp/quickstart)

[Operación dedicada](INCONNECT_OPERATIONS_AND_UPGRADES.md#dev-local-r1--operación-del-crm-real)

## Primer WhatsApp de desarrollo en Canal Digital

| Dónde | Paso para una intervención autorizada |
| --- | --- |
| **Twilio Console** | Usar una cuenta de desarrollo separada o una subcuenta dedicada con su propio Account SID y Auth Token. Para el primer piloto, habilitar un Sandbox en esa cuenta y vincular un teléfono de prueba con el código de unión. Para un remitente propio, registrarlo mediante Self Sign-up y asociarlo al WABA de desarrollo. Conservar el WhatsApp comercial de Salesforce fuera de este recorrido. |
| **Settings → Communication Channels → Canal Digital → WhatsApp senders** | Crear una conexión con el número WhatsApp en E.164 y la cuenta exacta, o seleccionar la conexión de desarrollo preparada previamente. Introducir el Auth Token directamente en el formulario protegido. El servidor lo cifra con la clave del entorno. Mantener la configuración sin verificación hasta comprobarla por dirección. |
| **Aprovisionamiento CRM dedicado** | Publicar explícitamente el singleton `MessagingConfiguration` con el objeto anchor elegido de la metadata viva de este workspace. Mantener Auto-create desactivado. El editor de CRM context permite ordenar los campos visibles una vez publicado el anchor. |
| **API administrativa de Metadata** | Con `MANAGE_INCONNECT_MESSAGING`, leer `inconnectMessagingPhoneIdentityConfiguration` y elegir un campo PHONES activo y legible del anchor. Confirmar mediante `replaceInconnectMessagingPhoneIdentityConfiguration` exactamente un campo `PRIMARY` con su ID de metadata. Esta versión de Settings ofrece el editor de presentación de CRM context. Phone Identity se gestiona por la API de Metadata. |
| **Ingress y ejecución dedicados** | Preparar un origen HTTPS de desarrollo. Permitir los POST de Messaging en el ingress, conservando la URL efectiva que Twilio firma. El origin de callback del adaptador sale de `SERVER_URL`. Confirmar que los consumidores dedicados de recepción, Outbox y Dispatch estén autorizados y operativos antes de probar. Los medios necesitan también su ruta firmada de entrega cuando se incluyan en el piloto. |
| **Twilio Console** | Copiar el path de entrada del remitente desde Settings al origen HTTPS y configurar POST en el webhook **When a message comes in**. El adaptador crea por mensaje el callback POST `/webhooks/inconnect-messaging/twilio/whatsapp/<clave>/status/<messageId>`. Si el recurso usa callback general, la ruta compatible termina en `/status`. |
| **Settings y prueba del operador** | Verificar el número en Twilio, firma, ingress y callbacks de la cuenta exacta. Marcar la confirmación WhatsApp en Settings después de esas comprobaciones. Habilitar Sender active y las capacidades Receive messages y Send messages aprobadas. Elegir Activate multichannel Messaging y confirmar solo tras autorización expresa. Desde el teléfono de prueba, enviar una entrada y contestar desde el inbox dentro de su ventana. Verificar atribución, estado de entrega y recorrido CRM. Para probar fuera de la ventana, elegir una plantilla aprobada y disponible en esa conexión. |

Para publicar un anchor inicial hace falta una intervención dedicada.
Confirmar que el objeto activo y el campo PHONES elegido pertenecen al
workspace de DEV-LOCAL-R1. Con un principal de aprovisionamiento autorizado,
insertar una sola fila en `core."inconnectMessagingConfiguration"` con
`"workspaceId"` y `"anchorObjectMetadataId"` validados y `"autoCreateEnabled"`
en `false`. Si ya existe una fila, revisar su anchor y detener la creación.
Comprobar la asociación publicada y que Auto-create siga desactivado.

Después de publicar el anchor, usar la sesión administrativa autorizada
en `/metadata` para consultar `anchorObject` y `availableFields` en
`inconnectMessagingPhoneIdentityConfiguration`. Guardar por ejemplo la
siguiente operación con el ID resuelto desde esa lista y comprobar el
resultado antes de abrir la ficha CRM.

```graphql
mutation ConfigureMessagingPhoneIdentity(
  $fields: [InconnectMessagingPhoneIdentityFieldInput!]!
) {
  replaceInconnectMessagingPhoneIdentityConfiguration(fields: $fields) {
    anchorObject { objectMetadataId label }
    fields { fieldMetadataId role ordinal }
  }
}
```

Con el campo primario seleccionado, las variables contienen
`{"fields":[{"fieldMetadataId":"<ID-del-campo-PHONES>","role":"PRIMARY"}]}`.
Si se conservan campos de coincidencia adicionales en una configuración
existente, incluirlos en el mismo reemplazo como `MATCH_ONLY`.

El DEV instalado usa `SERVER_URL` HTTP de loopback y el ingress dedicado
tiene una lista de rutas para Voice. El primer envío real requiere preparar
y autorizar el origen HTTPS de Messaging y sus rutas. Revisar sus
implicaciones para las URLs del CRM antes del cambio. En esta instalación
quedaron pendientes esos cambios de ingress y el arranque de consumidores
para la prueba real.

[Sandbox de Twilio](https://www.twilio.com/docs/whatsapp/sandbox) ·
[Remitentes registrados](https://www.twilio.com/docs/whatsapp/self-sign-up) ·
[Configuración de webhooks](https://help.twilio.com/articles/55716185417627)

## Evidencia y límites

Pasaron **387 pruebas de servidor en 31 suites** y **89 de frontend en 5 suites**
con Jest en serie. Se usaron Fake Provider, fixtures TypeORM y QueryRunner
simulado. Pasaron tipos con `tsgo`, lint con tipos, formato e integridad
de enlaces y espacios. La evidencia de consola, JSON y códigos de salida
quedó en `/tmp/twenty-inconnect-cc03` dentro de WSL. La prueba de F13 compara la misma
clave transaccional de identidad para el teléfono de CRM en dos conexiones.
La instalación verificó el catálogo del Fast en la base dedicada.
Siguen pendientes
la exclusión entre sesiones reales, el aislamiento físico entre workspaces,
el uso de dos cuentas de desarrollo reales y la validación en navegador
con sesiones limitadas. El workspace instalado no tiene una configuración
CRM de Messaging publicada.
El proveedor y PostgreSQL no comparten una transacción. Un cambio remoto
posterior a la admisión se resuelve con las transiciones de Dispatch y con
el resultado que pueda correlacionarse. CC-04 conserva su alcance.
