# Verification

## Automated checks

- `npm test`: 22 unit tests covering native speech and API state transitions, stale callbacks, pause/end races, cancellation, timeout, bounded responses, MiMo WAV validation, credential consent, ZDR request fields, error sanitization, scope limits and shared table-header preferences.
- `npm run test:browser`: generated public webpage/PDF fixtures, selection and continuation, PDF zoom and nonblank canvas, iframe isolation, hidden/input text exclusion, invalid-file recovery, native speech mocked, and 320/390/768 px layouts.
- `npm run test:api-browser`: actual browser audio playback using generated silent WAV fixtures and intercepted OpenRouter/MiMo responses. Tests consent, headers, caching, error handling, cancellation, credential removal and rejection of unsolicited parent document/play messages. No paid requests.
- `npm run test:csp-browser`: restrictive GitHub-like CSP and Trusted Types fixtures. Checks that the original inline script remains blocked, while local-only compatibility controls support selection, continuation, pause/resume, stale-event rejection, page-hide cleanup and 320/390/768 px layouts. No API/file fields or outgoing requests are allowed. Speech is mocked.
- `npm run test:table-browser`: public fictional tables in the isolated reader and restrictive-CSP compatibility panel. Checks default-on headers, headers read once when disabled, unchanged smart omission, zero values, hidden-text exclusion, bounded cell selection and 390 px layout. Speech is mocked and all external requests are blocked.
- `npm run test:tampermonkey`: optional local check against official installed Tampermonkey code, in a separate test-only profile under ignored `output/`. Imports the script using the manager UI and opens a page without a script tag, verifying genuine manager injection and MiMo settings. Set `TAMPERMONKEY_PATH` to extension program files only; never use a personal browser profile. `PLAYWRIGHT_CHROMIUM_EXECUTABLE` can select an existing test browser.

For the CozyCat rename regression, place the unmodified [v0.5.1 script](https://github.com/laginae/cozy-read-aloud-userscript/releases/download/v0.5.1/cozy-read-aloud.user.js) in `output/rename-baseline-v051/cozy-read-aloud.user.js`. Build the current script, then run the optional Tampermonkey check with `CHECK_UPGRADE_FROM_051=1`. The check verifies the original file's SHA-256 before importing it, requires a reinstall or update prompt for the new build, and exercises the renamed controls. It never imports into an existing profile.

Browser tests expect the local preview server on port 5199. Set `BASE_URL` if different. They default to Edge; use `BROWSER_CHANNEL=chromium` with an installed Playwright Chromium for CI.

Set `LIVE_GITHUB_CHECK=1` for the optional Tampermonkey test to visit this public repository in the isolated browser. No existing browser profile or account is used.

## Local verification for 0.2.2

Windows: all 22 unit tests, Edge webpage/PDF tests, API mocks, CSP compatibility checks and both table-panel workflows passed. No live synthesis, real credentials or private documents were used. The full Tampermonkey manager installation workflow was previously checked in 0.2.1, not repeated for 0.2.2.

## Previous manager verification for 0.2.1

Windows: unit tests, Edge webpage/PDF tests, API mocks and CSP compatibility tests passed. Actual Tampermonkey 5.5.1 installation/injection passed in isolated Chromium, including a restrictive-policy fixture and this repository's live GitHub page. Unauthenticated CORS preflights accepted the required headers at the two fixed API endpoints during 0.2.0 testing; this is not evidence that a paid synthesis request succeeds.

## Not established by these tests

- Live API synthesis, actual voice quality, provider uptime or billing.
- All custom OpenRouter models/voices, or continued CORS compatibility.
- Firefox, Safari, mobile userscript managers, phone interruption/lock-screen behavior or sustained background playback.
- Perfect layout extraction for every PDF, OCR, word-level alignment or operation inside native browser PDF viewers.

All fixtures are generated or public sample text. Test reports, browser profiles and local screenshots stay in ignored `output/`; they are not release assets. Do not use private documents or real credentials in CI.
