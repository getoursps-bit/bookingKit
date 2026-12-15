# Build notes

Notes for the kit itself. Fluffy Fur's notes, from the system this started as,
are in [`reference/fluffy_fur_build_notes.md`](reference/fluffy_fur_build_notes.md).

## Step 1: the brand in one file

Design: [`designs/step1_brand.md`](designs/step1_brand.md).

### 0. The repo (2026-11-09)

- A clean copy of Fluffy Fur's tracked files at `8bd7e5e`, with a new history.
- Fluffy Fur's design, brief, concepts and build notes moved to
  `docs/reference/`; its release notes and review reports were dropped.
- Its own compose project (`bookingkit`) and ports, so it runs next to the
  client projects: Postgres 5435, end-to-end tests 3600.
- CI names the image after the repository, in lower case.
- `tests/e2e/visual.spec.ts` takes a picture of each public page in both
  languages at phone and wide widths. It runs only with `VISUAL=1` and the
  pictures are not committed.

### 1–7. The brand file (2026-11-09)

**Built**

- `client.json` holds the name (Hebrew and English), the brand mark, the
  client's own wording, fonts, 29 palette colours, five corner radii, three
  shadows and the app icon colours. `src/brand.schema.ts` describes and checks
  it; `src/brand.ts` is what the code imports.
- `pnpm brand` (`scripts/brand-css.ts`) writes `src/app/brand.css` from it.
  The file is committed; `globals.css` imports it after Tailwind and keeps
  only the status colours, which are the same for every client.
- The manifests, theme colour, app icon, fallback name, email subject and the
  authenticator app name read the brand. The icon shown for a missing logo or
  photo is the brand mark.
- The language files say `{brand}` where the name goes; `src/i18n/t.ts` lays
  the client's wording over them once, for pages, browser code and the worker.
- The seed text says `%BRAND%` and `seed()` fills it in.
- Neutral names: cookies `bk_*`, calendar classes `cal-*`, log tag
  `APP_SERVICE`, WhatsApp templates `booking_*`, schema from `DB_SCHEMA`
  (default `app`, local role `app_user`).

**Verified**

- After each of the six code steps, the 40 page pictures (20 pages, phone and
  wide) matched the starting look with no pixel changed, and the five app
  icons are byte-identical to Fluffy Fur's.
- `pnpm test`: 206 tests. `pnpm test:e2e`: 61 pass, including axe on every
  page in both languages.
- Swap proof: with `tests/fixtures/client.sample.json` in place of
  `client.json` (another name, a teal palette, Heebo, the sparkle mark,
  tighter corners), the unit tests and all 61 browser tests pass, and neither
  the build output nor a freshly seeded database contains the default name or
  accent colour.
- Unit tests that stay: the palette's main text pairs reach 4.5:1 (both
  clients), `brand.css` matches `client.json`, the client's wording only
  replaces strings that exist, the seed leaves no marker behind, and no file
  in `src`, `public`, `worker`, `scripts` or `db` repeats the client's name or
  accent colour.

**Changed on purpose**

- The owner app's manifest had an older palette; it now uses the current
  accent and page colours.
- The owner calendar's selection highlight follows the accent; it had kept an
  older raspberry.

**Left for the next steps**

- The pet wording, pet icons on service cards, the hero sticker and the seed
  content (services, products such as "Fluffy Fresh", hours) are still
  Fluffy Fur's. They belong to the modules step and to per-client seed data.
- The privacy and accessibility pages are written for a grooming salon.
- Languages are still Hebrew and English in code; Arabic comes from Safa's
  work as a setting.
- A new font means adding its `@fontsource-variable` package; four are
  installed (Rubik, Fredoka, Nunito, Heebo).
- The bundled `worker/dist/migrate.js` only finds the migrations inside the
  image layout, as before.

## Step 2: core, views, extensions and translation

Design: [`designs/step2_modules_languages.md`](designs/step2_modules_languages.md).

### A1–A2. Two clients in the tests; strings through next-intl (2026-11-09)

**Built**

- `scripts/with-client.sh <file> <command>` runs a command with another
  client file in place of `client.json` and puts the committed one back. CI
  runs the whole check for the default client and the sample client.
- The interface strings are read through **next-intl** (4.14.9):
  `getI18n()` uses `getTranslations()`, `useI18n()` uses `useTranslations()`,
  and `translator()` (worker, manifests, redirects) uses `createTranslator()`
  from `use-intl/core`. The three names and every call site are unchanged.
- `src/i18n/request.ts` gives the library each request's language and
  strings; the root layout's `NextIntlClientProvider` passes them to browser
  components.
- The language files are nested (`{ "home": { "heroTitle": … } }`), as the
  library needs; keys are still written `"home.heroTitle"` and are typed.
  Two keys that were both a string and a group were renamed:
  `settings.booking` → `settings.bookingTitle`, `admin.nav` → `admin.navLabel`.
- `src/i18n` now: `t.ts` (types, `isolate`, the isolating wrapper; no
  strings), `messages.ts` (all languages with the client's wording; server
  and worker only), `translator.ts`, `keys.ts` (`isMessageKey`),
  `flatten.ts` (for tests).

**Verified**

- Every string in both languages, with and without values (2,132 outputs),
  renders to exactly the same text as before the swap.
- 206 unit tests, 61 browser tests, and the 40 page pictures unchanged.

**Decided while building**

- The language in the address stays our own proxy code; see the design for
  why the library's routing was not taken.
- The browser used to carry both languages inside its script bundle. It now
  gets the one language in use with each page (about 35 KB before
  compression). If that proves heavy, the provider can be given only the
  groups that browser components use.

### A3. Language packs (2026-11-09)

**Built**

- Each language is a folder: `languages/he/`, `languages/en/`, with
  `pack.json` (own name, direction, locales for prices, link previews and
  date names) and `messages.json`.
- `client.json` lists the languages: `{ "default": "he", "others": ["en"] }`.
  The name and the client's wording are keyed by language code; a language
  without a name of its own uses the default one.
- `pnpm brand` (`scripts/apply-client.ts`, was `brand-css.ts`) also writes
  `src/i18n/languages.generated.ts` (the list and each pack's details, safe
  for the browser) and `src/i18n/packs.generated.ts` (strings and date names
  of the client's languages only; server and worker).
- No code names Hebrew or English for system behaviour any more: addresses
  (`/<code>` for every language but the default), direction, the language
  switch (one link per other language, by its own name; none for one
  language), sitemap and link-preview alternates, email direction, price
  formats, date names, app manifests.
- Durations are plural strings in the packs (`duration.*`, ICU syntax) read
  through the library, instead of Hebrew grammar written in code.
- A font for one language is `theme.fonts.languages` in `client.json`
  (was the fixed `latin` font for English).

**Verified**

- Every string (2,120 outputs) and every duration from 0 to 600 minutes in
  both languages render exactly as before; prices too.
- 207 unit tests (also with the sample client in place), 61 browser tests,
  the 40 page pictures unchanged.

**Not yet**

- A client with one language, or without English, does not build yet: the
  owner's content still has fixed Hebrew and English fields (`pick()`, the
  `_en` columns, message templates, the catalogue forms), and the two legal
  pages have a Hebrew and an English version written in code. That is the
  next sub-step (the content translations table), and the type check now
  points at each of those places.
- The owner calendar takes its own wording from the calendar library for
  Hebrew and English only; another language gets its dates but English
  button labels until its wording is added.

### A4. Content translations (2026-11-09)

**Built**

- Migration `0014_content_translations.sql`: the translation module's table
  (`entity`, `entity_key`, `field`, `locale`, `value`), the English text
  entered so far copied into it, and the customer language check widened to
  any two-letter code. The `_en` columns stay, unread, so the previous
  version still runs on the database.
- `src/server/translation/content.ts`: `TRANSLATABLE` (what each kind of row
  can translate), `translationsColumn()` for the repositories' queries,
  `saveTranslations()` (replaces only the languages given, drops empty
  text), `dropTranslations()`, `translatedSql()` for text built in SQL, and
  `translationsFrom()` for forms, whose fields are named `name:en`.
- Services, products, gallery photos, the profile and message templates
  carry `name`, `includes`, `description`, `alt`, `caption`, `tagline`,
  `body`, `subject` in the default language plus `translations`; the old
  `nameHe`/`nameEn` pairs are gone. `pick(locale, row, "name")` replaces
  `pick(locale, he, en)`.
- The owner area shows one field per other language for each text, labelled
  in the owner's language with the other language's own name, written in
  that language's direction. A one-language site shows none.
- Messages: a customer gets the language they booked in when the template
  has wording in it (`messageLocale`), the default language otherwise.
