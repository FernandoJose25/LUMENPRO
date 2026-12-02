## Novedades de la 0.22.0

**La Pista sigue lo que lleva el ritmo en cada parte de la canción.** La voz nunca cuenta.

- **Con batería:** sus golpes, como siempre. Las notas de la melodía ya no se cuelan como golpes.
- **Sin batería** (la intro, un corte): cada nota del instrumento que toque (un pitito, un piano, una guitarra), pareja, sin saltarse notas, al 70 % de brillo, para que la entrada del beat se sienta. En la 0.21 la Pista ignoraba esas notas.
- **Si tampoco hay notas** (solo voz o acordes largos): avanza tranquila, un paso por tiempo.
- Arreglado: el eco de la voz apagaba casi todo lo que sonaba en la zona de la voz, aunque nadie cantara. Por eso la Pista no oía al instrumento.
- Las notas de un instrumento que se tocan y se apagan solas ya no se toman por voz.
## Novedades de la 0.21.0

**La Pista sabe en qué parte de la canción va, como en una discoteca.**

- **Sin batería** (la intro, un corte, un puente: 3 segundos sin bombo) la Pista va suave: la persecución avanza un paso por cada tiempo de la canción, con poco brillo y sin fogonazos. Ya no salta con cada nota de la melodía ni con el corito, que se veía improvisado. Si todavía no reconoce el ritmo, avanza con lo que suena, sin apurarse y sin quedarse quieta.
- **Con el primer bombo** vuelve a los golpes con todo: la persecución y el estrobo como hasta ahora.
- **Graves** ya no se dispara con el corito, una voz grave o un cambio de acorde: espera al bombo de verdad.
- **Voz**: una nota de sinte, piano o guitarra que se toca y se va apagando ya no cuenta como voz. Una melodía de sinte nueva puede encenderla unos segundos, hasta que LUMEN la aprende.
## Novedades de la 0.20.0

**Todo se maneja desde Escenario.** Se va **Live**: lo que tenía pasa al **Escenario**, que ahora es la consola del show y queda segundo en el menú.

- Arriba, los **momentos**: el botón grande **Siguiente**, **◀** para volver, **■** para detener y uno por botón. Debajo, cuánto lleva el que suena, **Guardar cambios en «…»** y el **Piloto automático**. AvPág y RePág siguen sirviendo.
- En el medio, **Vista previa**, **Apuntar** y **Abrir en otra pantalla**, el escenario, el **Color fijo** y los **Efectos**.
- A la derecha, siempre a la vista, **Todo el show**: **Intensidad**, **Velocidad** (con **1×**) y **Estrobo**. Debajo, cuatro pestañas: **Efecto** (los ajustes del efecto que tocaste), **Grupos** (color, posición y faders de cada grupo a mano), **Botones** (Mis botones, efectos especiales, escenas y chases) y **Luces** (ubicar cada luz). Tocar un efecto abre Efecto y tocar una luz en el escenario abre Luces. Cada PC recuerda la última pestaña.
- En la **Vista previa** también se prueban la intensidad, la velocidad, el estrobo y los momentos (Siguiente, Detener), solo en la pantalla.

**Pista y Voz más finas.** Probadas con mezclas armadas como el reggaetón antiguo: dembow de caja de ritmos, rap rápido, coros, eco en la voz y el DJ pasando de una canción a otra.

- **La voz sola**: cuando canta sin pista, o la música se corta y sigue cantando, la Voz ahora lo sigue. Antes casi no prendía y sus sílabas salían como golpes de la Pista.
- **Voces graves y agudas**, de un bajo a una soprano. Antes una voz muy grave o muy aguda se perdía a medias.
- **Rap y coros**: cuenta sílabas más seguidas, como las de un rap rápido.
- **El eco y la reverb de la voz** ya no cuentan como golpes de la Pista.
- En las mezclas de prueba, los golpes falsos de la Pista bajaron casi a cero sin perder los de verdad. Falta probarlo con canciones de verdad: si algo no cae bien, cuéntame en qué parte de qué canción.
## Novedades de la 0.19.0

