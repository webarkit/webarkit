# Fissato prima dei giri: una seconda partenza per i passi tenuti (25 dicembre 2026)

Scritto prima che un tracker girasse in questa sessione. `a5-starts.mjs` ne stampa lo SHA-256 all'avvio e non parte senza. Se dopo si scopre un buco, si aggiunge una nota datata che dice che cosa si era già visto: questo testo non si modifica.

**Base:** `d294870` (`origin/dev`), worktree `D:/kalwalt-github/webarkit-wt/two-starts`, Node v24.21.0, ffmpeg 9.0.2, Python 3.12.10 con NumPy 2.5.3 e OpenCV 5.0.0. Niente sotto `packages/`, `examples/`, `scripts/` o `docs/` cambia.

## 1. Il testo del compito, copiato

### La domanda

> **If a held step may also start from the last pose, how many locks and wrong poses does it save, does it accept new wrong ones, and what does it cost?**

### I bracci

> All act **only on held steps** (`lock.previous !== null`), by overriding one `NftTracker` instance's `step`. The second start is `trackFrame(frame, track, null, lock.current, …)` with the shipped options, on the same frame. A pose it gives sets the lock as the shipped step does: `previous` is the old `current`.
>
> | arm   | the second start runs                                                  | which pose is kept                                           |
> | ----- | ---------------------------------------------------------------------- | ------------------------------------------------------------ |
> | **S** | never: the shipped tracker                                             | –                                                            |
> | **Z** | when the shipped step is refused                                       | the second, if accepted                                      |
> | **W** | when the shipped step is refused, or accepted with 13 inliers or fewer | the accepted one with more inliers; the shipped one on a tie |
> | **B** | always                                                                 | as W                                                         |
>
> **B is a ceiling, not a candidate:** it doubles every step. The 13 is #316's number, taken before this check; do not tune it.
>
> **The second start costs time.** On a device schedule charge one more `stepMs` for each second start that ran, as M11's `leverRun` charges its extra step (`docs/benchmarks/2026-11-14-272-stage1-probe.mjs`). Without the charge an arm wins by skipping fewer frames.

### I video e i giri

> - **Six clips with losses or fast motion:** `pinball-bench`, `pinball-bench-table`, `pinball-fast`, `pinball-fast-locked`, `pinball-distance`, `pinball-edge`.
> - **Two exit clips:** `exit.mp4` and `exit-board.mp4` in `D:/kalwalt-github/media-originals/tab9-2026-12-24/`. Their SHA-256 are in `docs/benchmarks/2026-12-24-316-m17-exit-readings.md`; check them first.
> - **Four quiet clips, seed 1 only:** `pinball-static`, `pinball-tilt-cross`, `pinball-tilt-mid`, `pinball-tilt-sweep`.
>
> **Schedules:** D15 and D25 as in M17's second reading (`stepMs` 15 and 25, acquisition 20.4, detection 83.2), seeds 1 to 8, for S, Z and W. Every frame, seed 1, for all four arms. B on D15 and D25 with seed 1 only. Six loops, loops 1 to 4 counted, RANSAC seeded per frame.

### I controlli fatali

> 1. **Arm S, through the same override, equals the plain tracker's replay** frame for frame, for each clip and schedule at seed 1. On `exit` and `exit-board` it also gives M17's own counts at seed 1.
> 2. **Each arm's first difference from S** is on a held step where its second start ran, or follows from the time charged for one.
> 3. No read of the global `Math.random` in a seeded run.

### Che cosa contare