- The seed writes English into the table, never into the old columns.
- The legal pages, the landing page text, the language switches and the
  link-preview alternates no longer assume two languages. Tests are
  type-checked by `tsconfig.tests.json`, not by `next build`: they are
  written for the kit's default client, which has Hebrew and English.

**Verified**

- The migration on a database seeded by the previous version: 6 service
  names, 8 product names, 18 message bodies carried into the table.
- 214 unit tests (7 new for the module), 61 browser tests, the 40 page
  pictures unchanged (the English pages now read the table).
- A Hebrew-only client (`languages.others: []`) builds the site and the
  worker: no `/en` addresses in the sitemap, no English in the browser
  scripts.

**Small visible change**

- In the owner area the other language's field is labelled with that
  language's own name, "שם (English)", where it said "שם (אנגלית)".

**Not yet**

- The legal pages are still written in code, in Hebrew and English; another
  language reads the default one. They are also written for a grooming
  salon, which is the extensions step's problem.
- The seed still has Hebrew content with an English overlay; a pack's
  `content.json` (A5) replaces that.
- The test suite is for a two-language client; it does not yet skip its
  English parts for a client without English.

### A5. The contract, the checker, and content in the packs (2026-11-09)

**Built**

- The seed is split: `db/seed/data.json` holds the structure (durations,
  prices, hours, rules, which templates exist, with a `key` on every row)
  and each pack's `content.json` holds the text. The seed fills the tables'
  own text columns from the site's default language and the translations
  table from every other language of the site, so an Arabic-first client
  seeds Arabic content. The seed's own language names are gone.
- `TRANSLATABLE` in the translation module now carries each field's longest
  length, and the owner-area routes read the limits from it.
- `languages/contract.json`, written by `pnpm brand` (`scripts/lang-contract.ts`):
  how to fill a pack, every string with its placeholders and the text of each
  pack in the kit, and every piece of starting content with its limit and
  placeholders. Hebrew is the reference pack.
- `pnpm lang:check [code]` (`scripts/lang-check.ts`): wrong things are
  errors (unknown keys or fields, placeholders that differ, text over its
  limit, a bad `pack.json`); strings and content a pack lacks are listed as
  missing. A unit test runs it on every pack (nothing wrong) and on the
  client's languages (nothing missing), and on a planted bad pack
  (`tests/fixtures/languages/xx`), which it must fault in seven ways.

**Verified**

- 219 unit tests, 61 browser tests, the 40 page pictures unchanged; the
  bundled `worker/dist/seed.js` runs.

### A6. The Arabic pack (2026-11-09)

**Built**

- `languages/ar/`: `pack.json` (العربية, right to left, prices in
  `ar-IL` with Latin digits, `ar` date names), `messages.json` (all 533
  strings, written from the contract in neutral plural address; Arabic
  plural forms for durations) and `content.json` (the 6 services, 8
  products and 18 message texts). `pnpm lang:check ar` reports it complete.
  The text was drafted by the AI building the kit, not by a native reader;
  the checker proves structure, not meaning.
- The Alexandria variable font (Arabic and Latin) is installed and listed in
  `FONTS`; the owner calendar has the library's Arabic wording.
- The business name is translatable like the other profile text: shown per
  language in the header, footer, page titles and legal pages, one field per
  other language in the owner area, and seeded from `client.json`'s names.
- The sample client is now Hebrew first with Arabic
  (`tests/fixtures/client.sample.json`), with Heebo for Hebrew and Alexandria
  for Arabic.
- The tests no longer assume English: the browser tests take "the site's
  first other language" from the generated language list (its pages pass
  axe, a visitor books in it and gets the code and confirmation in it, the
  switch moves to and from it, the owner's stats read in it); the unit tests
  that are about the English pack skip themselves on a client without
  English. The page-picture test covers every other language's public pages.

**Verified**

- Default client: 221 unit tests, 61 browser tests, the 40 page pictures
  unchanged.
- Sample client (he + ar): types, 215 unit tests (6 English-only ones
  skipped), 61 browser tests, Arabic pictures taken and looked at (direction,
  font, plural durations, prices with Latin digits all right).

**Left for later**

- A client whose default language is not Hebrew (Arabic first) builds, but
  the browser tests still assert Hebrew interface text, so they do not run
  for such a client yet.
- The two legal pages and the dog-grooming landing page read the default
  language in Arabic; their text is still code.
- WhatsApp messages in Arabic need the templates approved in Arabic in Meta.

The translation module is complete for this step. Next: Part B, the core
boundaries.

### B1. The extension mechanism (2026-11-09)

**Built**

