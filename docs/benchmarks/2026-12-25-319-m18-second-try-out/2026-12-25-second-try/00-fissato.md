# Fissato prima che un braccio giri: un secondo tentativo su video mai visti (25 dicembre 2026)

Scritto **prima che un tracker girasse sui video nuovi**, e prima che il braccio Z girasse in questa sessione. `a6-second-try.mjs` non parte se lo SHA-256 di questo file non è quello registrato in `out/00-fissato.sha256`. Dopo, questo testo non si modifica: una correzione è una nota datata, a parte, che dice che cosa si era già visto.

**Base:** `d294870`, Node v24.21.0, target `examples/targets/pinball.wnft`. È l'ultima prova su questa idea: qualunque sia l'esito, non ce n'è una terza. L'esito della prima (M18 non si apre) resta.

## 1. La regola, copiata

Dal compito, con le decisioni del maintainer dopo il controllo di T: dove c'era D25 c'è F, e la condizione 6 è quella nuova.

> **An interruption:** a processed frame that is not `TRACK` after one that is.
> **A moment:** interruptions of any start less than 0.5 s of clip time apart are one moment.
> **A wrong pose:** an accepted `TRACK` pose 5 px or more, in the frame, from a SIFT estimate of that frame, with the in-view error of the first check's section 6.4. On a frame where the poster is not in view at all, every accepted pose is wrong. A frame with the poster in view and no estimate is looked at and reported apart.
>
> **The footage must be able to answer.** First run **S alone** on T. If the three clips together have fewer than 15 distinct moments, stop there, report the counts and do not run Z. The maintainer may then film more.
>
> **The idea passes if all of these hold.** "Per minute" is of clip time, the three clips together.
>
> 1. **Fewer interruptions, on T:** in the median of the eight starts, Z has at least 30% fewer per minute than S on the same start, and at least one fewer per minute. On at least 2 of the 3 clips the median falls, and on none it rises.
> 2. **No less tracking, on T:** the `TRACK` share of the three clips together is higher than S's in at least 7 of the 8 starts.
> 3. **No wrong poses from the second try, on T and F:** of the distinct frames where a second try is accepted, at most 1 in 50 has a wrong pose. With fewer than 50, none.
> 4. **No more wrong poses overall, on T and F:** all starts together, Z's wrong poses per 1,000 accepted steps are at most S's plus 1.
> 5. **The cost, on T:** at most 10 second tries per 100 processed frames, on each clip.
> 6. **On F, the median of the interruptions per minute does not rise.** It asks no more than that, because S may have few interruptions there.
>
> **If one fails, the idea is closed.** If all hold, M18 may open: the maintainer decides, and nothing is adopted by this check.

## 2. I bracci, i giri, i ritmi

- **S:** il tracker spedito. **Z:** se un passo tenuto (`lock.previous !== null`) è rifiutato, si esegue ancora `trackFrame(frame, track, null, lock.current, …)` con le opzioni spedite, sullo stesso fotogramma; la posa si tiene se è accettata. Nessun altro braccio.
- **Un giro solo, senza ripetizione:** parte dal fotogramma k e finisce all'ultimo del video, k = 0–7, seme di RANSAC k + 1, per fotogramma. Gli otto giri differiscono per i fotogrammi elaborati; la scena è la stessa, quindi non sono otto prove indipendenti.
- **Il tempo di un fotogramma:** il resto, più il passo se ce n'è uno, più un passo per un secondo tentativo (accettato o no), più la rilevazione se lo stato non è `TRACK`. Il fotogramma dopo è il primo il cui tempo è a quello o oltre.

| ritmo | passo | resto | rilevazione | secondo tentativo | da dove |
| --- | ---: | ---: | ---: | ---: | --- |
| **T** | 13,4 | 31,2 | 82,95 | 13,4 | mediane di M9 sul tablet (`out/t-values.txt`), ms |
| **F** | 13,4 | 19,0 | 82,95 | 13,4 | il resto **non è una misura**: è scelto perché un `TRACK` duri 32,4 ms e un video a 30 fps si elabori fotogramma per fotogramma |

