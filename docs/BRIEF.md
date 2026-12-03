# TindaTrack: build brief

I own a small sari-sari store in the Philippines. Tracking our money is hard, and so is knowing which items will run out soon. Build **TindaTrack**: a mobile app that my family and I use on our phones to sell, restock, track utang, and see which items need restocking.

## Goals and constraints
- Build it for our own store first. It is also my personal project, so I want to understand how it works.
- I may offer it to other sari-sari stores later. Don't build accounts, payments or multi-store features now, but keep the door open: put a storeId on every record, keep store-specific details (store name, grocery days, prices, quick buttons) in settings instead of hardcoding them, and use only libraries whose licenses allow commercial use.
- **Everything must stay free.** Use only free tools, free tiers and free libraries. If any step would cost money now or later (paid services, app store fees, paid plans), stop and tell me before doing it, and suggest a free alternative.
- **Keep setup minimal.** Prefer no accounts, servers or cloud services unless a feature truly needs one.
- Explain each important decision in a sentence or two as you go, in plain language, so I can learn from the project and maintain it myself.

## Who uses it
- Me and family members, each on our own phone. Android is the main target. Anyone on an iPhone will use the web version at first; a native iPhone build may come later.
- We are not technical. The store gets busy, so selling must take only a few taps.
- Mobile signal is unreliable. The app must work fully offline.

## Tech direction (suggest alternatives only if you have a strong reason)
- **Expo (React Native) with TypeScript**, on the current stable Expo SDK, using Expo Router. One codebase for Android (main), web (for iPhone users for now), and iOS (later). Keep dependencies few.
- **Offline-first local database:** expo-sqlite (a light ORM such as Drizzle is fine). Put all storage behind a small data layer. Check whether the chosen storage works on the web build; if it doesn't, use a web adapter behind the same interface.
- **Barcode scanning:** expo-camera's built-in barcode scanner (CameraView). Support EAN-13, EAN-8, UPC-A, UPC-E and Code 128. Make scanning fast: continuous scan, short beep or vibration on success, ignore the same code repeated within about 1.5 seconds. Check whether scanning works on the web build in iPhone Safari; if it doesn't, add a web-only fallback (e.g., ZXing).
- **External scanners:** also accept a Bluetooth/USB barcode scanner that types like a keyboard (a focused input on the sell and restock screens that submits on Enter).
- **Sync between family phones** comes in Phase 3, but design for it now: UUID ids, createdAt/updatedAt on every record, soft deletes. Stock must be a ledger of movements, not one number that gets overwritten.
- Store money as integer centavos and display in ₱. Use Asia/Manila time for "today", days and weeks.
- Prefer libraries that work in Expo Go during Phase 1. If something needs a development build, tell me before adding it.

## Core concepts
- **Product:** name, category, one or more barcodes (optional, since some items have none), base unit (usually "piece"), selling price, current cost, low-stock settings, optional expiry tracking.
- **Units and tingi:** a product can be bought in packs (box of 12, ream of 20 sticks, sack) and sold in different units (per piece, per pack, per takal). Every unit converts to the base unit, and they all draw from the same stock. Example: restocking 1 box of Lucky Me adds 12 pieces; selling 1 stick of cigarettes removes 1 from a 20-stick pack.
- **Stock movement (ledger):** sale, restock, count adjustment, household use ("kuha ng bahay"), spoilage/expired, return. Current stock = sum of movements.
- **Sale:** line items, payment type (cash or utang), optional suki, the user who made it, timestamp.
- **Restock (purchase):** items, quantity, unit, cost paid, where bought (Puregold, palengke, supplier). Update a moving average cost per base unit so profit is accurate.
- **Suki and utang:** a customer list. Utang is a ledger of charges (from sales) and payments; the balance is computed from it.
- **Expense:** electricity, rent, transport to the grocery, and so on.
- **Cash count:** expected cash in the kaha vs. actual counted cash, per day.
- **E-load and GCash:** tracked separately from stock sales because they earn fees, not markup.

