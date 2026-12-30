# EvenFollow

[![Tests](https://github.com/giulianoscassaioli/evenfollow/actions/workflows/test.yml/badge.svg)](https://github.com/giulianoscassaioli/evenfollow/actions/workflows/test.yml)

**Find who doesn't follow you back on Instagram, and who you follow but never interact with.** Private, anonymous and free: your data never leaves your device.

**[Try it live](https://evenfollow.pages.dev)**, no report needed: tap *View an example*.

<p>
  <img src="docs/today.png" width="240" alt="Today screen: progress towards the goal and the next account to review">
  <img src="docs/list.png" width="240" alt="List filtered by accounts without interactions">
  <img src="docs/discover.png" width="240" alt="Discover screen: pending requests, fans and recent unfollows">
</p>

*Screenshots use made-up names.*

## What it does

EvenFollow reads the official export you can request from Instagram and shows:

- who doesn't follow you back, oldest first, with the date you followed them;
- which of them you never interact with (no likes, comments or recent story views);
- pending follow requests, recent unfollows, and followers you don't follow back;
- who stopped following you since your last report.

It then guides you through one profile at a time, with a daily limit and a goal. It never unfollows for you: automation breaks Instagram's rules and can get accounts blocked.

The interface is in English and Italian.

## How to use it

*[Istruzioni in italiano](docs/guida-it.md)*

### 1. Request your report from Instagram

You can do this on your phone or computer. The report comes from Instagram: EvenFollow never asks for your password.

1. **Open the [export page](https://accountscenter.instagram.com/info_and_permissions/dyi/)** and log in to Instagram if asked. From the Instagram app: your profile → menu at the top right → *Meta Account* (or *Accounts Center*) → *Your information and permissions* → *Export your information*.
2. **Tap *Create export* and choose your profile.** Pick the one marked Instagram. Facebook and Threads are in the same list, and Threads may have the same name.
3. **Choose *Export to device*.** You'll see a summary of your export. Don't start it yet.
4. **Change three settings.** The ones already selected don't work well here:

   | Setting | Choose | Why |
   |---|---|---|
   | Information | Only **Followers and following** | Clear every group first, one at a time, then select this item in the group about your connections. The file stays small |
   | Date range | **All time** | It starts on the last year, which can leave people out |
   | Format | **JSON** | It starts on HTML, which shows less in EvenFollow |

5. **Tap *Start export*.** Instagram may ask for your password: type it only on Instagram.

**Optional:** to find the accounts you never interact with, also select *Likes*, *Comments* and *Story interactions* in the group about your Instagram activity. The file can reach tens of MB.

### 2. Download the file

1. **Wait for the email.** The time depends on Instagram, which [says it can take up to 30 days](https://help.instagram.com/181231772500920).
2. **Download it within 4 days.** Go back to the export page and look under *Available downloads*. After that the file expires and you need a new request. If there are several files, download them all.
3. **Leave the ZIP as it is.** You don't need to open it.

### 3. Use EvenFollow

1. **Open [evenfollow.pages.dev](https://evenfollow.pages.dev), tap *Load the report* and choose the ZIP.** If you have several, select them all together. The file is read on your device and never sent anywhere.
2. **Today** shows one account at a time. Tap *Open the profile*, unfollow on Instagram, then come back and tap *Removed, next*. Tap *Keep* to keep following, or *Skip* to decide later.
3. **List** lets you search a name or select several accounts, then tap *Start*.
4. **Discover** shows pending requests, people who follow you but you don't follow, and recent unfollows.
5. **Save before you close.** Closing the page erases everything. Tap *Save my choices to a file*, and next time load that file together with a new report: you'll pick up where you left off and see who stopped following you.

### If something goes wrong

| Problem | What to do |
|---|---|
| "Followers or following are missing" | Request the report again with *Followers and following* selected. If you got several ZIPs, load them all together |
| Some people are missing | The date range was probably not *All time*. Request the report again |
| The ZIP opened by itself and you see a folder | This can happen with Safari on a Mac. Open `connections`, then `followers_and_following`, and load `following` and all the `followers` files together |
| The download expired | Files last 4 days. Request a new report |
| You came back and everything is gone | That's how your data stays private. Load the report again, with your choices file if you saved one |

Instagram changes its menus from time to time, so some names may differ slightly.

## Privacy by design

- No server, account, cookies, analytics or third-party code.
- The report is read in the browser and kept in memory only. Closing, reloading or leaving the page erases it, including from the browser's Back button.
- A Content Security Policy and Trusted Types stop injected code from running, and block the page's network requests.
- Messages and photos inside the export are never opened.
- Progress can be saved only to a file the user downloads.

## How it works

Plain JavaScript modules, with no framework, dependencies or bundler.

| File | Role |
|---|---|
| `core.js` | ZIP reader (including ZIP64), JSON and HTML parsers, all calculations. No DOM, no network |
| `worker.js` | Reads the report in a separate thread that can be stopped |
| `app.js` | Interface. Text is only inserted as text, never as HTML |
| `i18n.js` | English and Italian texts |
| `sw.js` | Offline copy of the app files, never of user data |
| `_headers` | Security headers for the hosting service |

A few problems worth a look:

- **Large exports.** The ZIP index is read with `File.slice`, and only the needed entries are decompressed with `DecompressionStream`.
- **Localized data.** Instagram translates field labels, so newer sections are parsed by structure rather than by label.
- **Honest results.** "No interaction" appears only when the export includes likes. Otherwise the feature stays hidden.

## Security testing

The app was attacked in an isolated Docker container (no network, read-only, limited memory) and in the browser. Issues found and fixed:

| Attack | Before | Now |
|---|---|---|
| ZIP bomb with 300 overlapping entries | Froze for over 15 s | Rejected in about 1 s |
| Crafted HTML causing slow regex matching | Froze for over 15 s | Under 0.1 s |
| Account with 500,000 followers | Crashed | Works |
| 140 KB ZIP that expands into millions of empty records | Froze for over 25 s | Page stays responsive, reading is stopped |
| Back button after leaving the page | Showed the data again | Data is gone |
| List of 100,000 followers, CPU slowed 4 times | Froze for about 18 s | Opens at once, in steps |
| Local server | Exposed `.git` and accepted any host name | Serves only the app files |

Script injection through account names, prototype pollution, framing and data exfiltration attempts were blocked, on the live site too. The main cases are covered by automated tests. The parser also handled about 900,000 random malformed files without an unexpected error.

No app can promise perfect security. A compromised device or browser extension is out of scope. A Content Security Policy also can't stop code that is already running from opening another page or a WebRTC connection, so the main defense is that injected code can't run.

## Run it locally

Requires Python 3. Mac and Linux:

    python3 serve.py

Windows:

    py serve.py

Then open http://localhost:8123

## Tests

Requires Node 20 or later:

    node --test test/core.test.mjs

## Deploy

On Cloudflare Pages: build command `sh build.sh`, output directory `dist`.

## Contributing

Contributions are welcome through pull requests, and each one needs the owner's approval. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

All rights reserved. You can read the code, but you can't copy, reuse or redistribute it, or use it with AI tools to reproduce the project. See [LICENSE](LICENSE).

---

Independent project, not affiliated with, endorsed or sponsored by Instagram or Meta.