**Graves, Pista y Voz.** En «Sigue a» ahora hay tres partes de la música:

- **Graves**, el que ya te gustaba, ahora más ajustado: LUMEN se entera de cada «pum» del bombo unos 10 ms antes (lo mira en la onda y no en el espectro) y lo manda a las luces en el acto, sin esperar el siguiente envío: en total la luz cae unos 20 ms antes. La voz sigue sin contar.
- **Pista**: todos los golpes de la música (bombo, caja, palmas), estén en los graves, los medios o los agudos, y la voz no cuenta. Va lento o rápido según la canción, sin un patrón fijo.
- **Voz**: solo el que canta, y la pista no cuenta. La luz sube cuando canta y se apaga cuando calla, y cada palabra hace avanzar el efecto.

Puedes intercalar: un grupo con la Pista y otro con la Voz. Nuevos efectos listos: **Golpe de la pista**, **Al azar con la pista**, **Persecución con la pista**, **Salto de color con la pista**, **Brillo con la voz**, **Persecución con la voz**, **Salto de color con la voz** y, en los estrobos de segmentos, **Cortadora con la pista**, **Flash con la pista** y **Flash con la voz**.

LUMEN separa la voz de la pista solo, mientras suena: recuerda lo que se repite en la canción (la pista vuelve igual cada compás, la voz no), mira lo que suena al centro del estéreo y busca los armónicos de una voz. Tarda un par de segundos en aprender cada canción. Funciona mejor con la música de la laptop o con «Solo Brave» que con un micrófono.

**Se van Reggaetón, Medios y Agudos.** Lo que seguía al reggaetón pasa a seguir la Pista, y lo que seguía a los medios o a los agudos pasa a seguir la Voz. En tus momentos y botones, **Golpe reggaetón** y **Golpe de caja** pasan a **Golpe de la pista**, **Brillo con los agudos** a **Brillo con la voz**, y así los demás.

**Escenario.** El aviso de arriba ahora dice claro que lo que tocas va directo a las luces; **Vista previa** es para probar solo en la pantalla.

## Novedades de la 0.18.0

**Piloto automático (de sound-to-light-osc).** LUMEN escucha si la música está **calmada**, **normal** o **intensa** (por ejemplo, cuando revienta el coro) y cambia solo de momento, siempre al empezar un compás para que no se note el corte. Cambia cuando cambia la música, o después de 32 tiempos en el mismo momento para no repetir, y nunca antes de 8 tiempos desde el último cambio. Se prende en **Escenario**, al lado de los momentos, con **Piloto automático**; en **Ajustar** eliges qué momentos van con cada música (ya viene: Hora loca para calmada, Hora loca con música para normal, Hora loca + estrobo para intensa). Al lado se ve cómo suena la música ahora. Mientras está prendido se ve arriba, con **■ Apagar**. Elegir un momento a mano, **■ Detener** o arrancar el vals lo apagan. Necesita oír el ritmo (o el TAP); sin ritmo se queda donde está.