- **Il tablet sta fra F e T:** dopo un `TRACK` il tablet prende il fotogramma subito dopo nel 22% (`pinball-bench`) e nel 36% dei casi (`pinball-bench-table`), T mai, F sempre. **T mostra più interruzioni di quante ne mostrerebbe il tablet.**
- **Quanto si avanza a 30 fps,** in fotogrammi del video: dopo un `TRACK` 2 su T e 1 su F; dopo un secondo tentativo tenuto 2 e 2; dopo un passo rifiutato e la rilevazione, in S, 4 e 4; con in più un secondo tentativo rifiutato 5 e 4. Quindi su T costa un fotogramma solo il tentativo rifiutato, su F solo quello tenuto.
- **Il controllo di F,** sui video a 30 fps: dopo un `TRACK` di S l'avanzamento più frequente è 1, su ogni video; dopo un secondo tentativo tenuto è 2, su tutti insieme e su ogni video che ne ha. Si rifà sui video nuovi: se lì non passa, mi fermo e lo dico, senza leggere le condizioni.

**Il controllo di T, e una scelta fatta dopo averlo visto.** La quota `TRACK` del replay doveva stare entro 5 punti da quella dei file del tablet, che riuniscono otto giri. Il compito non diceva con quale seme. Prima di eseguirlo avevo scritto che decideva il seme 1: **con il seme 1 T non passa, −5,69 punti su `pinball-bench`** (+3,79 su `pinball-bench-table`). Con i semi 1–8 riuniti passa: −4,20 e +2,49. **Il maintainer ha scelto gli otto semi riuniti dopo aver visto tutte e due le cifre;** i valori di T non sono cambiati. Nello stesso momento ha sostituito D25 con F, perché per S D25 elabora gli stessi fotogrammi di T.

## 3. Come la leggo, dove il testo lascia una scelta

- **Tempo del video di un giro:** dal suo primo fotogramma (k) all'ultimo del video. **Al minuto, i video insieme:** somma delle interruzioni ÷ somma dei tempi.
- **Interruzione:** il fotogramma elaborato subito prima, nello stesso giro, è `TRACK`, e questo no. Il suo tempo è quello del fotogramma nel video.
- **Momenti:** video per video, i tempi delle interruzioni di S su T degli otto giri, in ordine, in microsecondi interi; se dal precedente passano meno di 0,5 s è lo stesso momento, quindi i momenti possono allungarsi a catena. Il totale è la somma dei video.
- **Condizione 1:** per ogni k, Z contro S con lo stesso k: la riduzione relativa (S − Z) ÷ S e quella assoluta S − Z. Vale se la mediana delle otto relative è ≥ 30% **e** la mediana delle otto assolute è ≥ 1. Se S ha 0 interruzioni, la relativa è 0 se anche Z ne ha 0, altrimenti meno infinito. Per un video "scende" se la mediana delle otto differenze Z − S è < 0, "sale" se è > 0. Accanto: le mediane dei due bracci.
- **Mediana di otto:** la media dei due valori centrali. Nessun arrotondamento prima di un confronto.
- **Condizione 2:** `TRACK` ÷ fotogrammi elaborati, i video insieme; "più alta" è stretto.
- **L'errore in vista:** la radice della media dei quadrati delle distanze fra dove la posa e la stima mettono i centri della griglia 8 × 8 del target, sui soli centri che la stima mette dentro il fotogramma; in px del fotogramma elaborato. Sbagliata: ≥ 5. **I 64 centri,** in px del target (512 × 640): ((i + 0,5) · 64 − 0,5; (j + 0,5) · 80 − 0,5), con i e j da 0 a 7. Un'omografia di nove numeri, in ordine di riga, manda (x, y) in ((h0·x + h1·y + h2) ÷ w; (h3·x + h4·y + h5) ÷ w), con w = h6·x + h7·y + h8. **Dentro il fotogramma,** largo P e alto Q (480 e 270 sui video nuovi): w > 0, −0,5 < x < P − 0,5 e −0,5 < y < Q − 0,5, secondo la stima.
- **Senza stima utilizzabile:** SIFT dà meno di 12 inlier, o la sua stima non mette nessun centro nel fotogramma. Se lì c'è una posa accettata, **prima della lettura** il fotogramma si guarda nudo, a piena dimensione, senza posa, braccio né conteggi: "non in vista" se del poster non si vede nessuna parte, altrimenti, e in ogni dubbio, "in vista". Non in vista: ogni posa è sbagliata. In vista: la posa non è giudicata; esce dal numeratore e dal denominatore delle condizioni 3 e 4 ed è riferita a parte, con la sua figura.
- **Condizione 3:** fotogrammi distinti (video e indice) su cui in almeno un giro di Z un secondo tentativo è accettato; sbagliato se lo è la sua posa in almeno un giro. Vale su ogni ritmo **da solo:** con 50 o più giudicati, sbagliati × 50 ≤ giudicati; con meno, nessuno.
- **Condizione 4:** passi `TRACK` accettati e giudicati, tutti i giri e i video insieme, non distinti; ogni ritmo da solo.
- **Condizione 5:** secondi tentativi eseguiti ÷ fotogrammi elaborati × 100, video per video: conta il giro peggiore. Accanto: i giri riuniti.
- **Condizione 6:** la mediana delle otto differenze Z − S su F, i video insieme, è ≤ 0.
- **I video nuovi** sono 1280 × 720 a 30 fps fermi: ogni intervallo fra due fotogrammi è a meno di 0,9 ms da 33,33 ms (oltre, F salterebbe; i video a 30 fps già filmati con il tablet lo rispettano tutti, `out/known-before.txt`). Se uno non lo è, mi fermo e lo dico. Se il maintainer ne aggiunge dopo il primo conteggio dei momenti, come si leggono "2 dei 3" si decide prima che Z giri.