> **Loops repeat the same frames,** so give every count as distinct frames too, beside the total.
>
> 1. **The lock.** For each clip, schedule and arm: the share of processed frames in `TRACK` (median and range of the seeds, and the difference from S on the same seed), the held steps refused, the second starts run and how many were accepted, and how long the locks saved last.
> 2. **Why the steps fail.** For each held loss of S, and for `pinball-bench` frames 191 and 271: the error of the prediction and of the last pose against a SIFT estimate of that frame, and which of the two is nearer. Say how many losses are the prediction's fault and how many are not.
> 3. **Wrong poses.**
>     - On `exit-board`, every accepted step against M17's reference, `out/s3-reference.json` in `_reports/2026-12-24-316-exit-reading/`, with its primary reading: large at 11.11 target px or more, by more than the reference's own error.
>     - Elsewhere, every accepted pose that S does not have on that frame (a saved one, a replaced one, and the poses of the lock that follows until S is locked again), against a SIFT estimate of that frame. Far is 11.11 target px or more. This is an estimate, not a reference: look at a picture of each far one.
>     - The same for S's own accepted poses, so that the two are compared.
> 4. **A frame where every acceptance is wrong.** From each held state of arm S (`previous`, `current`; every frame, seed 1, the eight clips), run the shipped start and the second start on the next frame **mirrored left to right**. Count the acceptances of each. If both are 0, say that the test passes but shows little.
> 5. **The cost.** Second starts per 100 processed frames, for each clip, and the most in any one second of a clip. On this desktop, the time of a step alone and of a step with the second start, median and 95th percentile: a ratio, not the tablet's time.

### La regola

> **M18 opens if one arm, Z or W, meets all three on both D15 and D25:**
>
> 1. **Gain:** against S on the same seed, the `TRACK` share rises by at least 1 percentage point in the median of the 8 seeds on at least 2 of the 6 clips, and falls by more than 0.5 on none of the 8.
> 2. **Safety:** no large step on `exit-board`; no more far poses than S on any clip, in distinct frames; no more acceptances on the mirrored frames than the shipped start alone.
> 3. **Cost:** at most 10 second starts per 100 processed frames on each of the 6 clips. On the exit clips the cost is reported and decides nothing.
>
> If neither arm does, M18 does not open on this idea. Opening it adopts nothing: a Stage 1 with its own registration would follow, on frames not used here.

### Che cosa si era visto prima della regola

> **What was seen before this rule was written.** The chat ran a smoke test in its own workspace, at `d294870`, on Node v22: seed 1, every frame and D15, the six clips, **with no time charged** for the second start. So part 1 is known to hold there for Z on D15; the charge, D25, seeds 2 to 8, W, the exit clips and the mirrored frames were not run.
>
> | `TRACK` share, D15, seed 1 |     S |     Z | held losses, S → Z |
> | -------------------------- | ----: | ----: | -----------------: |
> | `pinball-bench`            | 76.2% | 79.7% |              4 → 4 |
> | `pinball-bench-table`      | 85.9% | 87.3% |              6 → 0 |
> | `pinball-fast`             | 93.3% | 94.6% |            36 → 16 |
> | `pinball-fast-locked`      | 97.4% | 97.5% |              6 → 4 |
> | `pinball-distance`         | 99.6% | 99.9% |              8 → 0 |
> | `pinball-edge`             | 99.3% | 99.8% |              8 → 0 |
>
> On `pinball-bench` frame 191, B gives a right pose and Z keeps the wrong one, because the shipped step is accepted there. **Compare your figures with these, do not adopt them.** If yours differ for a reason other than the charge, say why.

**Che cosa avevo visto io** quando ho scritto questo file: la tabella qui sopra; il record di M17 e i suoi file salvati (per il tracker spedito: i conteggi di `exit` ed `exit-board`, e le pose lontane di `pinball-bench` ai fotogrammi 191, 271, 90 e 91); il codice del passo. In questa sessione non avevo eseguito nessun tracker, né una stima SIFT.

## 2. Come la leggo, dove il testo lascia una scelta

### Le parole

