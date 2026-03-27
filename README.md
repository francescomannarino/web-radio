# 📻 Web Radio

Una **Progressive Web App (PWA)** per ascoltare stazioni radio web italiane direttamente dal browser, senza installare nulla. Funziona anche offline grazie al Service Worker.

## ✨ Funzionalità

- 🎵 Riproduzione in streaming di stazioni radio italiane
- 🔍 Ricerca rapida delle stazioni per nome
- 🔊 Controllo del volume con persistenza tra sessioni
- 📲 Installabile come PWA su Android, iOS e desktop
- 📴 Modalità offline: l'app si carica anche senza connessione (gli stream richiedono internet)
- 📳 Feedback tattile (vibrazione) configurabile
- 💾 Memorizzazione dell'ultima stazione ascoltata
- ♻️ Riconnessione automatica in caso di errore stream (max 3 tentativi)
- ♿ Accessibilità: markup semantico e label ARIA

## 🗂️ Struttura del progetto

```
├── index.html       # Struttura HTML dell'app
├── style.css        # Stili (tema dark, responsive)
├── app.js           # Logica applicativa (Vanilla ES6+, zero dipendenze)
├── sw.js            # Service Worker (cache-first per asset, network per stream)
├── manifest.json    # Web App Manifest (PWA)
└── stations.json    # Elenco stazioni radio (modificabile)
```

## 📡 Stazioni incluse

| Stazione           |
|--------------------|
| Radio Italia       |
| RTL 102.5          |
| Radio DeeJay       |
| Radio Capital      |
| m2o                |
| Radio Monte Carlo  |
| Virgin Radio Italy |
| Rai Radio 1        |
| Rai Radio 2        |
| Rai Radio 3        |

## ➕ Aggiungere nuove stazioni

Modifica il file [stations.json](stations.json) aggiungendo un oggetto con i campi `stazione` e `url`:

```json
{ "stazione": "Nome Stazione", "url": "https://url-dello-stream.mp3" }
```

Sono supportati stream MP3, AAC e HLS (`.m3u8`).

## 🚀 Avvio

Essendo un'app statica, è sufficiente aprire `index.html` tramite un server locale (necessario per il Service Worker):

```bash
# Con Python
python -m http.server 8080

# Con Node.js (npx)
npx serve .
```

Poi visita `http://localhost:8080`.

> **Nota:** Il Service Worker non si attiva su `file://`. È richiesto `localhost` o HTTPS.

## 🛠️ Tecnologie

- **HTML5 / CSS3** – layout responsive con CSS custom properties
- **Vanilla JavaScript ES6+** – nessun framework, nessuna dipendenza esterna
- **Web Audio API** – elemento `<audio>` nativo
- **Service Worker + Cache API** – supporto offline
- **Web App Manifest** – installazione PWA

## 📄 Licenza

[MIT](LICENSE)
