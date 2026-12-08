# Voice · incidente saliente del 7 de diciembre de 2026

**DEV-LOCAL-R1. Pendiente independiente de REQ-TEL-001.**

## Reporte del operador

En el primer intento con un Lead de prueba, el operador trató de llamar a un
destino aprobado. Corrigió el valor original de 11 dígitos nacionales antes
de la llamada. El Softphone
mostró el destino con `+52` y 10 dígitos nacionales. La interfaz mostró
**Offline**, **Could not update reception**, **Canceled** y **Twilio connection
(code 31603)**. El operador también escuchó «An application error has
occurred». El reporte no incluye el número ni identificadores de Twilio.

## Comprobaciones del 7 de diciembre

- El proceso Nest dedicado tenía habilitadas la entrada y salida de Voice.
  Su bitácora activa no contenía el código 31603 ni Call SID correlacionables.
  La bitácora de arranque inicial registró rutas
  de Voice y tampoco aportó una correlación del intento.
- El Quick Tunnel dedicado devolvió `200` en readiness local. Una solicitud
  HEAD sin firma a la ruta pública de TwiML devolvió `405`. Esto acredita
  el alcance HTTP de la ruta con ese método. Quedaron pendientes el POST
  firmado y la correlación del intento.
- Los orígenes de `INCONNECT_VOICE_INBOUND_URL` e `INCONNECT_VOICE_URL` en
  Nest eran distintos del hostname publicado por el túnel que estaba corriendo.
  Los HEAD a los orígenes de Nest fallaron antes de obtener un código HTTP.
  La discrepancia puede romper el routing y la verificación de firmas. La
  hora exacta del intento, el registro del Device, la respuesta al cambio de
  recepción y el origen configurado en los recursos de Twilio siguen pendientes
  de cotejo. La evidencia no atribuye el desajuste a una reconstrucción concreta.

## Evidencia comercial

El estado mostrado como **Canceled** no acredita por sí solo un intento
comercial. CP-05 y CP-06 exigen para una salida que la llamada lógica tenga
inicio y una rama destino del mismo Call Account o un participante cliente con
SID en Conference. CP-06 exige además evidencia finalizada con duración
reconocida. Un intento comercial finalizado sin respuesta puede valer cero
segundos bajo el contrato existente. Un fallo técnico previo a la rama del
cliente o una duración desconocida no acredita una llamada corta.

Hasta obtener una correlación exacta, la elegibilidad de este intento queda
pendiente. No se registró una llamada corta manual ni se cambió la evidencia
persistida. Sin cambios de credenciales, URLs, TwiML, Device o recepción y sin
repetir llamadas reales.