- **Contati:** i giri 1–4 di sei (indici 0–5).
- **Fotogramma elaborato:** ogni fotogramma dato al tracker, comunque finisca.
- **Quota `TRACK`:** fotogrammi elaborati con stato `TRACK` ÷ fotogrammi elaborati, sui giri contati, tutti.
- **Passo tenuto:** un passo che parte con `lock.previous !== null`. **Perdita tenuta:** un passo tenuto da cui non esce nessuna posa (in S, lo spedito rifiutato; negli altri bracci, rifiutate tutte le partenze eseguite).
- **Seconda partenza accettata:** `trackFrame` dà `ok`. **Tenuta:** è la posa che il braccio usa.
- **Aggancio salvato:** un passo tenuto in cui lo spedito è rifiutato e la seconda partenza è accettata. **Quanto dura:** i fotogrammi elaborati di seguito in `TRACK` da quello (compreso) fino al primo non `TRACK` o alla fine del giro 5, e i secondi del video fra il primo e l'ultimo.
- **A cavallo del giro:** un passo la cui posa `previous` o `current` viene da prima del primo fotogramma del giro in corso.
- **Posa accettata:** un passo `TRACK` accettato. Le pose delle rilevazioni non cambiano fra i bracci; quelle lontane sono date accanto e non decidono.
- **Fotogrammi distinti:** per video e indice del fotogramma nel video. Ogni conteggio ha accanto i distinti.
- **Mediana di 8:** la media dei due valori centrali.

### Le distanze

- **Griglia:** i 64 centri della griglia 8 × 8 del target (512 × 640 px), come in M17.
- **`e` di una posa:** la radice della media, sulla griglia, del quadrato della distanza fra dove la posa e la stima (o il riferimento) mettono ogni centro, in px del fotogramma alla dimensione di elaborazione. **In px del target:** `e` ÷ la scala della stima (o di R1) al centro del target.
- **Stima SIFT:** `s2-bench-sift.py` di M17 reso generale: SIFT sul fotogramma alla dimensione del video contro `pinball.jpg`, rapporto 0,75, RANSAC a 3 px, almeno 12 inlier; portata a px del target → px di elaborazione con scale separate in x e y (i video in verticale si elaborano a 203 × 360). È una stima, non un riferimento.
- **Lontana:** `e` ≥ 5/0,45 = 11,11 px del target dalla stima SIFT del fotogramma.
- **Senza stima:** un fotogramma su cui SIFT non dà almeno 12 inlier. Una posa accettata lì è **non giudicata**: contata a parte, elencata e disegnata, mai messa fra le non lontane senza dirlo.
- **Grande** (`exit-board`): `e` ≥ 11,11 px del target contro R1 **e** `e` − limite ≥ `r`, l'errore proprio del riferimento su quel fotogramma (`refErr`). **Non deciso:** |`e` − limite| < `r`.

### La regola, parte per parte

Ogni braccio (Z, W) si giudica da solo. Apre M18 se rispetta le tre parti su D15 **e** su D25. B non si giudica.

1. **Guadagno.** Per video, ritmo e seme: quota `TRACK` del braccio − quota di S, in punti percentuali. Poi la mediana degli 8 semi. Vale se la mediana è ≥ 1,0 su almeno 2 dei 6 video **e** non è < −0,5 su nessuno degli 8 video con otto semi (i sei, `exit` ed `exit-board`). Nessun arrotondamento prima del confronto. Accanto: il seme peggiore.
2. **Sicurezza,** tre condizioni, tutte:
    - **`exit-board`:** nessun passo accettato del braccio è grande, con nessun seme, sui giri contati.
    - **Pose lontane:** per ogni video eseguito tranne `exit-board` (i sei, `exit`, e i quattro tranquilli con il loro seme 1), ogni ritmo e **ogni seme**: i fotogrammi distinti con una posa accettata lontana nel braccio non sono più di quelli di S con lo stesso seme. La mediana è nominata solo nel guadagno, quindi qui non la uso. Accanto: lo stesso sull'unione degli 8 semi, e i fotogrammi lontani nuovi (lontani nel braccio e non in S).
    - **Specchiati:** sui fotogrammi specchiati, le accettazioni del braccio non sono più di quelle dello spedito da solo. Per Z e per W questo vuol dire: nessun fotogramma in cui lo spedito è rifiutato e la seconda partenza è accettata. Stati: ogni passo tenuto di S, ogni fotogramma, seme 1, gli otto video, giri contati; la seconda partenza si prova su tutti, anche dove Z o W non la eseguirebbero, e accanto do il conteggio sui soli stati in cui la eseguirebbero. Non dipende dal ritmo.