**Accanto, senza decidere.** **Il tempo senza una posa fresca:** una posa è consegnata quando finisce il suo fotogramma. Conta ogni attesa fra due pose consegnate di seguito (`TRACK` o rilevazione), tranne quella di un `TRACK` subito dopo un fotogramma con una posa; un'attesa aperta alla fine va fino all'ultimo fotogramma. Al minuto, mediana dei giri, e la più lunga. **Le figure,** solo nella parte B: ogni posa sbagliata distinta (video, fotogramma e omografia, di tutti e due i bracci e ritmi) e 20 fotogrammi distinti con un secondo tentativo accettato, non già fra quelle (tutti, se sono meno di 20), estratti con mulberry32(20261225) dall'elenco ordinato per video e fotogramma (la posa è quella del primo giro che la dà, T prima di F); poi l'insieme si mescola con lo stesso generatore. Il giudizio si scrive prima di aprire la chiave.

**Nella prova sui sei video vecchi** le stesse formule valgono sui sei insieme; di "2 dei 3 video" do quanti scendono e quanti salgono. Non decide nulla, e la regola non cambia dopo.

## 4. I controlli fatali

1. S attraverso la sovrascrittura è uguale a `replayRun` con `NftTracker` intatto, record per record, su ogni giro.
2. La prima differenza di Z da S, in ogni giro, è un secondo tentativo tenuto su quel fotogramma, o un fotogramma spostato esattamente dell'addebito.
3. Nessuna lettura di `Math.random` globale.
4. La verifica di ogni riga (`c2-audit.mjs`) passa, e un braccio rotto apposta è segnalato (`negatives.sh`).

## 5. Che cosa si sapeva già

- **La condizione 1 sui video vecchi si sa che è favorevole:** sugli otto video della prima prova Z ha portato le perdite di un aggancio in corso da 656 a 360 su D15 e da 796 a 404 su D25. Solo i video nuovi possono dire se vale in generale. **Il cambio di misura, dalla quota `TRACK` alle interruzioni, è stato deciso dopo aver visto quella prova.**
- **La 3, solo in parte:** lì le pose che un secondo tentativo dava **lontane** (11,11 px del target o più, sull'intera griglia) erano al più a 3,44 px in vista. L'errore in vista degli altri tentativi accettati non era stato calcolato.
- **Anche la 6:** su ogni fotogramma, con il seme 1 e nessun addebito, la prima prova aveva già mostrato Z non peggiore di S su nessuno degli otto video, né nella quota `TRACK` né nelle interruzioni (rifatte ora dalle sue righe, giri 1–4, senza quelle a cavallo del giro: `out/known-before.txt`). F differisce per l'addebito.
- **In questa sessione,** prima di scrivere questo file, è girato solo il tracker spedito, sui due video del controllo di T. Le funzioni della regola (`rule.mjs`) sono state provate su righe costruite (`out/selftest.txt`).
- **I video nuovi:** il compito diceva "scritto prima che i video esistano". Il maintainer ha saputo in chat che poteva filmare durante la parte A, quindi qualcuno può esistere già. Per questo il file dice "prima che un tracker giri sui video". Nessun tracker è girato su di loro, e io non li ho cercati né visti.

## 6. I limiti

Un target solo; un modello del ritmo e non il tablet, con T più severo del tablet; SIFT è una stima, non un riferimento; gli otto giri ripetono la stessa scena.
