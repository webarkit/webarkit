# Nota 2 a `00-fissato.md` (25 dicembre 2026)

Scritta prima che un braccio giri sui video nuovi. `00-fissato.md` (`aebefc6a…`) e la nota 1 (`0d3d55e3…`) non cambiano. Quello che ho aggiunto io è segnato come tale.

**Che cosa si sapeva quando è stata scritta.** La prova sui sei video vecchi era già stata vista. Dei tre video nuovi la chat ha guardato solo impostazioni, tempi dei fotogrammi, fuoco, luce e inquadratura. **Nessun tracker è girato su nessuno dei tre.** Io ne ho letto finora soltanto lo SHA-256, per rinominarli.

## 1. Una lettura accanto alla regola

La soglia di una posa sbagliata resta **5 px**, e solo quella decide. Accanto, **senza decidere,** le condizioni 3 e 4 si leggono anche a **3,75 px:** a 203 × 360 è la stessa distanza, nell'immagine originale, di 5 px a 480 × 270 (13,3 px). Tutto il resto della loro definizione è uguale. Se un verdetto cambiasse, il rapporto lo dice nella sua prima sezione.

## 2. Che cosa il rapporto deve dire dei video

| video | nome sul tablet | SHA-256 | fotogrammi |
| --- | --- | --- | ---: |
| `hand-near.mp4` | `VID_20261225_145038.mp4` | `432c489a46d8223273779b3b6f6e1c1edb16e7ba29911d7f2158471306057978` | 1.955 |
| `hand-far.mp4` | `VID_20261225_145154.mp4` | `0d59440de239f0fd37b7eed690c99259e562b30a36f6520e81bfc76a477036f6` | 1.798 |
| `hand-dim.mp4` | `VID_20261225_180233.mp4` | `30c6f804f7e8e5a46eeeff810cd6c2af276c341febadbe1f756f95c948aadc26` | 2.086 |

- `hand-near` e `hand-far` sono stati girati verso le 14:50, prima che `00-fissato.md` fosse fissato (15:10); `hand-dim` verso le 18:02, dopo la nota 1 (15:55).
- Sono in verticale, mentre il foglio chiedeva l'orizzontale: nel fotogramma elaborato il poster è più piccolo del previsto.
- Il poster esce del tutto dal fotogramma una volta in ogni video, verso 0:50, non due.
- `hand-dim` è luce di lampada, non una scena buia: l'esposizione è automatica e il poster non è più scuro che in `hand-near`. Sul muro accanto al poster c'è il riflesso di una lampada, e sotto si muove l'ombra del tablet. **Non si chiama prova con poca luce.**

## 3. Dettagli delle figure (aggiunta mia)

- L'elenco dei fotogrammi con un secondo tentativo accettato è ordinato per nome del video, in ordine alfabetico, poi per fotogramma. Lo si mescola per intero (Fisher–Yates, dall'ultimo al primo, `j = floor(u · (i + 1))`) e si prendono i primi 20. Lo stesso generatore, che prosegue, mescola poi l'insieme finale.
- "Il primo giro che la dà": T prima di F, poi la partenza più bassa.
- Sulla figura c'è solo il contorno della posa e un numero: non il video, il fotogramma, il braccio, il ritmo, né la stima di SIFT. Per ognuna si scrive "sul poster", "fuori posto" o "non si può dire".
- Le figure si giudicano prima di guardare la lettura: il lettore scrive i risultati in un file che apro solo dopo aver scritto il giudizio.

## 4. Gli script (aggiunta mia)

Cambia solo `r1-read.mjs`, che aggiunge la lettura a 3,75 px; la versione di prima è in `before-nota-2/`. Nuovi: `pictures-pick.mjs` e `pictures-draw.py`.
