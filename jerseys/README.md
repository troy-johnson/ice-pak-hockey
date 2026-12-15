# Jersey designs

The Jersey Lab team pack of Ice Pak. Jersey Lab draws each Jersey Design in 2D and 3D from these files.

- `team.json`: the Kits, their Jersey Designs, colours, marks, and lettering. Sizes are inches, from the maker's spec sheet.
- `art/`: the panel art of each Jersey Design.
- `crest-third.svg`, `anniversary-patch.svg`, and `third-digits.ttf`: written by `make_art.py` from the art of the site. Run it again after a change to that art:

  ```sh
  uv run --with fonttools jerseys/make_art.py
  ```

## Current Red

The third Kit as JOG made it. The sources are the JOG customer art approval form of 20 Jan 2026 and photos of a real Jersey.

- Body PMS 200C, shown as `#BF082F`, the value in the JOG form. Black shoulders, collar, and numbers.
- Black shoulder caps on top of each sleeve: a straight edge 7 in long round the arm, and a curved edge 2.9 in deep, so the cap looks like a half-circle from the side.
- The anniversary patch sits on the flat top edge of each black shoulder cap: `patch_inset` is -0.25, so the patch laps 1/4 in over the cap.
- Crest 12 in tall. Back number 12 in, sleeve numbers 4 in and 7 in down the sleeve, below the shoulder cap, in JOG's Pro Block. No nameplate.
- `third-digits.ttf` holds the digits only, traced from the JOG catalog.
- JOG Pentagon Neck: a round opening with black binding and a pentagon insert of body cloth.

## Direction A

Direction A keeps Current Red's colours, crest, shoulder caps, collar, and block numbers. It drops both anniversary patches.

The hem uses the mountain line from the away proof. The sleeve stripes turn at 58% of the distance from the outer crease to the underarm. Both panels use the home jersey's narrow stripe, gap, and wide stripe in black. See `kit_away` and `kit_home` in `site/scripts/jersey_art.py`. The front mirrors the back so the stripes meet at each side seam.

## Build

Jersey Lab is in `~/projects/jersey-lab`. From there:

```sh
uv run --locked python lab.py --team ~/projects/ice-pak-hockey/jerseys          # local server
uv run --locked python lab.py --team ~/projects/ice-pak-hockey/jerseys --build dist/ice-pak
```

Keep maker proofs, sponsor art, and Player data out of this folder. The repo is public.
