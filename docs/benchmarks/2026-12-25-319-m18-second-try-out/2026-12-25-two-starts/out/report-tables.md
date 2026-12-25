### 6.1 La regola, parte per parte

| braccio | ritmo | guadagno | sicurezza | costo | tutte e tre |
| --- | --- | --- | --- | --- | --- |
| **Z** | D15 | no (0 video su 6) | no (3 coppie) | sì (2,91) | no |
| **Z** | D25 | sì (2 video su 6) | no (1 coppia) | sì (6,61) | no |
| **W** | D15 | no (0 video su 6) | no (2 coppie) | sì (5,31) | no |
| **W** | D25 | no (2 video su 6, 2 scendono) | no (1 coppia) | no (11,57) | no |
| _Zx, accanto_ | D15 | sì (3 video su 6) | no (4 coppie) | sì (2,46) | no |
| _Zx, accanto_ | D25 | sì (2 video su 6) | no (1 coppia) | sì (5,79) | no |
| _Wx, accanto_ | D15 | sì (2 video su 6) | no (1 coppia) | sì (3,00) | no |
| _Wx, accanto_ | D25 | no (2 video su 6, 2 scendono) | sì | no (10,74) | no |

Guadagno: video dei sei con una mediana di almeno 1 punto, e video degli otto che scendono di più di 0,5. Sicurezza: coppie di video e seme in cui il braccio ha più fotogrammi con una posa lontana di S; le altre due condizioni valgono per tutti. Costo: il seme peggiore sui sei video. Zx e Wx sono Z e W senza la seconda partenza sui passi a cavallo del giro (nota 1): non decidono.

### 6.2 Il guadagno: quota `TRACK`, braccio meno S sullo stesso seme

Mediana degli 8 semi, in punti; per Z e W anche il seme peggiore. La quota di S è la mediana dei semi, in percento.

| D15 | quota di S | Z | Z, seme peggiore | W | W, seme peggiore | _Zx_ | _Wx_ | _Sp_ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `pinball-bench` | 76,95 | +0,99 | −3,15 | +0,15 | −3,99 | **+1,33** | +0,52 | −0,12 |
| `pinball-bench-table` | 84,66 | +0,43 | −1,55 | +0,43 | −1,55 | **+1,71** | **+1,71** | −0,84 |
| `pinball-fast` | 93,60 | +0,96 | +0,96 | +0,96 | +0,96 | **+1,22** | **+1,22** | +0,06 |
| `pinball-fast-locked` | 97,39 | +0,11 | +0,11 | +0,11 | +0,11 | +0,11 | +0,11 | +0,11 |
| `pinball-distance` | 99,59 | +0,27 | +0,27 | +0,27 | +0,27 | +0,27 | +0,27 | −0,41 |
| `pinball-edge` | 99,29 | +0,18 | +0,18 | +0,18 | +0,18 | +0,53 | +0,53 | −0,81 |
| `exit` | 96,98 | +0,05 | −1,74 | +0,05 | −1,74 | +0,05 | +0,05 | 0,00 |
| `exit-board` | 99,18 | +0,41 | +0,41 | +0,41 | +0,41 | +0,41 | +0,41 | 0,00 |

| D25 | quota di S | Z | Z, seme peggiore | W | W, seme peggiore | _Zx_ | _Wx_ | _Sp_ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `pinball-bench` | 53,81 | **+8,09** | +6,33 | **+8,09** | +6,33 | **+8,09** | **+8,09** | 0,00 |
| `pinball-bench-table` | 84,66 | **+1,12** | −0,12 | **+1,67** | −1,20 | **+1,93** | **+1,20** | −0,84 |
| `pinball-fast` | 93,60 | +0,68 | +0,67 | +0,68 | +0,67 | +0,94 | +0,94 | +0,06 |
| `pinball-fast-locked` | 97,39 | +0,11 | +0,11 | +0,11 | +0,11 | +0,11 | +0,11 | +0,11 |
| `pinball-distance` | 99,59 | +0,27 | +0,27 | +0,27 | +0,27 | +0,27 | +0,27 | −0,41 |
| `pinball-edge` | 99,29 | +0,18 | +0,18 | +0,18 | +0,18 | +0,18 | +0,18 | −0,81 |
| `exit` | 96,98 | +0,05 | −1,74 | **−10,53** | −10,68 | +0,05 | **−10,53** | 0,00 |
| `exit-board` | 99,18 | +0,41 | +0,41 | **−7,29** | −7,29 | +0,41 | **−7,29** | 0,00 |

