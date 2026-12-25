# Nota 1 a `00-fissato.md` (25 dicembre 2026)

Decisioni del maintainer dopo la parte A, punti 1–3. Quello che ho aggiunto io è segnato come tale. `00-fissato.md` non cambia (SHA-256 `aebefc6ab7e53fdec19210ff57dd1c0ce33a7953991359f00e574e8d346ca3a8`); dove questa nota dice altro, vale la nota. Il resto delle letture della sua sezione 3 è accettato com'è.

**Che cosa si sapeva quando è stata scritta.** La prova sui sei video vecchi era già stata vista. Due dei video nuovi esistono, e la chat ne ha guardato solo le impostazioni: dimensione, tempi dei fotogrammi, fuoco, luce e inquadratura. **Nessun tracker è girato su di loro.** Io non li ho cercati né aperti: le cifre qui sotto che li riguardano vengono dal maintainer.

## 1. Il controllo di F quando nessun secondo tentativo è tenuto

Le condizioni si leggono lo stesso, con la sola metà del controllo che riguarda S. La condizione 3 su F allora **vale senza niente da giudicare**, e il rapporto lo dice con queste parole.

La metà di S legge l'avanzamento **più frequente** dopo un `TRACK`: 1 fotogramma del video. Non ogni avanzamento: vedi il punto 2.

## 2. La tolleranza sugli intervalli

"Meno di 0,9 ms da 33,33" è troppo stretto per i file del tablet. Uno dei video nuovi ha 4 intervalli su 1.797 oltre quel limite; il più corto è 32,111 ms, il più lungo 34,589, e non manca nessun fotogramma.

- **La regola nuova:** ogni intervallo è entro 2 ms da 33,33 ms.
- **Che cosa succede su F:** due di quegli intervalli sono più corti dei 32,4 ms di F, che lì salta un fotogramma. È innocuo. I valori di F non cambiano, e il rapporto dice quanti fotogrammi S salta così.

## 3. Video in verticale, con la rotazione scritta nel file

I due video sono girati in verticale, non in orizzontale come chiedeva il foglio. **Restano:** la realtà aumentata si usa anche così, e toglierli dopo averli visti sarebbe una scelta sui dati. Il rapporto lo dice.

I file sono memorizzati a 1280 × 720 con una rotazione di −90°. `width` e `height` di `ffprobe` la ignorano, e un lettore che li usa schiaccia l'immagine. Nella parte B:

- la dimensione del video è quella mostrata, **720 × 1280**, ed è questa che chiede ora il controllo "1280 × 720 a 30 fps";
- la dimensione elaborata è il `fitSize` della pagina di 720 × 1280 nel riquadro 480 × 360: **203 × 360**. Nella definizione dell'errore in vista, quindi, P = 203 e Q = 360, non 480 e 270;
- anche SIFT legge i fotogrammi diritti, e la sua dimensione e la sua scala seguono quella del video;
- gli originali si leggono come sono, senza ricodificarli;
- prima che un braccio giri, un fotogramma elaborato di ogni video si salva come figura e si guarda.

**Aggiunta mia, non una decisione del maintainer: una conseguenza da vedere prima dei risultati.** La soglia di una posa sbagliata resta 5 px del fotogramma elaborato, come nel file fissato. A 203 × 360 sono 17,8 px del video originale; a 480 × 270 sarebbero stati 13,3. In verticale la soglia è quindi un terzo più larga rispetto all'immagine.

## 4. Gli script (aggiunta mia)

Cambiano `common.mjs` (la dimensione mostrata), `s2-sift.py` (rifiuta una dimensione che non è quella decodificata) e `r1-read.mjs` (punti 1 e 2). Non cambiano `a6-second-try.mjs`, `rule.mjs` e `c2-audit.mjs`. Le versioni della prova sono in `before-nota-1/`.