- [Voice y operación del túnel dedicado](INCONNECT_OPERATIONS_AND_UPGRADES.md#arranque-diario-desde-windows-dev-local-r2-lite)
- [Semántica comercial de CP-05](INCONNECT_COMMERCIAL_PROCESS_CP_05.md#fuentes-y-definición-de-contadores)
- [Requisitos de contacto de CP-06](INCONNECT_COMMERCIAL_PROCESS_CP_06.md#cuándo-se-permite-la-transición)

## Seguimiento del 8 de diciembre de 2026

El operador repitió la llamada a un destino aprobado desde otro Lead de
prueba el 7 de diciembre cerca de las 17:18, Ciudad de México. El Softphone
mostraba **Available**, **Connected** y **Outbound Voice is ready**. La llamada
terminó **Canceled** y se oyó el error de aplicación de Twilio.

### Causa confirmada en DEV-LOCAL-R1

La regresión local se debe a la rotación del Quick Tunnel sin sincronizar
las URLs públicas de Voice. El 1 de diciembre Nest y los tres campos de
Twilio DEV usaban el mismo origen y el operador validó llamadas. La última
lectura remota registrada, del 3 de diciembre, confirmó POST en los tres
campos con un origen de reemplazo. Ese origen permaneció en `app.env` y en
los procesos Nest inspeccionados el 7 y el 8 de diciembre, incluso tras
reconstruir. El túnel del día 7 publicó otro hostname por la mañana. El
lanzador agotó su espera antes de sincronizar. El túnel registró fallos QUIC
y de DNS ese día. Su último evento disponible fue una reconexión casi dos
horas antes del segundo intento. Quedó sin confirmar el estado del túnel en
el momento de la llamada.

El validador de Nest usa la URL HTTPS canónica con su ruta y query.
Con el build instalado, trece firmas sintéticas eran válidas para
su origen configurado y se rechazaban al cambiar de origen. Enviar
la solicitud a una URL retirada impide que llegue a Nest. Entregarla
en el nuevo hostname mientras Nest conserva el anterior hace fallar
la firma. El Device puede conectarse y obtener autorización local de
salida aunque la Voice Request URL de la TwiML App falle. La
reserva real acredita que el backend llegó al flujo de emisión de
sesión de salida. El grant vincula el SID de la TwiML App y el token
dura 300 segundos. El reporte de Connected corresponde al operador.
La señalización del Device de ese intento y el HTTP o error remoto
preciso siguen pendientes de Request Inspector y Debugger. El código
31603 anterior, por sí solo, no identifica el fallo del webhook.
[Voice SDK y TwiML App](https://www.twilio.com/docs/voice/sdks/javascript)
· [Verificación de firmas](https://www.twilio.com/docs/usage/webhooks/webhooks-security)

### Correlación local y elegibilidad comercial

Lectura en transacción de solo lectura del PostgreSQL dedicado, acotada
al workspace Voice DEV y a las reservas salientes de 16:50 a 17:40 del
7 de diciembre. El vínculo al Lead se
contrastó con el esquema y los metadatos del workspace.

| Reserva | Hora aproximada CDMX | Estado persistido | Evidencia hacia destino |
| --- | --- | --- | --- |
| Primera | 17:12 | `finished / canceled` | Sin inicio, SID padre, SID secundario, Conference ni duración |
| Segunda | 17:18 | `finished / canceled` | Sin inicio, SID padre, SID secundario, Conference ni duración |

Ambos registros conservan `technicalError` y `endedAt` en NULL.
Es compatible con el cierre de una reserva antes de reclamarla. Nest
persiste el SID padre al reclamar la reserva, después de validar la
firma, el Device, el intento y la autoridad vigente. El registro
local acota el fallo a antes de ese punto. Un SID pudo existir en
Twilio aunque nunca se persistiera localmente. La bitácora de Nest del
build RC-01 y la de arranque del día 7 no aportaron un SID ni el código.
Nginx tenía el access log desactivado y el error log vacío. No se pudo
correlacionar un webhook, HTTP, XML o callback del intento histórico.

La proyección compartida excluye ambas reservas del total y de las
cortas de CP-05 y de los requisitos de CP-06. Como contraste, en
el Lead del segundo intento, cinco filas históricas tienen estado
`canceled` y solo dos tienen evidencia suficiente para contar como
cortas. En el workspace piloto, las seis llamadas respondidas del 1
de diciembre, cinco entrantes y una saliente, se clasifican como
seis llamadas largas. Las consultas parten de una fila por llamada
lógica. Los tramos y participantes acreditan existencia. Los
intervalos confirmados de conversación definen duración en
Conference, incluidos los separados por Hold o transferencia.

Ocho casos SQL sintéticos en CTE de solo lectura reprodujeron la
clasificación de cancelación sin destino, cancelación comercial con
cero confirmado, duración desconocida, umbral de 10 segundos y
Conference con varios participantes e intervalos. Pasaron 75
pruebas unitarias en siete suites de Voice, Conference, actividad
comercial y transición de contacto. Los resultados de Jest y del diagnóstico
de enrutamiento se conservan como evidencia privada local.

### Corrección local y estado

Se actualizó exclusivamente `INCONNECT_VOICE_URL` e
`INCONNECT_VOICE_INBOUND_URL` en el `app.env` privado para usar el origen
HTTPS del túnel vigente. Se reinició solo el Nest dedicado con el build
instalado. Antes y después se verificaron cero llamadas activas, ofertas,
reservas, trabajos Conference o trabajos pendientes de grabación.
Se conservaron como evidencia privada el respaldo, las huellas del build,
la identificación del proceso, la bitácora y las comprobaciones de recursos
e ingress.

Nest y el proxy de Vite respondieron `200` a `/healthz`.
Readiness del túnel respondió `200`. El primer arranque del día
no obtuvo respuesta HTTP en la sonda pública de grabación. Al repetir
las sondas con las rutas y queries canónicas, los seis webhooks
respondieron `403` sin firma por Nginx y HTTPS público. Cuatro
rutas privadas devolvieron `404` por el túnel. La comprobación
sintética posterior aceptó firmas para los trece URLs del nuevo
origen y rechazó las del anterior sin emitir llamadas. El recuperador
de grabaciones confirmó arranque en Nest. Los flags de salida,
entrada y Conference permanecieron habilitados. Sin cambio de
fuente de Voice o CP, ni acceso al API de Twilio, ni cambios remotos.

### Evidencia requerida de Twilio

1. En la cuenta o subcuenta DEV, abrir **Monitor → Logs → Calls**.
   Buscar el 7 de diciembre de 2026 las dos reservas en la ventana de las
   17:12 a las 17:19, Ciudad de México. Usar las horas exactas del expediente
   privado para correlacionar. Abrir la pata de cliente SDK y copiar Call SID,
   Parent Call SID,
   SIDs de patas hijas si existen, dirección, estado, duración
   y hora de inicio y fin con zona. Si hay Conference, copiar
   su SID y los SIDs de las patas participantes.
2. En **Request Inspector** de esas llamadas, copiar la hora,
   método y URL efectiva de cada solicitud de voz, fallback y
   progreso. Incluir código HTTP, latencia, Content-Type de
   respuesta, cuerpo/TwiML redactado o error textual de
   DNS, TLS, timeout o parsing, y cualquier ID de solicitud visible.
   Si falta una entrada, indicar qué pantalla se revisó.
3. En **Monitor → Logs → Error logs / Debugger** buscar en
   el mismo intervalo y por SID. Copiar código, mensaje completo
   redactado, SID del evento, recurso y URL asociados. Conservar
   la ruta y los campos de correlación. Omitir teléfonos completos,
   tokens, firmas, cookies, credenciales y cabeceras de autorización.
4. En **TwiML Apps**, abrir la aplicación aprobada de Voice DEV y comprobar el
   SID de la app, la Voice Request URL y su método, y las URL y
   métodos de fallback y status callback si están configurados.
   En **Phone Numbers → Active Numbers**, abrir el número DEV aprobado y
   comprobar el tipo de enrutamiento, Voice URL, fallback,
   Status Callback y sus métodos. Fotografiar o copiar los valores
   vigentes antes de cambiarlos.

[Debugger y Request Inspector](https://www.twilio.com/docs/voice/troubleshooting)
· [Campos de la TwiML App](https://www.twilio.com/docs/usage/api/applications)

### Prueba telefónica del operador

1. Confirmar el origen HTTPS vigente del Quick Tunnel y sincronizar con
   aprobación explícita los tres destinos DEV por el lanzador documentado.
   La TwiML App usa
   `/auth/inconnect-voice/twiml`. El número DEV aprobado usa
   `/auth/inconnect-voice/inbound` y
   `/auth/inconnect-voice/inbound-progress`. Los tres usan
   HTTPS y POST. Si el hostname rotó, usar en ambos lados el
   nuevo origen verificado. Mantener cerrada la recepción y
   terminar las llamadas antes de la sincronización.
2. En el CRM local, recargar y abrir Teléfono con la cuenta
   aprobada en una sola pestaña. Activar recepción y esperar
   **Available**, **Connected** y **Outbound Voice is ready**.
   Tomar la hora con zona. Desde un Lead de prueba autorizado, verificar el
   destino autorizado y pulsar **Llamar**. Contestar en el
   celular, comprobar audio bidireccional durante al menos
   10 segundos y colgar. Verificar una sola llamada lógica en
   Calls/Recents y un incremento de 1 en largas al actualizar
   Toques. En CP-06 comprobar la evidencia con **Actualizar
   comprobación**, sin guardar la transición. Correlacionar
   duración y estado final con la pata de destino de Twilio.
3. Desde el celular aprobado, llamar al número DEV autorizado,
   contestar desde el Softphone, comprobar audio bidireccional y colgar.
   Verificar una sola llamada entrante
   finalizada en Calls/Recents. Verificar Toques y el requisito
   en el Lead únicamente si la llamada quedó vinculada al
   mismo Lead por la regla vigente.

Antes de R1 faltaban la correlación remota y ambas pruebas del operador.
La correlación del incidente y cualquier cambio de URLs remotas requieren
autorización específica. El endpoint estable sigue en el backlog de telefonía.

## Voice Recovery R1 · sincronización DEV del 8 de diciembre de 2026

### Evidencia remota de los dos intentos

El Debugger de Twilio devolvió dos alertas `11200`. El parámetro
`intentId` de cada alerta coincidió exactamente con la reserva del
Lead en Twenty. El Request Inspector devolvió un evento por Call SID.
Ambos fueron POST a `/auth/inconnect-voice/twiml` en el origen anterior.
Devolvieron HTTP `502`, `text/html` y un error de resolución DNS.
El Request Inspector registró 25 ms para la primera reserva y 27 ms para
la segunda. Los Call SID de las patas SDK, los SID de las alertas y las
horas exactas quedan en el expediente privado.

La falla de DNS del hostname anterior explica el error de aplicación.
Los dos POST fallaron antes de llegar al webhook de Nest y Twilio
no recibió TwiML de la aplicación. Cada recurso de llamada de
Twilio corresponde a la pata SDK original. Twilio muestra esa pata
como `inbound`, sin Parent Call SID, con estado `no-answer` y
duración `0`. Los GET filtrados por Parent Call SID devolvieron
cero patas hijas. La salida desde el CRM quedó como reserva
cancelada sin intento al destino. La duración de la pata SDK
no aporta dato comercial a CP-05 ni CP-06.
[Error 11200](https://www.twilio.com/docs/api/errors/11200)
· [Request Inspector por Call SID](https://www.twilio.com/docs/voice/api/call-event-resource)

### Configuración aplicada y comprobada

Antes de escribir, se verificaron la TwiML App de Voice DEV y el número
DEV contra las identidades privadas aprobadas. Un GET de cada recurso
confirmó que los tres campos autorizados usaban el origen anterior. Se guardó
una copia con SIDs parciales, URLs, métodos y el enrutamiento Voice.
En ese momento, Nest y el túnel ya usaban el origen HTTPS de reemplazo.

Se actualizaron únicamente los siguientes tres campos. Después de
cada escritura se releieron ambos recursos. El último GET verificó
la configuración efectiva de los dos recursos tras los cambios.
El fallback quedó vacío en ambos y la TwiML App sigue sin status
callback configurado.

| Recurso y campo | Ruta en el origen vigente | Método | Función |
| --- | --- | --- | --- |
| TwiML App DEV · Voice Request URL | `/auth/inconnect-voice/twiml` | POST | Admite la salida del SDK y devuelve TwiML |
| Número DEV aprobado · Voice URL | `/auth/inconnect-voice/inbound` | POST | Recibe la llamada entrante y devuelve TwiML |
| Número DEV aprobado · Status Callback | `/auth/inconnect-voice/inbound-progress` | POST | Recibe progreso del número entrante |

Cloudflare readiness, Nest y Vite devolvieron `200`. Los seis
webhooks Voice devolvieron `403` sin firma por Nginx y por HTTPS
público. Cuatro rutas privadas devolvieron `404` por el túnel.
El verificador del build comprobó trece URLs canónicas con firmas
sintéticas. La sección Voice del lanzador pasó en modo
`--verificar`, incluido el recuperador de grabaciones. Se
verificaron cero llamadas, ofertas o reservas activas. No se
reinició ningún servicio en R1, ni se originaron llamadas o
mensajes. Las pruebas de audio y callbacks quedaron para el operador.

La evidencia privada de R1 se conserva en DEV-LOCAL-R1. Contiene
las copias redactadas de Twilio antes y después, Debugger y
Request Inspector por SID, las lecturas tras cada escritura y
la comprobación del lanzador.

### Detección de rotaciones y estado del Softphone

El lanzador diario ya contrasta, durante su ejecución, el hostname
del conector dedicado, el entorno efectivo de Nest, las rutas
públicas, las firmas sintéticas y las tres URLs de los dos recursos
DEV obtenidas por GET. Si difieren, informa qué debe cambiar y
solicita `SINCRONIZAR`. Con `--verificar` la comprobación es de
solo lectura. Un fallo anterior al GET, por ejemplo al sondear el
túnel, deja Voice sin verificar. El CRM todavía puede abrir.

La comprobación vive en el lanzador. El endpoint de estado de Voice
del Softphone devuelve `ready` a partir de la configuración y
habilitación locales de salida para un actor autorizado. No consume
el resultado del lanzador, de modo que puede mostrar Ready tras un
desajuste conocido o una rotación posterior.

Para DEV-LOCAL-R1, se propone un verificador periódico de solo
lectura que reutilice las comprobaciones del lanzador y publique
para Nest un estado local privado, con origen comprobado y
vencimiento breve. Invalidar ese estado cuando cambie el hostname,
la configuración efectiva o la identidad del conector. Mientras
la verificación esté vencida o haya una discrepancia, Nest debería
marcar Voice como no verificado e impedir nuevas sesiones de
salida antes de reservar, manteniendo los callbacks válidos y el
cierre de llamadas existentes. El registro del Device puede seguir
mostrándose como Connected por separado. Probar rotación, errores
transitorios, reinicio y cambio de origen durante una llamada.
Conservar GET periódico y sincronización de Twilio con autorización
explícita. R1 documenta la propuesta y conserva el lanzador y la
aplicación actuales.

### Aceptación manual tras R1

El operador validó el flujo saliente real el **8 de diciembre de 2026**
en DEV-LOCAL-R1 con un Lead del piloto. Confirmó una sola llamada
comercial de 12 segundos en Toques y el cumplimiento de CP-06. La prueba
entrante de Voice y las pruebas con usuarios limitados siguen pendientes.
[Aceptación del recorrido](INCONNECT_COMMERCIAL_PROCESS_CP_04.md#aceptación-funcional-del-8-de-diciembre-de-2026)

En el CRM local, recargar y abrir Teléfono en una sola pestaña con
la cuenta aprobada. Confirmar que el lanzador sigue verificando el
mismo origen antes de marcar. Para repetir la prueba saliente, llamar
desde un Lead de prueba al celular aprobado, contestar y sostener al menos
10 s de audio bidireccional. Después de colgar, actualizar Toques y comprobar
una sola llamada larga en CP-05. Usar **Actualizar comprobación** en CP-06 sin guardar
una transición.

Para la prueba entrante, llamar desde el celular aprobado al número DEV
autorizado, contestar en el Softphone, comprobar audio bidireccional y colgar.
Revisar una sola llamada entrante finalizada. Verificar Toques en
el Lead si quedó vinculado por la regla vigente. Registrar hora
con zona y resultado de cada prueba para correlacionar sus SIDs,
estado final y duración.
