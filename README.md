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

## Privacy by design

- No server, account, cookies, analytics or third-party code.
- The report is read in the browser and kept in memory only. Closing or reloading the page erases it.
- A Content Security Policy blocks the page from sending data anywhere, even if a bug slipped in.
- Messages and photos inside the export are never opened.
- Progress can be saved only to a file the user downloads.

## How it works

Plain JavaScript modules, with no framework, dependencies or bundler.

| File | Role |
|---|---|
| `core.js` | ZIP reader (including ZIP64), JSON and HTML parsers, all calculations. No DOM, no network |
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
| Local server | Exposed `.git` and accepted any host name | Serves only the app files |

Script injection through account names, prototype pollution, framing and data exfiltration attempts were blocked, on the live site too. The main cases are covered by automated tests. No app can promise perfect security: a compromised device or browser extension is out of scope.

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
