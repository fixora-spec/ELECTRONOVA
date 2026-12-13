# WhatsApp y entrega de pedidos

La recepción de pedidos y la verificación de pagos se realizan en **Pedidos y cobros**. El comprador puede consultar a la tienda por WhatsApp y coordinar la entrega desde el pedido pagado. La coordinación no confirma un pago ni hace pública la boleta.

El botón de contacto lee los números públicos de `frontend/src/config/whatsapp.publico.json`. Las variables `WHATSAPP_NUMERO_CONSULTAS` y `WHATSAPP_NUMERO_PEDIDOS` permiten cambiarlos desde el backend.

El administrador puede abrir o descargar el PDF ya pagado. Cuando el dispositivo permite compartir archivos puede elegir la aplicación y el destinatario desde **Compartir boleta**. El flujo actual no envía automáticamente el PDF a WhatsApp ni necesita una cuenta de Meta para que la tienda reciba el pedido en su panel.

La guía de arranque y configuración de pago está en [README.md](../README.md).
