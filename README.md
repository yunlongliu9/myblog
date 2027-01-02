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

### Five German readings of each story

The two daily stories each have five authored German versions. Selecting A1, A2,
B1, B2 or C1 replaces the headline, introduction, article text, translations and
study material. Each version follows the same sections. A1 gives the central
finding. A2 adds context, B1 explains how it works, B2 examines evidence and C1
discusses assumptions and limits. Older source material carries its original date.

The current data file is `apps/morgenbrief/content/graded.json`. The image
bundles it for cold starts and polls the same path on main via
`MORGENBRIEF_FEED_URL`. The old `content/morgenbrief/latest.json` format belongs
to earlier images. After merging this change, integrate main in the server
checkout and rebuild the reader once. Future issues only require data updates.

```powershell
docker compose up -d --build --no-deps morgenbrief
docker compose restart nginx
curl.exe --fail http://localhost/news/api/editions
curl.exe --fail http://localhost/news/api/venture
```

The public GitHub files may contain drafts. The reader releases them at
18:00 Europe/Berlin and checks for new data every 20 seconds while visible.
The feeds refresh independently and keep the last valid response in memory
after a failed refresh. Run `npm ci` and `npm test` inside `apps/morgenbrief` to
validate both files and exercise the server.

#### Writing the graded feed

Keep one or two complete dates in an array under 512 KiB. Each date has two
distinct articles with IDs ending in `-1` and `-2`. Use the examples in
`graded.json` and the types in `src/shared/edition.ts`.

- Set `date` to the Berlin issue date and `sourceDate` to the lead publication
  date. Include at least two distinct HTTPS sources. Verify dates and read the
  originals before composing the five versions.
- Supply a German title and deck for every level in `headlines`. Each section
  shares German and Chinese headings plus an `anchors` list of literal names or
  figures preserved across all five German versions in that section. At least
  one anchor per story is required. Review claims, units, scope and uncertainty
  by hand. The validator can check literal strings, not equivalent meanings.
- Under each section's `text`, supply all five levels. Each sentence is
  `[de, en, zh]` or `[de, en, zh, category, exactExcerpt, chineseNote]`.
  Cover `word`, `pair`, `adj` and `syntax` in each version. The reader derives its
  study cards from those excerpts. German word counts must increase. Sentence
  ranges across the whole article are 5–9, 7–12, 9–15, 12–19 and 16–22.
- Validate the complete candidate with `parseDailyFeed` in `src/backend/graded.ts`
  before publication. Keep the previous pair if the candidate is incomplete.

### Venture Radar at /news/venture

The DE, CN and EN buttons switch the entire issue. The default view follows the
latest scheduled Berlin evening, including before 18:00 the following day.
Earlier issues appear in the archive only. An empty edition shows an explicit
empty state. A feed error shows a separate retry message.

The service reads `content/morgenbrief/venture.json` via `VENTURE_FEED_URL`.
Keep up to 14 dates under 512 KiB. Each date has one to three signals with
two to six HTTPS sources on at least two hosts. Lead with a new dated report
published on the issue date. Use the actual publication date in `period`.
Mark a supporting event date with `event: true`. Only supporting links may
use a YC cohort such as W24 or `undated`. Never recycle a lead link across
dates. Check dates against originals, including time zones. Separate new
reports from old funding and clearly label commercial hypotheses.

In each language write `topic`, `title`, `evidence`, `analysis` and `watch`.
Focus on learning and cognition, agent governance, engineering and SaaS.
Explain who might pay, for what and how to test the hypothesis. If no item
qualifies, keep the archive unchanged. Validate with `parseVentureFeed` in
`src/backend/venture.ts`.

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

## Study Shelf at /services/extensions/

The private [Study Shelf](apps/extensions/README.md) saves links, original files,
transcripts and reading notes. Services has German, Chinese and English entries.
The reader is in Chinese. The application is imported from
[extensions at 6a9dfb8](https://github.com/yunlongliu9/extensions/commit/6a9dfb8f191418553439294e8f176da768a9f9fc).
The optional browser extension is in `apps/extensions/browser`. Phones can use the web page directly.

On the Windows host, run the following from the main checkout in PowerShell.

```powershell
git pull --ff-only
if ($LASTEXITCODE -eq 0) { .\start-study-shelf.cmd }
```

The script validates the Compose configuration, builds the web and extensions
services, recreates Nginx, checks the local route and prints the owner password
in your terminal. Keep it private. Open the public route over HTTPS.
To view the generated password again, run `docker compose exec extensions cat /data/owner-key`.
An optional `EXTENSIONS_PASSWORD` in the ignored root `.env` overrides this password.
The separate `extensions-data` volume holds the only copy of uploads and the
database. Back it up before moving hosts. Never commit it or share terminal output.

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

## Research at /research/

[Research](apps/research/README.md) runs its own daily collector and stores the
paper files and SQLite index together on the named volume `research-data`.
The desktop and mobile links open the same reader through Nginx.

On the existing Windows Compose host, run the following in the myblog checkout
on main. This rebuilds just the two affected applications and reloads the proxy
without rebuilding the other services.

```powershell
git pull --ff-only
docker compose up -d --no-deps --build research web
docker compose up -d --no-deps --force-recreate nginx
curl.exe --fail http://localhost/research/health
docker compose exec research cat /data/owner-key
```

The last command shows the generated private owner password in your terminal.
Omit it if you set RESEARCH_PASSWORD in .env. Keep it private.