In grassetto le mediane che contano per la regola: almeno 1 punto sui sei video, o sotto −0,5 sugli otto. Sp è il tracker spedito con un passo in più addebitato a ogni passo a cavallo del giro che rifiuta: non prova nessuna seconda partenza, e misura di quanto la quota si muove per quel solo ritardo.
Per seme Sp va da −4,25 a +4,69 su `pinball-bench` a D15, da −2,56 a +0,43 su `pinball-bench-table`, da −3,44 a +8,17 su `exit-board`. Su `pinball-tilt-sweep` (seme 1) Sp perde 3,92 punti su D15 e 3,92 su D25; Z ne perde 3,92 su D15 e 0,48 su D25.
Se "nessuno degli 8" si leggesse sui semi e non sui video, il guadagno non varrebbe nemmeno per Z su D25: `exit`, seme 8, scende di 1,74 punti (coppie di video e seme sotto −0,5: Z 5 su D15 e 1 su D25).
Con l'acquisizione di 41 ms su `pinball-bench-table`: Z +1,02 su D15 e +1,77 su D25; W +1,34 e +1,27.

Accanto, senza i fotogrammi il cui passo è a cavallo del giro (`out/gain-without-cross.txt`): le mediane si spostano di al più 0,04 punti; quella di Z su `pinball-bench` a D15 passa da +0,990 a +0,995, ancora sotto 1 punto. L'esito del guadagno è lo stesso in tutte e quattro le celle.

Accanto, senza decidere: lo stesso braccio contro Sp sullo stesso seme, cioè contro il tracker spedito con lo stesso ritardo a fine giro. Mediana degli 8 semi, e fra parentesi quadre il seme più basso e il più alto.

| braccio meno Sp | Z, D15 | Z, D25 | W, D15 | W, D25 |
| --- | ---: | ---: | ---: | ---: |
| `pinball-bench` | +1,11 [+1,01 .. +5,74] | +8,09 [+6,33 .. +10,82] | +0,26 [−0,16 .. +4,56] | +8,09 [+6,33 .. +10,82] |
| `pinball-bench-table` | +1,01 [+0,98 .. +2,99] | +2,20 [+0,95 .. +3,85] | +1,01 [+0,98 .. +2,99] | +2,67 [+0,74 .. +6,50] |
| `pinball-fast` | +0,97 [+0,84 .. +1,35] | +0,68 [+0,55 .. +1,07] | +0,97 [+0,84 .. +1,35] | +0,68 [+0,55 .. +1,07] |
| `pinball-fast-locked` | 0,00 [0,00 .. 0,00] | 0,00 [0,00 .. 0,00] | 0,00 [0,00 .. 0,00] | 0,00 [0,00 .. 0,00] |
| `pinball-distance` | +0,68 [+0,68 .. +0,68] | +0,68 [+0,68 .. +0,68] | +0,68 [+0,68 .. +0,68] | +0,68 [+0,68 .. +0,68] |
| `pinball-edge` | +0,99 [+0,99 .. +1,08] | +0,99 [+0,99 .. +1,08] | +0,99 [+0,99 .. +1,08] | +0,99 [+0,99 .. +1,08] |
| `exit` | +0,05 [−1,74 .. +0,10] | +0,05 [−1,74 .. +0,10] | +0,05 [−1,74 .. +0,10] | −10,53 [−10,68 .. −10,45] |
| `exit-board` | +0,62 [+0,41 .. +7,54] | +0,62 [+0,41 .. +7,54] | +0,62 [+0,41 .. +7,54] | −5,56 [−7,28 .. +6,17] |

