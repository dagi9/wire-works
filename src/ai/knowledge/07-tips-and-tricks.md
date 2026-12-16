# Tips and tricks at the bench

There is no forum behind this app, so the tips live here. These are the things
that are learned at the bench and not in a textbook: how to avoid the common
mistakes, how to get a clean result the first time, and how the app can help.

## Before you bend anything

- **Mark the temper on the batch, not in your head.** Dead-soft wire takes a
  tight bend and stays there; half-hard holds a shape but springs; full-hard
  wants to be straight. The bend radius in the app follows the temper you
  recorded — an unknown temper is charged 3 × Ø, the safe (conservative) price.
- **Cut 10 % more than you think.** The cut list adds a trim allowance of 10 mm
  per section. Take the number from the cut list, not from the drawing.
- **Straighten before you bend.** A coil of wire carries a memory. Pull it
  through your fingers or run it over a dowel; a kink you bend into a corner is
  a kink you cannot remove later.
- **Do one bend at a time and check it.** Bend to the peg, put the piece down,
  look at it in the light. Twenty seconds of looking saves twenty minutes of
  unwrapping.

## The corner that never looks right

- The classic mistake is a corner with too small a radius: the wire cracks on
  the outside or flattens on the inside. The app sizes the peg from the radius
  the wire can hold (`R = pegØ/2 + wireØ/2`) — use that peg and the corner comes
  out clean.
- When two corners meet, the **inner** radius is the one that matters: the
  inside of the corner needs a *larger* radius than the outside, because the
  wire is being stretched there.
- **Fillets, not mitres.** Two paths that meet at a sharp angle should be
  joined with the curve fillet action and a radius the wire can hold. The app
  widens the offset of a frame until its corner radius keeps the working gap —
  do the same by hand.
- **Push the wire around the peg, never pull it.** Pulling thins the wire and
  puts a twist in it. Push with the flat-nose pliers, turn the work, let the
  wire wrap itself around the peg.

## The wrap

- A wrap post is at least **6 × the wire diameter** wide. A thin post lets the
  wire slide off; a thick post eats the wire and leaves no room for the turns.
- **Three to four turns**, no more. Four turns is plenty for a P-loop; a fifth
  turn is wire you do not need and a bump you have to hide.
- Wrap on a **mandrel** when the wrap has to be round (a bead frame, a coil);
  wrap on a **post** when it only has to hold (a P-loop, an eye loop).
- Count the wire: one turn around a post of `d` with a wire of `Ø` costs
  `π × (d + Ø)`. Three turns around a 4.8 mm post cost about 53 mm of a 0.8 mm
  wire. The app adds exactly this to the cut list.
- **The tail is the weakest point.** Leave the tail *along* the wire, not
  sticking out sideways, and trim it flush with the pliers.

## Stones

- **A stone is never peg-formed.** The wire is wrapped around the girdle on the
  mandrel. The jig gets you to the wrap; it does not do the wrap.
- Keep the wire on the **girdle** (the widest part of the stone), not on the
  crown: a wrap on the crown slides down when the piece is worn.
- The **seat gap** is 0.2 mm: close enough to hold, loose enough that the wire
  does not fight the stone. A bezel that is too tight cannot be closed, and a
  bezel that is too loose lets the stone out.
- **Prongs stand beside the stone**, not over it: over the stone they catch on
  a sweater; beside it, they hold the girdle.
- Test the fit with the stone in place **before** the final tightening. A
  stone that does not sit is a stone that will not sit.

## Beads

- The bore decides the wire — and the bore has to be measured, not assumed. A
  1.3 mm bore takes 18 g; 20 g only just fits and only just.
- **Thread the bead before you close the loop.** Once the path is closed, the
  bead has to come off over the end of the wire, which means unwrapping.
- A bead that sits loose on the wire rattles and wears the hole. A bead that
  is forced in spreads the wire and splits the bead. The clearance is 0.1 mm:
  enough to slide, tight enough to hold.

## Jump rings and findings

- A jump ring is a **cold mechanical closure**: open it sideways with two
  pliers, slip it through, close it sideways. Never twist the ends apart — that
  is how a ring opens on the wearer's ear.
- Close the ring with the **two-pliers twist**, not with the fingers: the ring
  has to end up with the seam on the inside of the curve, where it cannot catch.
- The ring is 10–18 g; the bore of a ring is its inner diameter
  (`outer − 2 × wireØ`). A 4 mm 18 g ring has a 1.96 mm bore.
- A finding is **attached**, not formed. If the app says *attach the earring
  hook*, it means hang it on a jump ring and close the ring around the loop of
  the section — not solder the hook to the wire.

## Soldering (when the maker solders)

- **A soldered joint needs room.** The app asks for 2.5 × wire Ø of free radius
  around a joint so the iron and the solder can reach it. A joint buried under
  a wrap cannot be soldered properly — it will be a cold joint.
- Clean the surfaces: oxide is the enemy. A light touch with abrasive on the
  joint, flux, and a quick, deliberate heat.
- **Solder does not add strength to a cold joint.** If the joint has to carry
  the load, it needs to be a mechanical connection first.

## Resin

- The pour is **3 mm deep in two layers** by default, 120 s of UV per layer at
  40 W; the maximum depth of one pour is 6 mm and the minimum layer is 1.5 mm.
- Resin **shrinks about 2 %** while it cures. A cavity that is exactly the size
  of the part will squeeze it; leave the working gap.
- The wire has to be **in place before the pour** — resin cannot be undone, and
  a wire that moves in the resin breaks the setting.
- Cure it out of the sun and out of the dust, and let it cool before you handle
  it: the last minutes of the cure are when the resin finishes hardening.

## The jig board itself

- **Print at 100 % / actual size.** Fit-to-page is the enemy of a 1:1 sheet.
- **Measure the 100 mm verification bar** before you drill. The default
  tolerance is 0.2 mm per 100 mm; a sheet that is 1 % out drills every hole
  3 mm out on a 300 mm board.
- Print on a **good paper or a matte film** — a glossy sheet makes the peg
  marks disappear under the light.
- **Drill from both sides** (or back the board with a scrap of MDF) so the
  drill does not walk on the first bite.
- A **post is seated, a nail is hammered**: the first tap of the hammer sets
  the nail, the rest straightens it.
- Keep a spare 6 mm nail and a spare post in the drawer. The jig is a tool,
  not a treasure.

## Working in the app

- **Name your sections as you go** ("earring hook", "stone frame", "bail"). The
  cut list, the jig and the checklist all work per named section; an unnamed
  piece is one long line of wire.
- **Use the library.** The technique recipes are parametric: insert the bezel
  technique, change `stoneWidthMm`, and the frame grows around the new stone.
- **Use relations instead of redrawing.** A wrap relation keeps the wire around
  the stone when the stone changes; a tangent relation keeps the wire on the
  bead. The driver holds the truth.
- **Start from a picture.** Put the reference under the sketch at a known scale
  (`mmPerPx`), trace the silhouette into a component, and the makeability
  checks measure the real outline.
- **Check the health before you print.** A clear design health saves a board.
- **Export the sheet, the cut list and the checklist** and take them to the
  bench: the app cannot come with the wire.
- **Record what you measure.** A springback factor that was measured turns a
  heuristic prediction into a `Measured` one — and the next piece is better
  because of it.
