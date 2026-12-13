# ELECTRONOVA · Tienda y pedidos

## Inicio en Visual Studio Code

1. Abre en VS Code la carpeta del repositorio que contiene `package.json`, `backend` y `frontend`. Usa Node.js 24 LTS con npm e inicia MongoDB Community Server local.
2. Si es tu primera instalación, abre PowerShell en la raíz del proyecto y crea la configuración privada. El siguiente comando conserva el archivo si ya existe.

```powershell
if (-not (Test-Path backend/.env)) { Copy-Item backend/env.example backend/.env }
```

3. En `backend/.env`, establece `ADMIN_EMAIL` y `ADMIN_PASS` con el correo del primer administrador y una contraseña propia de 12 a 30 caracteres. La plantilla utiliza la base local `electronova_cliente`. Para una entrega desde cero utiliza una base nueva y vacía. No apuntes la configuración a una base de ensayos.
4. Define un `JWT_SECRET` exclusivo. Puedes generar su valor con `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` en una terminal privada.
5. Para enviar códigos, completa `EMAIL_USER` y `EMAIL_PASS` con la dirección de Gmail del remitente y una contraseña de aplicación de Google. Omite el paso `correo:verificar` si inicias sin envío de correo.
6. Instala las dependencias, comprueba el correo e inicia el proyecto.

```powershell
npm.cmd install
npm.cmd run correo:verificar
npm.cmd run probar:local
```

