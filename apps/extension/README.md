# ProofPass Chrome extension (F-29)

Adds "Verify with ProofPass (21+)" to the Yes/No age gate of <https://unsobered.com>. The wallet opens in a tab of the same window; the gate is answered only for a signed receipt that says "Over 21: true". Everything else leaves the gate closed. While the extension runs, the website's own "Yes" is disabled, so the gate opens only through ProofPass.

Fixed rules: `permissions` is exactly `["storage"]`, no secret in the bundle, tabs only (never windows), default deny.

## Install the Chrome Extension (No Build Required)

The folder `apps/extension/dist-live` is ready to use. It talks only to <https://proofpass-platform.vercel.app>, so nothing has to be installed or started on your computer.

1. Get the code: on GitHub choose **Code → Download ZIP** and unpack it, or run `git clone`.
2. Open `chrome://extensions` and switch on **Developer mode** (top right).
3. Click **Load unpacked** and choose the folder `apps/extension/dist-live`.
4. Open <https://unsobered.com>. The age gate shows "Verify with ProofPass (21+)".

Keep the folder: Chrome loads the extension from it at every start. You need a ProofPass wallet with a credential that proves "Over 21"; the wallet page guides you.

## Build

`pnpm --filter @proofpass/extension build` writes `apps/extension/dist`. It reads two values from the root `.env`, neither of them secret:

- `EXT_PLATFORM_ORIGIN`: the platform the extension talks to (`http://localhost:3000`, or the deployed address)
- `EXT_RECEIPT_PUBLIC_JWK`: the public part of the platform's `PLATFORM_RECEIPT_PRIVATE_JWK`

For the deployed platform build into a second folder, with the values of `%USERPROFILE%\.proofpass\prod\extension.env`: `node --env-file=<that file> build.mjs dist-live`. This folder is committed, and a test compares it with the source, so build it again after every change of the extension or of the code that it uses. `dist` and `dist-live` have the same id, so only one of them can be loaded.

The platform must have `EXTENSION_ID` set to the id that Chrome shows. The id comes from `key` in `manifest.template.json`, so it is the same on every computer. The private part of that key is not in this repository and is needed only to publish in the Chrome Web Store.

## Load it in Chrome

1. Open `chrome://extensions` and switch on "Developer mode" (top right).
2. Click "Load unpacked" and choose the folder `apps/extension/dist`.
3. Check that the id is the value of `EXTENSION_ID`.

After a new build, click the reload arrow on the extension's card and reload the website.

## Strict mode

Click the ProofPass icon in the toolbar. The popup has one switch:

- **Off (default, demo mode):** a credential made from the project's own test documents opens the gate.
- **On (strict mode):** only a credential from an Aadhaar code with a genuine UIDAI signature opens it. A test credential is refused with a message on the page.

The setting is kept in `chrome.storage.local` as `acceptTestEvidence`. It can only make the rule stricter; every other check stays as it is.

## See the gate again

1. On the website: DevTools → Application → Storage → "Clear site data", then reload. The gate is back.
2. Close the tab to forget the "ProofPass checked" badge, or reload the extension.

## Tests

`pnpm --filter @proofpass/extension test` checks the rules of the worker and the built files. `pnpm --filter @proofpass/platform e2e extension` runs the built extension in Chromium on a copy of the gate. Neither contacts the live site.
