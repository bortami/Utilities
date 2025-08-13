# HubSpot Tracking Code Crawler (Cloud Shell)

This README documents a lightweight, polite crawler you can run entirely in **Google Cloud Shell** to verify that a website loads the HubSpot tracking script on every page. It uses **Playwright** (Chromium) to render pages and detect the HubSpot script either via **network requests** or in the **rendered HTML**. The crawler:

* Respects `robots.txt` (and honors `crawl-delay` if present)
* Crawls **same-site** URLs only (treats `www.example.com` and `example.com` as the same site)
* Applies a **polite delay** between requests
* Caps the crawl by default at **500 pages**
* Outputs a CSV listing pages **missing** the HubSpot script

> Default HubSpot portal ID is set to **20747074**. You can override it at runtime.

---

## 1) Prerequisites

* A Google account and access to **Google Cloud Shell** ([https://shell.cloud.google.com/](https://shell.cloud.google.com/))
* No local admin permissions required; everything runs in the browser-based shell

Cloud Shell basics:

* Linux environment with persistent `$HOME` storage (5 GB)
* Ephemeral VM, but files in `$HOME` persist between sessions

---

## 2) Installation (one-time)

In Cloud Shell, follow the **HubSpot Crawler Setup** instructions already in the canvas:

1. Install Node.js and Playwright Chromium
2. Create the working directory `~/hubspot-check`
3. Install the `robots-parser` package
4. Create the script file `check-hubspot.mjs`

The setup section at the top of the companion canvas file already includes copy/paste commands and the full script source.

---

## 3) Usage

From the `~/hubspot-check` directory, run:

```bash
node check-hubspot.mjs "https://www.example.com" [hubId] [maxPages] [baseDelayMs]
```

**Parameters**

* `startUrl` (required): The starting URL for the crawl (must be the same site you want to verify)
* `hubId` (optional): HubSpot portal ID (default: `20747074`)
* `maxPages` (optional): Maximum pages to visit (default: `500`)
* `baseDelayMs` (optional): Minimum delay between page fetches in milliseconds (default: `1500`)

**Examples**

```bash
# Use defaults (Hub ID 20747074, 500 pages, 1.5s delay)
node check-hubspot.mjs "https://www.clientsite.com"

# Custom Hub ID and a slower crawl
node check-hubspot.mjs "https://www.clientsite.com" 123456 500 2000
```

During execution the script logs:

* Each page visited with `FOUND` or `MISSING`
* How many links were discovered on the page and how many were enqueued
* Skips due to `robots.txt` rules

---

## 4) Output

* **`hubspot-missing-rendered.csv`** is written in the current directory with one column:

  * `Address`: URLs that **did not** load or include the HubSpot script

To download the CSV to your local machine from Cloud Shell:

```bash
cloudshell download hubspot-missing-rendered.csv
```

Interpretation notes:

* Pages that fail to load (network errors, non-2xx status) are treated as **missing**.
* If a page loads the HubSpot script via network request or the markup contains `js.hs-scripts.com/<HUBID>.js`, it is considered **FOUND**.

---

## 5) What is considered a match?

The crawler looks for the string:

```
js.hs-scripts.com/<hubId>.js
```

Match occurs if **either**:

1. The browser makes a network request for that URL, or
2. The rendered HTML contains that URL (i.e., a `<script>` tag is present)

This covers direct embeds in templates/footers and most tag manager injections. If a consent banner blocks tags until interaction, the script may be absent until the user accepts; see Troubleshooting.

---

## 6) Scope and politeness

* **Scope**: Only follows links on the same registrable host (treats `www.` and non-`www` as the same). It ignores mailto/tel/javascript links.
* **robots.txt**: The crawler obeys `Disallow` and uses `crawl-delay` if provided. If `robots.txt` is unreachable, it defaults to allow-all.
* **Rate limiting**: A per-page delay runs between requests. Set `baseDelayMs` to a higher value if needed; the effective delay is `max(baseDelayMs, crawl-delay)`.

Recommended practice:

* Run off-peak
* Keep `maxPages` conservative
* Coordinate with the client if the site is resource-constrained

---

## 7) Troubleshooting

**Only the first page was crawled**

* Check the log line `-> discovered X links, enqueued Y`.

  * `X = 0`: The page truly has no crawlable `<a href>` links (or links are added post-load by JS frameworks using non-anchor elements). Start from a deeper URL (e.g., `/sitemap/` or `/blog/`).
  * `Y = 0` but `X > 0`: Links likely point off-site, to a different subdomain, or are blocked by `robots.txt`.

**Consent banner prevents tags from firing**

* Some CMPs block third-party tags until acceptance. The script does not interact with banners. Consider checking for a static embed in your templates or temporarily running on a staging site without consent gating.

**WAF/Firewall blocks headless browsers**

* If responses are 403 or the site presents challenges, adjust the `USER_AGENT` string in the script to a standard browser UA you’re authorized to use. Coordinate with the client before changing this.

**Single-page apps (SPAs) with client-side routing**

* The script follows only anchor-based links. If navigation is handled by non-anchor elements, start from a sitemap URL or a server-rendered index of routes.

**Slow sites or large pages**

* Increase the timeout in `page.goto` (default 30s) and/or raise `baseDelayMs`.

---

## 8) Customization

**Change the user agent**

* Edit the `USER_AGENT` constant to include your contact info or a standard browser UA (with permission).

**Adjust the start scope**

* The helper `sameSite()` currently restricts crawling to the starting host (normalizing `www.`). To allow subdomains, modify it to accept a list of allowed hosts.

**Add path allow/deny rules**

* Introduce simple checks before enqueueing:

  * Allowlist example: only enqueue if `n.startsWith('https://www.example.com/docs/')`
  * Denylist example: skip if `n.includes('/blog/')`

**Tighter error reporting**

* Extend the CSV to include HTTP status, robots-blocked URLs, or a second CSV of `FOUND` pages if desired.

---

## 9) Operational notes

* Free Cloud Shell is typically capped on weekly usage; long or repeated crawls may hit session limits.
* Be mindful of the website’s terms and obtain permission to crawl if necessary.
* Keep your `hubId` accurate; mismatches yield false negatives.

---

## 10) Quick start (copy/paste)

1. Open Cloud Shell and run the setup commands in the **HubSpot Crawler Setup** canvas.
2. From `~/hubspot-check`, run:

   ```bash
   node check-hubspot.mjs "https://www.clientsite.com" 1234567 500 1500
   ```
3. Download results:

   ```bash
   cloudshell download hubspot-missing-rendered.csv
   ```
4. Share the CSV with the client. Update templates or tag manager where missing.

---

## 11) Changelog

* **v1.2**

  * Consolidated link extraction
  * Normalized `www`/non-`www` hosts
  * robots.txt support and crawl-delay handling
  * Polite delay and 500-page default cap
  * Single CSV of missing URLs

---

## 12) License / Attribution

Internal tooling for client verification. Use only with client authorization. Replace the default `USER_AGENT` contact with your own.
