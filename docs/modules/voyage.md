# voyage

Owner: naezo. Paths: `apps/web/src/voyage/`, `apps/web/app/(trade)/`.

**Purpose.** Screens `/` (the landing), `/ships` (all voyages and the market), `/v/:pda`, `/launch`, `/how`: launch, boarding, exit, horn alarm, `Simulate Betrayal`, `Horn Replay`.

**Public API.** Pages only.

**Landing.** The page on `/`. The name of the product in every header leads to it, and it leads to `/ships` and `/launch`. One
WebGL canvas is fixed behind the page, and `measure` tells the film where the sections stand. Every scene of the film has its
section on the page: the ship, the queue, the card, the horn and the vote; "Sell first" ends in the refusal dialog. Without WebGL the ship is a picture. The seconds it promises are the shortest
headstart the program allows. The vote of the hackathon is cast on another site, so the page asks the visitor who comes back and
keeps the answer in `localStorage`. The server passes its time to the page, so both agree on whether the vote is still open; the
button goes away by itself when it closes (`vote.ts`). Links to the page show `opengraph-image.png`; its full address starts with
`NEXT_PUBLIC_SITE_URL`.

**Rules.** The timer is corrected by the time of the last block. The withdraw button turns on only after a successful simulation.
A purchase without a lock survives a closed tab (`localStorage`) and is never repeated. The limits of the guarantee are shown
next to the lock.

**The voyage page.** The picture of the ship, the heading and the chart come first; the lock, the crew and the tests are below.
The pier (a column, or a sheet under the thumb on a phone) holds the verdict on the price and the buttons, so the exit is never
behind the page. The verdict compares the price now with what the captain paid and says so when it cannot. The page turns to
night from the horn until the voyage is closed. `scene.ts` maps our voyage, trades and candles to what the stage draws (pure);
`picture.tsx` runs the stage and says when the page is night; `night.tsx` is what is written then, with the countdown in the
title of the tab. Without WebGL 2 or a graphics card the words, the chart and the buttons stay, and the page says why there is no ship. Styles are in `voyage.css`, all under `.voyage`.

**The alarm on other pages.** `alarm.tsx` sits in both layouts and watches the ships on which the visitor has a seat, by the wallet
they signed in with or the one that is connected. It reads the voyages, the trades of those whose horn has sounded and the event
stream; without a wallet it asks for nothing. The band goes into `shared/dazzle/ui/alarm-slot.ts`, and `Frame` and the landing
show it, so a page in a frame gets it for free. The ship with the least time left comes first; its own page shows no band.

**The launch page.** The ship lies on the slip: its stripes run while the captain chooses, and its paint comes from the stern
as far as the choice has got (a token, then the amount). They run faster while the launch is on its way and stop only when the
chain has confirmed the lock; a launch that failed leaves them running. Then the page waits for the ship to stop and opens the
voyage. `launch.css` places the water and the sun, and `slipway.ts` puts the ship by them.

**The order on the pier.** The verdict, the buttons of the captain, then the trade. Whoever holds the token, and everyone after the
horn, finds `Evacuate` first; everyone else finds the amount and `Board` first, and that button stays in sight. The captain is
asked once more before the horn. A question or a form that opens takes the focus onto itself, never onto its button. When the
verdict is against boarding while the server still takes passengers, the line under `Board` says why.

**Exit to a virtual card.** Offered to the signed-in owner of a live card. One wallet prompt signs the sale and the transfer of
USDC; the transfer is sent only after the chain has confirmed the sale. A transfer that was not confirmed can be repeated
while the payment is valid and only in the open tab: it is not stored. The repeat first makes
sure that the earlier transfer can no longer arrive, so a card is never paid twice. `payAddress` of a payment is taken as a wallet
address, and the USDC goes to its associated token account.

**Sale.** After the horn a sale is prepared in advance and rebuilt every 30 seconds; one older than 45 seconds is not used.

**Simulate Betrayal.** Runs on this voyage or on another one that fits; the last run that ended with `PassengersAboard` is
kept in this browser and shown as recorded when no voyage fits. By day the two proofs stand on the picture: the network is asked
first, and only the answer `PassengersAboard` moves the ship and puts the word over the picture. Then a red receipt says what the
program said. Any other answer or a failure goes straight to the receipt. At night the word is not shown, because it would cover
the clock, and the proofs are blocks below the picture.

**The tale on `/how`.** One example voyage from the open sea to the last light, turned by one dial (`how/`). `story.ts` says what is
true at every place of the dial and takes its limits from `packages/core`; `use-story.ts` plays it and moves the picture;
`Tale.tsx` draws it. The numbers are made up and the page says so. The story plays once per visit and only while it is on screen;
with reduced motion it stands still. `Simulate Betrayal` on this page asks the real network and plays a refusal in the same
picture; turning the dial meanwhile cuts the play short, and the answer stays on the pier.

**Horn Replay.** The recorded steps of a finished voyage of our team, one after another, always labelled `Recorded`. The horn closes
it, like the betrayal, so that nothing takes the focus or the clock away from whoever has to leave.