- `src/extension/types.ts`: the manifest type. Its points grow only when a
  real extension needs one; today: `messages` (its strings per language),
  `seed` (its starting content, after the core's), and its own
  `migrations/` folder by convention. `requires` names the extensions it
  needs on.
- `client.json` lists `extensions`; `pnpm brand` writes
  `src/extensions.generated.ts`, which imports only the enabled manifests,
  so an extension that is off is not in the build. `src/extension/registry.ts`
  checks `requires` and answers `extensions()` / `hasExtension()`.
- Strings: an enabled extension's `languages/<code>.json` is merged into the
  pack (`src/i18n/messages.ts`); the contract lists each extension's
  strings under its name and `pnpm lang:check` covers them.
- Migrations: `pnpm migrate` applies `db/migrations`, then every extension's
  `migrations/*.sql` in the kit, recorded as `<id>/<file>`, on or off. The
  image carries `extensions/`.
- `extensions/pets/`: the first extension. So far it owns the default
  service rules (`seed.json`, written by its `seed`) and empty string files;
  the code that uses them is still in the core and moves next.

**Verified**

- 223 unit tests (the registry, each manifest's id and needs, extension
  migrations recorded under the extension's name), 61 browser tests, the
  40 page pictures unchanged; the bundled seed writes the 7 rules.

**Next**

- B2: pets out of the core, one point at a time, starting with lines
  instead of pets in the hold, the draft and the private link.

## Step 2, part B2: pets out of the core (2026-11-10)

**Built**

- The core books *lines* (a service each) and knows nothing about pets. The
  hold, the draft, the booking routes, the details step, the private link,
  the owner's calendar, today page, customer record and content screen ask
  the extensions that are on at fixed points and never name one.
- New extension points in `src/extension/types.ts` (server, loaded by the
  worker too): `bookingLines` (read, prepare, missing, check, confirm),
  `serviceTags` (a label per service and a filter by address parameter),
  `previewService`, `describeLines` (a name and notes per booked line),
  `customerData` (tables moved on a merge and emptied on an erase, plus the
  export), `catalogActions` (forms of the owner's content screen).
- Page slots in `src/extension/views.ts` (pages only, generated registry
  `src/extension-views.generated.ts`): `lineFields`, `manage`,
  `manageNotices`, `customer`, `catalog`, `privacy`, `landingPages`.
- `extensions/pets/` now holds everything about pets: the rules, the pets
  repository, the booking-line logic, the pet fields, pet photos on the
  private link, the customer's pets panel, the rules panel and its form
  action, its privacy lines and the dog-grooming campaign page.
- Wording: the core packs (he, en, ar) say "service" and "us"; pet and salon
  wording is in `extensions/pets/languages/*.json`, laid over the pack when
  the extension is on. Keys renamed: `service.remove`, `service.max`,
  `service.lineN`, `manage.lines`, `stats.count`. `isMessageKey` counts the
  enabled extensions' strings, so an extension's own error is shown.
- Renamed: `maxPets` to `maxLines`,
  `TooManyPets` to `TooManyLines`, calendar class `cal-event-lines`.
- `tests/fixtures/client.plain.json`: a client with no extensions. The
  browser tests read which extensions are on (`tests/e2e/client.ts`) and
  skip the pet steps without pets; CI runs three clients.

**Verified**

- Default client: 224 unit tests, 61 browser tests, production build and
  worker bundle. 37 of the 40 page pictures are identical; the 3 home page
  ones differ only in the "free today / tomorrow" heading, which depends on
  the hour the pictures are taken.
- Plain client (no extensions): 220 unit tests (4 pet tests skipped), 57
  browser tests. Sample client (he + ar, pets on): 218 unit, 61 browser.

**Still pet-shaped in the core (next)**

- Consent purposes shown on the customer record (`photo_analysis`,
  `gallery_photo`) are a fixed list in the core.
- The export's booking lines no longer carry `pet_id`.
- Starting content (`db/seed/data.json`, the packs' `content.json`) and the
  privacy and accessibility pages still describe a grooming salon; they are
  the client's content and belong to `kit new`.
- The home page's icons on the service cards alternate scissors and a paw.

## Step 2, part B3: AI out of the core (2026-11-10)

Decided by the kit's owner: AI belongs to neither the core nor pets. It is
an extension a client's blueprint switches on.

**Built**

- `extensions/ai/`: the provider (Anthropic adapter and the fake), the job
  runner with the monthly cap, the pre-visit note, the tables (`ai_jobs`,
  `ai_spend`, in its own migration), its two settings, its strings in he, en
  and ar, and its part of the settings screen. Its environment variables
  (`AI_*`) are read by the extension, not by the core's config.
- The provider answers one general question (`ask`: instructions, text, an
  optional picture). What is asked and how the answer is checked belongs to
  a *kind of job*. `summary` is the extension's own kind.
- Another extension uses AI through `extensions/ai/server/api.ts`: it
  describes its kinds and its facts for the note under `provides.ai` in its
  manifest, and queues jobs with `queueAiJob`. Pets do this for photo
  analysis (`extensions/pets/server/photo-ai.ts`: the prompt, the checked
  result, the `ai.photo` switch). With `ai` off, `aiOn()` is false and pet
  photos are not offered.
- The pre-visit note is written from generic facts: the booking, the
  customer record, each line's name and notes (`describeLines`) and what
  extensions add (`lineFacts`). It is written in the site's default
  language; the stored result is `{ text }`.
- New points in the manifest: `settings` (an extension's own settings,
  stored with the core's), `minute` and `daily` (worker jobs), `bookingNotes`
  (a note on a booking for the today page and the calendar), `monthlyCost`
  (a line under the cost tile of the statistics), `customerData.erase`, and
  `provides` (what one extension offers another). New page slot: `settings`
  (where its settings go on the settings screen, and why they are inactive).
- An owner event's type is no longer a fixed list, so an extension can add
  one with its own "event.<type>" string (`ai_cap_reached` is the ai
  extension's).
- Erasing a customer now deletes that customer's AI jobs. Before, the notes
  (which quote what the customer wrote) stayed after an erase.
- `tests/fixtures/client.notes.json`: a client with `ai` alone. CI runs four
  clients.

**Changed in place:** migrations `0004` (no fixed list of event types) and
`0005` (renamed `0005_staff.sql`; the AI tables left it). The kit has no
installed database, so nothing is migrated; a local database made before
this must be made again (`docker compose -f docker/compose.dev.yml down -v`,
`up -d`, then migrate and seed).

**Verified**

- Default client (pets + ai): 225 unit tests, 61 browser tests, production
  build and worker bundle.
- Sample (he + ar, pets, no ai): 212 unit (13 skipped), 60 browser.
- Plain (no extensions): 215 unit (10 skipped), 57 browser.
- Notes (ai alone): 221 unit (4 skipped), 57 browser.

**Not checked:** a real AI call. The Anthropic adapter was reshaped and only
the fake ran; no key is, or should be, in this session.

## Step 2, part B4: the pet tables leave the core migrations (2026-11-10)

- The core's lines table is `appointment_lines` (was `appointment_pets`) and
  has no pet column.
- `extensions/pets/migrations/0001_pets.sql` makes everything pets keep:
  `pets` (with the coat and vet columns that were added later),
  `service_rules`, `pet_photos`, and the `pet_id` column it adds to
  `appointment_lines`. Every extension's migrations are applied whether it
  is on or not, so there is still one database shape.
- Removed from the core: the pets and rules tables in `0002` and `0003`, and
  the files `0009_pet_photos`, `0012_pet_health` and `0015_max_lines` (the
  last only copied an old setting). Changed in place, as in B3: a local
  database made before this must be made again.
- The Dibs import no longer names pets: an imported past visit is a line
  with a service, and the export of future bookings takes a line's name from
  `describeLines`.
- Verified with the four clients (below, after B3's numbers): same counts.

## Step 2, part B5: the Dibs import leaves the core (2026-11-10)

- `extensions/dibs-import/`: the import (`server/dibs.ts`), its script
  (`script.ts`, still `pnpm import:dibs` and `worker/dist/import-dibs.js`),
  the default service map, and its migration (the staging tables, and the
  `dibs_ref` columns it adds to `customers` and `appointments`).
- The core's booking insert no longer has a Dibs column; the import writes
  the reference itself. The reference is removed on an erase by the
  extension's `customerData.erase`.
- The script prints its usage for any client and refuses to do anything for
  a client that has the extension off.
- Changed in place: `0003` lost the two `dibs_ref` columns and `0010` moved.

## Step 2, part C1: the core as three folders (2026-11-10)

**Built**

- `src/server/` is gone. The core is `src/core/booking`, `src/core/website`
  and `src/core/platform`. The catalog repository was split: services, hours
  and time off are booking (`booking/catalog.ts`); products, the gallery and
  the business profile are website (`website/content.ts`). The owner's read
  queries were split the same way (`booking/owner-data.ts`,
  `platform/owner-data.ts`).
- No SQL outside the core: the SQL that sat in routes, the worker, the
  staff-create script and the extensions' manifests moved into core
  functions (`setNotes`, `auditStaff`, `markAllRead`, `ping`,
  `platform/ownerDevices.ts`, `pruneTokens`, `saveStaff`) or the extension's
  `server/` folder. The worker's job claims and owner alerts are
  `platform/jobRuns.ts` and `platform/ownerAlerts.ts`.
- `tests/unit/boundaries.test.ts` checks that SQL is run only in
  `src/core/`, an extension's `server/` folder, the migration runner and the
  seed, and that platform code imports no booking or website code.

**Left as it is**

- Three known crossings from platform into booking, listed in the test:
  `notify/dispatch.ts` reads the appointment and makes the private link when
  it sends a booking message, and `staff/http.ts` reuses the booking form
  helpers.
- `src/core/stats.ts` reads all three modules for the owner's statistics
  screen and sits beside them.
- Extensions still join the core's tables in their own SQL (pets read
  `appointment_lines` and `services`).
- Events: the core modules do not yet announce events that an extension can
  listen to. That is added when Safa's `approval` extension needs it.

**Verified:** the four clients, numbers under C2 below.

## Step 2, part C2: the view layer (2026-11-10)

**Built**

- `src/views/` is the view layer. Every page of the site and of the owner
  area, the frame around each, and the not-found page is a named view in
  `src/views/pages/` (25 of them, listed in `src/views/kit.ts`:
  `site.home`, `site.book`, `site.frame`, `admin.today` and so on). Their
  shared parts, the former `src/components/`, are `src/views/parts/`.
- The route files under `src/app` are thin: each picks its view by name
  with `view("<name>")` and passes on the address parameters. Next's route
  settings (`dynamic`) stay in the route file, and the page title comes from
  the kit's view.
- `theme/views.ts` is the client's list of its own views, by the name of
  the kit's view each one replaces. It is empty in the kit.
- `tests/unit/views.test.ts`: a listed view replaces the kit's, and every
  page and frame under `src/app` is a thin route.

**Different from the design:** the design has the route load the data and
hand it to the view. Here the view loads its own data through the core's
functions and the route passes only the address parameters. A client's view
is then free to read something else from the core, where a fixed data shape
per page would have tied it to what the kit's page needs.

**Not done:** no client view has been written yet, so replacing a view is
proven by the unit test only. Safa's phone-width column will be the first.

**Verified (C1 and C2 together)**

- Default client: 229 unit tests, 61 browser tests, production build and
  worker bundle. 36 of the 40 page pictures are identical; the 4 home page
  ones differ by the hour they were taken (closed and "free tomorrow" in the
  old pictures, open and "free today" now), which moves what is below.
- Sample (he + ar, pets): 212 unit (17 skipped), 60 browser. Plain: 215
  unit (14 skipped), 57 browser. Notes (ai alone): 221 unit (8 skipped), 57
  browser.

## Step 2, part D1: the first of Safa's customisations (2026-11-10)

Three of the four things Safa's clinic changed are in the kit.

- **Logo upload is in the core**, not an extension. The cover photo upload
  was already in the core's content screen, every site has a logo, and the
  header already showed one when `logoKey` was set. The owner uploads and
  removes it beside the cover photo. This differs from the design, which
  listed it as an extension.
- **`map-links` extension**: Google Maps and Apple Maps in the contact row,
  after Waze. New view point `contactLinks(profile)`. It has no server side.
- **A day is a list of opening ranges in the core.** `src/core/booking/hours.ts`
  has `HourRange`, `OpeningHours` (with an optional `more`) and
  `hourRanges(day)`. Free times, the owner's own bookings, the hours table,
  the "open now" line, the calendar's shading and the search-engine data all
  read the list, so a visit never straddles a break. The core still stores
  one range a day.
- **`split-hours` extension** keeps a second range: columns `opens2` and
  `closes2` on `opening_hours`, the tick and two time fields on the hours
  form, and the check that it starts at or after the first one closes. New
  points: `openingRanges { load, read, save }` on the manifest and
  `hoursFields` in the views.
- The `notes` test client now has `ai` and `split-hours`; the `sample`
  client has `pets` and `map-links`.

**Not done:** the approval flow (a booking is a request the owner approves).
Seeding a second range is left to the client's own starting content (step 3).

**Verified**

- Default client: 236 unit tests (1 skipped), 62 browser tests.
- Sample: 219 unit (18 skipped), 61 browser. Plain: 222 unit (15 skipped),
  58 browser. Notes: 229 unit (8 skipped), 59 browser, including the owner
  adding, getting refused and removing a second range.
- The production build and the page pictures were not rerun for this part.

## Step 2, part D2: the notification layer (2026-11-10)

Asked for by the owner of the kit: channels (email, messaging), each with
swappable drivers, behind one facade.

- **`Notify`** (`src/core/platform/notify/index.ts`) is what the app calls:
  `queue`, `send`, `cancel`, `plan`, `route`, `recipient`, `dispatch`,
  `channels`. The booking code, the codes, the owner's login code, the push
  test, the Dibs import and the worker all go through it.
- **Channels** are `messaging`, `email` and `push`. The channel that was
  called `whatsapp` is now `messaging` in the code, the database checks, the
  seed and the content packs (`code:messaging`), because Twilio can send SMS
  on it. The feature flag is `features.messaging`.
- **Drivers**: `meta` and `twilio` for messaging; `http`, `smtp` and `gmail`
  for email; `webpush` for push; `fake` for every channel locally and in CI.
  `MESSAGING_DRIVER` and `EMAIL_DRIVER` pick one; `DRIVER_KEYS` in
  `config.ts` lists each driver's keys, and only the chosen driver's keys
  are checked. SMTP and Gmail use the `nodemailer` library.
- `tests/unit/notify.test.ts`: every driver has its keys listed, nothing
  outside the layer imports a driver, the Twilio request and its answers
  (with a stand-in for the network), and the SMTP driver through a
  transport that writes to memory.

**Not done, and not checked**

- No driver was run against a real provider. Meta and the HTTPS email API
  are the code Fluffy Fur runs live; Twilio, SMTP and Gmail are new and have
  only been tested against stand-ins.
- Delivery reports and replies (the webhook) are Meta's only. With Twilio a
  failed delivery after acceptance is not seen, so it does not fall back to
  email.
- The wording still says "WhatsApp" (the code step, the outage notice, the
  settings names `messaging.whatsappOutage`, `whatsapp.senderNumber`). A
  client sending SMS needs those strings reworded in `client.json`.
- Templates: Meta takes the template's name, Twilio its content SID, both
  in the same `provider_template` column, so a client's seed must hold the
  ones of its driver.

**Verified (D2)**

- Default client: 246 unit tests (1 skipped), 62 browser tests, production
  build and worker bundle.
- Sample: 229 unit (18 skipped), 61 browser. Plain: 232 unit (15 skipped),
  58 browser. Notes: 239 unit (8 skipped), 59 browser.
- The page pictures were not rerun; nothing a visitor sees changed.

## Step 2, part D3: booking approval (2026-11-10)

The last of Safa's customisations. It is split between the core and an
extension, because a booking that waits still has to keep its time.

**In the core**

- A booking can be `pending`: the customer proved the phone and the booking
  waits for an answer. It keeps its time like a confirmed one (the database's
  no-overlap rule counts it), it shows in the calendar with its own look, and
  the customer can still move or cancel it from the private link.
- `confirmBooking` asks the extension that provides `approval` whether a
  booking waits. With none, or with approval switched off, it confirms at
  once as before. `approvePending` confirms a waiting booking and sends the
  usual confirmation.
- The outbox takes message kinds an extension brings (`customerMessages`),
  with the extension's own check that the message is still true at send time.
- Two new places for an extension's views: a panel on the owner's today page
  (`today`) and whole admin screens at `/admin/x/<slug>` with a place in the
  menu (`adminPages`).

**In `extensions/approval/`**

- Decides that an online booking waits (`booking.approval`, on by default,
  the owner's switch), tells the customer the request was received and the
  owner that one arrived.
- The requests screen and the today panel, each request with approve and
  refuse; a refusal can carry a reason the customer is told.
- A request nobody answered before its time ends by itself (the worker's
  minute job).
- A refused or expired request is a cancelled booking plus a row in
  `booking_requests` that says why; the private link shows the reason and a
  way to book again.

**Decisions**

- Refused and expired are not new core states. The core knows only that a
  pending booking became cancelled.
- The test suites switch `booking.approval` off after seeding, so every
  other test books as before; the approval tests turn it on for themselves.
- The owner's own bookings from the admin are confirmed at once and never
  wait.

**Not done**

- No browser test books through the public site with approval on: the
  browser test inserts two waiting bookings and has the owner approve one
  and refuse the other. The booking-to-request path is covered by
  `tests/unit/approval.db.test.ts`.
- The request messages are new templates; a client on Meta needs them
  approved there before going live.

**Verified (D3)**

- Default client: 246 unit tests (6 skipped), 62 browser tests, production
  build and worker bundle.
- Sample: 229 unit, 61 browser. Plain: 232 unit, 58 browser. Notes: 239
  unit, 59 browser. Requests (approval alone): 237 unit, 59 browser.

## Step 3: `kit new`, the blueprint and the starting prompt (2026-11-10)

A new client is now made by one command from one file.

**What was built**

- The blueprint: a YAML file per client (`blueprints/example.yaml` explains
  every field): folder, name per language, kind of business, languages,
  extensions, mark, any part of the look, the client's own wording, services,
  products, opening hours, the local Postgres port, and the client's wishes.
  Checked by `scripts/kit/blueprint.ts` (zod), with what cannot be done said
  in plain words.
- `pnpm kit new [blueprint]` (`scripts/kit.ts`). With no file it asks the
  questions (@clack/prompts) and keeps the blueprint in `blueprints/`. It
  copies the kit's files as they are (what git tracks, plus new files not
  ignored) into a new folder next to the kit, writes `client.json`, the
  starting content, the project's own names and port, the files generated
  from `client.json`, `kit.json`, `blueprint.yaml` and `INITIAL_PROMPT.md`,
  and makes the first commit of a repo of its own. Nothing is installed and
  no server is contacted.
- `INITIAL_PROMPT.md`: who the client is, what is set up, which extensions
  are on and off, a task for each wish (existing setting or extension first,
  else an extension in the client's project), what is left before the owner
  sees the site (translations that stand in the default language, wording,
  the look when untouched, the privacy notice, providers, the owner's
  account, the stack registry), and the rules that are easy to break.

**Decisions**

- The client's services, products and hours are the seed's starting content,
  written into `db/seed/data.json` and every pack's `content.json` (the
  Hebrew pack is the reference even for a site without Hebrew). Message
  templates stay as the kit has them.
- A name the blueprint lacks in a language is copied from the default
  language and listed in the starting prompt, so the project's checks pass
  from the first minute and nothing untranslated is hidden.
- With `pets` on, the blueprint must leave services out: the pet rules
  choose among the kit's grooming services.
- The new project keeps every extension and the test clients without pets
  in its CI; the two with pets leave its CI list, because they need the
  grooming services.
- The generated files are written by the new project's own script, which
  borrows the kit's `node_modules` through a link for that one run.
- `kit new` refuses to run inside a client's project (one with `kit.json`).

**What had to change in the tests**

Making a non-grooming client showed where the tests leaned on the kit's own
content. They now read the client's: the database tests book on a fixed test
week (`TEST_WEEK` in `tests/setup/days.ts`) and on the first service that
books online when there is no small-dog service; counts, names, prices and
opening hours come from `db/seed/data.json` and the packs; the pet-rules
tests skip when the services are not the grooming ones.

**Not done**

- Taking a later kit change into an existing client project. `kit.json`
  records the commit a project came from; there is no update command.
- The privacy notice is still one text for every client; the starting prompt
  asks for it to be checked. No terms page exists.
- Phone numbers, address and social links are not in the blueprint: the
  owner types them into her settings.
- The interactive questions were not run by a person here, only type-checked;
  the file path is the tested one.
- The home page's wording is neutral but was written for a salon; the prompt
  asks for a read-through rather than the kit guessing per business.

**Verified (step 3)**

- The example blueprint made into a project in a scratch folder, installed,
  and run on its own: typecheck, lint, language check, 227 unit tests (28
  skipped), 59 browser tests, production build and worker bundle.
- The kit after the test changes: default 249 unit and 62 browser tests with
  the production build; sample 232 and 61; plain 235 and 58; notes 242 and
  59; requests 240 and 59.

## Step 3, part 2: every client level with the kit (2026-11-10)

Asked for before the first client is made: clients must get the kit's later
changes equally.

- `pnpm kit new` now makes the project as a clone of the kit with one commit
  on top (it was a plain copy with no history). The kit is the remote `kit`.
  It needs the kit to have nothing uncommitted.
- `pnpm kit update`, in a client's project: fetch the kit's `main`, merge,
  keep the client's generated files and write them again, record the kit
  commit in `kit.json`, commit, and say what is left (migrations, install,
  the checks). On a conflict it stops with the merge open and names the
  files. It refuses a project with uncommitted work.
- `pnpm kit status`, in the kit: each client project next to it and how many
  kit commits it is behind.
- Clients' blueprints are git-ignored in the kit (only the example is
  committed), so a clone never carries another client's blueprint.
- The starting prompt and the client's `CLAUDE.md` say where a client's own
  work belongs so that updates stay clean.

**Limits**

- Fluffy Fur and Safa were made before the kit and are not clones of it;
  they get nothing until they are moved onto it.
- An update changes the client's code only. Reaching the live site is that
  client's own release, and applying a migration there is its own step.
- A client that changed core files will meet conflicts on those lines; the
  command names them but a person resolves them.
- Blueprints not being committed means they exist only in the kit's folder
  on this machine (each client's project keeps its own copy).

**Verified**

- `tests/unit/kit.test.ts`: on a copy of the kit, a project is made, the kit
  gets a later commit, the update brings it in and keeps the client's name,
  content and generated files; a change to the same line stops and names the
  file; uncommitted work is refused.
- A real run: the example project made as a clone in a scratch folder passed
  its own suite (227 unit tests, 59 browser tests, production build); after
  the kit's next commit `pnpm kit status` showed it behind and
  `pnpm kit update` brought it level with a clean tree and passing typecheck.

## Step 4, stage 1: the customers list (2026-11-24)

Requirement R1 (`docs/requirements.md`): the owner's customers page was
empty until she searched, because the page asked for customers only when
there was a search term.

- `listCustomers({ q, sort, page })` in `src/core/booking/owner-data.ts`
  replaces `searchCustomers()`: every customer who is not erased, 50 to a
  page, with the number of bookings, the last visit and the next booking.
  Sorted by last visit (default; customers with no visit last), name, or
  number of bookings. `q` narrows by part of the name or 3+ digits of the
  phone, as before. A page number outside the list is brought inside it.
- Counting: a booking is any that was or is real (held and released times
  are not); a visit is a confirmed or completed booking that has started;
  the next booking is the first pending or confirmed one still ahead.
- The page (`admin.customers` view): the search, the three sorts as links,
  the list, and previous / next links. Plain links and a GET form, so it
  works without JavaScript. New strings `customers.total`, `empty`, `clear`,
  `sort`, `sortRecent`, `sortName`, `sortBookings`, `lastVisit`,
  `nextBooking`, `pages`, `previous`, `next`, `pageOf` in every pack.
- No migration: the existing index on `appointments (customer_id)` is
  enough for one business's customers.

**Verified**

- `tests/unit/customers.db.test.ts` (new): listing without a search, the
  order, erased customers left out, what counts as a booking and a visit,
  both other sorts, search by name and phone, paging and its limits.
- `tests/e2e/admin.spec.ts`: a new test that the page lists customers with
  no search, has no sideways scroll and no axe violation at phone width, and
  that a search with no match says so.
- Default client: lint, typecheck, 262 unit tests (6 skipped), production
  build and worker bundle; browser tests 61 passed. The two that failed
  (`site.spec.ts`: hours without JavaScript, LocalBusiness JSON-LD) failed
  on the local database's opening hours, which hold an example client's
  hours rather than the kit's seed; they do not touch this change.
- Unit tests as the other test clients (`scripts/with-client.sh`): plain
  248 passed, sample 245, requests 253, notes 255, none failed. Their
  browser tests were not run locally; CI runs them.

**Not done**

- Clients take this with `pnpm kit update`; nothing to migrate.

## Step 4: a forgotten owner password (R9.7, 2026-11-24)

Asked for as "make sure it sends emails for reset password". The kit had no
reset: a forgotten password meant an email login code, or `staff:create` on
the server. Agreed on 2026-11-24: a code by email (not a link), every session
ends, and the second step stays.

**Built**

- Login page: "Forgot your password?" under the password form when email is
  on. Step `reset` asks for the email; step `resetcode` takes the code and
  the new password together. Then back to the login page with "your password
  was changed", logged out everywhere.
- `sendResetCode()` / `resetPassword()` in `src/core/platform/staff/auth.ts`.
  The login code and the reset code now share one sender and one checker
  (`sendStaffCode`, `tryStaffCode`) with the same limits: 10 minutes, five
  tries counted before comparing, three sends per address in 15 minutes, the
  same answer for an unknown address, only the keyed hash stored. A too-short
  password is refused before the code is tried. A right code sets the
  password, deletes every `staff_sessions` row of the account and writes
  `password_reset` to `audit_log`, in one transaction.
- Migration `0015_staff_password_reset.sql` (additive): `staff.reset_code_hash`,
  `reset_code_expires_at`, `reset_code_attempts`. Separate columns, so asking
  for a reset never cancels a login code.
- Outbox kind `staff_reset`: routed like `staff_code` (email only, outside
  the monthly cap, no "message failed" alert, skipped if left in the queue).
  Template `staff_reset` (email) in Hebrew, English and Arabic; seed row.
- The signed cookie `bk_admin_reset` carries the address to the code step.
- `MIN_PASSWORD_LENGTH` (12) is shared by the reset and `pnpm staff:create`.
- Docs: R9.7 in the requirements, a bullet in the step 4 design (part 9),
  a row in the guide's troubleshooting table, the architecture summary.

**Verified**

- `tests/unit/staff.db.test.ts`: a reset code sets the new password once;
  the old password is refused; two open sessions end; the audit row is
  written; neither code nor password is stored in clear; too short costs no
  try; a login code does not reset and a reset leaves the login code alive;
  unknown address, five wrong tries and the send limit.
- `tests/unit/routing.test.ts`: `staff_reset` goes by email only, even at the
  monthly cap.
- `tests/e2e/admin.spec.ts`: the whole flow on a phone in Hebrew (axe clean,
  no sideways scroll), then a login with the new password and the app code.
- `pnpm lint`, `typecheck`, `test`, `test:e2e`, `build`, `lang:check` pass
  for the default client.

**Not done**

- Real delivery was not tried: locally and in CI `PROVIDERS=fake`, so the
  email lands in `fake_messages`. A client's server needs its email keys set
  (see the guide) for the code to reach an inbox.
- Each client needs `node worker/migrate.js` and `node worker/seed.js` after
  `pnpm kit update` brings this in, for the new columns and the template.
- No "change password" screen for a logged-in owner; the reset is the only
  way from the owner side.

## A site with one language (2026-12-08)

What: the first client with a single language (Arabic only, made with
`pnpm kit new`) did not type-check. `db/seed/seed.ts` filtered the other
languages with `locale !== DEFAULT_LOCALE`, which TypeScript narrows to an
empty type when there is only one language; it is now typed as `Locale[]`.
The home page read the opening status with the Hebrew locale named in the
code; it now uses the default language.

Verified: lint, typecheck and the unit tests for the default client, and the
typecheck of the Arabic-only client project.

Not done: no test client has a single language yet, so CI would not catch a
return of this; a `client.single.json` fixture belongs in the CI matrix.

## Single-language test client, service icon, header wrapping, Next.js 16.4.6 (2026-12-09)

What:

- A sixth CI test client, `tests/fixtures/client.single.json`: Arabic only, no extensions. `pnpm kit new` now passes it into client projects' CI matrices too.
- The tests no longer name a language. Unit tests use `DEFAULT_LOCALE`; checks of Hebrew wording run only when the client has Hebrew (`HAS_HE`), as the English ones already did. The browser tests read the site's wording with `strings(DEFAULT_LOCALE)` (about 140 Hebrew literals replaced by message keys), and `tests/e2e/client.ts` gained `lead()` and `sharedStart()` for text with placeholders. Test data (pet and customer names) stays Hebrew; it is data, not interface text.
- `brand.serviceIcon` in `client.json` (optional; `scissors`, `sparkle`, `paw` or `cup`; scissors when not set) picks the icon for the services in the site menu, the owner menu and the services page. New icon `cup`: a cupping cup.
- Header: the business name truncates instead of pushing the book button; the book button and the desktop links never wrap; both are a little smaller on phones and at tablet width. Between tablet and wide-screen width (768–1279px) the name is kept for screen readers only, beside the logo, because the links pill needs the room; checked at 360, 390, 820, 1024 and 1366 px with a long Arabic name.
- Next.js and eslint-config-next 16.4.3 → 16.4.6 (security advisories), and a pnpm override `cross-spawn@7` → `^7.1.1` (critical advisory through argon2 → cross-env). `pnpm audit --prod` now finds nothing.

Verified: on a fresh Postgres for each client, as CI does (migrate and seed twice, lint, typecheck, unit tests, build, browser tests): default 265 unit / 64 browser passed; sample 248 / 63; plain 251 / 60; notes 258 / 61; requests 256 / 61; single 243 / 49. No failures.

Not done: pet and AI browser tests still check a few Hebrew sentences from those extensions' own packs (they run only for Hebrew clients today). The local kit database had hours changed by earlier runs, which fails two hours tests locally; a fresh database passes.

## Step 4, stage 2: admin roles, permissions and invitations (R9.1–R9.4, 2026-12-10)

What:

- Roles `owner`, `manager`, `reception`, `viewer` (migration `0016_staff_roles.sql`, additive; every existing account becomes an owner). The permissions are a fixed list in `src/core/platform/staff/permissions.ts`: `bookings.view`, `bookings.manage`, `customers.view`, `customers.edit`, `customers.data`, `content.edit`, `hours.edit`, `stats.view`, `settings.edit`, `staff.manage`; the owner has all.
- One check, `can(staff, permission)`, on the server everywhere: `requireStaffPage(permission)` on every owner page, `adminRequest(request, permission)` in every owner API route (per action where they differ), `adminData()` for the calendar feed and the customer export. Someone without the permission is sent to the today page with a notice, even by typed address. The menu hides what the role cannot use; the calendar is read-only without `bookings.manage`, the customer record hides notes editing and merge/export/erase, the today page hides removing devices.
- Extensions: a `permissions` point in the manifest (names must start with `<id>.`, checked at start-up), a `permission` on each `adminPages` screen (default: `settings.edit`), and `can()` passed to `today()`. The approval screen and panel need `bookings.manage`.
- Team page `/admin/staff` (view `admin.staff`, owners only): invite by email with a role, withdraw an invitation, change a role, sign out on every device, remove. All audited. The last owner cannot be demoted or removed; nobody changes their own role or removes themselves (the staff table is locked for the check, so two owners demoting each other cannot leave none).
- Invitations (`staff_invites`, `src/core/platform/staff/team.ts`): a random link valid 7 days, only its hash stored, a newer invitation to the same address replaces the older. Emailed through `Notify` (new outbox kind `staff_invite`, email only, outside the monthly cap, template in every pack) and also shown once to the owner, so a team works without email. The link opens `/admin/invite/<token>` (view `admin.invite`): the authenticator key (kept from the first opening), a password and a code from the app, then straight into the owner area.
- `pnpm staff:create <email> --role=<role>`; new icon `team`; strings in he, en, ar.

Verified:

- `tests/unit/team.db.test.ts`: the role matrix; invite, open, accept once; expired, replaced and withdrawn links; last owner and self rules; sign out everywhere; remove; audit rows; the token is not stored.
- `tests/e2e/admin.spec.ts`: a reception user does not see settings or team in the menu, is sent back from settings, team, stats and hours by address, and gets 403 from the settings API and the customer export; the owner invites a viewer, who joins with the link on a phone and gets only the viewer's menu; the link works once; axe clean and no sideways scroll on both new pages.
- On a fresh database per client, as CI does (migrate and seed twice, unit, browser): default 275 unit / 66 browser; sample 258 / 65; plain 261 / 62; notes 268 / 63; requests 266 / 63; single 253 / 51. Lint, typecheck, build pass.

Not done:

- The seat limit (R9.5) and paid modules (R9.6): waiting for the decision between a signed licence and a plain number.
- MCP tokens (R4.2) will need `can()` too when MCP is built.
- Each client needs `migrate.js` and `seed.js` after `pnpm kit update` brings this in (the table, the column and the invitation template).
- On the shared local kit database, the hours and JSON-LD browser checks fail after other clients' runs; a fresh database passes (as noted on 2026-12-09).

## Step 4, stage 3: delete bookings (archive), bulk actions, seat limit, neutral start for new clients (R2, R9.5, 2026-12-11)

Decisions by the owner of the kit, 2026-12-11: a deleted booking is archived for 30 days, then deleted for good (D9); the seat limit is a plain number in the server's environment for now (D10); `kit new` needs opening hours and starts a client from a neutral look; the unmerged `login-email-first` branch (an optional authenticator app) was deleted, since email-code login is already in `main`.

What:

- Bookings: `archived_at`, `archived_by` (migration `0017_booking_archive.sql`, additive). `src/core/booking/archive.ts`: `archiveBookings` (a booking still ahead is cancelled first through `ownerCancel`, so the customer is told and the time freed; holds and released times are skipped), `restoreBookings`, `cancelBookings`, `listBookings`, `purgeArchived` (worker daily job `archive_purge` at 04:00, 500 a run, audited as the system). Archived bookings are left out of the calendar and day view, the customers list counts, the customer record and the stats.
- Owner screens: **Bookings** (`/admin/bookings`, view `admin.bookings`, menu icon `list`) with upcoming, past and deleted tabs, check boxes, select all, and an action bar that asks once and names the count (cancel, delete, restore); delete on a done or no-show booking in the calendar; bulk delete of days off on the hours screen.
- Permission `bookings.archive` (owner, manager); reception can still cancel. Every delete, restore and day-off delete has its own audit row.
- The bulk pattern for modules: `pickedIds()` (`src/core/platform/bulk.ts`) and `BulkForm` / `PickBox` (`src/views/parts/admin/BulkForm.tsx`; a row with forms of its own links its box with the `form` attribute). Extension point `bookingsDeleted`: pets deletes the photo files of bookings about to be deleted for good.
- Seat limit (R9.5): `STAFF_SEATS` (default 1). People with access and waiting invitations take seats; inviting past the limit, or accepting after it was lowered, is refused. The team page shows "seats: used of N" and hides the invite form when full.
- `kit new`: `hours` is required in a blueprint (services already were, unless pets is on); the look starts from `blueprints/neutral-theme.json` (passes the contrast checks), with Alexandria for an Arabic site, instead of the kit's demo client.
- Strings in he, en, ar; docs: requirements, design parts 2 and 9, guide, handover 02, 03, 05, `env.example`.

Verified:

- `tests/unit/archive.db.test.ts`: archive cancels a future booking and tells the customer, skips holds, hides archived bookings everywhere, audit rows; restore; purge after 30 days only; bulk cancel; bulk day-off delete; `pickedIds`. `team.db.test.ts`: the seat limit on invite, re-invite and accept. `kit.test.ts`: hours required, neutral look.
- `tests/e2e/admin.spec.ts`: the owner ticks two past bookings, deletes them, finds them under Deleted (axe clean, no sideways scroll), selects all and restores them; reception gets 403 when deleting through the API; the Bookings page is in the phone-width tour.
- On a fresh database per client, as CI does: default 282 unit / 67 browser; sample 265 / 66; plain 268 / 63; notes 275 / 64; requests 273 / 64; single 260 / 52. Lint, typecheck and build pass.

Not done:

- Orders and invoices (R2.7–R2.9) arrive with their modules; they reuse the bulk pattern. The `bulkActions` point waits for the first module list the core must show.
- Seats per plan and paid modules (R9.6) are still open.
- Each client needs `migrate` after `pnpm kit update` (migration 0017), and `STAFF_SEATS` on its server if it has more than one person.

## Checks on the machine, CI by hand, the running version in /healthz (2026-12-11)

Why: the CI workflow ran six check jobs on every push and pull request, plus an image job on `main`. From 2026-12-09, GitHub refused every run in the client repos ("recent account payments have failed or your spending limit needs to be increased"), so no image was being built. The deploy-handover contract (`~/.claude/skills/deploy-handover`) says checks run locally, nothing in CI starts by itself, and a delivery is one `deliver-<name>` tag.

What:

- `pnpm verify` / `pnpm verify:all` (`scripts/verify.sh`): a fresh database `verify` in the project's own local Postgres per client (started if needed), migrate and seed twice as the app role, lint, types, language check, unit tests, build, the bundled scripts start, browser tests; the dependency audit once at the end. `verify:all` adds every `tests/fixtures/client.*.json` except those listed in `tests/fixtures/skip.txt`; `kit new` writes that file (the pets fixtures need the kit's grooming services) instead of trimming a CI matrix.
- `.github/workflows/ci.yml` is replaced by `checks.yml`: the "Run workflow" button only, one job (checks for `client.json`), and, when "image" is ticked, the `linux/amd64` image pushed as `ghcr.io/<repo>:sha-<commit>`.
- `/healthz` answers `{"status","version"}`; `version` is the build argument `COMMIT` (`APP_COMMIT` in the image), `unknown` without it.
- `clientAddress()` (rate-limit key): `CF-Connecting-IP`, then the last `X-Forwarded-For` entry, then `X-Real-IP`. The first `X-Forwarded-For` entry, which a visitor can write, is no longer used.
- Optional `.githooks/pre-push` (`git config core.hooksPath .githooks`) runs `pnpm verify`.
- Docs: CLAUDE.md (commands and "done means"), README commands, handover 03 and 05.

Verified:

- `pnpm verify:all` on this commit: default 285 unit / 67 browser; notes 278 / 64; plain 271 / 63; requests 276 / 64; sample 268 / 66; single 263 / 52; audit clean. `tests/unit/client-address.test.ts` covers the address rule; `kit.test.ts` checks the skip list.

Not done:

- `checks.yml` was not run in GitHub (the account's Actions are refused until billing is fixed).
- Clients take this with `pnpm kit update`; their old `ci.yml` (trimmed matrix) is deleted in the merge.

## Local scripts read `.env.local` (2026-12-13)

What: `pnpm worker`, `migrate`, `seed`, `staff:create` and `import:dibs` run with `tsx --env-file-if-exists=.env.local`, so they get the same settings as `pnpm dev` (which Next.js loads itself). `pnpm dev` runs `scripts/dev.mjs`, which starts `next dev` on `PORT` from the shell or `.env.local` (else 3000): `next dev` picks its port before reading the file, so form redirects to `APP_BASE_URL` went to another port and the browser's `form-action` rule blocked them. Variables already set in the environment win over the file, so `scripts/verify.sh` and servers (which run the built `worker/dist/*.js`, not these scripts) are unchanged; without the file nothing changes.

Verified: `pnpm migrate --check` reads `DATABASE_URL` from `.env.local` (it reached the database's port); `pnpm dev` starts on 3010 from `.env.local`.

Not done: `pnpm verify:all` not run for this change.

## A link home from the owner login page (2026-12-13)

What: the login page (`src/views/pages/admin/login.tsx`) ends with a link to the site's home page in the page's language (`lp("/")`); new string `login.home` in he, en, ar. Logout still lands on the login page with its "logged out" notice.

Verified: lint, typecheck, `pnpm lang:check`; `/admin/login` links to `/` and `/en/admin/login` to `/en`.

Not done: `pnpm verify:all` not run.

## The kit starts with a neutral look (2026-12-13)

What: the kit's own `client.json` uses `blueprints/neutral-theme.json`, the name "העסק שלך" / "Your business", the `sparkle` mark and no wording of its own, instead of Fluffy Fur's look. Asked by the owner of the kit: look only for now. The starting content (services, products, site text in `languages/*/content.json`, `db/seed/data.json`) and the extensions (pets, ai, dibs-import) are still Fluffy Fur's; when they change, the owner wants an empty start (no services or products).

Verified: `pnpm brand`; typecheck; unit tests (one assertion in `kit.test.ts` that compared a new client's look with the kit's demo look was removed, since both are now neutral).

Not done: browser tests and visual snapshots not run; `pnpm verify:all` not run. A local database seeded earlier keeps its old business name (`pnpm seed` never overwrites); change it in the owner area or reset the database.

## A modern layout for the public site (2026-12-13)

What: `theme.style` in `client.json` (`"modern"` or `"classic"`; left out means classic, so clients made before it keep their look on `pnpm kit update`). The kit and `blueprints/neutral-theme.json` (so every `kit new` client) use modern. Modern home page `src/views/pages/site/home-modern.tsx`: the business name and tagline with the next free times beside them, three short promises (book any time, a reminder, change from the link), services as a list with a "Book" button each, photos and products in even grids, hours and location, "already booked?". No arch, blobs or scalloped edges; the header logo is a rounded square and the footer has no scalloped edge. The free-time helpers moved to `src/views/parts/site/freeTimes.ts` for both layouts. New strings `modern.*` in he, en, ar (the classic layout's wording is untouched).

Verified: lint, typecheck, `pnpm lang:check`, unit tests (285); screenshots of the home page at 390 px and 1280 px.

Not done: browser tests not run. Other public pages (services, contact, hours…) keep their shared look. The starting content (services, products) is still Fluffy Fur's; next: general services and business types, then the browser setup (decisions D11–D13).

## Business types and general starting services (D13, 2026-12-13)

What: `db/seed/types.json` lists business types (general, hair, beauty, clinic, grooming), each with starting services (durations, prices, online or not), and standard hours (Sunday to Thursday 09:00–18:00, Friday to 13:00). Their names are in every pack's `messages.json` under `types.<type>` (plus `types.other` for the setup page). `client.json` may name `startingServices`: the seed then adds that type's services, the standard hours and no products, instead of `db/seed/data.json`; left out, `data.json` as before, so existing clients do not change. `SEEDED` (`db/seed/structure.ts`) is what the seed adds, and the tests read it. The kit's own `client.json` starts from `general` with no extensions (they stay in the code, switched off); `dibs-import` is now tested with the sample client (pets, grooming services).

Verified: typecheck, lint, `pnpm lang:check`; unit tests for the default client (271) and the sample client (272); the local site shows the three general services and the standard hours.

Not done: browser tests not run. The header still links to products and the gallery when they are empty.

## The name, mark and colour come from the database (D11, 2026-12-13)

What: `getIdentity()` (`src/core/website/identity.ts`, once per request) gives the business name (business profile, per language), the mark (setting `brand.mark`) and the brand colour (setting `brand.colour`, one of `COLOUR_PRESETS` in `src/core/website/colours.ts`: teal, blue, violet, rose, green, slate), each falling back to `client.json`. Used by the page text (`{brand}` in the strings, `src/i18n/request.ts`; `messagesFor` takes the name), the root layout (a `<style>` laying the picked colours over `brand.css`, and the browser's theme colour), `BrandMark` (every server-rendered place that showed `brand.mark`), both app manifests and the app icons (now drawn per request), and the authenticator app's account name (`businessName()` in `staff/auth.ts`, so platform code reads the profile with its own query). These are what the setup page will write.

Verified: typecheck, lint, unit tests (271; a new test checks every preset: white on its shades and the brand on the page and its soft tint at 4.5:1, which made the green darker); on the local site a picked rose colour, chat mark and another name showed in the page, header, manifest and app icon, then were reset.

Not done: the owner calendar (a browser component) and outgoing email subjects without a subject still use `client.json`'s mark and name; message templates were seeded with the name and are not renamed yet (the setup page will do it). No settings screen for colour and mark yet (the setup page comes first). Browser tests not run.

## The setup page in the browser (D11, D12, 2026-12-13)

What: `/admin/setup` (view `admin.setup`), open only while there is no staff account (`setupOpen()`, `src/core/platform/setup.ts`); the login page sends there while it is open, and afterwards the address is not found. One form: the setup code, the business name, phone, city and address, the business type (hair, beauty, clinic, pet grooming, other = general), a colour from the presets and a mark, and the owner's email. `POST /api/setup` checks the CSRF token, rate-limits (10 per quarter hour per address), checks the code, then `runSetup()` (`src/core/website/setup.ts`, one transaction, re-checking that setup is open under a lock): the business profile, `brand.colour` and `brand.mark`, the type's services (old ones switched off, not deleted; one with the same name reused) with their other languages, the standard hours, the old name replaced in the message templates, and the owner's invitation (`createOwnerInvite`, no email). The browser goes straight to the invitation page, where the owner sets a password and adds the authenticator app; accepting it makes the account and closes setup. The code is `SETUP_TOKEN`, else worked out from `SESSION_SECRET` (`XXXX-XXXX`, the same on every instance), printed in the log at start while setup is open (`src/instrumentation-node.ts`). Strings in he, en, ar; `env.example` and `CLAUDE.md` updated.

Verified: typecheck, lint, unit tests (281; `tests/unit/setup.db.test.ts`: the code and SETUP_TOKEN, the input rules, a full setup through to the accepted invitation and setup closing, a second setup refused, templates renamed); in a browser at 390 px: the login page redirects to setup, the form submits to the invitation page, and the home page shows the new name, city, phone, the hair services, violet and the chat mark.

Not done: browser tests (Playwright) for the setup page not written or run. No owner-area screen yet to change the colour and mark later (the profile and services screens already exist). The setup code is in the log by decision D12.

## The setup page shows the look as it is picked (2026-12-13)

What: on `/admin/setup` the picked colour recolours the whole page at once and a preview (mark, the typed name, a "book" button) sits at the top of the look section. Colour and mark are plain CSS (`:has()` on the checked radio button), so they work without JavaScript; the name in the preview is a small browser component (`PreviewName`).

Verified: typecheck, lint; in a browser at 390 px on the running dev server, picking red changed `--color-brand` from the teal preset to the red one, and the preview showed the chat mark and the typed name.

Not done: browser tests not written.

## The invitation page: a QR code, two columns on wide screens (2026-12-13)

What: the invitation page (`/admin/invite/<token>`, also the owner's step after setup) shows the authenticator link as a QR code (library `qrcode` 1.5.4, drawn on the server as an SVG data address, no script), the "open in app" button on phones only, and the key to type. On wide screens the card is two columns: the app key on one side, the password, the app's code and "join" on the other; phones keep one column. New strings `invite.scan`, `invite.qrAlt`, `invite.orKey` in he, en, ar.

Verified: typecheck, lint, `pnpm lang:check`; the library draws an SVG for an otpauth link; the page answers 200.

Not done: not looked at with a real invitation (making one would have replaced the open one); browser tests not run.

## English is the kit's default language (D15, 2026-12-13)

What: the kit's `client.json` has `languages: { default: "en", others: ["he"] }`, so the plain addresses are English and Hebrew lives under `/he`. Hebrew stays the reference pack. The language tests (`t.test.ts`, `translation.db.test.ts`) now use "the other language" instead of assuming English is second.

Verified: `pnpm brand`, typecheck, unit tests for the default client (281) and the plain client (Hebrew default).

Not done: browser tests not run. A database seeded with Hebrew as the default keeps Hebrew in the default columns; reset it (or run setup) to start in English. The setup page does not offer a choice of language.

## Language menu (2026-12-13)

What: the language link in the header, mobile menu and footer is now a menu
button: a globe and the current language's code; it opens a list of the
site's languages (name and code) and keeps the current page. It closes on an
outside click or Escape, and is hidden when the site has one language.

Verified: tsc, eslint, lang:check; on a running dev server, opening, closing
and switching to Hebrew (lands on /he, right to left).

Not done: browser tests; choosing the site's languages on the setup page
(languages are fixed at build time, see the open question).

## Main language on the setup page (D16, 2026-12-13)

What: the setup page lists the site's languages (name and code) and the owner
picks the main one. It is kept in the setting `site.language` and decides the
plain addresses, the visitor's fallback language, the app manifests and the
links in messages; an old `/<main>/...` address moves to the plain one. The
database's plain columns stay in `client.json`'s default language, so no
content moves. Each process keeps the value in memory (`mainLocale()`): the
web server reads it at start and at most once a minute (proxy and pages), the
worker every minute, the browser gets it from the layout.

Verified: tsc, lint, unit tests (kit: 283), new `main-locale.test.ts`, the
setup test sets and checks the language; on a running dev server the
redirects of `/en` and `/en/book` to the plain addresses.

Not done: browser tests; the setup page itself was not looked at in a browser
(the local site already has an owner). The owner area has no screen to change
the main language later; which languages a site has is still `client.json`.

## Login code by email or WhatsApp (D17, 2026-12-13)

What: on the code step after the password, under the app code box, buttons
send the 6-digit code by email or WhatsApp; each shows only when it works for
this account (`secondStepChannels`, decided by `route()`). The same box takes
the app's code or the sent one. Sends: three per account in 15 minutes; the
code lasts 10 minutes and sending keeps the step open as long. Staff have an
optional WhatsApp number (`staff.phone_e164`, migration 0018), given when
accepting an invitation or set by the owner on the team page (audited). The
WhatsApp message uses the `booking_code` authentication template
(`staff_code:messaging` in the seed and content packs).

Verified: tsc, lint, unit tests (285), new routing and staff tests (send by
each channel, used once, send limit); migration and seed applied locally.

Not done: browser tests; the login code step was not looked at in a browser
(needs a real login). A client using Meta needs the `booking_code` template
approved for the staff message too (it is the same template as the customer
code).

## The local database starts by itself (I9, T28, T29, 2026-12-14)

What: `docker/compose.dev.yml` gives Postgres `restart: unless-stopped`, so it
comes back after a reboot (T28). `pnpm dev` now runs `scripts/dev.ts` with tsx
(was `dev.mjs`, see discussion C1) and first checks `DATABASE_URL`
(`scripts/dev-database.ts`): reachable, it starts as before; down and it is the
local dev database (localhost on the port the compose file publishes), it runs
`docker compose -f docker/compose.dev.yml up -d --wait postgres` as
`pnpm verify` does, then starts; down and anything else, it stops with a message
naming only the host and port. No `DATABASE_URL`: unchanged (T29).

Verified: new `dev-database.test.ts` (6 tests); with the container stopped,
`pnpm dev` started it (healthy), then Next.js, and `/healthz` answered 200; the
data (schemas `app` and `potatopeelrs`) was intact; a second `pnpm dev` with the
database up started at once with no message; `pnpm typecheck`, eslint on the
changed files. `pnpm verify:all` is no longer run (too slow, owner's call on
2026-12-14); a run stopped part way showed all unit tests (292) and the build
passing for the default client.

Not done: not tried with a real reboot. `docker compose up` from this folder
recreates the container when it was made from the other copy of the kit
(`~/Projects/bookingKit`), and the other way round; the data volume is shared and
kept.

## Shorter setup page (T30, 2026-12-15)

What: `/admin/setup` now asks only for the setup code, business name, main
language, type and look. Phone, city and address are left as they were, for the
owner area. The owner email is gone too: the site's creator makes the owner
account (`pnpm staff:create <email>` for now, the control panel later), so setup
no longer opens an owner invitation and goes on to the login page. Setup closes
when the `setup.done` row is written to `settings`, not when the first staff
account exists, so the creator can make the owner first. `setup.done` is left out
of the settings schema on purpose, so the owner's settings form cannot reopen
setup. Migration `0019_setup_done.sql` marks existing sites with an account as
done. The browser tests' global setup marks it done too, because they make their
own accounts. `createOwnerInvite` is kept for the control panel.

Verified: `setup.db.test.ts` (5 tests, including setup staying open after an
owner account exists, then closing); full unit suite (293 passed); `pnpm
typecheck`; eslint on the changed files; `pnpm lang:check`; on the running dev
server, the page renders without phone, city, address or email, and
`/admin/login` redirects to it while setup is open.

Not done: browser tests not run (they still fail to start, T32); the page not
yet checked by eye at phone width or in Hebrew or Arabic. The login page still
sends everyone to setup while it is open, so an owner made before setup cannot
sign in until it is done.

## WhatsApp through Kapso (T34, Q25, 2026-12-15)

What: a third messaging driver, `MESSAGING_DRIVER=kapso`, with `KAPSO_API_KEY`
and `KAPSO_PHONE_NUMBER_ID`. Kapso takes Meta's Cloud API requests unchanged,
signed with `X-API-Key`, at `https://api.kapso.ai/meta/whatsapp/v24.0/<id>/messages`,
so the Meta driver's request code became `cloudApiDriver` and both drivers use
it. Templates (`booking_confirmation`, `booking_reminder`...) are approved in the
Kapso account under the same names. Also committed on its own: empty env keys
count as not set (T32).

Verified: `notify.test.ts` with a faked Kapso (address, API key, template body
with values and the link button, not-reachable vs try-again, no call without an
approved template); `config.test.ts`; `pnpm typecheck`; eslint on the changed
files.

Later (same day): `KAPSO_SANDBOX=true` sends the finished text instead of the
template, for Kapso's shared sandbox number, which has none of our templates.
Live test on the sandbox with `PROVIDERS=real`: the booking code and the
confirmation with its link arrived on WhatsApp. `env.example` now leaves
`VAPID_SUBJECT` empty, so push without keys counts as off, not half set.

Not done: no business number of our own connected, so no templates created or
approved yet. Kapso's incoming-message callbacks are not wired, so the auto reply
still needs the meta driver. The move into a WhatsApp channel module (Q25) comes
with the module rework.
