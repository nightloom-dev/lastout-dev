# bot

Owner: artem. Paths: `apps/worker/src/bot/`, `apps/web/src/telegram/`, `/api/telegram`.

**Purpose.** The horn alarm in private chats and groups, card commands in private chats only.

**Public API.** Bot commands; `POST /api/telegram/link`.

**How it works.** `/start <code>` spends a one-time code from `auth_nonces` (purpose `telegram`); `/start v_<address>` follows a
voyage, so a page can link to `https://t.me/<bot>?start=v_<address>`. An alarm goes to followers and to passengers with a linked
chat. For a payment code the card webhook sends `NOTIFY card_otp, '<card id>'`; the bot reads the code from the API itself.

**Rules.** Horn alarms go before everything else. The bot never shows a card number or CVV.

**Sending.** Everything leaves through one queue, 25 messages a second: 200 chats take about 8 seconds. An alarm is repeated until
5 minutes after the captain is free, other messages for a minute; a call without an answer is given up after 10 seconds. The
limit of one chat delays only that chat; three refused chats in a row pause the whole bot.
