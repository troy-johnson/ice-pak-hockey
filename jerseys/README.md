# Jersey designs

The Jersey Lab team pack of Ice Pak. Jersey Lab draws each Jersey Design in 2D and 3D from these files.

- `team.json`: the Kits, their Jersey Designs, colours, marks, and lettering. Sizes are inches, from the maker's spec sheet.
- `art/`: the panel art of each Jersey Design.
- Each `data-stripes="true"` group contains the replaceable hem or sleeve stripes. Keep the piping and shoulder art outside these groups. The matching socks use the `sock_style` pattern and the colours in `team.json`.
- `crest-third.svg`, `anniversary-patch.svg`, and `third-digits.ttf`: written by `make_art.py` from the art of the site. Run it again after a change to that art:

  ```sh
  uv run --with fonttools jerseys/make_art.py
  ```

## Home Blue and Away White

The home crest comes from `Jesey_Logos.ai`. The away crest comes from `Logo_IcePak.ai`. To regenerate the crests, home flag, and both number fonts, run:

```sh
SOURCE_DATE_EPOCH=1797292800 uv run --with fonttools --with pymupdf jerseys/make_art.py --blue-white "/path/to/art"
```

The home jersey uses the Chief numbers, flag patches, and white piping. The away jersey has a navy yoke and sleeves. A white line separates the navy back digits from the blue outline. The away proof supplied the 9 and 7. See `site/scripts/away_font.py` for the other digits.

The sleeve and hem shapes follow the measurements in `kit_home` and `kit_away` in `site/scripts/jersey_art.py`. The fronts mirror the back hem at the seams. The front piping, crest sizes, and pro collar shapes are estimates for review.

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

## Manager access

The `ice-pak-jersey-lab` Worker serves only `jerseys.icepakhockey.com`. The **Ice Pak Jersey Lab** application in Cloudflare Access covers the entire hostname. It uses the same email login as **Ice Pak Managers**. Update both Allow lists when Managers change. Keep their addresses out of git.

Before deployment, check that the application covers all paths and allows only Managers. Check its audience against `POLICY_AUD` in `site/jersey-lab/wrangler.jsonc`. The Worker checks the hostname and the signed Access token before it serves any file. Keep `run_worker_first` on and `workers_dev` and `preview_urls` off.

## Saved designs

Managers can save their edits as Saved Designs. The Worker keeps them in a separate D1 database, `jersey-lab-designs`, with the binding `DESIGNS`. The Ice Pak site database does not hold them. `site/jersey-lab/designs.ts` has the API, and `site/jersey-lab/migrations/` has the schema.

- Each save adds a revision. Nothing is deleted: a Manager can archive a design and restore it later.
- A save names the revision that it changes. The Worker refuses it when another Manager saved first.
- The Worker records the email of the signed-in Manager on each save. Do not export the database into this repo, because the repo is public.

Managers can also upload artwork. `site/jersey-lab/artworks.ts` has that API, and the same database holds the files. The browser cleans each file. The Worker refuses scripts, links, and any tag that is not on its list.

Apply a new migration before the deploy that needs it. From `site/`:

```sh
pnpm exec wrangler d1 migrations apply jersey-lab-designs --remote --config jersey-lab/wrangler.jsonc
```

To test without Cloudflare Access, run the local Worker in `wrangler.dev.jsonc`. It has no login check, so never deploy it. Build the site to a temporary folder first, then from `site/`:

```sh
pnpm exec wrangler d1 migrations apply jersey-lab-designs-dev --local --config jersey-lab/wrangler.dev.jsonc
pnpm exec wrangler dev --config jersey-lab/wrangler.dev.jsonc --assets /path/to/build
```

## Build and deploy

**Do not deploy the pack in this folder.** The live site is built from `teams/ice-pak-live` in the private `jersey-lab` repo. That pack has more Jersey Designs than this one, so a deploy from this folder removes them from the site.

Run these commands from the Ice Pak checkout that contains the current Worker. Keep the private board history outside both repositories. Restore the archive before a rebuild on another computer.

```sh
site="$PWD/site"
cd ~/projects/jersey-lab
npm ci
uv run --locked python lab.py --team teams/ice-pak-live --build "$site/jersey-lab/dist" --history ~/jersey-boards/ice-pak
cd "$site"
pnpm install --frozen-lockfile
pnpm exec wrangler deploy --config jersey-lab/wrangler.jsonc --dry-run
```

Check that `site/jersey-lab/dist` contains only the intended viewer, boards, and models. Ask Troy before the first production deployment. From `site/`, deploy the Jersey Lab Worker with its own configuration:

```sh
pnpm exec wrangler deploy --config jersey-lab/wrangler.jsonc
```

In a signed-out browser, check `/`, `/jersey-pentagon.glb`, and `/board-third.current.v1.png` on the jersey hostname. Each request must require login or return a refusal. Check that Cloudflare lists no active preview or `workers.dev` addresses. Sign in as a Manager on a phone and a computer. Open a board, compare the jerseys, and rotate a model.

## Local preview

Jersey Lab is in `~/projects/jersey-lab`. From there:

```sh
uv run --locked python lab.py --team ~/projects/ice-pak-hockey-jerseys/jerseys --history ~/jersey-boards/ice-pak
```

Keep maker proofs, sponsor art, and Player data out of this folder. The repo is public.
