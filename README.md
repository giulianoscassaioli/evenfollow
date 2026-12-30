# IGManager

Web app che legge il report ufficiale di Instagram (completo o solo follower, JSON o HTML) e mostra chi non ricambia il segui, dal più vecchio al più nuovo.

- Con il report base (follower e seguiti) mostra anche richieste in sospeso, account tolti di recente e follower che non segui. Aggiungendo Mi piace, Commenti e Interazioni con le storie mostra con chi non interagisci mai (solo JSON).
- Nessuna password e nessun invio: il report resta nel browser.
- Nessun salvataggio: i dati restano in memoria e spariscono chiudendo o ricaricando la pagina. Le scelte si possono scaricare in un file.
- Non toglie il segui al posto tuo: apre un profilo alla volta e tiene il conto.
- Si installa sulla schermata Home e funziona anche offline, se pubblicata in HTTPS.

Progetto indipendente, non affiliato a Instagram o Meta.

Funziona nei browser aggiornati su Mac, Windows, iPhone e Android.

## Avvio in locale

Serve Python 3. Il browser si apre da solo su http://localhost:8123

Mac e Linux:

    python3 serve.py

Windows:

    py serve.py

## Pubblicazione

Su Cloudflare Pages: comando `sh build.sh`, cartella `dist`.

## Test

    node --test test/core.test.mjs

`core.js` legge il report e fa i calcoli, `app.js` disegna le schermate, `sw.js` gestisce l'uso offline.