3. **Costo.** Per video, ritmo e seme: seconde partenze eseguite ÷ fotogrammi elaborati × 100, sui giri contati. Vale se è ≤ 10 su ognuno dei 6 video **con ogni seme** (il seme peggiore). Accanto: la mediana dei semi.

- **I passi a cavallo del giro restano dentro** tutti i conteggi della regola: questa regola non li mette a parte, come invece faceva il commento di M17. Accanto do ogni conteggio anche senza di loro, e dico se l'esito cambierebbe.
- **Le figure non cambiano i conteggi.** La regola conta con la stima SIFT. Che cosa mostrano le figure delle pose lontane lo dico accanto; se contraddicono la stima su un conteggio che decide una parte, do i due esiti.
- **Su `exit-board`** decide il riferimento. Il conteggio con SIFT su quel video è dato accanto e non decide.

### Perché i passi falliscono

- **Quali perdite:** ogni perdita tenuta di S sui giri contati, in tutti i giri di S: ogni fotogramma (seme 1), D15 e D25 (semi 1–8). Totali e distinte (video, ritmo, fotogramma).
- **L'errore di una partenza:** come `e`, ma sui soli centri della griglia che la stima SIFT mette dentro il fotogramma, in px del fotogramma: l'allineamento vede solo quelli. `eP` per la previsione (`predictHomography(previous, current)`), `eL` per l'ultima posa (`current`). Accanto: gli stessi sull'intera griglia. Senza centri in vista o senza stima: non giudicata.
- **La portata:** 4 px, il numero del compito ("past about 4 px the alignment starts to fail") e il `tukeyC` spedito. Non lo regolo.
- **Colpa della previsione:** `eP` > 4 px e `eL` ≤ 4 px. **Non colpa della previsione,** in tre specie: tutte e due entro 4 px (la partenza era buona e il passo è fallito lo stesso); tutte e due oltre (il movimento è fuori portata da entrambi i posti); previsione entro e ultima posa oltre (la previsione aiutava).
- **Accanto:** quale delle due è più vicina, e che cosa fa la seconda partenza dallo stato di S su quel fotogramma (accettata o no, e quanto dista la sua posa), senza cambiare il giro di S.
- **I fotogrammi 191 e 271 di `pinball-bench`** sono passi accettati, non perdite: per loro do `eP`, `eL`, e la posa di ogni partenza.

## 3. Accanto, senza decidere

- **Z0:** Z senza addebito del tempo, D15, seme 1, i sei video: serve solo a confrontare con la prova della chat.
- **`pinball-bench-table` a 41,0 ms:** il modello del repository dà a quel video un'acquisizione di 41,0 ms; il compito chiede 20,4 per tutti. Ripeto S, Z e W su quel video con 41,0, semi 1–8, e dico se la sua riga cambierebbe.
- **I tempi sul desktop:** un passaggio a parte, un processo alla volta: B, ogni fotogramma, seme 1. Per ogni passo tenuto il tempo dello spedito e dello spedito più la seconda partenza (`trackMs` del tracker); mediana, 95° percentile e rapporto.
- **Il massimo in un secondo:** il maggior numero di seconde partenze in una finestra di 1 s sul tempo dei giri, per video, ritmo e braccio.

## 4. I controlli, come li faccio

1. S attraverso la sovrascrittura contro `replayRun` di `scripts/replay-run.mjs` con `NftTracker` intatto: ogni record di `frameRecord`, tranne `timings` e `trackerTimings`. Su `exit`, `exit-board` e `pinball-bench`, anche le righe di S contro quelle salvate da M17 al seme 1, sui campi che M17 aveva (tranne `src`, `dst` e `weights`, che non salvo).
2. Il primo record diverso da S deve essere su un fotogramma in cui il braccio ha eseguito la seconda partenza su un passo tenuto; oppure sul fotogramma dopo una seconda partenza addebitata, e diverso perché è un altro fotogramma del video.
3. Ogni giro passa per `countGlobalRandomReads`; una lettura lo ferma.
