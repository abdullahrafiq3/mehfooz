# Mehfooz (محفوظ)

A one-tap safety web app for Karachi. CodeStorm, Hack Day Karachi: Task 3, Safer streets.

**The problem:** in an emergency, people lose time finding the right number and explaining where they are.

## What it does

| Task asked for | How Mehfooz does it |
|---|---|
| Send an SOS with your location to contacts you trust | Press SOS once. WhatsApp opens with the message, a map link and the nearest landmark written. The person presses Send. SMS works too, also without internet. |
| Find and call the nearest hospital or police station | Sorted by distance from 517 Karachi places, with Call and Directions buttons. Also a link to live traffic in Google Maps. |
| Mark unsafe spots | A shared map of open gutters, broken lights, loose wires, broken roads and flooded places. A warning shows within 100 metres. When two other people say it is fixed, it leaves the map. |
| Share a journey | The traveller presses Start and sends a private link. Family see the whole route on a map until arrival. Only the traveller can start it, the page must stay open, and the route is deleted 24 hours after the start. |
| Extra | A loud siren, and an "I am safe now" message with your location after an SOS. |
| Bonus: Gemini | Speak in Urdu or another language. Gemini writes a short, clear help message in English and Urdu. |

English and Urdu. No login.

The front page (`/`) tells the story on a 3D Karachi, made in code with Three.js. The app itself (`/app.html`) stays light, so SOS opens fast.

## Run it

1. Install Node.js 22.13 or newer.
2. Double-click `START-MEHFOOZ.bat`, or run `node server.mjs`.
3. Open http://localhost:5300 and allow location.

For voice notes, get a key at https://aistudio.google.com/apikey, paste it in the `.env` file after `GEMINI_API_KEY=`, and start the app again. The voice button appears only when a key is set. Never upload `.env`.

To use it on a phone it must be online with an `https` address, because phones block location on other addresses. On the host set `HOST=0.0.0.0`, `TRUST_PROXY=1` and `GEMINI_API_KEY`, and set `DB_FILE` to a disk that is kept, or the spots are lost on restart.

## How it is built

- **Front end:** `public/` (HTML, CSS, JavaScript, Leaflet map, Three.js 3D city). A service worker keeps it working offline.
- **Back end:** `server.mjs` (Node.js, no packages to install). The Gemini key stays here and never reaches the browser.
- **Online back end:** `netlify/functions/api.mjs` on Netlify, with the same rules (`shared.mjs`). It keeps spots in Netlify Blobs, each in a file of its own, so people saving at the same moment do not overwrite each other.
- **Database on your own computer:** SQLite in `data/mehfooz.db`. Tables: `places`, `spots`, `spot_reports`, `spot_fixes`, `trips`.
- **Tests:** `node --test`

| Address | Use |
|---|---|
| `GET /api/places` | Hospitals and police stations |
| `GET /api/spots` | All unsafe spots |
| `POST /api/spots` | Mark a spot. The same problem within 20 m is added as another report |
| `POST /api/spots/:id/fixed` | Say a spot is fixed |
| `DELETE /api/spots/:id` | Remove your own report |
| `POST /api/trips` | Start a journey: gives a link id and a secret key |
| `PUT /api/trips` | Save or delete the route (needs the key) |
| `GET /api/trips/:id` | See the route |
| `POST /api/voice` | Voice note in, help message out |

## Privacy

Trusted contacts and your name stay on your phone. The server never receives them. It receives your route only if you press Start my journey, and marked spots only when you mark them. Anyone with the private journey link can see the route, and it stops working after 24 hours. A voice note goes to Google Gemini to be written out, and our server does not save it. The map pictures come from OpenStreetMap, so it can see which area is being viewed.

## Known limits

- WhatsApp and SMS do not let a website send by itself, so the person must press Send.
- Few places have a public phone number in the data. Police station numbers are used only where the Sindh Government and CPLC lists agree. For the rest, the button calls 15 or 1122.
- Places come from OpenStreetMap volunteers (© OpenStreetMap contributors, ODbL) and may have mistakes.
- Danger warnings show only while the app is open.
