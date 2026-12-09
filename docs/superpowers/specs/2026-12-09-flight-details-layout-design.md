# Flight details layout — design

## Intent

The flight-details page shows the right data, but it reads as one flat list:
Departure, Arrival, aircraft fields, and the updated timestamp all arrive as
plain labels with uneven spacing and left-aligned text. The original Sailfish
screen grouped the same data into centred Departure and Arrival blocks under
section headers. This change restores that structure in Cascades without
changing what the page shows.

## Goals

- Group each block under a section header: Departure, Arrival, Airplane info.
- Centre city, time, time kind, delay, and gate, as the original did.
- Separate sections with a native `Divider` and consistent `ui.du` spacing.
- Show the status as a coloured status word next to the flight number, and drop
  the duplicate `Status:` line.
- Show aircraft data as scannable key/value rows instead of one run-on label.
- Keep the updated timestamp as a centred footer, hidden when absent.

## Non-goals

- No data-model or API changes, and no new fields.
- The airport codes in the mockup (`BCN`, `MAD`) are sample content only. The
  page keeps the original's city-only line.
- No changes to Search, Recent, Settings, or About.
- No change to repeat-search, cleanup, loading, or error handling.

## Approaches

**A. Faithful to the original (chosen).** Section headers, centred
Departure/Arrival blocks, and a divider between groups. Reads in one pass and
stays close to the Sailfish screen.

**B. Card surfaces per section.** Same order and alignment, but each group sits
on its own surface. Rejected: it adds padding and visual weight, moving away
from the original rather than towards it.

## How it gets built (my calls)

### `FlightDetailPage.qml`

- Title bar: `Flight details`. The content header carries the number, so the
  number is no longer repeated in the title bar.
- Header row: `DockLayout` with `Flight VY1812` (`XLarge`) docked left and the
  status word docked right, coloured from `statusColor()` and vertically
  centred. No separate status light: the Sailfish `GlassItem` was
  platform-specific and a fake dot or glyph would not be native on BB10.
- Outer container: `ui.du(4)` left/right, `ui.du(3)` top, `ui.du(4)` bottom.
- Section separation: native `Divider` between Departure and Arrival, and
  between Arrival and Airplane info; the second divider hides when there is no
  aircraft block. Section titles use `Header { mode: HeaderMode.Plain }`.
- Footer: one centred `Label` reading `Updated on: ` plus `updatedLabel`, small
  and muted, visible only when `updatedLabel !== ""` and
  `hasUpdatedTimestamp`. This keeps the existing test contract.

### `FlightTime.qml`

- `Header` with `sectionTitle`.
- City `Label` (`Large`), time `Label` (`XXLarge`), time-kind `Label`
  (`Small`), delay, and gate, all centred with
  `textStyle.textAlign: TextAlign.Center` and fill alignment.
- Delay keeps its red colour; delay and gate stay hidden when empty.

### `AircraftInfo.qml`

- `Header` titled `Airplane info`.
- Five key/value rows laid out as a horizontal stack: label on the left in
  muted grey, value right-aligned and allowed to wrap, so long model or engine
  strings cannot overlap the label. Keeps the current visibility rule on
  `aircraft_icao`.

### Shared

- Status colour keeps coming from `statusColor()`; the status word keeps coming
  from `field("status")`.
- Every displayed string still passes through `FlightLogic` / safe text.

## What's left to the builder

- Choose the exact `ui.du` values for spacing inside a section, then check the
  page on a device.
- Check how the status word reads in each status colour on the device's theme.