El comando `correo:verificar` comprueba que Gmail acepte la conexión y las credenciales sin enviar mensajes. Si falla, revisa [la configuración de correo](#configuracion-del-correo). Si el servidor ya estaba encendido cuando guardaste la contraseña, detenlo con Ctrl+C y vuelve a iniciarlo. Iniciar sesión con una cuenta existente y comprar siguen disponibles aunque el envío esté sin configurar.

En macOS, Linux o una terminal que acepte `npm`, omite `.cmd`. Abre la dirección **Local** que muestra Vite, normalmente [http://127.0.0.1:5173](http://127.0.0.1:5173). La API escucha en el puerto configurado en `backend/.env`. Pulsa Ctrl+C para detener ambos procesos. Para volver a arrancar puedes ejecutar `npm.cmd run dev:local`.

### Primera apertura de la tienda

En una base nueva, `probar:local` crea solo el administrador configurado. La tienda empieza sin clientes, categorías, productos, imágenes de catálogo, pedidos ni mensajes. Al repetir la preparación, se verifica el administrador y se conservan los datos de la tienda. Si tu conexión apunta a una base anterior, seguirás viendo su contenido.

1. Inicia sesión con el correo y la contraseña del administrador.
2. Ve a **Categorías → Nueva Categoría** y guarda la primera categoría.
3. Ve a **Productos → Nuevo Producto**. Elige la categoría, completa los datos y carga las fotos del artículo.
4. En **Pedidos y cobros → Configurar Yape**, registra el QR y el titular de la tienda. Comprueba el destinatario antes de habilitar las ventas.

En los siguientes arranques usa `npm.cmd run dev:local`. Puedes quitar `ADMIN_PASS` del archivo una vez creado el administrador. Si vuelves a ejecutar `probar:local`, necesitarás completar sus credenciales de nuevo. Cambiar el archivo no modifica la contraseña que ya está guardada en MongoDB.

### Windows · Iniciar MongoDB desde CMD

Si falla la conexión durante `preparar:local`, abre **Símbolo del sistema (CMD)**. Puedes consultar el servicio desde cualquier carpeta.

```bat
sc.exe query MongoDB
```

- **RUNNING** significa que el servicio ya está en ejecución. Sigue con la comprobación del puerto.
- **STOPPED** indica que el servicio está detenido. Abre CMD como administrador y ejecuta `net start MongoDB`. Para el resto de los pasos usa tu terminal normal.
- **Error 1060** indica que no existe un servicio con ese nombre. Busca otro nombre en `services.msc`. Si instalaste solo el ejecutable del servidor, sigue el apartado de inicio manual.

Comprueba la escucha en el puerto configurado para esta copia.

```bat
netstat -ano -p TCP | findstr ":27017"
```

Busca `127.0.0.1:27017` en la columna de dirección local, con estado de escucha. Vuelve a la carpeta del proyecto en VS Code y ejecuta `npm.cmd run probar:local`. Si el servicio usa otro puerto, comprueba el valor de `net.port` en su configuración y ajusta el puerto en `MONGODB_URI` de `backend/.env`. Si tu terminal ya tiene una variable con ese nombre, tiene prioridad. Conserva los datos de acceso en privado.

#### Inicio manual sin servicio

Solo si no estás usando un servicio ni otra instancia en ese puerto, busca el servidor instalado.

```bat
where mongod.exe
where /r "%ProgramFiles%\MongoDB\Server" mongod.exe
```

Estos comandos de CMD usan la ruta de MongoDB 8.3. Si la búsqueda devolvió otra ruta, reemplaza la que está entre comillas en la última línea. Si ninguna búsqueda lo encuentra, comprueba la ubicación de MongoDB Community Server.

```bat
if not exist "%LOCALAPPDATA%\ELECTRONOVA\mongo" mkdir "%LOCALAPPDATA%\ELECTRONOVA\mongo"
"C:\Program Files\MongoDB\Server\8.3\bin\mongod.exe" --dbpath "%LOCALAPPDATA%\ELECTRONOVA\mongo" --bind_ip 127.0.0.1 --port 27017
```

Esa carpeta guarda una base de prueba independiente. Si antes usabas otro directorio, sus datos permanecerán allí. Espera a que aparezca `Waiting for connections` y deja abierta esa ventana. En la terminal de VS Code ejecuta `npm.cmd run probar:local`. Para terminar, detén primero la aplicación y luego el servidor manual con Ctrl+C en sus respectivas ventanas.

Consulta la [guía oficial para Windows](https://www.mongodb.com/es/docs/v8.0/tutorial/install-mongodb-on-windows/).

## Probar una compra

Abre dos sesiones independientes, por ejemplo una ventana normal y otra de incógnito. Las pestañas normales de un mismo perfil comparten cookies.

1. En la ventana normal entra en **Productos** y pulsa **Agregar al carrito**. Al iniciar sesión con el cliente o registrarte, el sitio recupera el producto seleccionado. El catálogo se puede consultar sin cuenta.
2. Desde **Mi carrito** selecciona **Hacer pedido**. El pago con Yape ya está seleccionado. Indica el celular y elige recojo o envío. En un envío, confirma la cobertura y el costo adicional con la tienda. El importe del pedido incluye solo productos.
3. El servidor comprueba disponibilidad y precios. Si el importe cambió, revisa el total y vuelve a confirmar. El pedido creado se conserva en **Mis pedidos**. En esta etapa aún no hay PDF. Pulsa **Descargar QR de Yape** para guardar el PNG del pedido en el celular o la computadora. Si el navegador muestra la imagen, mantenla pulsada para guardarla.
4. En la ventana privada inicia sesión con el administrador y abre **Pedidos y cobros**. La bandeja permite buscar por código, correo o nombre. El detalle muestra los artículos, cantidades, precio, datos de contacto y entrega.
5. Tras la acreditación, el comprador ve automáticamente la boleta si tiene el pedido abierto. Puede volver a abrirla en **Mis pedidos**. La tienda descarga el mismo PDF y, si el dispositivo permite compartir archivos, puede enviarlo al responsable de la entrega. El panel de resumen conserva la verificación de archivos.

La boleta es un documento interno del pedido. El proyecto no envía comprobantes electrónicos a SUNAT. Los pedidos anteriores sin constancia de pago se mantienen en la vista **Anteriores** del administrador. No se interpretan como pagados.

### Entrega y fotografías

En **Recojo en tienda** solo se solicita el celular. En **Envío a domicilio** se propone el nombre de la cuenta como contacto principal. Se puede editar para este envío y añadir dos personas más mediante **Agregar otro contacto**. Cada contacto necesita nombre y celular peruano distinto de nueve dígitos que empiece con 9. Pide permiso antes de compartir el teléfono de otra persona.

- Indica calle, número y distrito. Deja la provincia en blanco cuando no corresponda. La referencia escrita y la foto son opcionales.
- En celular, **Tomar foto** solicita la cámara trasera cuando el navegador la admite. **Elegir foto** abre el selector de imágenes en celular o computadora. Usa la vista previa para comprobar la imagen, ampliar, cambiar o quitar.
- Se admiten fotos estáticas JPG, PNG o WebP de hasta 36 megapíxeles. Cada foto de perfil o de referencia debe pesar menos de 5 MB y la captura de Yape menos de 2 MB. La API verifica el formato, prepara una copia JPEG y descarta los metadatos de la foto.
- El cliente titular y el administrador pueden ampliar los adjuntos en el detalle. La boleta de envío incluye contactos, dirección y referencia escrita. Las fotos, capturas, notas internas y faltas quedan fuera del PDF.

### Perfil y oportunidades

Haz clic en tu nombre o abre **Mi perfil** desde el menú móvil. Puedes cambiar los nombres y la foto. El correo y los apellidos se mantienen. Los cambios en el perfil se aplican a futuras compras. Cada pedido anterior conserva los datos con los que se registró.

Al elegir una imagen se abre un recorte circular. Arrastra la foto con el dedo o el ratón y ajusta el zoom con el control o con dos dedos. También puedes usar las flechas del teclado. Pulsa **Aplicar recorte** y revisa la vista previa antes de **Guardar cambios**. Para corregirla usa **Ajustar foto**. Se envía únicamente el recorte de 512 × 512 píxeles. Si después de guardar quieres recuperar una zona que quedó fuera, vuelve a elegir el archivo original.

Cada falta registrada en un pedido distinto consume una oportunidad del saldo vigente. Se muestran 100 %, 67 %, 33 % y 0 % para tres, dos, una y ninguna oportunidad. El administrador puede ver el historial en el detalle del pedido. El porcentaje no se edita manualmente.

1. Una anulación corriente, incluso de un pedido sin pago, conserva las oportunidades. Los pedidos anulados en versiones anteriores no se convierten en faltas.
2. Si la tienda verifica un reporte de pago falso, el administrador puede elegir **Anular pedido**, indicar el motivo, marcar **Registrar una falta** y confirmar con la contraseña y la casilla de verificación. Esta opción solo aparece para pedidos en revisión. Comprueba con cuidado el abono y la identidad del comprador antes de sancionar.
3. El perfil muestra un contador rojo independiente de **Mis pedidos**. Consultar el estado de la cuenta en el perfil marca los avisos de faltas como leídos. Leerlos no restaura oportunidades.
4. La tercera falta bloquea el acceso. El servidor comprueba la cuenta en cada solicitud autenticada, también con sesiones abiertas y al renovar credenciales. Pulsa **Volver como invitado** para cerrar la sesión y regresar a la tienda pública. La cuenta sigue bloqueada. Salir no elimina pedidos, pagos ni documentos.
5. Para bloquear antes del límite, usa **Bloquear cuenta** en el detalle, escribe un motivo y confirma con la clave de administrador. Esta acción conserva el porcentaje real y el estado del pedido. Para probar bloqueos, registra un cliente de prueba separado.

### Eliminar una falta

1. Como administrador, abre **Pedidos y cobros → Ver** en un pedido del cliente. También puedes entrar por **Mensajes → Revisión de bloqueo** si el cliente solicitó una revisión.
2. Despliega **Historial de faltas**, revisa el número de pedido, la fecha y el motivo, y pulsa **Eliminar falta** en la fila correspondiente.
3. Comprueba el saldo que quedará, escribe tu contraseña de administrador, marca la casilla y pulsa **Confirmar eliminación**. La acción es irreversible.

La falta desaparece del historial del cliente y del administrador. El cliente recupera una oportunidad, hasta un máximo de tres. El pedido conserva su anulación y el motivo. Si el bloqueo se debía al agotamiento de oportunidades, el cliente puede volver a iniciar sesión. Un bloqueo manual sigue vigente hasta que el administrador lo levante.

### Restablecer el acceso manualmente

1. Entra como administrador y abre el detalle de un pedido del cliente en **Pedidos y cobros**. Si solicitó una revisión, también puedes abrir su consulta del bloqueo actual en **Mensajes**.
2. Pulsa **Desbloquear cuenta**, elige el saldo que tendrá al volver, escribe tu contraseña de administrador y marca la casilla de confirmación. Pulsa **Confirmar desbloqueo**.
3. El cliente deberá iniciar sesión de nuevo con sus credenciales. Las sesiones anteriores dejan de funcionar. Los avisos de faltas anteriores se marcan como leídos y se conserva el historial. Las próximas faltas se descuentan del saldo elegido. Se aplica tanto al bloqueo manual como al de tres faltas.

| Saldo al reactivar | Medidor | Faltas nuevas hasta otro bloqueo automático |
| --- | --- | --- |
| 1 oportunidad | 33 % | 1 |
| 2 oportunidades | 67 % | 2 |
| 3 oportunidades | 100 % | 3 |

### Fotos y controles móviles

- El administrador puede abrir la foto actual del cliente en los pedidos recientes, en **Pedidos y cobros** y en **Mensajes**, tanto desde el listado como en el detalle. Si no hay foto se ven las iniciales. La foto permanece en el perfil de la cuenta y no se copia a cada pedido. Las compras mantienen los datos del cliente de la fecha de la compra.
- Toca la foto o el archivo adjunto para verlo en pantalla completa. Arrastra para moverlo y usa dos dedos, doble toque, rueda o el deslizador para acercar y alejar. Puedes girarlo, ajustarlo o volver a su tamaño original. Estos controles no cambian el archivo.
- Con teclado, usa las flechas para desplazarte, **+** y **−** para el zoom, **R** para girar, **F** para ajustar, **1** para tamaño real, **0** para restablecer y **Esc** para cerrar.
- El acceso flotante de WhatsApp se mueve al mantenerlo pulsado y arrastrarlo. Guarda tu posición preferida en el navegador y se aparta de los controles. Con el foco sobre el botón, usa las flechas o **Inicio** para devolverlo a la esquina. Se oculta en Contacto y mientras hay un diálogo abierto.

### Consultas y respuestas dentro de la tienda

- **Contacto** recoge nombre completo, teléfono opcional, correo, motivo y mensaje. Las respuestas se leen dentro de ELECTRONOVA. El correo de verificación comprueba que el visitante puede acceder al buzón de su cuenta.
- **Con sesión de cliente**, revisa **Contacto → Mis consultas**. El contador indica cuántas conversaciones tienen respuesta sin leer. Abre una para leerla y continuar el intercambio. Se usa el correo de tu cuenta.
- **Como visitante**, escribe el correo de una cuenta de cliente registrada y activa. Pulsa **Verificar mi correo** y escribe el código de 10 dígitos que llegue a ese buzón. Pulsa **Verificar y enviar**. Al iniciar sesión con esa cuenta, el mensaje ya estará en **Contacto → Mis consultas**. Si aún no tienes una cuenta, regístrate primero.
- Cada código dura 10 minutos, admite cinco intentos y solo sirve para enviar una consulta. El reenvío se habilita tras 60 segundos e invalida el código anterior. La respuesta pública es genérica para proteger la privacidad de las cuentas. Si no recibes el código, revisa el correo escrito y la carpeta de spam. También puedes iniciar sesión y enviar desde tu cuenta.
- **Consultas de la versión anterior**. Usa **¿Tienes un código anterior?** para leerlas con tu clave privada de 48 caracteres. Para recuperarlas en tu historial, inicia sesión con el mismo correo e introduce esa clave en **Vincular a mi cuenta**. La clave queda invalidada. Antes de esta actualización, los correos de visitantes no se verificaban, por lo que una coincidencia de correo sola no basta para mostrar consultas antiguas.
- **Con la cuenta bloqueada**, pulsa **Contactar con el administrador**. Explica el problema y, si quieres, adjunta una imagen. Puedes cerrar la ventana y volver a abrirla. La flecha **Volver como invitado** cierra la sesión y el permiso de revisión. La autorización para consultar esta revisión dura 30 minutos y solo permite acceder al hilo de ese bloqueo. Si vence, vuelve a identificarte. Al recuperar el acceso, el historial queda en **Mis consultas**.
- **En Administración → Mensajes**, filtra o busca las consultas y usa **Enviar respuesta**. El contador incluye las conversaciones pendientes de respuesta, aunque se hayan abierto. Desbloquear la cuenta y contestar son acciones independientes. Si el cliente escribe otra vez, su consulta vuelve a figurar como pendiente.
- Las imágenes de consulta deben ser JPG, PNG o WebP estáticas de menos de 5 MB y hasta 36 megapíxeles. Se procesan y se guardan en MongoDB. Hay un máximo de 500 mensajes por conversación y 10 MiB para las imágenes ya procesadas y codificadas. Evita enviar contraseñas, códigos de aprobación o datos de terceros.

Para probar, abre una ventana normal y otra de incógnito. Inicia sesión como cliente en una y como administrador en la otra. Envía una consulta, respóndela desde el panel y comprueba que aparezca en el historial. Los indicadores de mensajes se actualizan al regresar a la ventana y cada 30 segundos mientras está visible.

<a id="configuracion-del-correo"></a>
## Configuración del correo

El remitente es **Electronova** con la dirección configurada en `EMAIL_USER`. El formulario de Contacto y el pie de página muestran la dirección pública de la tienda. La contraseña de aplicación permanece solo en el servidor.

### Cómo comprobar los tres trámites

1. **Registro.** En una ventana privada, completa nombres, apellidos, correo y las dos casillas de contraseña. Usa un buzón real al que tengas acceso y que todavía no esté registrado. Pulsa el botón de registro. Copia los 10 dígitos del mensaje y pégalos en la ventana. Puedes usar **Pegar código**, Ctrl+V o la opción de pegado del celular. La cuenta y la sesión se crean después de verificar el código. Si cambias datos del formulario debes solicitar otro.
2. **Contacto como invitado.** Cierra sesión. Usa el correo que acabas de registrar. Verifica el nuevo código para enviar tu consulta. Al ingresar con esa cuenta, la encontrarás en **Contacto → Mis consultas**. Un cliente con sesión iniciada puede enviar directamente.
3. **Recuperación de contraseña.** En la pantalla de inicio de sesión, elige la opción para recuperar el acceso. Escribe el correo registrado y pulsa **Enviar código**. Después de verificarlo, tendrás cinco minutos para escribir y confirmar la contraseña nueva. Al guardarla, se cierran las sesiones anteriores. Inicia sesión de nuevo. Los enlaces anteriores a esta versión llevan a solicitar un código nuevo. Recuperar la contraseña no elimina las faltas ni levanta bloqueos.

Cada código válido contiene **10 dígitos**, incluidos posibles ceros al principio. Solo funciona para la solicitud y el trámite que lo generaron. Dura 10 minutos y permite 5 intentos. Al reenviar después de 60 segundos se invalida el anterior. Mantén abierta la pestaña donde pediste el código. Si recargas, vuelve a solicitarlo. Las cuentas antiguas siguen funcionando y no necesitan volver a registrarse.

### Si no llega el mensaje

En registro, contacto y recuperación de contraseña, la ventana del código recuerda al cliente que revise **Spam** o **Correo no deseado** si el mensaje no aparece en **Principal**.

- Ejecuta `npm.cmd run correo:verificar`. Si Gmail rechaza el acceso, revisa que usaste la contraseña de aplicación de la cuenta correcta en `EMAIL_PASS` de `backend/.env`. Puedes gestionarla en [Contraseñas de aplicación de Google](https://myaccount.google.com/apppasswords). Si cambiaste la contraseña de Gmail, revisa si necesitas generar otra de aplicación. [Ayuda de Google](https://support.google.com/accounts/answer/185833?hl=es-419).
- Si falla la conexión, comprueba que tu red permite SMTP cifrado a `smtp.gmail.com` por el puerto 465. La terminal distingue problemas de configuración, autenticación y conexión. No publiques los archivos de entorno.
- La comprobación de Gmail no garantiza la entrega en el buzón del destinatario. Revisa la dirección, la carpeta de spam y el mensaje más reciente. El correo del destinatario debe ser una cuenta de cliente activa en Contacto o una cuenta existente en recuperación. En estos dos trámites la página muestra la misma respuesta para proteger la privacidad de las cuentas. Utiliza una dirección con acceso al buzón.
- Si usas la aplicación desde otro equipo, configura el remitente en el servidor que ejecuta la API. El frontend nunca necesita la contraseña de Gmail.

Las pruebas automáticas usan mensajes simulados y una base aislada. No envían correos reales. La colección `codigocontactos` reutiliza el índice de vencimiento existente para los tres trámites. Los códigos y los permisos temporales se validan con firmas de servidor y no se almacenan en claro en MongoDB.

### Limpieza manual de datos

Antes de eliminar, verifica la identidad del cliente y conserva una copia de los documentos que necesites. Cada eliminación requiere contraseña de administrador y confirmación. El servidor comprueba el estado en el momento de la operación. Las dos bandejas leen el mismo registro. Los cambios se reflejan al volver a la pestaña y en las actualizaciones periódicas de las vistas abiertas. Si se perdió la conexión, se reflejarán al recuperarla.

| Desde el panel | Acciones disponibles | Qué se conserva |
| --- | --- | --- |
| Mensajes → conversación respondida | Cerrar conversación | El historial pasa a solo lectura para ambas partes. |
| Mensajes → conversación cerrada | Eliminar adjuntos o eliminar conversación | Al retirar adjuntos permanecen los textos. Eliminar la conversación borra también los textos, avisos e imágenes de ambas bandejas. |
| Pedidos y cobros → pagado o anulado | Eliminar imágenes | Se quitan los adjuntos y las copias de imágenes de ese pedido. Se conserva el pedido y su boleta si ya se emitió. |
| Pedidos y cobros → pagado o anulado | Eliminar pedido | Desaparecen los productos del pedido, contactos, imágenes, datos de entrega y boleta. Se conservan únicamente los controles mínimos descritos abajo. |

No hay borrado automático por antigüedad. No se pueden limpiar pedidos pendientes ni en revisión. Confirma que no queda ninguna entrega o gestión pendiente. Si el pedido está pagado, eliminarlo no devuelve dinero. Las copias que se hayan descargado o respaldado antes no se borran.

MongoDB mantiene un registro mínimo por pedido eliminado para evitar que se vuelva a crear al reintentar el envío. De cada pago conciliado se mantiene la huella de la operación para que no se reutilice. Si el administrador había registrado una falta, permanece el identificador del cliente, el código, la fecha y el correlativo de la falta. Las oportunidades y los bloqueos siguen vigentes. El borrado no afecta al QR de la tienda, las fotos del catálogo o la imagen de perfil. Si borras el último pedido de una cuenta bloqueada, también podrás desbloquearla desde su solicitud de revisión en **Mensajes**.

### Avisos de pedidos

El número indica cuántos pedidos tienen novedades sin leer para esa cuenta. El administrador recibe avisos en **Pedidos y cobros** cuando entra un pedido o el cliente reporta su operación. En **Mis pedidos**, el cliente ve verde para un pago aprobado y rojo para una anulación. Si tiene ambos tipos pendientes, el indicador combina los dos colores. El motivo de una anulación aparece en la lista y destacado en el detalle. En pantallas pequeñas también se ve el número sobre el botón del menú.

El contador se actualiza cada 15 segundos mientras la página está visible y al volver a la pestaña. Abre un pedido para marcar la novedad como leída. Si ya tienes el detalle abierto y visible, la novedad se marca al mostrarse. Consultar la lista deja pendientes las demás novedades.

## Yape personal

**Configura el QR de la tienda antes de recibir pedidos.** La imagen privada de cobro queda fuera del repositorio. Para ensayar sin transferir dinero usa las pruebas automatizadas de la siguiente sección. No efectúes transferencias de prueba a ciegas ni confirmes abonos ficticios en una tienda real.

- El QR inicial se toma de `backend/privado/yape.png` y el nombre de `YAPE_TITULAR`. Comprueba el destinatario en la app. Se puede cambiar desde **Pedidos y cobros → Configurar Yape** con contraseña de administrador. El QR configurado en MongoDB tiene prioridad y solo afecta pedidos nuevos.
- El QR personal es estático. El comprador ingresa en Yape el importe exacto que muestra la tienda. Se admite un abono por pedido, hasta S/ 500. Para importes mayores, ajusta el carrito o consulta con la tienda.
- Una vez realizada la transferencia, el comprador puede escribir el número de operación, adjuntar una captura legible o enviar ambos. Antes de enviar, evita mostrar saldos, códigos privados o movimientos ajenos al pedido. La tienda nunca pide claves de Yape ni códigos de aprobación. El reporte solo cambia el estado a **En revisión**.
- El administrador comprueba el ingreso en sus movimientos de Yape, incluido el monto y la operación. Escribe el importe recibido y el número de operación de su propio movimiento, incluso cuando el cliente solo adjuntó la captura. Si el comprador escribió una operación, ambas deben coincidir. Luego confirma con su contraseña y marca la casilla. El botón del ojo muestra u oculta la contraseña. Un aviso del cliente o una captura de pantalla por sí solos no prueban el abono.
- Si hay discrepancias, contacta al comprador y concilia el movimiento antes de tomar una decisión. Solo anula si has verificado que no ingresó dinero. No se permiten referencias conciliadas en dos pedidos.

## Verificación automatizada sin dinero

```powershell
npm.cmd run build
npm.cmd run lint --prefix frontend
npm.cmd test
```

El último comando ejecuta las pruebas unitarias. Para incluir el flujo HTTP con MongoDB utiliza una base local de pruebas independiente y vacía. Sustituye solo el puerto si tu instancia usa otro. El ensayo usa datos sintéticos y retira sus propios registros. No realiza transferencias.

```powershell
$env:TEST_MONGODB_URI = "mongodb://127.0.0.1:27017/electronova_test"
npm.cmd test
Remove-Item Env:TEST_MONGODB_URI
```

## Antes de compartir o publicar

- Mantén los archivos `.env`, el QR de `backend/privado` y las copias de datos fuera de Git. Antes de cada commit, revisa `git status` y `git diff --cached`. El archivo `backend/env.example` debe permanecer sin secretos.
- En producción configura HTTPS, una base privada, credenciales nuevas, una clave JWT independiente y orígenes exactos. Configura `FRONTEND_URL` y `VITE_API_URL` para la web y API reales. Vuelve a compilar el frontend tras cambiar su URL. Abre una sesión nueva después de esta actualización.
- Las consultas, los pedidos, las imágenes y los PDF contienen datos personales. Los adjuntos se almacenan en MongoDB. Define plazos de conservación y protege los respaldos antes de operar con datos reales. Comparte únicamente con quien deba atender o entregar el pedido. Mantén copias de respaldo privadas.

## Referencias de integración

- [Yape personal y QR](https://www.yape.com.pe/preguntas-frecuentes/enviar-y-recibir-yapeos/30--donde-encuentro-mi-qr)
- [Límites por yapeo](https://www.yape.com.pe/preguntas-frecuentes/in-app/por-que-no-puedo-enviar-mas-de-s-500-por-yapeo)

## Publicación de la tienda en Railway

Un servicio construye React y sirve la web y la API desde el mismo dominio HTTPS mediante el Dockerfile de la raíz. No uses una carpeta raíz separada en Railway. Mantén el repositorio sin archivos de credenciales, datos de ejemplo ni fotos del catálogo.

1. En Atlas crea un clúster gratuito sin datos de ejemplo y un usuario de base de datos `electronova_app` con el rol `readWrite` limitado a `electronova`. Guarda la contraseña en privado.
2. En el servicio de Railway configura `NODE_ENV=production`, `PORT=3000` y un `JWT_SECRET` aleatorio exclusivo de al menos 32 caracteres. Genera un dominio público destinado al puerto 3000. Si utilizas otro dominio, define `FRONTEND_URL` con su origen HTTPS.
3. Guarda `ATLAS_HOST` con el nombre del servidor que termina en `.mongodb.net` y `ATLAS_PASSWORD` con la contraseña original del usuario de base de datos. Si le pusiste otro nombre, define `ATLAS_USER`. Como alternativa, `MONGODB_URI` acepta la cadena completa y tiene prioridad sobre esas variables.
4. Introduce `ADMIN_EMAIL`, el nombre opcional `ADMIN_NAME` y una contraseña inicial privada de 12 a 30 caracteres en `ADMIN_PASS`. Solo se crea el primer administrador. Entra en **Cambiar contraseña** en el panel, guarda tu clave nueva en tu gestor y vuelve a iniciar sesión. Después retira `ADMIN_PASS` de Railway. Los reinicios conservan la clave elegida en la tienda.
5. Si necesitas conocer la dirección IP del servicio, activa temporalmente `DIAGNOSTICO_IP=1`. En el arranque se consulta la IP pública en api.ipify.org y se muestra en los registros privados del servicio. Autoriza esa IPv4 individual en Atlas, en **Acceso a la red**. Las IP de salida del plan gratuito pueden cambiar. Retira las direcciones que queden obsoletas y desactiva el diagnóstico después de comprobar la conexión.
6. Sigue la [guía de Gmail por HTTPS](docs/correo.md) para autorizar al remitente. Las variables privadas se guardan solo en el servidor. La contraseña de aplicación SMTP se sigue admitiendo en la instalación local.
7. Railway espera hasta 600 segundos a que `/readyz` responda correctamente antes de activar la versión. Comprueba que devuelve HTTP 200 y `{"ok":true}`. La sonda `/healthz` solo indica que el proceso responde. Comprueba el inicio de sesión y configura Yape antes de publicar artículos.

Los límites y la disponibilidad dependen del [plan de Railway](https://docs.railway.com/pricing/free-plan). Si se agota el crédito del plan gratuito, la tienda puede quedar pausada. Consulta el [acceso de red de Atlas](https://www.mongodb.com/docs/atlas/security/ip-access-list/) y las [restricciones de salida de Railway](https://docs.railway.com/networking/outbound-networking) antes de cambiar de entorno.

### Personalizar una cuenta de instalación existente

Si solo existe la cuenta inicial con nombre `Administrador` y conserva su contraseña de instalación, puedes cambiar su identidad una vez. Configura el correo anterior en `ADMIN_MIGRAR_DESDE`, el nuevo en `ADMIN_EMAIL` y el nombre en `ADMIN_NAME`. Conserva `ADMIN_PASS` con la clave inicial. El arranque comprueba esa clave, descarta conflictos con clientes y actualiza la misma cuenta, manteniendo su identificador. Tras verificar la actualización en los registros, vacía `ADMIN_MIGRAR_DESDE`. El remitente de correo se configura aparte.

En el panel, escribe la clave actual y confirma la nueva dos veces. Usa entre 12 y 30 caracteres, con una letra y un número como mínimo, sin espacios en los extremos. Al guardar se cierran las sesiones del administrador en todos los dispositivos. La tienda guarda únicamente la huella Argon2id de la clave nueva en MongoDB. No copies esa clave en Railway.