La idea y la forma de medir la intensidad vienen de [sound-to-light-osc](https://github.com/scheb/sound-to-light-osc), de Christian Scheb (licencia MIT).

## Novedades de la 0.17.0

**Reggaetón.** Nueva opción en «Sigue a»: **Reggaetón**. Las luces van con el dembow (bum-cha-bum-chá: bombo, caja, bombo, caja) enganchado al ritmo de la canción, así que cada fogonazo cae en su lugar aunque la mezcla esté cargada de bajo o voces. LUMEN se da cuenta solo de en qué tiempo cae la caja, y si para la música se apaga. Listos para el perreo: **Golpe reggaetón**, **Al azar reggaetón**, **Persecución reggaetón**, **Salto de color reggaetón** y, en los estrobos de segmentos, **Cortadora reggaetón** y **Flash reggaetón**. Funciona también con TAP y con VirtualDJ.

**El estrobo ya no se pierde.** Un estrobo (o cualquier efecto de brillo) con su propio color seguía la regla de los efectos de color, y al prender el arcoíris se apagaba (y al revés). Ahora van juntos: el estrobo pone el parpadeo y el arcoíris los colores.

**En el Escenario, cada grupo recuerda su efecto.** Al pasar a Cabezas se ven los ajustes del de Cabezas, y al volver a PAR siguen ahí los del estrobo, sin tocar nada. Tocar un efecto que ya está prendido solo muestra sus ajustes (no lo apaga); un segundo toque, ya mirándolo, lo apaga.

## Novedades de la 0.16.0

**El Escenario, ordenado.** Debajo del simulador quedan, en orden, **Momento**, **Color fijo** y **Efectos**. El Color fijo ocupa una sola línea: eliges para qué luces (Todas, Cabezas o PAR) y después el color, y cada botón muestra con un puntito el color que tiene. Los efectos van por grupo de luces y por lo que hacen (**Movimiento**, **Colores**, **Brillo y estrobo**), con su nombre corto y una frase que dice qué hace; los que siguen la música llevan **♪**. Arriba, **Prendidos** muestra lo que está corriendo, con una **✕** para apagar cada uno.

**Graves, medios y agudos, como en una discoteca.** Antes la luz seguía cuánto sonaba el bajo, y en el reggaetón el bajo suena casi todo el tiempo, así que la luz quedaba a media potencia. Ahora sigue los **golpes**: cada bombo (graves), cada caja o palmas (medios) o cada platillo (agudos) es un fogonazo y hace avanzar el efecto. Con un redoble rápido la luz va igual de rápido, y sin golpes se apaga al instante. También vale para las cortadoras, persecuciones y arcoíris de las barras, que antes no cambiaban al elegir Graves. En los ajustes del efecto se elige cada cuántos golpes da la vuelta. Nuevos para la hora loca: **Al azar con los graves**, **Persecución con los graves**, **Golpe de caja**, **Salto de color con los graves** y **Cortadora con los graves**.

## Novedades de la 0.15.0

**Las luces oyen solo Brave.** Al abrir un enlace en tu Brave, LUMEN escucha solo lo que suena en Brave: un juego, Discord u otro programa ya no mueven las luces ni la pista. En Audio Reactive → Entrada de audio puedes elegir **Solo Brave**, **Solo Spotify** o cualquier programa que tenga sonido en ese momento, o **Todo lo que suena en esta PC** como antes.

Brave cuenta entero: si otra pestaña de Brave tiene un video sonando, también se oye (Windows no separa las pestañas). Si cierras Brave, LUMEN avisa que se cortó el sonido.

## Novedades de la 0.14.0

**Los enlaces se abren en tu Brave.** Con ▶ se abre una ventana nueva de tu Brave de siempre (con tus bloqueos de anuncios y tu cuenta) o, si no tienes Brave, de tu navegador. Ya no hay un Brave aparte manejado por LUMEN. Las canciones de Spotify se buscan en YouTube al agregarlas, y una playlist suena como una lista que pasa sola.

**SUENA muestra lo que de verdad suena** en el navegador: la canción, el artista y si está en pausa. **Pausa**, **⏭** y **⏮** le hablan a tu Brave por los controles multimedia de Windows, y al arrancar el vals se pausa sola.

**Las luces siguen la música solas.** Al poner música en Música (una canción o un enlace), si ninguna luz seguía la música, LUMEN prende «Hora loca con música». Se ve en SUENA y se puede desmarcar, por ejemplo para la música de la recepción.

**La pista ya no exagera:** en silencio o en pausa se queda quieta. Oye todo lo que suena en la laptop (otro video, un juego, avisos), no solo la música: en el evento deja sonando solo la música.

## Novedades de la 0.13.0

**Los enlaces suenan en Brave, sin anuncios.** Si Brave está instalado, LUMEN abre su propio Brave (aparte del tuyo, no toca tus pestañas ni tu cuenta) y pone ahí los enlaces de YouTube y Spotify: sin anuncios en medio de la música. Desde LUMEN sigues con **Pausa**, **Siguiente** y **Parar**, y pasa solo a la siguiente canción. Sin Brave, suena en el reproductor de LUMEN como antes.

**La pista, en Música.** Encima del simulador se ve lo que suena mientras corre: los graves en rojo, los medios en ámbar y los agudos en azul, y un punto que late con cada golpe. Sirve igual con una canción guardada que con un enlace.

**Si un video se traba al final**, a los 3 segundos pasa a la siguiente: no se queda colgado en medio del evento.

## Novedades de la 0.12.0

**Enlaces de YouTube y Spotify en Música.** En **Enlaces de YouTube y Spotify** pega el enlace de una canción, un álbum o una playlist (en la app: Compartir → Copiar enlace) y toca ▶. Suena en el reproductor de LUMEN, una ventana con YouTube que puedes minimizar; las canciones de Spotify se buscan en YouTube por artista y nombre. Pasa sola a la siguiente canción y al siguiente enlace, tiene **Pausa**, **Siguiente** y **Parar**, y se pausa al arrancar el vals.

**Las luces la siguen solas:** al poner un enlace, LUMEN pasa a escuchar **Lo que suena en esta PC**. No se descarga nada, así que necesita internet. Sin YouTube Premium puede haber anuncios; si entras a tu cuenta en el reproductor, queda guardada.

## Novedades de la 0.11.0

**Música sin descargar canciones.** En Audio Reactive, en **Entrada de audio**, elige **Lo que suena en esta PC**: LUMEN escucha directo lo que sale por los parlantes de la laptop (Spotify, YouTube, VirtualDJ…), sin cable, sin micrófono y sin guardar nada. Las luces siguen los graves, medios, agudos y el ritmo igual que con el micrófono, pero con el sonido limpio. Lo que no tiene es el análisis previo de cada canción de **Música**: para el vals y la línea de tiempo conviene la canción guardada.

## Novedades de la 0.10.4

**Un efecto a la vez.** Al prender un efecto a mano se apaga el que hacía lo mismo en ese grupo: del fuego al hielo queda solo el hielo. Uno de color y uno de brillo (por ejemplo hielo + latido) sí van juntos. Los efectos de un momento no cambian.

**El fuego, el arcoíris y los que traen sus colores también se pueden poner de un color:** siguen igual, en ese color. **Sus colores** los devuelve a como venían.

**Deshacer ya no devuelve los efectos a medias.** Arreglar los efectos viejos no es algo que programaste, así que Deshacer no lo deshace. Si lo deshiciste antes, se arregla otra vez al abrir. Los botones de arriba ahora dicen **Deshacer**, **Rehacer** y **Guardar**.

## Novedades de la 0.10.3

**Los ajustes de cada efecto, en el Escenario.** Toca un efecto: se prende y a la derecha aparecen sus ajustes, sus colores (uno y, si alterna, el segundo), la velocidad o cada cuántos golpes, a qué sigue (tiempo, ritmo, graves) y el tamaño en las cabezas. Si no tocas nada queda como viene; lo que cambies llega a las luces al instante. **Restablecer** lo deja como venía.

**Efectos de brillo con su color.** Ola, latido, estrobo, al azar… ahora pueden llevar su propio color: "Ola" en azul es una ola azul. Con **Del momento**, usan el color del momento como antes.

**Colores que corren** era el mismo arcoíris con otro nombre: ahora es uno solo.

## Novedades de la 0.10.2

**El Color fijo pinta los efectos.** Un efecto de color (ida y vuelta, barrido, policía, fuego, arcoíris…) sigue moviéndose igual con el color que elijas en **Color fijo**, en vez de quedar tapado. Prenderlo otra vez ya no suelta el color.

**Al apagar un efecto no quedan colores pegados.** Lo que movía vuelve a como estaba antes (la escena o tus faders). Antes se quedaba en el último valor: por eso se seguía viendo verde después de la ola verde.

**Se acabaron los efectos a medias.** La "ola roja", "ola verde" y "ola azul" (y los "al ritmo" y los "arcoíris rojo/verde/azul") eran pedazos de un mismo arcoíris: ahora son uno solo, **arcoíris** o **arcoíris al ritmo**, también en tus momentos, botones y MIDI. Si un momento tenía un solo pedazo suelto (como la ola azul de tu Entrada), se quita de ese momento.

## Novedades de la 0.10.1

**Los efectos nuevos ya vienen cargados.** Al abrir LUMEN, tus grupos (PAR, Cabezas…) reciben todos los efectos listos que les sirven, sin agregarlos uno por uno. Dentro de cada grupo van separados en Movimiento, Colores y Brillo, también en el celular y en Momentos. **Cargar los que faltan**, en Effects, trae los que borres o los de un grupo nuevo.

**Arriba se ve lo que se mueve solo.** Si un efecto o un chase está corriendo (por ejemplo el de un momento), la barra de arriba dice cuál y de qué momento viene, y **■ Detener** lo para desde cualquier sección, dejando las luces como están.

**De la 0.10.0:** más de 60 efectos listos por tipo de luz (cabezas y beam, barras, estrobos tipo Stormy, PAR y color, brillo), efectos por grupo en Live y en el celular, vista previa con el **👁** e **Identificar** desde el Escenario.

**De la 0.9.0:** tu consola en el celular (páginas, colores y "Mi consola").

**De la 0.8.0:** barras y tiras de LEDs punto por punto (efectos de píxeles y tiras WLED).

**De la 0.7.0:** VirtualDJ manda el ritmo y los botones (OS2L).

**De la 0.6.0:** efectos especiales con seguridad (humo, haze, chispas frías, CO2, confeti).

**De la 0.5.0:** Música, las luces caen en cada golpe sin micrófono.

**De la 0.4.2:** velocidad general de los efectos y respaldos automáticos del show.

**De la 0.4.1:** TAP para marcar el ritmo a mano.

**De la 0.4.0:** línea de tiempo para el vals, a tiempo con la canción.

**De la 0.3.5:** varias luces a la vez en el Dashboard (de un toque todas, un grupo o un modelo).

**De la 0.3.4:** en el Dashboard ya se elige cualquier luz.

**De la 0.3.3:** color fijo para las cabezas (con Estrobo destellan en ese color; la rueda está sin confirmar, revísala con la luz conectada) y el aviso de versión nueva también llega con el programa abierto.

**De la 0.3.2:** el color fijo dura hasta el próximo momento, un efecto de color prendido a mano le gana, y la voz también prende los PAR ("Solo con música" para los discursos).

**De la 0.3.1:** sin sonido los PAR al ritmo quedan apagados, "Guardar cambios en «momento»" en Live y faders de grupo con su valor real.

**De la 0.3.0:** color fijo desde la laptop y el celular, efectos desde el celular, color de cada momento, efectos listos con vista previa, dos luces en la misma dirección, Restablecer en cada sección y actualización automática.

### Para instalar

Descarga el archivo que termina en `setup.exe`. Si Windows muestra "Windows protegió tu PC", toca **Más información** y **Ejecutar de todas formas**: el programa no está firmado. Instala encima de la versión que tengas: tu show se queda. Desde la 0.3.0, las siguientes se instalan solas con el aviso.

Todavía no se probó con luces, cable, celular ni controlador reales: úsalo con una consola de respaldo hasta probarlo.
