<div align="center">

# windlass house

a little pixel-art cottage, held up by five patchwork balloons

[windlass-house.vercel.app](https://windlass-house.vercel.app)

<br>

<img src=".github/readme/island.png" alt="a sea-green cottage with a plum roof and a round tower, on a small floating island among the clouds, hanging from five patchwork balloons" width="100%">

</div>

<br>

a windlass is the winch that lets a rope out and hauls it back in. this house has one on the roof, and one indoors.

you walk around as juno, a young mapmaker in a coral raincoat: across the meadow, in through the front door, and up to the loft.

<p align="center">
  <img src=".github/readme/porch.png" alt="juno on the garden path, by the letterbox, with a goat asleep near the pond" width="32.5%">
  <img src=".github/readme/room.png" alt="juno inside the house, next to the map table, with the roof and front walls lifted away" width="32.5%">
  <img src=".github/readme/loft.png" alt="juno up in the loft, beside a bed with a patchwork quilt" width="32.5%">
</p>

<br>

## what you can do

- light the stove, or damp it
- draw a chart on the map table, then plot a route
- spin the globe, switch the lamp, turn the winch
- play the radio, or hush it
- climb to the loft and fly a paper glider
- turn the house around to see it from all four sides

<br>

## getting around

| | |
| --- | --- |
| `w` `a` `s` `d` or arrows | walk |
| click or tap the ground | walk there |
| `shift` | run |
| `f`, or press the label | use what's nearby |
| `space` | wave |
| `q` `e` | turn the view |
| scroll, or `+` `-` | zoom |

on a phone, drag to walk. drag further to run.

<br>

## how it's drawn

- the world is real 3d, drawn small and scaled up in whole steps, so every pixel stays square
- the dark outlines are found from depth, one pixel wide
- the textures are painted in code. there are no image files
- when you step inside, the roof and the two walls facing you lift away

three.js, plain es modules, no build step.

<br>

## run it

```bash
python3 -m http.server 5181 --bind 127.0.0.1
```

then open [localhost:5181](http://localhost:5181). three.js and the font come from a cdn, so you need to be online.