Contro Sp la mediana di Z è ad almeno 1 punto su 2 dei sei video a D15 e su 2 a D25; quella di W su 1 e su 2. Le cadute di W su D25 restano anche contro Sp: `exit` −10,53, `exit-board` −5,56. La regola confronta con S, non con Sp.
Per S, D15 e D25 danno gli stessi conteggi con ogni seme su 7 degli otto video (tutti tranne `pinball-bench`): lì i due ritmi differiscono solo per il tempo addebitato a una seconda partenza.

### 6.3 L'aggancio con Z

Perdite di un aggancio in corso, seconde partenze e agganci salvati, senza i passi a cavallo del giro. Totali su 8 semi e 4 giri; fra parentesi quadre i fotogrammi distinti del video. Durata: mediana di un aggancio salvato.

| D15 | perdite, S → Z | seconde partenze: eseguite / accettate | agganci salvati | durata |
| --- | ---: | ---: | ---: | ---: |
| `pinball-bench` | 48 → 36 [3 → 2] | 108 / 72 [5 / 3] | 72 [3] | 0,06 s |
| `pinball-bench-table` | 52 → 0 [6 → 0] | 36 / 36 [3 / 3] | 36 [3] | 4,20 s |
| `pinball-fast` | 260 → 160 [9 → 5] | 256 / 96 [9 / 4] | 96 [4] | 1,13 s |
| `pinball-fast-locked` | 48 → 32 [3 → 2] | 48 / 16 [3 / 1] | 16 [1] | 1 fotogramma |
| `pinball-distance` | 64 → 0 [2 → 0] | 112 / 112 [7 / 7] | 112 [7] | 37,19 s |
| `pinball-edge` | 64 → 32 [2 → 1] | 64 / 32 [2 / 1] | 32 [1] | 24,73 s |
| `exit` | 88 → 100 [6 → 9] | 100 / 0 [9 / 0] | 0 [0] | – |
| `exit-board` | 32 → 0 [1 → 0] | 32 / 32 [2 / 2] | 32 [2] | 7,90 s |
| **gli otto** | **656 → 360** [32 → 19] | 756 / 396 [40 / 21] | 396 [21] |  |

| D25 | perdite, S → Z | seconde partenze: eseguite / accettate | agganci salvati | durata |
| --- | ---: | ---: | ---: | ---: |
| `pinball-bench` | 188 → 48 [12 → 3] | 204 / 156 [13 / 10] | 156 [10] | 1,53 s |
| `pinball-bench-table` | 52 → 0 [6 → 0] | 44 / 44 [4 / 4] | 44 [4] | 4,30 s |
| `pinball-fast` | 260 → 192 [9 → 6] | 336 / 144 [12 / 6] | 144 [6] | 0,97 s |
| `pinball-fast-locked` | 48 → 32 [3 → 1] | 64 / 32 [2 / 1] | 32 [1] | 1 fotogramma |
| `pinball-distance` | 64 → 0 [2 → 0] | 96 / 96 [3 / 3] | 96 [3] | 26,93 s |
| `pinball-edge` | 64 → 32 [2 → 1] | 96 / 64 [3 / 2] | 64 [2] | 17,61 s |
| `exit` | 88 → 100 [6 → 9] | 100 / 0 [9 / 0] | 0 [0] | – |
| `exit-board` | 32 → 0 [1 → 0] | 32 / 32 [1 / 1] | 32 [1] | 7,90 s |
| **gli otto** | **796 → 404** [41 → 20] | 972 / 568 [47 / 27] | 568 [27] |  |

