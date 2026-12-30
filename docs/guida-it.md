# Come si usa EvenFollow

*[Instructions in English](../README.md#how-to-use-it)*

## 1. Chiedi il report a Instagram

Puoi farlo dal telefono o dal computer. Il report lo prepara Instagram: EvenFollow non ti chiede mai la password.

1. **Apri la [pagina di esportazione](https://accountscenter.instagram.com/info_and_permissions/dyi/)** e accedi a Instagram se te lo chiede. Dall'app Instagram: il tuo profilo → menu in alto a destra → *Account Meta* (o *Centro gestione account*) → *Le tue informazioni e autorizzazioni* → *Esporta le tue informazioni*.
2. **Tocca *Crea esportazione* e scegli il profilo.** Prendi quello con scritto Instagram. Nella stessa lista ci sono Facebook e Threads, e Threads può avere lo stesso nome.
3. **Scegli *Esporta sul dispositivo*.** Si apre il riepilogo dell'esportazione. Non avviarla ancora.
4. **Cambia tre impostazioni.** Quelle già selezionate qui non vanno bene:

   | Impostazione | Scegli | Perché |
   |---|---|---|
   | Personalizza informazioni | Solo **Follower e persone/Pagine seguite** | Prima tocca *Cancella tutto* in ogni gruppo, uno per uno, poi spunta questa voce nel gruppo *Contatti*. Il file resta piccolo |
   | Intervallo di date | **Sempre** | Parte da *Ultimo anno*, che può lasciare fuori delle persone |
   | Formato | **JSON** | Parte da HTML, con cui EvenFollow mostra meno cose |

5. **Tocca *Avvia esportazione*.** Instagram può chiederti la password: scrivila solo su Instagram.

**Facoltativo:** per scoprire con chi non interagisci mai, nel gruppo *La tua attività su Instagram* spunta anche *Mi piace*, *Commenti* e *Interazioni con le storie*. Il file può arrivare a decine di MB.

## 2. Scarica il file

1. **Aspetta l'email.** Il tempo dipende da Instagram, che [indica fino a 30 giorni](https://help.instagram.com/181231772500920).
2. **Scaricalo entro 4 giorni.** Torna sulla pagina di esportazione e guarda sotto *Download disponibili*. Dopo il file scade e devi rifare la richiesta. Se i file sono più di uno, scaricali tutti.
3. **Lascia lo ZIP così com'è.** Non serve aprirlo.

## 3. Usa EvenFollow

1. **Apri [evenfollow.pages.dev](https://evenfollow.pages.dev), tocca *Carica il report* e scegli lo ZIP.** Se ne hai più di uno, selezionali tutti insieme. Il file viene letto sul tuo dispositivo e non viene inviato a nessuno.
2. **Oggi** mostra un account alla volta. Tocca *Apri il profilo*, smetti di seguirlo su Instagram, poi torna e tocca *L'ho tolto, avanti*. Tocca *Tieni* per continuare a seguirlo o *Salta* per decidere dopo.
3. **Lista** ti fa cercare un nome o selezionare più account: poi tocca *Inizia*.
4. **Scopri** mostra le richieste in sospeso, chi ti segue ma tu non segui e gli account tolti di recente.
5. **Salva prima di chiudere.** Se chiudi la pagina si cancella tutto. Tocca *Salva le scelte in un file* e la prossima volta carica quel file insieme a un report nuovo: riprendi da dove eri e vedi chi ha smesso di seguirti.

## Se qualcosa non va

| Problema | Cosa fare |
|---|---|
| "Mancano follower o seguiti" | Rifai la richiesta con *Follower e persone/Pagine seguite* spuntato. Se hai più ZIP, caricali tutti insieme |
| Mancano delle persone | Probabilmente l'intervallo di date non era *Sempre*. Rifai la richiesta |
| Lo ZIP si è aperto da solo e vedi una cartella | Può succedere con Safari sul Mac. Apri `connections`, poi `followers_and_following`, e carica insieme `following` e tutti i file `followers` |
| Il download è scaduto | I file durano 4 giorni. Richiedi un nuovo report |
| Sei tornato e non c'è più niente | È così che i tuoi dati restano privati. Ricarica il report, insieme al file delle scelte se l'avevi salvato |

Instagram ogni tanto cambia i menu: qualche nome può essere leggermente diverso.
