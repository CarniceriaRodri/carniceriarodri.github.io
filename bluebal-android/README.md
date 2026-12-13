# BlueBal

App Android de Mostrador (Carnicería Rodri): pesaje, etiquetas e impresión
por Bluetooth en la impresora 420B.

Es la misma página web de Mostrador, dentro de una aplicación que se instala
en el teléfono o la tablet. La diferencia está en la impresora: un navegador
puede hablar con ella por Web Bluetooth, pero una app instalada no, así que
aquí la impresión usa Bluetooth nativo de Android (`BleBridge.java`),
siguiendo el mismo protocolo que ya usaba Mostrador (mismo servicio y canal
Bluetooth, mismos tamaños de paquete).

**Pendiente de probar con la impresora real.** Antes de usarla en la tienda,
compílala, instálala en la tablet, enciende la 420B y prueba a imprimir una
etiqueta. Si hay algún fallo (no encuentra la impresora, se corta la
impresión, pide permisos que no esperabas), hay que ajustarlo con eso delante.

## Compilar

Se compila sola con GitHub Actions (como `calculadora-cientifica-android`):
cualquier cambio en esta carpeta genera un `.apk` descargable en la pestaña
**Actions** del repositorio, sin necesidad de instalar nada en el ordenador.