Delle perdite di S, una rilevazione sullo stesso fotogramma ne ripara 622 su 656 su D15 e 762 su 796 su D25. Su `pinball-bench` a D15 36 agganci salvati su 72 durano un solo fotogramma. Per Z, su D15 e D25 negli otto video, nessuna seconda partenza a cavallo del giro è accettata (0 su 434); per W lo sono su `exit` (70 su 70).
Con i passi a cavallo del giro, che la definizione di perdita tenuta comprende, le perdite sono 864 per S e 584 per Z su D15, 990 e 614 su D25: di queste, a cavallo del giro, 208 per S e 224 per Z su D15, 194 e 210 su D25 (la differenza fra i due bracci è su `pinball-fast-locked`); di questi totali non do i fotogrammi distinti. Su `exit` nessun passo a cavallo del giro è una perdita, in nessuno dei due bracci e ritmi.
Per W, sugli otto video e senza i passi a cavallo del giro: perdite 656 → 360 [32 → 19] su D15 e 796 → 564 [41 → 25] su D25; seconde partenze eseguite / accettate 7052 / 6134 e 4844 / 3688. Video per video, e per B e per ogni fotogramma, in `out/tables.txt`, sezione 1.

Sulle 16 righe di video e ritmo, Z ha meno fotogrammi con una posa da rilevazione di S in 13 e più in 3 (`pinball-bench-table` D15, `exit` D15, `exit` D25); più fotogrammi senza posa in 1 (`pinball-bench-table` D15).

Fotogrammi senza posa, e con una posa da rilevazione, in percento dei fotogrammi elaborati (mediana dei semi):

| video, ritmo | senza posa, S | senza posa, Z | da rilevazione, S | da rilevazione, Z |
| --- | ---: | ---: | ---: | ---: |
| `pinball-bench`, D15 | 13,97 | 13,59 | 8,83 | 7,52 |
| `pinball-bench`, D25 | 25,23 | 24,03 | 21,19 | 13,97 |
| `pinball-bench-table`, D15 | 11,59 | 12,17 | 3,02 | 3,45 |
| `pinball-bench-table`, D25 | 11,59 | 11,19 | 3,02 | 2,37 |
| `pinball-fast`, D15 | 0,00 | 0,00 | 6,40 | 5,44 |
| `exit`, D15 | 0,97 | 0,88 | 2,04 | 2,14 |
| `exit-board`, D15 | 0,00 | 0,00 | 0,82 | 0,41 |

### 6.4 Le pose lontane

Fotogrammi distinti con una posa accettata lontana almeno 11,11 px del target dalla stima SIFT, per seme (semi 1–8; i video tranquilli hanno il solo seme 1).

| video, ritmo | S | Z | W |
| --- | --- | --- | --- |
| `pinball-bench`, D15 | 1 2 1 2 1 3 2 1 | 1 1 **2** 1 **3** 2 1 1 | 0 0 0 0 **2** 0 0 0 |
| `pinball-bench`, D25 | 1 0 0 0 1 1 0 1 | 1 0 0 0 1 1 0 1 | 0 0 0 0 0 0 0 0 |
| `pinball-bench-table`, D15 | 0 0 1 1 0 0 0 0 | 0 0 0 0 0 0 0 0 | 0 0 0 0 0 0 0 0 |
| `pinball-bench-table`, D25 | 0 0 1 1 0 0 0 0 | 0 0 0 0 0 0 0 0 | 0 0 0 0 0 0 0 0 |
| `exit`, D15 | 4 4 4 5 4 4 4 4 | 4 4 4 2 4 **6** 4 4 | 4 4 4 2 4 **6** 4 4 |
| `exit`, D25 | 4 4 4 5 4 4 4 4 | 4 4 4 2 4 **6** 4 4 | 3 3 3 4 3 3 3 3 |
| `pinball-tilt-sweep`, D15 | 2 | 2 | 2 |
| `pinball-tilt-sweep`, D25 | 2 | 2 | **3** |

