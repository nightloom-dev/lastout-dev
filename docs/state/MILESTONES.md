# Вехи

Веха = вертикальный срез, который можно запустить и посмотреть. Текущая — с `status: active`.
Статусы: planned · active · demo (ждёт гейтов) · done.

## M0: Архитектура и скелет — status: done

- Эпик: lastout-fwi (срок 2027-01-01)
- Гейты: выключены (`gates = false`)
- Цель: ТЗ разобрано, модули и границы зафиксированы, контракт `packages/core` согласован обеими машинами, скелет web, worker и
  программы собирается, `scripts/verify` зелёный.
- Критерии демо: сайт-скелет и worker запускаются локально; CI зелёный на `main`, программа собирается в CI; контракт
  одобрен второй машиной; показаны допущения A-1…A-9.
- Как запустить демо (проверено 2026-12-31 на e42b9f2; ключи не нужны, нужен пустой PostgreSQL):
  1. `npm ci`
  2. `export DATABASE_URL=postgres://… RPC_URL=https://api.devnet.solana.com SESSION_SECRET=$(openssl rand -base64 32)
     NEXT_PUBLIC_SITE_URL=http://localhost:3000`, затем `npm run migrate`
  3. `npm run dev:web` — http://localhost:3000: главная, `/how`, `/captains`, `/cards`, `/me`, `/scan`. Рейсов нет, рынок
     пишет «Unavailable»: без `VIBED_TERMINAL_KEY` так и должно быть. Без `RPC_URL` список рейсов отвечает ошибкой 500.
  4. `npm run start:worker` — `http://localhost:8081/health` отвечает `{"ok":true}`; в логе видно, что выключено без ключей.
  5. Программа: `scripts/program-check` (нужен Rust), в CI это шаг `program`.
- Согласие по контракту: по решению naezo от 2026-12-31 посажен при зелёном CI, просмотр artem — после.
- Новые допущения: A-1…A-13
- Отчёт арх-аудита (2026-12-31, e42b9f2; чтением и `npm run arch`, без базы и живых API): границы модулей соблюдены,
  нарушений 0, клонов 0, новых инвариантов не нужно. Документы приведены к коду.
  - Главное: бот запускается без клиента карт, поэтому команды карт и коды оплаты не работают — lastout-h2r.26 (P1); исправлено в PR 38.
  - Ещё: разбор `Voyage` в слушателе не сверяется с IDL (h2r.29, PR 38), сканер ходит за свечами мимо `packages/vibed` (h2r.27, PR 39),
    дубль `useLoad` (h2r.28). Все четыре — модули artem.
  - Разрешены, но пока не установлены: `@anchor-lang/core`, `@solana/spl-token`, `@solana/wallet-adapter-base`.

## M1: MVP — рейс, гудок, доля, песочница карт — status: active

- Эпик: lastout-h2r (срок 2027-01-03)
- Цель: F1–F8. Гость видит `PassengersAboard`, капитан открывает рейс, пассажир садится и выходит, доля начислена, карта в
  песочнице пройдена, проект сдан.
- Сценарии: AC-1…AC-8
- Куски для показа: программа и её тесты; рынок и экран рейса; гудок в браузере; карты и комиссии.
- Критерии демо: сценарий целиком на живом сайте (открыть рейс, сесть, гудок, выйти, получить долю), e2e вехи зелёные.
- Ждёт живой части: деплоя программы в mainnet и ключей Vibed. До них «живой сайт» не показать, поэтому веха не закрыта.
- Как запустить демо на стендах (проверено руками 2026-12-31 на 9cd25c0; ключи не нужны, нужен пустой PostgreSQL). Каждый
  запуск — в своём терминале с одним и тем же окружением:
  1. `npm ci`, затем окружение:
     ```bash
     export DATABASE_URL=postgres://… RPC_URL=http://127.0.0.1:4801 RPC_WS_URL=ws://127.0.0.1:9
     export NEXT_PUBLIC_PROGRAM_ID=7CtSFwvaun5DbnRmUz1cvYNDE1atMBJJwb4SdnQczznq
     export FEE_WALLET=2KW2XRd9kwqet15Aha2oK3tYvd3nWbTFH1MBiRAv1BE1 SESSION_SECRET=$(openssl rand -base64 32)
     export VIBED_API_URL=http://127.0.0.1:4802 VIBED_TEST_KEY=vbd_test_e2e VIBED_WEBHOOK_SECRET=e2e
     export VIBED_TERMINAL_URL=http://127.0.0.1:4801/terminal VIBED_TERMINAL_KEY=pk_term_e2e
     ```
  2. Стенды узла Solana и карт: `NODE_PORT=4801 npx tsx e2e/node.ts` и
     `CARDS_API_PORT=4802 WEBHOOK_URL=http://localhost:4800/api/webhooks/vibed npx tsx e2e/cards-api.ts`
  3. `npm run build:web`, затем `npx tsx e2e/prepare-db.ts` и `npx tsx e2e/seed.ts`: миграции и четыре рейса.
  4. `PORT=4800 npm run start:web` — http://localhost:4800: `/`, `/how`, `/launch`, `/captains`, `/cards`, `/me`, `/scan` и
     страница рейса `/v/<адрес>`.
  5. `VIBED_TEST_KEY= WORKER_PORT=4803 npm run start:worker` — `http://localhost:4803/health` отвечает `{"ok":true}`; `ws error`
     в логе ожидаем: у стенда нет WebSocket.
  6. Шаги с кошельком (открыть рейс, сесть, выйти) руками на стенде не пройти: тестовый кошелёк есть только в Playwright.
     Их проходит e2e в CI; посмотреть глазами — `npm run e2e -- --headed` (этот запуск не проверен).
- Отчёт арх-аудита (2026-12-31, 9cd25c0; чтением и `npm run arch`, без базы и живых API): нарушений границ 0, зависимости
  разрешены, четыре находки M0 закрыты, новых инвариантов не нужно. Документы приведены к коду.
  - Задача: свой опрос в `me-screen.tsx` рядом с `use-load` — lastout-dhl.14 (artem).
  - Дубли без задач: разбор времён рейса (три места, общее место — `packages/core`, нужно согласие artem); запись
    `payout_reversal` в web и worker; ссылка на Phantom; адреса программ токенов.
  - Предложения: добавить `scripts` в `npm run arch`; вписать в `OWNERS` `scripts/cards-smoke.ts` и `scripts/backup`.

## M2: Финал — тревога, вместимость, акции, выплаты — status: active

- Эпик: lastout-dhl (срок 2027-01-06)
- Цель: F9–F14 и безопасность карт. Режем с конца: F14, F13, F12, F11.
- Сценарии: AC-9…AC-15
- Идёт вместе с M1, без паузы на демо: решение naezo от 2026-12-31. M1 ждёт живой части: деплоя программы и ключей Vibed.
- Куски для показа: вместимость (рынок и worker); выход на карту; тревога и телефон; рейс на акции; проверяемая сборка.
- Части naezo: влияние на цену и отказ в посадке (dhl.3), worker вместимости (dhl.4), выход на карту (dhl.5), телефон и Phantom
  (dhl.6), экраны в дизайне (dhl.7), проверяемая сборка (dhl.8). Сценарии AC-10 и AC-13 (dhl.9) — artem.
- Критерии демо: выплата на живую карту, тревога в Telegram ведёт к выходу с телефона, рейс на акции прошёл цикл.
- Как запустить демо: —
