# IGManager

Web app che legge il report ufficiale di Instagram (completo o solo follower, JSON o HTML) e mostra chi non ricambia il segui, dal più vecchio al più nuovo.

- Nessuna password e nessun invio: il report resta nel browser.
- Non toglie il segui al posto tuo: apre un profilo alla volta e tiene il conto.
- Si installa sulla schermata Home e funziona anche offline, se pubblicata in HTTPS.

Progetto indipendente, non affiliato a Instagram o Meta.

## Avvio

    python3 -m http.server 8123 --bind 127.0.0.1

Poi apri http://localhost:8123

## Test

    node --test test/core.test.mjs

`core.js` legge il report e fa i calcoli, `app.js` disegna le schermate, `sw.js` gestisce l'uso offline.