In grassetto le coppie in cui il braccio ne ha più di S: sono quelle che fanno cadere la sicurezza. Sugli altri video nessuna posa lontana in S, Z e W. Nessuna posa è rimasta senza stima. Sommando semi e ritmi, i passi lontani sono 356 per S, 312 per Z e 244 per W.

Su `exit-board` decide il riferimento di M17; accanto, con la stima SIFT, le pose lontane di S, Z e W su D15 e D25 sono 0.

Accanto, e senza decidere: le pose **da rilevazione** lontane dalla stima. Il rilevatore è lo stesso in tutti i bracci, ma i bracci cambiano quali fotogrammi vanno alla rilevazione. Passi sommati sui semi, e fra parentesi quadre i fotogrammi distinti.

| video | S, D15 | Z, D15 | W, D15 | S, D25 | Z, D25 | W, D25 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `pinball-bench` | 72 [13] | 112 [7] | 112 [7] | 138 [15] | 138 [15] | 138 [15] |
| `pinball-bench-table` | 70 [18] | 96 [12] | 96 [12] | 70 [18] | 82 [19] | 64 [11] |
| `pinball-fast` | 0 [0] | 20 [3] | 20 [3] | 0 [0] | 20 [3] | 20 [3] |
| `pinball-edge` | 4 [1] | 0 [0] | 0 [0] | 4 [1] | 0 [0] | 0 [0] |
| `exit` | 444 [28] | 408 [44] | 408 [44] | 444 [28] | 408 [44] | 844 [51] |
| `exit-board` | 84 [13] | 0 [0] | 0 [0] | 84 [13] | 0 [0] | 216 [12] |
| `pinball-tilt-sweep` | 16 [4] | 60 [15] | 60 [15] | 16 [4] | 20 [5] | 68 [17] |
| **tutti i video** | **690** | **696** | **696** | **756** | **668** | **1350** |

Per confronto, Sp (lo stesso ritardo a fine giro e nessuna seconda partenza) ne ha 828 su D15 e 838 su D25: anche questo conteggio si muove per il solo ritardo.

Quali fotogrammi: quelli lontani in S che il braccio non ha sullo stesso seme (evitati) e quelli del braccio che S non ha (nuovi).

| video, ritmo | Z: evitati | Z: nuovi | W: evitati | W: nuovi |
| --- | --- | --- | --- | --- |
| `pinball-bench`, D15 | 90 91 | 91 92 | 90 91 191 | 91 92 |
| `pinball-bench`, D25 | – | – | 271 | – |
| `pinball-bench-table`, D15 | 60 64 | – | 60 64 | – |
| `pinball-bench-table`, D25 | 60 64 | – | 60 64 | – |
| `exit`, D15 | 772 774 778 782 1636 | 773 779 | 772 774 778 782 1636 | 773 779 780 |
| `exit`, D25 | 772 774 778 782 1636 | 773 779 | 774 782 | 766 |
| `pinball-tilt-sweep`, D15 | 25 | 3 | 25 | 3 |
| `pinball-tilt-sweep`, D25 | 25 | 3 | 25 | 4 28 |

Le due pose lontane di S su `pinball-bench-table` (fotogrammi 60 e 64) non compaiono in Z né in W. Restano però in Zx e Wx su D15 e in Wx su D25, cioè senza la seconda partenza a fine giro: a toglierle può essere lo spostamento a fine giro e non la seconda partenza.

Le pose lontane che una seconda partenza ha dato essa stessa (un aggancio salvato, o una posa che sostituisce quella spedita), su D15 e D25:

