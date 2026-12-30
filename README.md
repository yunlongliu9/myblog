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
