# voyage

Owner: naezo. Paths: `apps/web/src/voyage/`, `apps/web/app/(trade)/`.

**Purpose.** Screens `/` and `/ships` (the same page for now), `/v/:pda`, `/launch`, `/how`: launch, boarding, exit, horn alarm, `Simulate Betrayal`, `Horn Replay`.

**Public API.** Pages only.

**Landing.** `/landing` for now: nothing links to it and search engines are told to stay away, until it takes over `/`. One
WebGL canvas is fixed behind the page, and `measure` tells the film where the sections stand. Scenes of the film that the page
does not have yet are placed below its end. Without WebGL the ship is a picture. The seconds it promises are the shortest
headstart the program allows.

**Rules.** The timer is corrected by the time of the last block. The withdraw button turns on only after a successful simulation.
A purchase without a lock survives a closed tab (`localStorage`) and is never repeated. The limits of the guarantee are shown
next to the lock.

**The voyage page.** The picture of the ship, the heading and the chart come first; the lock, the crew and the tests are below.
The pier (a column, or a sheet under the thumb on a phone) holds the verdict on the price and the buttons, so the exit is never
behind the page. The verdict compares the price now with what the captain paid and says so when it cannot. The page turns to
night from the horn until the voyage is closed. Styles are in `voyage.css`, all under `.voyage`.

**Exit to a virtual card.** Offered to the signed-in owner of a live card. One wallet prompt signs the sale and the transfer of
USDC; the transfer is sent only after the chain has confirmed the sale. A transfer that was not confirmed can be repeated
while the payment is valid and only in the open tab: it is not stored. The repeat first makes
sure that the earlier transfer can no longer arrive, so a card is never paid twice. `payAddress` of a payment is taken as a wallet
address, and the USDC goes to its associated token account.

**Sale.** After the horn a sale is prepared in advance and rebuilt every 30 seconds; one older than 45 seconds is not used.

**Simulate Betrayal.** Runs on this voyage or on another one that fits; the last run that ended with `PassengersAboard` is
kept in this browser and shown as recorded when no voyage fits.