| video, ritmo, braccio | fotogrammi | semi | px del target | px in vista | inlier | a cavallo del giro |
| --- | --- | --- | --- | --- | --- | --- |
| `exit`, D15, W, sostituita | 780 | 1 2 3 5 6 7 8 | 13,0 | 0,77 | 10 | no |
| `pinball-bench`, D15, W, salvato | 92 | 5 | 13,8 | 2,29 | 11 | no |
| `pinball-bench`, D15, Z, salvato | 92 | 5 | 13,8 | 2,29 | 11 | no |
| `pinball-tilt-sweep`, D15, W, salvato | 3 | 1 | 20,5 | 3,20 | 8 | sì |
| `pinball-tilt-sweep`, D15, Z, salvato | 3 | 1 | 20,5 | 3,20 | 8 | sì |
| `pinball-tilt-sweep`, D25, Z, salvato | 3 | 1 | 20,5 | 3,20 | 8 | sì |

Con la misura della regola queste pose sono lontane: da 13,0 a 20,5 px del target. In vista, cioè sui centri della griglia dentro l'inquadratura (una misura che sta accanto: la regola non la fissa per le pose), sbagliano fra 0,77 e 3,20 px; le pose lontane di S, su D15 e D25, fra 0,61 e 24,62 px. In tutti i bracci e i ritmi le pose lontane date da una seconda partenza vanno da 0,55 a 3,44 px in vista.

Le coppie di video e seme che fanno cadere la sicurezza, e di che cosa sono fatte: fotogrammi distinti e passi lontani, braccio contro S; e quanti passi lontani del braccio vengono da una seconda partenza, quanti dall'aggancio che segue.

| braccio, ritmo, video, seme | fotogrammi distinti | passi lontani | da una seconda partenza | dall'aggancio che segue |
| --- | --- | --- | --- | --- |
| Z, D15, `pinball-bench`, 3 | 2 contro 1 | 8 contro 4 | 0 | 8 |
| Z, D15, `pinball-bench`, 5 | 3 contro 1 | 12 contro 4 | 4 | 8 |
| Z, D15, `exit`, 6 | 6 contro 4 | 12 contro 16 | 0 | 12 |
| Z, D25, `exit`, 6 | 6 contro 4 | 12 contro 16 | 0 | 12 |
| W, D15, `pinball-bench`, 5 | 2 contro 1 | 8 contro 4 | 4 | 4 |
| W, D15, `exit`, 6 | 6 contro 4 | 12 contro 16 | 2 | 10 |
| W, D25, `pinball-tilt-sweep`, 1 | 3 contro 2 | 12 contro 8 | 0 | 12 |

La stessa condizione applicata a Sp, che non prova nessuna seconda partenza: Sp ha più fotogrammi lontani di S in 2 coppie su D15 (`pinball-bench` seme 3, `pinball-bench` seme 5) e in 0 su D25.
Senza i passi a cavallo del giro le coppie sono 3 e 1 per Z su D15 e D25, 2 e 0 per W. La sicurezza varrebbe allora per W su D25, dove però mancano comunque il guadagno e il costo. L'esito della regola non cambierebbe: nessun braccio rispetterebbe le tre parti sui due ritmi.
Sull'unione degli 8 semi, al posto di ogni seme, il braccio ha più fotogrammi lontani di S su questi video. Z su D15: `exit`; Z su D25: `exit`; W su D15: `exit`; W su D25: `pinball-tilt-sweep`.

**`exit-board` contro il riferimento di M17:** passi grandi 0, in ogni braccio, ritmo e seme. Su D15 e D25 l'errore massimo è 4,65 px del target per S, 5,69 per Z e 5,69 per W (limite 11,11). I passi non decisi, cioè più vicini al limite dell'errore proprio del riferimento, sono tutti sotto il limite: 160 per S, 160 per Z, 176 per W su D15 e 128 su D25.

### 6.5 Perché i passi falliscono: le perdite tenute di S

Perdite, e fra parentesi coppie distinte di video e fotogramma; senza i passi a cavallo del giro. Errore di una partenza: contro la stima SIFT, sui centri della griglia in vista. Portata: 4 px.

