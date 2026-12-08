# CP-03 — Conditional Field Rules V1

## Estado

CP-03 se instaló en DEV-LOCAL-R1 el 3 de diciembre de 2026. Se ejecutó
exclusivamente el Fast `1796317200000`, con autorización específica del operador.
La configuración sintética se retiró al finalizar las pruebas y el objeto de
prueba quedó archivado. Al cierre de esa instalación Lead conservaba la
matriz Etapa → Fase. El operador confirmó después CP-03 desde el navegador
y publicó reglas comerciales. La autorización real con sesión limitada
sigue pendiente.

## Configuración en Settings

1. Abrir **Settings → Data Model → Lead → Conditional Field Rules** desde
   [las reglas de Lead en DEV-LOCAL-R1](http://127.0.0.1:33001/settings/objects/leads#conditional-field-rules).
   Para probar, seleccionar un objeto sintético local con campos TEXT y SELECT.
2. Pulsar **New field rule** y seleccionar el campo.
3. En **Visibility**, seleccionar **Always visible** o **Visible when the
   condition matches**. En **Required**, seleccionar **Optional**, **Always
   required** o **Required when the condition matches**.
4. Para una regla condicional, elegir **Controlling field** y **Equals option**.
   La condición se comparte entre visibilidad y obligatoriedad si ambas son
   condicionales. Un campo oculto por condición puede ser obligatorio solo
   cuando se muestra.
5. Para una regla de presencia, pulsar **Check accessible records** antes de
   guardar. Examina hasta 100 registros accesibles al administrador, aplicando
   los permisos de lectura del objeto, los campos y Record Access. Es una
   muestra. La publicación preserva los valores históricos.
6. Pulsar **Save** y comprobar la configuración con **Reload**. Una publicación
   con una revisión vencida requiere recargar antes de volver a guardar.
   Para desactivar una regla se abre por nombre y se pulsa **Remove field rule**.
7. En el objeto de prueba, crear un registro y probar la ficha cambiando el
   controlador. Si el cambio requiere completar otra opción o un texto, el
   selector abre los campos que faltan y guarda la transición en una mutación.

## Contrato técnico

- Reglas para campos TEXT y SELECT locales, activos y no sistémicos. Una sola
  comparación de igualdad contra una opción SELECT activa del mismo objeto.
  Persiste IDs de metadata y la identidad estable de opción de CP-02.
  Las etiquetas y colores solo sirven para presentar opciones.
- La lectura se limita al workspace autenticado. La publicación exige
  **Data Model**, workspace activo y revisión esperada. La revisión decimal
  se compara y modifica dentro de la transacción que actualiza las reglas y
  los triggers del objeto. La publicación y las escrituras sobre registros se
  serializan en la tabla correspondiente.
- Las reglas de presencia se evalúan sobre el resultado físico de INSERT y
  de UPDATE que escriba el campo requerido o su controlador. Se aplican a las
  rutas comunes de escritura, incluidas GraphQL, REST y quienes invocan Common
  ORM. Una comprobación fallida cancela la operación entera. Los permisos de
  escritura, Record Access, Owner Integrity y eventos siguen en las rutas
  comunes. La regla de presencia rechaza nulo, texto vacío y solo espacios.
- La edición de un campo ajeno puede avanzar para un registro histórico
  incompleto. Si se escribe un campo afectado, incluso asignándole el mismo
  valor, debe cumplirse la regla sobre el estado final. Desactivar la condición
  o dejar de cumplirla conserva cualquier texto que ya exista.
- La ficha filtra visualmente los campos condicionales. Para evaluar una
  condición necesita permiso de lectura sobre el controlador. Sigue aplicando
  los permisos ordinarios de los campos. Las vistas de tabla y Kanban
  mantienen su presentación y el backend aplica la obligatoriedad.
- El selector en la ficha y celdas compatibles puede pedir los valores
  obligatorios que faltan para guardar en conjunto. Compara los valores
  relacionados leídos antes de escribir. Cuando el movimiento de Kanban
  necesita valores adicionales, la edición se completa desde la ficha.
  La confirmación de CP-02 sigue disponible si el dependiente es opcional.
  CP-04 conserva el alcance del modal comercial.
- Las reglas bloquean la desactivación o eliminación de campos referenciados
  y la reconstrucción de opciones referenciadas. Para esos cambios se retira
  primero la regla. Se preservan los cambios de etiqueta y color que conservan
  la identidad. Al publicar CP-02 o CP-03 se comprueba que una combinación
  requerida tenga alguna opción permitida.
- La creación aprovecha los defaults nativos válidos. Si las reglas requieren
  valores que el flujo de creación no envía y no existe un default válido,
  la escritura se rechaza. El formulario inicial genérico no solicita
  automáticamente los campos definidos por CP-03.

## Instalación y evidencia

- Identidad verificada por socket, puerto, nombre de base e identificador
  del clúster dedicado. El plan contenía una tabla vacía, dos funciones y
  un trigger de protección de referencias de metadata. El tracking registró
  exclusivamente ese Fast y trazó la presencia del Fast de CP-02 y el trigger
  de la matriz de Lead antes de iniciar.
- Respaldo consistente, formato custom de PostgreSQL. Se verificaron su
  catálogo, lectura completa con `pg_restore` y SHA-256. El respaldo y su
  huella se conservan en la evidencia privada.
- La comparación antes y después del Fast incluyó 53 tablas de
  configuración y 16 tablas de registros del workspace con 24 columnas
  SELECT. Verificó la matriz comercial, campos, opciones, colores, defaults,
  registros, layouts, roles, equipos y tracking ajeno al Fast. Se reemplazó
  únicamente el build del Nest dedicado. Nest y el proxy Vite pasaron sus
  comprobaciones de salud.
- API sintética física. Configuración y recarga, rechazo de campo ajeno y
  opción inválida, publicación sin autenticar, publicación concurrente con
  un ganador, creación con defaults nativos, obligatoriedad condicional,
  rechazo de nulos y espacios, conservación de históricos, transición
  conjunta, CAS de registros, rollback de CreateMany, UpdateMany y Upsert
  mixto, guardia de metadata y rechazo REST HTTP 400. Se verificó CP-02
  con una matriz sintética y se verificaron formato y unicidad de CP-01
  en un campo sintético configurado con la regla de Número Folio.
- Fuente. 106 pruebas focalizadas de backend y 11 de frontend. Se
  comprobaron la publicación y recarga en Settings, la visibilidad y la
  lectura de controladores autorizados, la entrada conjunta requerida,
  y las regresiones de CP-02 y de UpdateMany.
  La herramienta de navegador no pudo verificar la URL activa de Edge.
  El operador confirmó posteriormente el recorrido en su navegador. Quedan
  pendientes las comprobaciones con sesión realmente limitada por Modelo de datos, permisos
  de campo o Record Access. Tampoco se ejecutaron importaciones, workflows
  ni una publicación contra un segundo workspace en el entorno vivo.

## Configuración comercial observada al iniciar CP-04

La metadata de Lead conserva **Pendiente de contactar** y **En la cola** como
defaults y la matriz vincula ese par. El objeto tiene **Descripción de Descarte**
como TEXT y **Giro descartado** como SELECT. Las cuatro reglas publicadas por
el operador exigen Etapa y Fase, y muestran y exigen ambos campos de descarte
cuando Etapa es Descartado. En la metadata inspeccionada las opciones de Fase
asociadas a Descartado incluyen los motivos comerciales. No se encontró un
campo independiente Razón de descarte.

Véanse el [backlog comercial](INCONNECT_PRODUCT_BACKLOG.md), el
[contrato de Common ORM](INCONNECT_F13_AND_ORM_CONTRACT.md) y la
[entrega CP-02](INCONNECT_COMMERCIAL_PROCESS_CP_02.md).
