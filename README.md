# F1 2026 Data Intelligence Dashboard (Web)

## Generate web data

From the project root:

```bash
python scripts/export_web_data.py
```

This reads CSV outputs in `output/csv/`, converts them to JSON, and writes to `web/data/`. It also copies track map PNGs into `web/assets/track_maps/`.

## Open the site

You can open the file directly:

- Open `web/index.html` in your browser

## If local JSON is blocked by CORS

Serve the project with a local HTTP server:

```bash
python -m http.server 8000
```

Then open:

```
http://localhost:8000/web/
```
