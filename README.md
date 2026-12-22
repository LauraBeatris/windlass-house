# Windlass House

A small explorable 3D pixel-art diorama that runs in the browser: a sea-green cottage on a floating
island, held up by five patchwork balloons. Walk Juno, a young mapmaker, across the meadow, in through
the front door and up to the loft.

**[Play it here](https://windlass-house.vercel.app)**

## Controls

| Input | What it does |
|---|---|
| WASD or arrow keys | Walk |
| Click or tap the ground | Walk there |
| Shift | Run |
| F, or tap the label | Use the thing nearby |
| Space | Wave |
| Q / E, or the turn buttons | Turn the view |
| Scroll, + / -, or the zoom buttons | Zoom |

On a touch screen you can also drag to walk; drag further to run.

## Run it locally

There is no build step and nothing to install, but ES modules need a web server:

```bash
python3 -m http.server 5181 --bind 127.0.0.1
```

Then open <http://localhost:5181>. You need a browser with WebGL and an internet connection, because
Three.js and the font load from a CDN.

## Layout

- `index.html`: the page, its styles and the on-screen buttons
- `src/`: the world, house, character, controls and renderer, as plain ES modules
- `dev/`: test pages for single parts, not published on the live site
