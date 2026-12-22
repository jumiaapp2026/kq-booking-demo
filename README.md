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
 1. Booking page (views/index.html + public/booking.js)
        GET  /api/airports            airport list for the dropdowns
        POST /api/search              trip type, flights, dates, passengers, cabin
        v
 2. Flight selection (views/flight-selection.html + public/results.js)
        server fills the page with that search's flights (window.__KQ__)
        GET  /api/search/:id/legs/:n      flights + 15-day price strip for a flight
        POST /api/search/:id/date         change the date on the strip
        POST /api/search/:id/select       pick a flight + cabin
        GET  /api/search/:id/summary      priced trip summary
        v   "Continue to passenger details"
 3. Passenger details (views/traveler.html + public/traveler.js)
        header filled from the booking; one form per passenger (adults, children, infants)
        POST /api/search/:id/travelers    validated again on the server, then saved
        v
    "Your details are saved" + booking reference

 "Modify" on pages 2 and 3  ->  /?search=:id   the booking page is pre-filled from the stored search
```

## Files

| File | What it does |
|---|---|
| `server.js` | HTTP server: pages, static files, JSON API, search storage |
| `lib/flights.js` | Flight engine: routes, schedules, durations, time zones, prices, seats |
| `data/airports.json` | 300 airports with coordinates and time zones |
| `data/countries.json` | 224 countries with calling codes (nationality and phone dropdowns) |
| `views/index.html` | Saved Kenya Airways home page (countdown timer included) |
| `views/flight-selection.html` | Saved flight selection page used as the template |
| `views/traveler.html` | Saved passenger details page used as the template |
| `public/booking.js`, `booking.css` | Booking widget: dropdowns, calendar, passengers, multi-city |
| `public/results.js`, `results.css` | Flight selection behaviour: price strip, flight cards, selection, summary |
| `public/traveler.js`, `traveler.css` | Passenger form: fields, dropdowns, live validation, save, confirmation |
| `public/rules.js` | Passenger validation rules, shared by the browser and the server |

## Passenger form rules

- Title, first and last name (letters only, max 28), gender, date of birth, nationality, email, calling code, phone and the privacy consent are required.
- Titles depend on the passenger type and must match the gender (Dr is free).
- Age is checked against the travel dates: adults 12+, children 2 to 11, infants under 2 on the last flight.
- A frequent flyer number needs a program and the other way round. The emergency contact fields are required only when the switch is on.
- Everything is checked again on the server before it is saved.

## Good to know

- Flights, prices and seat counts are **generated demo data** (the same route and date always give the same result), not real Kenya Airways availability.
- Searches live in server memory (kept for 24 hours) and every search's route and dates are appended to `data/search-log.jsonl`. Passenger names, emails and phone numbers are kept in memory only and are never written to the log. Restarting the server forgets open searches; the results page then sends you back to the home page.
- The flight selection page's security policy was tightened to allow only your own server; the saved site's embedded API configuration was removed.
- To change the airports, edit `data/airports.json` (fields: `c` code, `city`, `n` name, `co` country, `lat`, `lon`, `tz` UTC offset in hours).
- To plug in a real flight source later, replace `legData()` and `flightsFor()` in `lib/flights.js`; the pages don't need to change.

## Deploying (GitHub + Render)

1. Push this folder to a GitHub repository (the repository root must contain `server.js` and `package.json`).
2. In Render choose **New > Web Service**, pick the repository, then use:
   Build command `npm install` · Start command `npm start` · Instance type `Free`.
3. The server already listens on `0.0.0.0` and on the `PORT` that Render provides.

On Render's free plan the service sleeps after 15 minutes without traffic (the next visit takes about a minute to wake it)
and its files and in-memory searches are lost whenever it sleeps, restarts or redeploys.
