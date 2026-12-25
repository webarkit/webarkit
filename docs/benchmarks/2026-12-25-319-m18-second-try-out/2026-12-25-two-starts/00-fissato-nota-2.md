# Nota 2 a `00-fissato.md` (25 dicembre 2026, dopo la revisione indipendente dell'imbragatura, prima di leggere una riga del giro completo)

`00-fissato.md` e la nota 1 non cambiano. Questa nota dice che cosa ha trovato la revisione, che cosa aggiungo ai controlli, e che cosa avevo visto.

## Che cosa avevo visto

- **Del giro completo: nessuna cifra.** Era in corso (64 processi su 104 finiti, tutti con uscita 0). Non avevo aperto nessuna sua riga, tranne quelle di `pinball-bench-table`, D15, seme 1, che avevo già visto nella prova (nota 1), per provare lo script di verifica.
- **Dai revisori:** tre subagenti hanno letto l'imbragatura e, senza scrivere nulla, le righe dei processi già finiti. Mi hanno riferito solo conteggi di righe e di violazioni (zero), non cifre della regola.

## Che cosa ha trovato la revisione (`check/review/harness-review.json`)

**Nessun difetto nei bracci, nell'addebito o nel ciclo dei tempi:** la tabella dei bracci, la regola su quale posa si tiene, l'aggancio dopo una seconda partenza tenuta e il tempo occupato coincidono con il compito, con `replayRun` e con `leverRun` di M11. Quindici rilievi, tutti confermati da un secondo lettore, nessuno che cambi una cifra. I due maggiori riguardano i controlli:

1. **Il controllo fatale 2 è più largo di quanto sembra.** Accetta una prima differenza su qualunque fotogramma in cui la seconda partenza è stata eseguita, anche se non è stata tenuta, e accetta un fotogramma spostato senza verificare che lo spostamento sia quello dell'addebito. È ciò che `00-fissato.md` §4 dice alla lettera; il buco è in quel testo.
2. **Nessun controllo copre le regole dei bracci su tutto il giro.** I tre controlli fatali guardano S, `Math.random` e un solo record per giro. Un W con 12 al posto di 13, o una seconda partenza non addebitata, li passerebbe.

## Che cosa aggiungo, senza rieseguire nulla

L'imbragatura resta quella con cui il giro è partito (SHA-256 `7d381fe5…ff51`): non la tocco, perché ogni riassunto ne registra l'hash. Le lacune si chiudono sulle righe salvate.

- **`c2-audit-rows.mjs`,** su ogni riga di ogni giro: la linea del tempo; lo specchio dell'aggancio rifatto dai soli stati; la seconda partenza esattamente dove la regola del braccio la vuole; quale posa si tiene; stato, inlier, perdita e posa del fotogramma sono quelli della partenza tenuta; l'addebito; il fotogramma successivo è quello che `nextFrameIndex` dà; le pose dell'aggancio, dove la riga le porta, sono quelle delle righe a `prev` e `cur`.
- **Il controllo fatale 2 in forma esatta,** nello stesso script: la prima riga diversa da S è una seconda partenza **tenuta** sullo stesso fotogramma, dopo una partenza spedita uguale a quella di S; oppure un altro fotogramma, spostato **esattamente** dell'addebito sulla riga prima. L'indice deve essere quello registrato dall'imbragatura.
- **Un cancello prima della lettura** (`r4-checks.mjs`): `r1-read.mjs` non legge le righe se un processo non è finito con uscita 0, se un giro atteso non è in un riassunto, se le righe non sono quelle di cui il riassunto ha l'hash, o se il confronto con M17 e la verifica delle righe non passano.
- **Il confronto con M17** verifica prima che i file di M17 abbiano gli hash elencati nel suo record.
- **I negativi** (`run-negatives.sh`): oltre ai guasti dell'imbragatura, sei copie dell'imbragatura con una regola rotta ciascuna, e una regola rotta alla volta in memoria. Ogni guasto deve essere segnalato.

**Che cosa resta com'è, e lo dico nel rapporto:** il controllo fatale 1 confronta S con `replayRun` solo al seme 1, come chiede il compito. Tre rilievi minori riguardano usi che questo giro non fa (un valore non numerico di `TS_ACQUIRE_MS`, le righe specchiate di Sp, un giro a 41 ms con il nome del video): l'imbragatura non li impedisce.

**Il fotogramma 271 di `pinball-bench`:** le righe portano previsione e ultima posa solo dove il passo spedito è rifiutato o ha 13 inlier o meno. Dove il 271 è un passo normale, le rifaccio dalle pose delle righe a `prev` e `cur`.
