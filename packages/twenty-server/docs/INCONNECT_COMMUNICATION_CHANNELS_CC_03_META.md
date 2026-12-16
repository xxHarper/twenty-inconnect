# CC-03-META · WhatsApp Cloud API

La captura durable de pricing amplía este flujo en
[REQ-MSG-001-A](INCONNECT_MESSAGING_PRICING_EVIDENCE.md), instalado en
DEV-LOCAL-R1 el 15 de diciembre de 2026. El intercambio manual del operador
verificó evidencia de Service en SENT, READ y DELIVERED tardío.

## Checkpoint operativo del 15 de diciembre de 2026

El operador recuperó el callback de InWhats en
`https://meta-dev.inconnect.mx` mediante el Named Tunnel `twenty-dev`.
Se confirmaron GET challenge 200, POST 200, texto, imagen y PDF entrantes
y salientes, visualización y descarga. Un PDF entrante enviado durante
la desconexión se recuperó con la hora original. El launcher integra el
proxy y conector Meta en fuente, y los dos accesos locales de Meta
apuntan al launcher. El conector externo se comprobó en loopback y
permanece bajo control del operador. El corte, parada y recuperación
físicos del conector administrado quedan pendientes.
[Procedimiento operativo](INCONNECT_OPERATIONS_AND_UPGRADES.md#meta-whatsapp--named-tunnel-en-dev-local-r1)

### PDF saliente del 15 de diciembre a las 10:57:26 CDMX

El operador recibió el PDF en el teléfono y observó `Sending` en Twenty.
La evidencia histórica privada
`backups/cc03-meta-ingress-20261215.ZtiucW/durable-check.log`, guardada a
las 11:07 CDMX, muestra intento 1 completado `ACCEPTED`, WAMID persistido
e igual al del intento, Message en `SENDING`, cero receipts de estado
para ese WAMID y cero eventos de estado. El registro sanitizado
`meta-ingress/delivery-safe.log` no muestra POST en la ruta entre
10:57:26 y 11:07. Después muestra POST 400/403 a las 11:08 y POST 200 a
las 12:29 y 12:38. Por diseño ese registro solo conserva hora, método y
códigos, por lo que no permite atribuir ninguno de esos POST al WAMID.

- **A, hasta las 11:07.** No consta un callback de estado para ese WAMID
  en el proxy ni en la evidencia durable de aquel corte.
- **F, tras la recuperación del ingress.** Los POST posteriores no
  distinguen si el callback de ese PDF faltó, se recibió y quedó
  pendiente, no correlacionó, o si Twenty persistió el estado y la UI
  quedó desactualizada. La entrega física solo acredita recepción del
  archivo en el teléfono.
- En fuente, la aceptación de Meta conserva el WAMID y espera el
  estado. El POST autentica el cuerpo y elige la conexión por
  aplicación, workspace, WABA y Phone Number ID. La normalización
  admite `sent`, `delivered`, `read` y `failed`. El procesador
  correlaciona workspace, conexión, WAMID, dirección y destinatario,
  persiste receipt/evento/proyección según corresponda y registra el
  Outbox en la transacción de procesamiento. El hint
  `MESSAGE_STATUS_CHANGED` solicita un refetch autorizado de la
  conversación seleccionada.

Para completar el diagnóstico, solicitar autorización separada para una
consulta breve en una transacción de solo lectura en PostgreSQL dedicado
55432. Partir del Message, DispatchAttempt y Provider Connection exactos
de la evidencia histórica. Buscar receipts por WAMID y workspace, revisar
estado de procesamiento, intento y categoría de error, y cotejar canal,
conexión, eventos aplicados y publicación Outbox. Comparar la proyección
persistida con un refetch autorizado del mismo mensaje si existe un
estado aplicado. Reportar solo estados y tiempos. Preservar el Message
y excluir replay, callbacks sintéticos, reenvío, cambios de estado y
acceso al proveedor.

Quedan pendientes nuevas pruebas manuales de entrega y lectura, pruebas
funcionales restantes, seguimiento de costos `REQ-MSG-001`, Voice,
aceptación y versionado de CC-03.

## Checkpoint de fuente del 14 de diciembre de 2026

Implementación en fuente sobre `feature/inconnect-lead-management`,
HEAD `dd87a5e1fe`, con el trabajo previo de CC-03 presente en el checkout.
Estado operativo pendiente de instalación del nuevo Fast y del build,
configuración real, activación multicanal y aceptación personal en
DEV-LOCAL-R1. El checkpoint de CC-03 conserva Messaging en `legacy` y
Voice en `channels`. La activación de WhatsApp vía Twilio de ese
checkpoint sigue suspendida. [CC-03](INCONNECT_COMMUNICATION_CHANNELS_CC_03.md)

## Autoridad y transporte

- **Settings.** El permiso Security y el miembro vigente autorizan altas y
  edición. Cada remitente guarda su ProviderConnection, canal, proveedor,
  número público canónico y, para Meta, WABA ID y Phone Number ID. El App ID
  tiene un único workspace y una ruta aleatoria. Los remitentes del mismo
  workspace pueden compartir la aplicación. Access Token, App Secret y
  Verify Token se cifran juntos con SecretEncryptionService y binding al
  workspace. La rotación usa la revisión decimal de la aplicación.
  Las respuestas administrativas devuelven identificadores, revisión,
  versión, ruta y preparación local.
- **Entrada.** El GET verifica `hub.mode` y `hub.verify_token` y devuelve
  `hub.challenge` como texto. El POST autentica los bytes originales con
  HMAC SHA-256 antes de interpretar el payload. La aplicación proviene de una
  ruta opaca. Cada cambio se enruta por App ID, workspace, WABA ID y
  Phone Number ID persistidos. El workspace sale de la conexión local.
  Los eventos válidos para otros números de una suscripción compartida se
  omiten. Cada evento usa WebhookReceipt y recovery comunes. La huella de
  deduplicación excluye la envoltura y la hora local de recepción, de modo
  que una repetición dentro de otro lote conserva su identidad.
  [Verificación](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/)
  · [Webhook messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages)
- **Salida.** El composer usa las capacidades de la conexión seleccionada.
  Message y DispatchAttempt se persisten antes del despacho. El worker
  revalida al actor y las credenciales de la conexión y utiliza su adaptador.
  Meta llama a `/{Phone-Number-ID}/messages` en Graph API
  `v24.0` o `v25.0`. La aceptación HTTP guarda el WAMID y espera evidencia
  de entrega en `SENDING`. Las respuestas ambiguas quedan en `UNKNOWN`,
  sin reenvío automático ni fallback. El callback correlaciona WAMID,
  destino canónico, conexión y workspace. El dato opaco autenticado permite
  enlazar callbacks anticipados con un intento que cruzó la marca durable.
  `SENT`, `DELIVERED`, `READ` y `FAILED` pasan por la máquina de estados
  común. Un fallo Meta de entrega con fecha igual o posterior al envío puede
  pasar de `SENT` a `FAILED`. `DELIVERED` y `READ` conservan su progreso,
  y `FAILED` no se reabre. `UNKNOWN` es un resultado interno.
  [Message API](https://developers.facebook.com/documentation/business-messaging/whatsapp/reference/whatsapp-business-phone-number/message-api)
  · [Estados](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/status)
  · [Versiones](https://developers.facebook.com/docs/graph-api/changelog/versions)
- **CRM y Toques.** Conversation y Message siguen identificados por su
  conexión. El número mexicano se proyecta al formato canónico existente
  y el identificador de transporte conserva los dígitos recibidos.
  Inbox, Record Access, CRM Context, F13, historial, Outbox y Toques
  consumen los mismos datos comunes. Un callback actualiza la proyección
  de un mensaje existente. El ingreso común conserva su gate de Attention.
  [CRM Context](INCONNECT_MESSAGING_CRM_CONTEXT_CONTRACT.md)
  · [F13](INCONNECT_F13_AND_ORM_CONTRACT.md)
  · [Toques](INCONNECT_COMMERCIAL_PROCESS_CP_05.md)

## Capacidades

| Capacidad | Alcance |
| --- | --- |
| Texto | Unicode y ventana de sesión común. Meta conserva el identificador de transporte de un inbound válido cuando corresponde al destino canónico. |
| Plantillas | GET del catálogo WABA con paginación por cursor. Aprobadas con BODY de texto y variables posicionales, fuera y dentro de sesión según la política común. La referencia histórica combina ID, nombre e idioma y conserva la huella y los parámetros. |
| Multimedia | Una pieza outbound por mensaje. JPEG/PNG, audio AAC/AMR/MP3/MP4, video MP4, PDF y documentos Office permitidos por la política común, y sticker WebP. La imagen, el video y el documento admiten caption. Se sube el archivo privado y se envía su media ID. |
| Recepción de multimedia | El worker solicita la URL a Graph vinculando el Phone Number ID. Descarga con bearer solo al host exacto admitido, sin redirecciones. MIME, límites y contenido se validan antes de FileStorage y FileEntity. El historial lo sirve el API autorizado de adjuntos. |
| Ubicación | Recepción en la tarjeta de ubicación existente con coordenadas validadas. |
| Contactos | Salida a partir de una vCard UTF-8 con nombre y teléfonos del subconjunto documentado, hasta 64 KiB, mediante contactos JSON. Entrada como mensaje CONTACT con nombre, teléfonos y correos legibles en el historial. |

Las plantillas con cabeceras, botones, autenticación, componentes ricos o
parámetros con nombre quedan fuera del catálogo. También quedan fuera los
grupos, el enrutamiento solo por BSUID, las ubicaciones salientes, el audio OGG de
salida y los formatos que exceden la política MIME y tamaños común.
Se admite el modelo directo donde el WABA configurado identifica el catálogo
  y coincide con `entry.id` del webhook. El piloto debe comprobar ese valor
  con los activos de la cuenta del operador.
[Catálogo](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/)
· [Media](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/media)

## Fast Instance Command

`1797274800000` agrega `core."inconnectMessagingMetaApplication"`, el
binding compuesto `metaAppId + workspaceId` de ProviderConnection y la
unicidad global del Phone Number ID configurado. Extiende el CHECK de
CC-03 conservando su rama Twilio. El Fast no siembra datos y su `down`
se detiene si existen aplicaciones o remitentes Meta. Se aplica después de
`1796842800000` en una transacción y antes de servir los builds nuevos.
El principal runtime necesita `SELECT, INSERT` sobre la tabla nueva y
`UPDATE` sobre `encryptedCredentials`, `graphVersion` y `revision`.
El principal de upgrade gestiona DDL y los grants se revisan por entorno.
[Comando](../src/database/commands/upgrade-version-command/2-32/2-32-instance-command-fast-1797274800000-add-inconnect-messaging-meta.ts)
· [Operaciones](INCONNECT_OPERATIONS_AND_UPGRADES.md)
· [Preparación del Fast y gates de DEV-LOCAL-R1](INCONNECT_DEV_LOCAL_R1_FAST_PLAN.md)

## Validación de fuente

Pasaron **233 pruebas de servidor en 20 suites** y **53 de frontend en
3 suites**, con Graph y las dependencias de persistencia simuladas.
El recuento conserva el último resultado de cada suite tras las
comprobaciones focales adicionales. Se cubrieron administración y
secretos, challenge y firma, aislamiento por aplicación y workspace,
lotes y deduplicación, correlación de WAMID, callbacks anticipados y fuera
de orden, catálogo, medios, F13, CP-05, Twilio WhatsApp, Settings e Inbox.
Typecheck de servidor y frontend, Oxlint con los perfiles del repositorio,
formato y `git diff --check` pasaron. Los cambios de DDL se comprobaron
con QueryRunner simulado. La aplicación
del Fast, el aislamiento físico y los mensajes reales quedan pendientes.

El inventario de CC-03-META contiene 46 rutas entre fuente, pruebas y
documentación. La evidencia conserva el manifiesto de rutas, los
resultados por suite, comandos, salidas, hashes y el inventario Git de
solo lectura que incluye el trabajo previo del checkout.

## Referencia de instalación inicial

Estos pasos describen la instalación inicial del piloto. Para el
arranque y recuperación actuales se utiliza el callback permanente ya
configurado y el procedimiento de transición del launcher.

1. Con la instalación del Fast y los builds autorizada y verificada, preparar
   un ingress HTTPS de DEV que preserve el cuerpo JSON original y
   `X-Hub-Signature-256` y admita cuerpos de hasta 3 MB. Excluir query strings del registro de este
   webhook, ya que Meta envía el Verify Token en el GET. Mantener Voice
   en su ingress y configuración actuales.
2. Reunir un App ID de Meta con el producto WhatsApp, un WABA ID del
   piloto, el Phone Number ID y el número público de cada línea de
   prueba, un Access Token de usuario de sistema de esa aplicación con
   acceso a los activos requeridos, el App Secret y un Verify Token propio
   del piloto de al menos 16 caracteres alfanuméricos o de `._~-`. Usar
   `whatsapp_business_messaging` para mensajes y medios y
   `whatsapp_business_management` para leer plantillas y administrar
   la suscripción en Meta. Completar los permisos de gestión de activos
   que exija el flujo de Meta del operador.
   [Recursos y permisos de Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started)
3. Con un administrador Security, abrir **Settings → Communication
   Channels → Canal Digital → WhatsApp senders → New sender**. Seleccionar
   **Meta WhatsApp Cloud API** y capturar nombre, número internacional,
   WABA ID, Phone Number ID, App ID, versión Graph API y los tres secretos.
   Para el segundo número de la misma aplicación, seleccionarla de la
   lista y capturar solo la identidad del nuevo remitente. La rotación
   desde cualquier remitente de esa aplicación afecta a todos los asociados.
4. En **Meta App Dashboard → WhatsApp → Configuration** o
   **Use cases → Customize → Configuration**, usar el origen HTTPS
   más la ruta `/webhooks/inconnect-messaging/meta/whatsapp/<routingKey>`
   que muestra Settings. Introducir el Verify Token directamente en Meta.
   Usar esa misma URL para GET de verificación y POST de eventos. Suscribir
   `whatsapp_business_account` al campo `messages` y confirmar que la
   aplicación está suscrita al WABA exacto del piloto. Un solo callback por
   aplicación sirve el lote de números. La suscripción se gestiona fuera
   de INCONNECT. [Webhook de WhatsApp en Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview)
   · [Consulta de apps suscritas al WABA](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/subscribed_apps/)
5. Confirmar los activos exactos, asignaciones de Canal Digital y la
   configuración CRM del piloto con Auto-create desactivado. El worker
   exige una configuración de Messaging que permita la ruta común de entrada
   y conserva el gate de Attention. Cuando se autorice el corte, marcar la
   verificación local y direcciones del remitente, activarlo en un canal
   activo y ejecutar la activación multicanal de CC-03. Probar entrada,
   salida, estado, medios, plantilla, elección de remitente, Toques y una
   sesión de permisos limitados antes de aceptar operativamente.
