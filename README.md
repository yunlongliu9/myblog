# myblog
my own blog website, depolyed on my windows pc as a server by means of cloudflare tunnel(free) and .tech for my hostname

[my website](https://yunlongliu.tech)


aim
1. useful posts according to my experience
2. useful courses informaion about informatic to fast review which is benefical for job interview
3. resource to explore in the future
4. self recognition and improvement
5. finial investment dairy

config:
all the configuration files

static:
all the notes and other static files like html

src:
source code files

## News at /news

The desktop and mobile menus link to `/news`. Nginx sends `/news` and its assets and API to the Morgenbrief service on the private Compose network. The homepage and other routes still use the Next.js service.

The reader source in `apps/morgenbrief` was imported from [Morgenbrief at 3e8de56](https://github.com/yunlongliu9/Morgenbrief/commit/3e8de5600a32c5bdd7e878e29ffc694d5bac0aed) and mounted at `/news`. The container builds from the files in this repository without fetching the upstream project.

On the Windows host, run from the `myblog` checkout:

```powershell
git pull --ff-only
docker compose up -d --build
docker compose restart nginx
curl.exe --fail http://localhost/news
curl.exe --fail http://localhost/news/api/editions
```

Once the existing Cloudflare Tunnel is connected, the public route is https://yunlongliu.tech/news.

### Automatic evening edition

The container reads `content/morgenbrief/latest.json` from this repository. That data file
holds two editions per date and may include the next scheduled publication.
New issues become eligible at 18:00 in Europe/Berlin, including daylight-saving
changes. The previous complete issue remains available during failed updates.
An already-open reader checks for a new issue every 20 seconds while visible.

To roll out this feed support the first time, rebuild only the `morgenbrief`
container and restart Nginx. Updating the JSON content afterwards requires no rebuild.

```powershell
git pull --ff-only
docker compose up -d --build --no-deps morgenbrief
docker compose restart nginx
```

### Venture Radar at /news/venture

Open **VC 雷达** from the News header. The German view is the default.
DE, CN and EN switch the whole issue in place. The archive selector includes a
permanent retrospective with links to the original investor and company pages.
YC labels such as F26 and W25 identify cohorts, not publication dates.

The evening job prepares the radar independently of the two reading lessons.
The service fetches `content/morgenbrief/venture.json` from main via
`VENTURE_FEED_URL` and applies the same 18:00 Europe/Berlin release rule.
The public GitHub file can contain drafts before the website releases them.
The reader polls while visible and retains the loaded issue on a failed request.
The server keeps the last valid response in memory. On a cold start without
a valid feed, the retrospective remains available.

Use the same one-time Morgenbrief rebuild above. Existing Nginx routing covers
both `/news/venture` and `/news/api/venture`. Subsequent data updates require
no rebuild. For local tests run `npm ci` and `npm test` in `apps/morgenbrief`.
Run `npm start` there to preview the retrospective without a remote feed.

#### Daily radar data

- Keep a JSON array with up to 14 distinct issue dates, newest first, below 512 KiB.
  An empty array is the initial state. Each issue has a Berlin `date` (YYYY-MM-DD)
  and one to three `signals`. See `apps/morgenbrief/src/shared/venture.ts`
  and the examples in `apps/morgenbrief/src/backend/venture-review.ts`.
- Group articles by technical question. Report what the sources actually claim,
  give a separate interpretation and suggest a measurable engineering check.
  Each signal needs the same five fields in DE, CN and EN, plus two to six
  original HTTPS sources across at least two domains. Give the date or cohort
  in `period`. Do not reuse a URL within one issue.
- Skip unverified or repetitive items. Keep the existing data on an empty day
  or a write conflict. The validator is `parseVentureFeed` in
  `apps/morgenbrief/src/backend/venture.ts`.

## Franken Job Radar at /services

The Services page links to the radar at `/services/franken-job-radar/`. Nginx proxies that route, including its assets and search API, to the Python service on the Compose network. The service publishes a snapshot in the `franken-job-radar-data` volume every Friday at 05:00 Europe/Berlin, or after it starts if that update was missed. Visitors read the snapshot and cannot start a crawl.

The radar was imported from [franken-job-radar at 6628e2b](https://github.com/yunlongliu9/franken-job-radar/commit/6628e2bb4e798122540d4d63f6cfd2301fbff11b) with relative frontend URLs so it works under the Services route.

From the `myblog` checkout on the Windows host:

```powershell
git pull --ff-only
docker compose up -d --build web franken-job-radar nginx
docker compose restart nginx
curl.exe --fail http://localhost/services
curl.exe --fail http://localhost/services/franken-job-radar/api/status
```

## Supermarket offers at /service/food

[Open the offers page](https://yunlongliu.tech/service/food/). Nginx serves the page and
its assets from [coupon-necessarities](https://yunlongliu9.github.io/coupon-necessarities/).
The separate coupon-necessarities GitHub Actions workflow refreshes and deploys the offer data on Monday at 00:10 Europe/Berlin, with backup runs on Monday and Tuesday at 06:17. A push to that repository also triggers a refresh. This is independent of the Windows host and MyBlog auto-deploy.

Run once from the `myblog` checkout on the Windows host:

```powershell
git pull --ff-only
docker compose exec nginx nginx -t
docker compose restart nginx
curl.exe --fail --location http://localhost/service/food
curl.exe --fail http://localhost/service/food/offers.json
```

## Anschreiben at /services/cover-letter/

Open the cover letter tool from Services or the bottom of Franken Job Radar. Sign in with username `radar` and the password configured on the host. Upload up to 15 PDF, DOCX, TXT or Markdown files, up to 2 MiB each and 15 MiB total, and paste a vacancy of up to 100,000 characters. Gemini reads scanned PDF pages using its vision capabilities. The draft is streamed in the language of the vacancy, with German as the fallback.

The service defaults to Gemini 4 Hydrogen and tries Gemini 3.8 Flash if opening the Hydrogen stream times out or Hydrogen remains unavailable (HTTP 503). To enable optional public company and role research, set `COVER_LETTER_WEB_RESEARCH=1` with a project that supports Google Search grounding. For drafting, the service sends the extracted profile text, any PDFs with scanned pages, the vacancy and any verified research notes to Gemini for drafting. It does not write uploads or drafts to disk. Use a Gemini API project key permitted to serve your deployment. Google requires an active billing account for API clients made available to EEA users. Keep the password and API key in the Windows checkout's ignored `.env` file.

```dotenv
GEMINI_API_KEY=your_gemini_project_api_key
COVER_LETTER_PASSWORD=your_long_random_password
# COVER_LETTER_MODEL=gemini-4-hydrogen
# COVER_LETTER_WEB_RESEARCH=0
```

After merging the update on Windows, rebuild the Services page, radar and letter service, then recreate Nginx using the same Compose configuration that publishes its local tunnel port.

```bat
git -c credential.helper= fetch origin
git merge origin/main
docker compose up -d --build --no-deps web franken-job-radar cover-letter
docker compose up -d --no-deps --force-recreate nginx
```

Use HTTPS to open the tool on the public site.

## Travel map and accounts

Open [Travel Map](https://yunlongliu.tech/explore/map) from Explore. Select a glowing
point or a destination in the country list. Numbered markers zoom to nearby stops.
The overview uses Leaflet with a local Natural Earth atlas. Street view requests
tiles from OpenStreetMap in the visitor's browser. No API key is required.

Sign in as `owner` and choose **Add place** above the destination filter.
Use **Find** to search for a place via Photon (OpenStreetMap), or paste
decimal coordinates such as `49.58916, 10.98121` into that field. You can
also click the map to set or move the preview pin. Only a submitted text
search sends the query to Photon. Check the name and country before choosing
**Publish to map**. This creates a public journal page and opens it for editing.
New places use the existing SQLite volume and keep their name in all languages.
The original destinations keep their slugs and localized display names.

Visitors can read every journal. Public registration at `/register` creates a
reader account. The reserved username `owner` cannot be registered. Sign in
at `/login` with that name to edit a destination, upload JPEG, PNG or WebP
photos (12 MiB each), or remove uploaded photos. Saving a note replaces
the default description in every language. Clear the note to restore the
localized description. Photos are re-encoded as WebP without EXIF data.

### Deploy on the Windows host

1. Pull the updated code. Add `BLOG_OWNER_PASSWORD` to the existing repository-root
   `.env` file. Use a unique password of 10–128 characters.
   Put the value in single quotes.
   Keep the other variables intact. Never commit this file.
2. Run these commands from the repository root in PowerShell.

```powershell
docker compose up -d --build --no-deps web
docker compose restart nginx
curl.exe --fail http://localhost/explore/map
```

3. Use HTTPS on the public site. To test Compose locally in Chrome, open
   `http://localhost/login` on the Docker host. The server permits same-origin
   HTTP on loopback names only and keeps the production cookie marked Secure.
   An absent or invalid password disables owner login. To rotate the password,
   change the variable and recreate the web container. Previous owner sessions
   stop working.

SQLite holds reader accounts, sessions, journal text, appointments, chats and images in the
`blog-data` volume mounted at `/data`. Back up this volume while the web
service is stopped. Avoid `docker compose down -v` as it removes named volumes.

### Local check

Use Node 24 and the pinned pnpm version. Development defaults to an ignored
`apps/web/.blog-data` folder. For local owner access, set the same password
variable in `apps/web/.env.local` and run `pnpm dev`. The test starts its own
production server and uses a temporary database.

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm build
pnpm typecheck
pnpm --filter web exec node --test tests/travel.test.mjs tests/conversations.test.mjs
```

## Photography

Use **Explore → Photography → Upload photograph** to pick an existing map
location, a JPEG, PNG or WebP up to 12 MiB and an optional title. Uploads
are public on both the place page and the portfolio. On a place page the
owner can also add existing journal photos to the portfolio or unlist
them without deleting them. Deleting a journal photo removes it everywhere.

The home page shows the three most recent portfolio selections. The original
Iceland photos fill any remaining slots. Photo links on the home page and
captions in the portfolio open the corresponding destination or country map.

## Knowledge posts

Open `/knowledge` for the latest posts or select IT & Technology, Travel,
Investment, Life Tips or Society in the Knowledge menu. Posts are ordered by
publication, 12 per page. Readers can move between articles in the same
category. A post keeps its link when its title or category changes.

Older Life & Society posts stay under Life Tips at `/knowledge/life`. To move
one to Society, edit the category. Life Tips has Wellness and Immigration
topics by default. As the owner, select **Add topic** on that page to create a
new public topic, then **New post** to start writing in it.

For a travel guide, open a place on the map and select **Write a guide**.
The editor preselects Travel, Travel tips and that place. Published guides
appear on the place page and under `/knowledge/travel?topic=tips`. You can
also publish general travel tips without choosing a place.

After signing in as `owner`, select **New post**, enter the title and text,
and place the cursor where an image should appear. Use **Insert image** to
add a JPEG, PNG or WebP file and an optional caption. Preview the post and
choose **Publish**. Edits are local until saved. The first photo appears in
the list. Posts are public and keep the language in which they were written.

Each post supports 20 images, up to 12 MiB each and 48 MiB of new uploads per
save. Photos and text are committed together in the existing SQLite volume.
To edit or permanently remove a post, open it as the owner and select **Edit**.
Removal deletes the post's own images. Back up the volume before migrating hosts.

Rebuild the web service and reload the updated Nginx upload configuration
when deploying this feature.

```sh
docker compose up -d --build --no-deps web
docker compose up -d --force-recreate --no-deps nginx
```

## Chat with me

Open `/ai` to choose a topic, time and language. A reader account can request
a private 30-minute conversation, view its status at `/ai/bookings` and chat
with the owner after confirmation. Only the owner can publish times and
review requests. This does not grant readers permission to publish posts
or edit the travel journal.

The default mode is free and uses the existing owner credentials and
SQLite volume. Google Calendar, Zoom, Resend, Stripe and opt-in Gemini
summaries are optional. See the [setup and test guide](docs/chat-with-me.md)
for configuration, payment and refund behavior, retention and troubleshooting.
