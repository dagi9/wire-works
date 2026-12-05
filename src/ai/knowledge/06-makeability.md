# The checks (design health)

The design-health pass measures the design against the rules of the workshop.
The app ships in **advisory** mode: a check that would block is shown as a
warning that *would* block, with its reason. Only a physically impossible state
is worth a hard stop, and even then the maker decides.

## The eleven checks

| Check | What it measures | Would block? |
|---|---|---|
| `minBendRadius` | The radius of every bend against the minimum radius of the wire in its temper. A closed loop must be at least as wide as the wire itself. | yes |
| `wireLengthShortfall` | The wire that is needed against the wire that is there. | warn |
| `stoneClearance` | The wire against the girdle of a stone: the seat gap, the prongs, the frame. | yes |
| `beadHolePassability` | The wire against the bore of a bead (with 0.1 mm of clearance). | yes |
| `resinCavityConfinement` | The parts that belong inside a resin region — and the ones that do not. | warn |
| `componentCollision` | Two solid parts in the same place. (Resin is a volume and never collides.) | yes |
| `symmetryMismatch` | A pair that should be mirror images, against the fabrication tolerance. | warn |
| `noSolderJointAccess` | Whether a soldered joint has room: 2.5 × wire Ø of free radius around it. | warn |
| `wrapFeasibility` | Whether a wrap can hold: the post must be at least 6 × wire Ø. | warn |
| `pegBoardFeasibility` | The board: at least 6 mm thick, pegs at least 1.5 mm, spacing at least 3 mm. | warn |
| `weaveUnverified` | A woven panel that has not been checked by a physical test. | warn |

## How to read a finding

A finding names the entity, says what is wrong in millimetres, and carries the
confidence of the rule that produced it. Click it in the design-health strip
and the entity is selected on the canvas.

The important part is the **reason**: it says what the maker has to change. A
bend that is too tight is not a rounding error — the wire cracks or springs
back. A bead bore that is too small is not a detail — the wire does not pass.

## The policy

- A rule with `block` severity is reported as a warning in advisory mode; the
  truth (`policySeverity`) is kept, so a future enforced mode changes nothing
  else.
- A rule that is a workshop rule is labelled `Heuristic` and never blocks.
- A finding that needs a physical test says so (`requiresPhysicalTest`).

## The numbers behind the checks

- The minimum bend radius is `factor × Ø` with the temper factor 1.0 / 2.0 /
  4.0 for dead-soft / half-hard / full-hard, 3.0 when the temper is unknown.
- The bead bore keeps a 0.1 mm clearance.
- The stone seat keeps a 0.2 mm working gap.
- The joint access radius is 2.5 × wire Ø.
- The wrap post is at least 6 × wire Ø.
- The symmetry is compared against the fabrication tolerance (0.25 mm by
  default).

## What a check cannot know

A check reads the **document**, not the metal. It does not know the springback
of the particular coil on the bench, the wear of the peg, the roundness of the
stone or the temper of a batch that was never recorded. So a clear design
health is a good start, not a release. The bench decides.
