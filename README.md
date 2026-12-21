# Kenya Airways booking demo – with a Node server

Fill in the booking widget, press **Search flights**, and the server builds the flight selection page for that search.
No npm packages needed – only [Node.js](https://nodejs.org) 18 or newer.

## Run it

```bash
cd kq-booking-server
npm start            # or: node server.js
```

Open **http://localhost:3000**. To use another port: `PORT=4000 npm start` (Windows PowerShell: `$env:PORT=4000; npm start`).

> Open the pages through the server. Double-clicking the .html files will not work any more,
> because the pages now talk to the server (`/api/...`).

## How it fits together

```
 Booking page (views/index.html + public/booking.js)
     |  GET  /api/airports            airport list for the dropdowns
     |  POST /api/search              trip type, flights, dates, passengers, cabin
     v
 server.js  --validates & stores the search-->  returns { id, url }
     |
     v  redirect to /flight-selection?id=...
 Flight selection (views/flight-selection.html + public/results.js)
     |  server fills the page with that search's data (window.__KQ__)
     |  GET  /api/search/:id/legs/:n      flights + 15-day price strip for a flight
     |  POST /api/search/:id/date         change the date on the strip
     |  POST /api/search/:id/select       pick a flight + cabin
     |  GET  /api/search/:id/summary      priced trip summary
     v
 "Modify" -> /?search=:id   the booking page is pre-filled from the stored search
```

## Files

| File | What it does |
|---|---|
| `server.js` | HTTP server: pages, static files, JSON API, search storage |
| `lib/flights.js` | Flight engine: routes, schedules, durations, time zones, prices, seats |
| `data/airports.json` | 300 airports with coordinates and time zones |
| `views/index.html` | Saved Kenya Airways home page (countdown timer included) |
| `views/flight-selection.html` | Saved flight selection page used as the template |
| `public/booking.js`, `booking.css` | Booking widget: dropdowns, calendar, passengers, multi-city |
| `public/results.js`, `results.css` | Results page behaviour: strip, flight cards, selection, summary |

## Good to know

- Flights, prices and seat counts are **generated demo data** (the same route and date always give the same result), not real Kenya Airways availability.
- Searches live in server memory (kept for 24 hours) and every search is also appended to `data/search-log.jsonl`. Restarting the server forgets open searches; the results page then sends you back to the home page.
- The flight selection page's security policy was tightened to allow only your own server; the saved site's embedded API configuration was removed.
- To change the airports, edit `data/airports.json` (fields: `c` code, `city`, `n` name, `co` country, `lat`, `lon`, `tz` UTC offset in hours).
- To plug in a real flight source later, replace `legData()` and `flightsFor()` in `lib/flights.js`; the pages don't need to change.
