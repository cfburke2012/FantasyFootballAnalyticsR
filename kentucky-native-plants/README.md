# Northern Kentucky Native Perennial Picker

A self-contained static web app that helps users in Boone, Kenton, and
Campbell counties pick a native perennial flower for their garden.

It includes the 120 native perennial species inventoried in
*"Ecological Analysis and Comprehensive Inventory of Native Perennial
Flowers in Northern Kentucky"* organized into three ecological guilds:

- Spring ephemerals & woodland perennials (47)
- Summer/autumn prairie, savanna, and barren perennials (44)
- Wet meadow, riparian, and saturated wetland perennials (29)

For each plant the app shows:

- Common and botanical name
- A photo (loaded live from Wikipedia)
- Bloom period
- Flower color(s)
- Sun exposure
- Soil type(s)
- Watering needs
- Ecological notes and pollinator associations

## Filtering

The sidebar supports filtering by **bloom time**, **flower color**,
**soil type**, **watering needs**, **sun exposure**, and **ecological
guild**, plus a free-text **search** over common and botanical names.

## Running it

It's a static site – no build step. Just open `index.html` in a
browser, or serve the folder with any static server:

```sh
cd kentucky-native-plants
python3 -m http.server 8000
# then visit http://localhost:8000
```

Photos use the public Wikipedia REST API
(`/api/rest_v1/page/summary/<Botanical_name>`) and are cached in
`sessionStorage`. An internet connection is required for images;
the placeholder fall-back is shown otherwise.

## Files

- `index.html` – page structure
- `styles.css` – styling
- `plants.js`  – plant database (one entry per species)
- `app.js`     – filter logic, rendering, modal, image fetching