|  | ogni fotogramma, seme 1 | D15, semi 1–8 | D25, semi 1–8 |
| --- | ---: | ---: | ---: |
| perdite | 120 (30) | 660 (33) | 800 (42) |
| colpa della previsione: previsione oltre 4 px, ultima posa entro | 8 (2) | 48 (2) | 64 (4) |
| tutte e due entro 4 px | 88 (22) | 514 (26) | 574 (29) |
| tutte e due oltre | 12 (3) | 2 (1) | 66 (5) |
| previsione entro, ultima posa oltre | 12 (3) | 96 (4) | 96 (4) |
| l'ultima posa è la più vicina | 40 (10) | 404 (24) | 512 (31) |
| la seconda partenza dallo stato di S è accettata | 40 (10) | 406 (19) | 502 (26) |
| tutte e due: ultima posa più vicina e seconda partenza accettata | 12 (3) | 310 (16) | 406 (23) |
| ultima posa più vicina, ma seconda partenza rifiutata | 28 | 94 | 106 |
| seconda partenza accettata, ma la più vicina era la previsione | 28 | 96 | 96 |
| dentro il caso "tutte e due entro 4 px": ultima posa più vicina / seconda accettata | 28 / 36 | 354 / 358 | 398 / 406 |
| seconda partenza accettata: nella colpa della previsione / con la previsione entro e l'ultima posa oltre | 4 su 8 / 0 su 12 | 48 su 48 / 0 su 96 | 64 su 64 / 0 su 96 |

A cavallo del giro (ogni fotogramma, D15, D25): 40 (10), 216 (10), 202 (10) perdite, con le due partenze oltre 4 px in 36, 212, 198; la seconda partenza è accettata in 4 (`exit`), 4 (`pinball-tilt-sweep`), 4 (`pinball-tilt-sweep`), con una posa lontana in 0, 4, 4.
Su D15: `exit` 88 perdite su 6 fotogrammi distinti, la seconda partenza accettata in 0; su ogni fotogramma 20 perdite su 5 fotogrammi distinti, accettata in 4. Previsione entro e ultima posa oltre: 64 perdite di `pinball-fast` e 32 di `pinball-fast-locked`, su 4 fotogrammi distinti in tutto.
Sull'intera griglia, al posto dei soli centri in vista (ogni fotogramma, D15, D25): l'ultima posa resta la più vicina in 40, 404, 512 perdite, ma le classi cambiano. La colpa della previsione sarebbe 16 (4), 104 (7), 120 (9), con la seconda partenza accettata in 4, 48, 64; tutte e due entro 4 px 76 (19), 458 (21), 518 (24); tutte e due oltre 16 (4), 2 (1), 66 (5); previsione entro e ultima posa oltre 12 (3), 96 (4), 96 (4). Le perdite che cambiano classe sono tutte di `exit`, dove il poster è in vista solo in parte.
Delle seconde partenze accettate dallo stato di S, danno una posa lontana dalla stima 0 (0), 12 (1), 0 (0).
Le 660 perdite di D15 sono le 656 degli otto video (tabella 6.3) più 4 di `pinball-tilt-sweep`.

I fotogrammi 191 e 271 di `pinball-bench` nel braccio S (passi accettati): le due partenze contro la stima SIFT.

| fotogramma, ritmo | semi | previsione, px | ultima posa, px | passo spedito: inlier, px del target | seconda partenza: inlier, px del target |
| --- | --- | --- | --- | --- | --- |
| 191, ogni fotogramma | 1 | 3,97 | 0,38 | 8; 85,8 | 27; 1,7 |
| 191, D15 | 1 2 3 4 5 6 7 8 | 3,97 | 0,38 | 8; 85,8 | 27; 1,7 |
| 271, ogni fotogramma | 1 | 0,78 | 0,43 | 38; 0,3 | non provata |
| 271, D15 | 1 2 3 4 5 6 7 8 | 0,78 | 0,43 | 38; 0,3 | non provata |
| 271, D25 | 1 5 6 8 | 4,39 | 0,67 | 8; 63,1 | 38; 0,3 |

