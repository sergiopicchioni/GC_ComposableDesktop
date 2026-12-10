# Genesys Cloud Composable Desktop SDK - Integrazione & Simulatore CRM

Questo progetto implementa e documenta l'integrazione di **Genesys Cloud Composable Desktop SDK** (basato sull'analisi del repository ufficiale [`MyPureCloud/crm-composable-desktop-examples`](https://github.com/MyPureCloud/crm-composable-desktop-examples)), strutturato con la stessa metodologia e profondità del progetto **PEF** (*Private Embeddable Framework*) già presente nel repository di demo.

---

## 1. Analisi Architetturale: Composable Desktop vs PEF

| Caratteristica | PEF (Private Embeddable Framework) | Composable Desktop SDK |
| :--- | :--- | :--- |
| **Architettura** | **Monolitica**: un unico iframe grande contenente softphone, dialer, cronologia chiamate, chat e interazioni. | **Micro-Frontend Modulare**: singoli componenti (gadget) indipendenti collocabili ovunque nel CRM. |
| **Punto di Ingresso** | `https://apps.{region}/crm/embeddableFramework.html` (e `interaction.html`) | **Broker**: `https://apps.{region}/crm-embeddable-desktop/index.html`<br>**Gadget**: `.../component.html#/{route}` |
| **Comunicazione** | `Framework.config` + `window.PureCloud.subscribe` su postMessage del singolo frame. | **Broker-Centric**: un broker in background orchestra tutti i gadget via eventi `Genesys.ComposableDesktop.*`. |
| **Flessibilità UI** | Bassa: il layout del softphone è rigido e fluttuante o ancorato. | Molto Alta: Copilot, Script e ACW possono risiedere in schede o pannelli dedicati del CRM. |
| **Scoping Interazioni** | Globale per sessione. | **Multi-Scope**: supporto per `default` o scope isolati (`embedded` con `scopeId: "scope-1"`, ecc.). |
| **Casi d'Uso Tipici** | Softphone completo pronto all'uso con dialer per contact center standard. | CRM avanzati (Salesforce, Dynamics 365, Asystel CRM) con layout su misura e IA Copilot contestuale. |

---

## 2. Componenti Cardine di Composable Desktop

### A. Il Broker (`index.html`)
È l'hub di comunicazione centrale (in genere caricato in un iframe nascosto con `display: none` o in modalità mini toolbar per il debug).  
- Gestisce il ciclo di autenticazione OAuth con Genesys Cloud.
- Mantiene la connessione WebSocket in tempo reale.
- Riceve i comandi dal CRM host e li instrada ai singoli gadget.

**URL Broker**:
```text
https://apps.{region}/crm-embeddable-desktop/index.html?show-broker-ui=true&mini-display-type=true
```
*(Regione predefinita consigliata: `mypurecloud.ie` per EMEA / Irlanda).*

---

### B. I Gadget Micro-Frontend (`component.html`)
Ciascun gadget viene renderizzato in un proprio iframe dedicato e comunica con il Broker:

1. **Agent Copilot** (`#/copilot`):
   - Assistente IA conversazionale e suggeritore di risposte per l'agente.
   - Tipicamente mappato su `scope=default`.
   - URL: `https://apps.{region}/crm-embeddable-desktop/component.html#/copilot?size=small&scope=default`

2. **Agent Scripter** (`#/scripter`):
   - Script guidato per l'agente (moduli dinamici, domande/risposte del workflow).
   - Tipicamente mappato su uno scope embedded isolato.
   - URL: `https://apps.{region}/crm-embeddable-desktop/component.html#/scripter?size=small&scope=embedded&scopeId=scope-1`

3. **After Call Work - ACW** (`#/acw`):
   - Disposizione post-chiamata, codici di chiusura (wrap-up codes) e note.
   - Tipicamente mappato su uno scope secondario.
   - URL: `https://apps.{region}/crm-embeddable-desktop/component.html#/acw?size=small&scope=embedded&scopeId=scope-2`

---

## 3. Protocollo dei Messaggi (postMessage)

Tutti i messaggi scambiati tra Host CRM e Broker utilizzano il prefisso `Genesys.ComposableDesktop.*`.

### Messaggi in Uscita (Host CRM -> Broker)

| Tipo Messaggio | Payload | Descrizione |
| :--- | :--- | :--- |
| `GET_STATUS` | `{ componentId, contextId }` | Richiede lo stato di readiness, autenticazione e WebSocket del Broker. |
| `REGISTRATION_REQUEST` | `{ componentId, name, contextId }` | Registra l'applicazione host presso il Broker. |
| `SET_INTERACTION` | `{ componentId, scope, interactionId, id }` | Associa un'interazione attiva (Conversation GUID) allo scope del gadget. |
| `SET_LOCALE` | `{ componentId, locale, contextId }` | Imposta la lingua (`it`, `en`, `de`, `fr`, `es`). |

### Messaggi in Entrata (Broker -> Host CRM)

| Tipo Messaggio | Payload | Descrizione |
| :--- | :--- | :--- |
| `STATUS_UPDATE` | `{ contextId, authenticated, webSocket, ... }` | Notifica l'avvenuto handshake, lo stato di login e la disponibilità della WebSocket. |
| `REGISTRATION_RESPONSE` | `{ componentId, name, ... }` | Conferma l'avvenuta registrazione del componente. |
| `INTERACTION_UPDATE` | `{ interactionId, scope, ... }` | Notifica aggiornamenti sullo stato o sul binding dell'interazione. |
| `LOCALE_UPDATE` | `{ locale, ... }` | Conferma l'aggiornamento della localizzazione. |

---

## 4. Dove si vede e come si cambia lo Stato dell'Agente?

### A. Nel Progetto PEF (*Private Embeddable Framework*)
- **Dove si vede**: Direttamente nell'iframe del softphone integrato (`embeddableFramework.html`), cliccando sull'avatar/icona dell'agente.
- **Come si cambia**:
  1. Tramite l'interfaccia nativa del softphone.
  2. Da codice nella pagina host (vedi `PEF/PEF_GENESYS/index.html` e `example.js`) inviando un `postMessage`:
     ```javascript
     softphone.contentWindow.postMessage(JSON.stringify({
       type: 'updateUserStatus',
       data: { id: 'ON_QUEUE' } // oppure 'AVAILABLE', 'BUSY', 'BREAK'
     }), "*");
     ```

### B. In Genesys Composable Desktop
Poiché Composable Desktop separa la UI in singoli micro-frontend (Copilot, Scripter, ACW):
1. **Nel Broker UI**: Se il Broker è reso visibile con `show-broker-ui=true`, mostra la barra superiore con il nome dell'agente autenticato (es. "Mikaela Diaz") e il pulsante di logout.
2. **Nei Gadget di Interazione (ACW)**: Al termine di una chiamata, il gadget **ACW** consente di selezionare la motivazione/wrap-up code e fa tornare l'agente disponibile per la coda successiva.
3. **Nel Simulatore CRM di questo progetto (`COMPOSABLE_DESKTOP/index.html`)**:
   - È presente un indicatore in tempo reale nella barra superiore: `Agente: Disponibile (Available)` / `In Coda` / `Occupato` / `In Pausa`.
   - Nella Colonna 2 è presente il pannello dedicato **"👤 Stato Agente (Presence & Routing)"** con menu a tendina e pulsante **"Aggiorna Stato Agente"**.
   - Durante la simulazione della chiamata (pulsante *Simula Chiamata in Entrata*), lo stato dell'agente passa automaticamente a `Occupato (Busy)` e in seguito a `After Call Work (ACW)`.
4. **Via Genesys Cloud Platform API (in integrazioni CRM reali)**:
   - Se l'agente desidera cambiare la presenza senza avere un softphone aperto:
     - **Lettura Presenza**: `GET /api/v2/users/me/presences/purecloud`
     - **Modifica Routing (In Coda / Fuori Coda)**: `PUT /api/v2/users/me/routingstatus` con `{ "status": "ON_QUEUE" | "OFF_QUEUE" }`
     - **Modifica Presenza**: `PATCH /api/v2/users/me/presences/purecloud` con `{ "presenceDefinition": { "id": "<id>" } }`

---

## 5. Struttura dei File nella Cartella `COMPOSABLE_DESKTOP`

```text
COMPOSABLE_DESKTOP/
├── index.html                   # Dashboard principale: CRM Simulator & Composable Playground
├── composable-desktop.js        # Controller SDK (postMessage, eventi, scoping, logging, stato)
├── composable-desktop.css       # Design system e stili responsive (palette coerente con PEF)
├── server.js                    # Web server statico locale Node.js (zero dipendenze)
├── start-server.bat             # Script di avvio rapido per Windows
├── package.json                 # Configurazione progetto Node.js
├── README.md                    # Questa documentazione
└── examples/                    # Esempi ufficiali Genesys (adattati con selettore regione e parametri)
    ├── gadget-quickstart.html   # Quickstart Copilot essenziale
    ├── interactive-demo.html    # Demo interattiva con pulsanti passo-passo
    ├── scope-demo.html          # Demo multi-scope (Default, Scope-1, Scope-2)
    └── assets/                  # Screenshot e guide visive del repository ufficiale
```

---

## 6. Come Avviare e Testare

### Prerequisiti
1. **Node.js** (già installato nell'ambiente, v24+).
2. **Accesso a Genesys Cloud**: avere una sessione aperta o credenziali di login nella regione selezionata (es. `mypurecloud.ie`).

### Avvio Rapido
1. Fare doppio click sul file `start-server.bat` oppure eseguire da terminale:
   ```powershell
   cd COMPOSABLE_DESKTOP
   node server.js
   ```
2. Il server si avvierà su:
   - **`http://localhost:8080/index.html`**
3. Nel browser si aprirà la dashboard completa:
   - Verificare che il badge **Broker** passi da *In attesa* a *Pronto (Handshake)*.
   - Cliccare su **1. Invia GET_STATUS** o lasciare attiva l'**Auto-registrazione**.
   - Cliccare su **📞 Simula Chiamata in Entrata** per simulare un evento CRM: il sistema genererà un Conversation ID e lo trasmetterà in broadcast ai gadget Copilot, Scripter e ACW!
   - Osservare il traffico dei pacchetti nel terminale integrato **Console Eventi Composable Desktop**.

---

## 7. Note per la Produzione

- **Whitelisting del Component Name**: Per ambienti di produzione, il valore di `COMPONENT_NAME` (es. `GENESYS_CLOUD_COMPOSABLE_DESKTOP` o il nome della propria soluzione) deve essere autorizzato/whitelisted dal team Genesys Composable Desktop.
- **HTTPS Obbligatorio**: Nelle distribuzioni reali su web/CRM esterno è richiesto il protocollo HTTPS per permettere il cross-origin messaging sicuro tra domini differenti. Per i test locali su macchina di sviluppo, i browser moderni (Chrome, Edge) considerano `http://localhost` come Secure Context (`isSecureContext = true`).