## Phase 1: build this first
1. **Products:** add and edit products, scan a barcode to fill the barcode field, set units and pack sizes. An unknown barcode during selling or restocking opens a quick-add form (name, price, unit), so new items take seconds to set up.
2. **Sell screen:** scan items or tap big quick buttons for items without barcodes (ice, eggs, pandesal, loose rice, single sticks). Show a running total, adjust quantities, choose cash (show change) or utang (pick suki), confirm. Add a price-check mode that scans without selling.
3. **Restock:** scan or pick items, enter quantity, unit and cost paid. Stock and average cost update.
4. **Stock count:** count a product (or a shelf), and the app shows the difference from expected stock and saves an adjustment with a reason.
5. **Days left and restock list:** for each product, show average daily sales, stock on hand and estimated days left. Build a restock list for my next grocery trip with a suggested quantity in purchase units (see Forecast logic).
6. **Today screen:** sales, profit (sales minus cost of goods sold), number of transactions, utang given and collected today, top 5 items, items running out soon.
7. **Utang:** suki list with balances, history per suki, record payments, sort by biggest and oldest balance.
8. **Backup:** export the whole database to a file I can share (Google Drive, Messenger, email) and restore from it. Our data lives only on the phone until Phase 3, so this matters.

## Phase 2
- Expenses, household use and spoilage entries, end-of-day cash count, expiry alerts.
- E-load and GCash cash-in/cash-out tracking.
- Local notifications (expo-notifications): reminder the day before grocery day with the restock list, items about to run out, old utang (e.g., unpaid for 30 days), expiring items.
- Reports: daily, weekly and monthly sales, profit, expenses, best sellers, slow movers (items with stock but few sales), outstanding utang total.
- Export reports to CSV.

## Phase 3
- Multiple users and sync across family phones, with conflict-safe merging of the movement ledger. Each user has a name and a simple PIN. Must stay free: compare options such as a free tier of a hosted database (e.g., Supabase) vs. syncing over the store's Wi-Fi or by sharing a sync file, and explain the trade-offs before choosing.
- Patterns: show payday effects (15th and 30th), weekday vs. weekend, and holiday seasons, and factor them into restock suggestions.
- Weekly summary screen that can be shared as an image.
- Optional: Bluetooth thermal receipt printer support.
- Optional: native iPhone build (note: this needs a paid Apple developer account, so ask me first).

## Forecast logic (Phase 1 version)
- Average daily sales per product over the last 14 days, weighted toward recent days. Count only days the store was open and the item was in stock, so a sold-out week does not look like "no demand."
- Days left = stock on hand ÷ average daily sales.
- Settings: grocery trip day(s) and a safety buffer in days.
- Suggested restock = average daily sales × (days until the next trip after this one + buffer) − stock on hand, rounded up to whole purchase units. Hide items with zero or negative suggestions.
- New items with less than 7 days of history are labeled "not enough data" and use the manual low-stock threshold instead.
- Keep this logic in a pure, well-tested module so it can be improved later.

## UI guidelines
- Large buttons and text, one-hand use, high contrast, fast. Selling a scanned item should take 2 taps at most.
- Bottom tab bar for the main screens: Benta (Sell), Paninda (Products/Stock), Utang, Today, More.
- Simple Taglish wording using terms we already use: utang, suki, kaha, tingi, paninda. Keep every label short.
- Show warnings plainly: "Ubos na in 2 days," "Kulang ang kaha ng ₱50."
- Every action can be undone or edited, with a reason kept for the record.
- Should run smoothly on budget Android phones (2–3 GB RAM).

## How to work
- Read this whole brief first. Ask me any questions that block you, then propose a plan (libraries, data model, screen list) and wait for my OK before writing code.
- Build Phase 1 only, in small working steps. Commit after each step.
- Write unit tests for unit conversion, the stock ledger, average cost and profit, days left and restock suggestions, and utang balances.
- Seed demo data: about 30 common sari-sari products with realistic Philippine prices and pack sizes, plus 30 days of fake sales, so the forecast screens show something real. Make it easy to clear the demo data before real use.
- Testing on my phone: tell me step by step how to run it in Expo Go on my Android phone while you build.
- When Phase 1 works, show me how to produce an Android APK for free (EAS Build's free plan or a local build, whichever is simpler) that I can send to my family's phones, and explain how to install it. Also tell me if Android's developer verification rules require anything from me to keep installing it outside the Play Store.
- Tell me how to run or publish the web version for free so an iPhone user can open it.
- Keep a short README that explains how the project is organized and how to run, build and back it up, written for me as a beginner.
- When Phase 1 is done, give me a short checklist to test it at the store.

---

Later decisions change parts of this brief. The main one: Phase 1 targets Android only, and the web and iPhone versions come later.