### 6.6 Il costo

Seconde partenze ogni 100 fotogrammi elaborati, seme peggiore; fra parentesi il massimo in un secondo.

| video | Z, D15 | Z, D25 | W, D15 | W, D25 |
| --- | ---: | ---: | ---: | ---: |
| `pinball-bench` | 2,91 (3) | 6,61 (3) | 5,31 (6) | **11,57** (5) |
| `pinball-bench-table` | 2,56 (1) | 2,59 (2) | 3,48 (1) | 6,03 (3) |
| `pinball-fast` | 2,13 (3) | 2,86 (4) | 2,13 (3) | 2,86 (4) |
| `pinball-fast-locked` | 0,57 (2) | 0,68 (2) | 0,57 (2) | 0,68 (2) |
| `pinball-distance` | 0,61 (2) | 0,54 (1) | 1,01 (3) | 1,08 (2) |
| `pinball-edge` | 0,53 (1) | 0,71 (1) | 0,53 (1) | 0,71 (1) |
| _`exit`, non decide_ | 0,40 (3) | 0,40 (3) | 15,09 (16) | 10,79 (11) |
| _`exit-board`, non decide_ | 0,82 (1) | 0,82 (1) | 17,66 (16) | 14,22 (11) |

Accanto, sui sei video: con la mediana dei semi al posto del seme peggiore, sopra 10 resta W su `pinball-bench` a D25 (11,07); senza le seconde partenze sui passi a cavallo del giro, resta W su `pinball-bench` a D25 (10,74). L'esito del costo non cambia in nessuno dei due modi.

**Tempi sul desktop,** un processo alla volta, braccio B, ogni fotogramma, seme 1, 43827 passi tenuti su tutti e sei i giri (l'unica cifra delle tabelle da 6.1 a 6.8 che non è sui giri 1–4): un passo solo 3,497 ms in mediana e 4,875 al 95° percentile; con la seconda partenza 7,395 e 10,971. Rapporti 2,11 e 2,25.

**B non è un tetto sui ritmi del tablet:** su `pinball-bench` a D15 la sua quota è 14,64 punti sotto quella di S (seme 1); su ogni fotogramma, dove nulla si addebita, è 1,34 sopra, come Z e W.

### 6.7 I fotogrammi specchiati

Da ogni stato tenuto di S (ogni fotogramma, seme 1, gli otto video, giri 1–4), le due partenze sul fotogramma specchiato: 29184 stati, 7296 fotogrammi distinti. Accettazioni della partenza spedita 0, della seconda 0, della seconda dove la spedita è rifiutata 0. Sui soli stati in cui il braccio la eseguirebbe: Z in 29184 stati su 29184, W in 29184, perché la partenza spedita non è mai accettata; le accettazioni sono le stesse, 0. Il test passa ma mostra poco.

### 6.8 Contro la prova della chat (D15, seme 1, senza addebito)

| video | S | Z senza addebito | perdite, S → Z | Z con l'addebito |
| --- | ---: | ---: | ---: | ---: |
| `pinball-bench` | 76,24 | 79,72 | 4 → 4 | 77,23 |
| `pinball-bench-table` | 85,90 | 87,34 | 6 → 0 | 84,35 |
| `pinball-fast` | 93,35 | 94,60 | 36 → 16 | 94,56 |
| `pinball-fast-locked` | 97,39 | 97,51 | 6 → 4 | 97,50 |
| `pinball-distance` | 99,59 | 99,87 | 8 → 0 | 99,87 |
| `pinball-edge` | 99,29 | 99,82 | 8 → 0 | 99,47 |

**Le prime tre colonne sono quelle della chat,** al decimo di punto e alla perdita. Le mie cifre differiscono dalle sue solo per l'addebito.

