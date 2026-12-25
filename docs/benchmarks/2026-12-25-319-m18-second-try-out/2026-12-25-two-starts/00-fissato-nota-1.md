# Nota 1 a `00-fissato.md` (25 dicembre 2026, dopo la prova dell'imbragatura, prima del giro completo)

`00-fissato.md` non cambia (SHA-256 `b34be2ae…96a8`, registrato alle 07:03Z). Questa nota aggiunge tre bracci **accanto**, che non decidono nulla, e dice che cosa avevo visto quando l'ho scritta.

## Che cosa avevo visto

Un solo giro di prova dell'imbragatura: `pinball-bench-table`, D15, seme 1, bracci S, Z, W, B e Z0. Niente altro.

- S attraverso la sovrascrittura è uguale a `replayRun`, 702 record su 702.
- **S e Z0 ridanno le cifre della chat:** quota `TRACK` 85,90% e 87,34% (chat: 85,9% e 87,3%); perdite tenute non a cavallo, giri 1–4, 6 → 0 (chat: 6 → 0).
- **Con l'addebito Z scende sotto S:** 84,35% contro 85,90% sui giri 1–4 (W e B uguali a Z).
- **La causa che vedo nelle righe:** a ogni inizio di giro il passo a cavallo è rifiutato da tutte e due le partenze (il video salta dall'ultimo fotogramma al primo). In Z quel fotogramma costa 133,6 ms invece di 118,6, cioè un fotogramma in più a 30 fps, e da lì Z elabora l'altra metà dei fotogrammi per il resto del giro. Il salto è del replay, non di un tablet.

## Che cosa aggiungo, accanto

La regola si legge come fissata: i passi a cavallo restano dentro e la seconda partenza eseguita lì si addebita. **L'esito della regola è quello.** Accanto, per dire se cambierebbe e quanto pesa lo sfasamento:

- **Zx e Wx:** come Z e W, ma su un passo a cavallo del giro la seconda partenza non si esegue (e non si addebita). Stessi video, ritmi e semi di Z e W. Per loro rifaccio le tre parti della regola e dico se l'esito sarebbe diverso.
- **Sp:** il tracker spedito, con un `stepMs` in più addebitato su ogni passo tenuto a cavallo che rifiuta, senza eseguire nulla. È lo sfasamento di Z all'inizio del giro e niente altro. La differenza fra Sp e S dice di quanto si muove la quota `TRACK` per un ritardo di 15 o 25 ms: il rumore dello strumento, da mettere accanto alla soglia di 1 punto.

**Il verso della correzione:** sul solo punto visto, Zx e Wx possono solo aiutare l'idea rispetto a Z e W. Per questo non decidono: la risposta del rapporto è quella della regola fissata, e questi stanno accanto.

**Il controllo fatale 2 per i nuovi bracci:** per Zx e Wx vale com'è scritto, e in più nessuna seconda partenza su un passo a cavallo. Per Sp, che non esegue seconde partenze, la prima differenza da S deve stare sul fotogramma dopo un addebito, diverso perché è un altro fotogramma del video.

**Il controllo fatale 1** resta al seme 1, come dice il compito; per gli altri semi S è confrontato con le righe salvate da M17 dove M17 le ha (`exit`, `exit-board`, `pinball-bench`, D15 e D25).
