# Round trips

The shortest round trip for each driver, straight from two Notion databases. Every driver has a depot and a set
of stops; the block finds the order that visits each stop once and returns to the depot, with every leg, the total
in km and a drawing of the tour. Reassign a stop or move a location in the table below and the tours recompute on
the spot.

It is honest about what it computed: up to 12 stops the order is **exact** (proven shortest, Held-Karp), above
that it is **approximate** (nearest neighbour + 2-opt, no claim to be the shortest), and distances are
**straight lines** (great-circle), not road distances. Stops without a driver or a usable location are listed,
never dropped, and no stop ever moves to another driver.

![Round trips: three drivers' tours, two exact and one approximate](../../docs/screenshots/round-trips.png)

- **Block type:** page block (`/round-trips`), best on a full-width page above the two databases
- **Needs:** two databases, **Drivers** (Name, Depot, Depot latitude, Depot longitude) and **Stops** (Name,
  Driver → Drivers, Latitude, Longitude)
- **Read-only:** it never writes to Notion and makes no network requests

## Set it up

Hand [AGENTS.md](AGENTS.md) to your coding agent, or follow it yourself. It lists every property, how to reuse
databases you already have, and each deploy step.

```sh
npm ci
npm test && npm run check
ntn workers deploy --name round-trips
ntn workers customblocks make --key round-trips --target <page id>   # the block first on the page
NOTION_PARENT_PAGE_ID=<page id> npm run setup     # or DRIVERS_DATA_SOURCE_ID=<id> STOPS_DATA_SOURCE_ID=<id> npm run setup
npm run seed                                     # optional: an invented bakery with 3 drivers and 30 stops
npm run dev                                      # local preview with sample data
```
