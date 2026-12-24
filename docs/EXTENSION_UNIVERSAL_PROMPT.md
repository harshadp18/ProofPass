# ProofPass extension: works on common Yes/No age gates

This replaces the two earlier chat prompts (Sula, and "click-to-check"). If a Sula adapter already exists and passes its tests, keep it. If not, do not build one: this mode covers Sula.

**Goal:** the user opens a site, clicks the ProofPass icon, and the extension finds the age question on that page. It then runs the existing wallet flow and clicks "Yes" only when the proof is true.
**Cutoff:** stable by 25 Dec 13:00 IST, otherwise leave it switched off. Code freeze 18:00.
**Do not change:** the unsobered adapter, the wallet flow, the receipt checks, the contract, existing policies or the UI design. Do not use subagents.

## 1. Safety net first
1. Commit the current state. Leave `apps/extension/dist-live` exactly as it is.
2. Build this version to a new folder, `apps/extension/dist-live-universal`, with the same `key`, so the extension ID stays the same. Only one of the two can be loaded at a time.
3. Server switch: `EXT_GENERIC_ENABLED`. When it is not `true`, generic requests get 400 `EXT_SITE_NOT_ALLOWED`, as today.

## 2. Permissions
Add only `activeTab` and `scripting`. No `<all_urls>`, no `tabs`, no new host permissions, no new content script entries.

SPEC.md 9.29.3 and test TX-10 forbid both permissions today. Update them on purpose: the universal build must have exactly `["storage","activeTab","scripting"]` and the same `host_permissions` as `dist-live`. Record this in `docs/DEVIATIONS.md`. The test for `dist-live` stays as it is.

Checked in Chromium with a test extension:

| Moment | Access to the site tab |
|---|---|
| Before the icon is clicked | refused |
| After the click | allowed |
| While the wallet tab is open, and after returning | allowed |
| New page on the same origin | allowed |
| Address changes from `www.site` to `site` | **refused** |

So show the "ProofPass checked" badge **before** clicking Yes, for about one second. If the badge cannot be shown on the next page, ignore that error silently.

## 3. Flow
1. `chrome.action.onClicked`: ignore pages that are not `https:`. If the site has its own adapter, use that. Otherwise inject the detector into the **top frame** of that tab only.
2. Try to detect for up to 3 seconds, because some gates appear late.
3. Found: show the existing ProofPass button and panel beside the gate, with the question that was found. **The icon click only finds the gate.** The user must still press "Verify with ProofPass". Keep the `isTrusted` check.
4. Not found: show a small panel with the message from section 5. Change nothing on the page.
5. After that, use the existing flow: state, nonce, wallet tab in the same window, receipt check, and denial for every result except a true claim.
6. Before clicking Yes, check all of these again: same tab, same origin, the detector still returns `ok`, and the **same question, age and button text** as at the start. Any difference: do not click.
7. Click only the site's own Yes control. Never touch cookies, storage, checkboxes, "Remember me", "Enter" or cookie choices.
8. If the gate is still visible 2 seconds later, show: "Yes was selected. This site may ask for one more step, such as a cookie choice or Enter."

## 4. Server
Add two fixed rows beside `EXT_SITES`:

| adapterId | Site origin | Policy | Claim |
|---|---|---|---|
| `generic-18` | any valid public `https` origin | `age-over-18` | `ageOver18` |
| `generic-21` | any valid public `https` origin | `age-over-21` | `ageOver21` |

- The policy comes from the row. The caller never sends a policy or claim.
- `siteOrigin` must equal `new URL(x).origin`, use `https`, have no port or login part, be at most 200 characters, and not be an IP address, `localhost` or a name without a dot. The server must never fetch that address.
- Keep the extension-origin check, both rate limits, the 300 second expiry, the nonce and one-time use.
- The extension takes the origin from the browser (`sender.url` or `tab.url`), never from page content.
- Escape the origin wherever it is shown. Show punycode names in their `xn--` form.

## 5. Texts (use existing components and styles)
- Wallet consent, above the claim: "**ProofPass Extension, for use on {host}**. ProofPass has not reviewed this site. The site did not ask for this proof and does not receive it."

| Result | Message |
|---|---|
| `NOT_FOUND` | No supported age question found on this page. |
| `BIRTH_DATE` | This site asks for a date of birth. ProofPass never shares or fills in one. |
| `UNCLEAR` | More than one age question found. Please answer it yourself. |
| `AGE_NOT_SUPPORTED` | This site asks for an age that ProofPass cannot check yet. |
| `LEAVES_SITE`, `UNSUPPORTED_FORM` | This age check is not supported. Please answer it yourself. |

When a gate says only "legal drinking age", ProofPass checks **over 21** and the badge says exactly that. Do not claim that it checked the legal age of a state or country, because that varies (some Indian states use 25).

## 6. The detector
This code recognised local copies of 16 real gate designs and refused 15 pages it should refuse. The copies were made from the visible page structure, so real sites may still differ. Port it to TypeScript in `apps/extension/src/adapters/generic.ts` without loosening any rule.

```js
// Generic Yes/No age-gate detector. Pure DOM, no network, no storage. Returns a result; never clicks.
function detectAgeGate(doc) {
  const win = doc.defaultView;
  const norm = (s) => (s ?? "").replace(/[\u2018\u2019\u00b4`]/g, "'").replace(/\s+/g, " ").trim();
  const AGE = "(18|21)";
  const YES = [
    /^yes[.!]?$/i,
    new RegExp(`^yes[,.!]? (i'?m|i am) (over |above |at least )?${AGE}( ?\\+| or (over|older|above)| years.*)?[.!]?$`, "i"),
    /^yes[,.!]? (i'?m|i am) of legal (drinking )?age[.!]?$/i,
    new RegExp(`^(i'?m|i am) (over |above |at least )?${AGE}( ?\\+| or (over|older|above)| years.*)?[.!]?$`, "i"),
  ];
  const NO = [/^no[.!]?$/i, /^no[,.!]? (i'?m|i am) (not|under).*$/i, /^(i'?m|i am) (not|under) .*$/i, /^(exit|leave)( site| website)?$/i];
  const QUESTION = [
    /are you (over|above|at least|aged)? ?(18|21)\b/i,
    /are you (of|over|above|at) (the )?legal (drinking )?age/i,
    /are you old enough to drink/i,
    /if you'?re of legal drinking age/i,
    /are you .{0,20}(18|21)( years)?( of age)? or (older|over|above)/i,
  ];
  const OTHER_BOX = /cookie|newsletter|subscribe|sign up|discount|% off|notification|log ?in|payment|delete/i;
  const isAny = (list, t) => list.some((r) => r.test(t));

  const visible = (el) => {
    if (!el.getClientRects().length) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return false;
    if (win.getComputedStyle(el).visibility !== "visible") return false;
    for (let n = el; n; n = n.parentElement) if (Number(win.getComputedStyle(n).opacity) < 0.1) return false;
    return true;
  };
  const shownText = (el) => norm(el.innerText);
  const label = (el) => norm(el.tagName === "INPUT" ? el.value : el.innerText);

  // innermost visible elements whose whole text is a Yes (or No) answer, lifted to the real control
  const answers = (list) => {
    const out = new Set();
    for (const el of doc.querySelectorAll("button,a,label,span,div,li,p,strong,[role=button],input[type=button],input[type=submit]")) {
      const t = label(el);
      if (!t || t.length > 60 || !isAny(list, t)) continue;
      if ([...el.children].some((c) => isAny(list, label(c)))) continue;
      const target = el.closest("button,a,[role=button],label") ?? el;
      if (visible(target) && isAny(list, label(target))) out.add(target);
    }
    return [...out];
  };

  const yes = answers(YES), no = answers(NO);
  const found = [];
  for (const y of yes) {
    for (let box = y.parentElement, depth = 0; box && depth < 10; box = box.parentElement, depth++) {
      const t = shownText(box);
      if (t.length > 900) break;
      if (!isAny(QUESTION, t)) {
        if (OTHER_BOX.test(t)) break;            // this Yes answers something else
        continue;
      }
      const hasNo = no.some((n) => box.contains(n));
      if (!hasNo && /^yes[.!]?$/i.test(label(y))) continue;   // a bare "Yes" needs a "No" beside it
      found.push({ y, box, t });
      break;
    }
  }
  const asksBirthDate = [...doc.querySelectorAll("select,input")].some((i) => visible(i) &&
    (/^date$|^month$/.test(i.type) || /birth|\bdob\b|\byyyy\b|bday/i.test([i.name, i.id, i.placeholder, i.autocomplete, i.getAttribute("aria-label")].join(" "))));
  if (asksBirthDate) return { ok: false, reason: "BIRTH_DATE" };
  if (!found.length) return { ok: false, reason: "NOT_FOUND" };
  if (found.length > 1) return { ok: false, reason: "UNCLEAR" };

  const { y, box, t } = found[0];
  if ([...box.querySelectorAll("select,textarea,iframe,input")].some((i) => visible(i) && !["checkbox", "radio", "button", "submit"].includes(i.type)))
    return { ok: false, reason: "UNSUPPORTED_FORM" };

  // which age: a number wins over the general phrase, and the higher number wins
  const nums = [...t.matchAll(/\b(\d{2})\b(?=\s*(?:\+|\?|!|\.|,|$|or\b|and\b|years?\b|to\b))/gi)].map((m) => Number(m[1])).filter((n) => n >= 16 && n <= 30);
  if (nums.some((n) => n !== 18 && n !== 21)) return { ok: false, reason: "AGE_NOT_SUPPORTED" };
  const minAge = nums.length ? Math.max(...nums) : 21;

  // a Yes link may only stay on the same site
  const bare = (h) => h.replace(/^www\./, "");
  if (y.tagName === "A" && /^https?:/.test(y.protocol) && bare(y.hostname) !== bare(win.location.hostname))
    return { ok: false, reason: "LEAVES_SITE" };

  const inner = [...box.querySelectorAll("h1,h2,h3,h4,h5,h6,p,div,span,legend"), box].filter((e) => visible(e) && isAny(QUESTION, shownText(e)));
  const question = shownText(inner.sort((a, b) => shownText(a).length - shownText(b).length)[0]).slice(0, 160);
  return { ok: true, minAge, claim: minAge === 21 ? "ageOver21" : "ageOver18", question, control: y, box, navigates: y.tagName === "A" && /^https?:/.test(y.protocol) && !y.getAttribute("href").startsWith("#") };
}
```

## 7. Real sites, opened on 25 December around 02:00 IST
The gate was seen on each site. **Yes was not clicked**, so the last step still needs testing.

| Site | Question | Age | Notes |
|---|---|---|---|
| `https://www.pauljohnwhisky.com` (India) | "Let us know if you're of legal drinking age..." | 21 | Yes/No buttons. **Best first test** |
| `https://fratelliwines.in` (India) | Are you of legal drinking age? | 21 | Yes/No buttons |
| `https://radelan.com/product-category/gin/` (India) | Are you of legal drinking age 21 or older? | 21 | Long button texts |
| `https://sulavineyards.com` (India) | Are you old enough to drink? | 21 | Yes is not a real button. Cookie choice comes after |
| `https://unsobered.com` (India) | Are you of legal drinking age? | 21 | Keep its own adapter |
| `https://bushmills.com` | Are you of legal drinking age? | 21 | Separate cookie banner |
| `https://www.sonomaspringsbrewing.com` | Are you 21 or older? | 21 | "Yes, I'm 21+" |
| `https://www.welltownbrewing.com` | Are you 21 or older? | 21 | No "No" button |
| `https://www.parsonsnorth.com` | Are you 21 or older? | 21 | Yes opens `/home` |
| `https://www.crasianbrewing.com/age` | Are you 21 or older? | 21 | Yes drops `www`, so the badge ends there |
| `https://www.nomadoutlandwhisky.com` | Are you of legal drinking age to enter this site? | 21 | Needs "Enter" afterwards |
| `https://wearbeer.co.uk` | Are you over 18? | **18** | Real buttons. **Best 18+ test** |
| `https://www.sorceressbrew.co.uk` | Are you over 18? | **18** | Yes opens `/home` |
| `https://www.bushshackbrewery.com.au/are-you-over-18` | Are you over 18 years of age? | **18** | Yes opens `/home` |
| `https://www.behemothbrewing.co.nz/age` | Are you over 18 years old? | **18** | Yes opens `/verified` |

Must be refused:

| Site | Why |
|---|---|
| `https://www.johnniewalker.com` | Date of birth |
| `https://benlomondgin.com` | Birth year |
| `https://andeangin.com` | Slider-like control |
| `https://www.groverzampa.in` | No gate was shown |

## 8. Tests
1. Unit tests with small local copies of the gates in section 7. Write minimal markup; do not copy images, logos or long text.
2. Must be refused: normal page, birth date in inputs or selects, cookie Yes/No, newsletter Yes/No, survey, "Delete account?", two age questions, a bare Yes without No, hidden or transparent gate, Yes link to another site, age 25, email field inside the box, an article about age gates.
3. Flow: approved, declined, claim `false`, revoked, wallet tab closed, expired, page changed before the result, question changed from 18 to 21 during the flow. Yes is clicked **only** in the first case.
4. Server: each origin rule in section 4, switch off, caller tries to send its own policy.
5. One E2E test with a real toolbar click. Playwright cannot click the toolbar, but this works in Chromium with `--enable-unsafe-extension-debugging`:

```js
const cdp = await context.browser().newBrowserCDPSession();
const { targetInfos } = await cdp.send("Target.getTargets", { filter: [{ type: "tab" }] });
const tab = targetInfos.find((t) => t.url.startsWith(siteUrl));
await cdp.send("Extensions.triggerAction", { id: extensionId, targetId: tab.targetId });
```

6. Rerun every existing extension test against `dist-live`. All must pass unchanged.
7. Live: with the demo wallet, try Paul John, Fratelli, Radelan, Sula and Wear Beer. Visit each site only a few times. Report what really happened, including failures. Do not add a special case for a site unless I ask.

## 9. Demo data
Check whether a demo holder exists with `ageOver18: true` and `ageOver21: false`. If not, add one with a birth date that makes them 19, clearly marked as demo data. This allows a strong demo: **the same person is accepted on Wear Beer (18+) and refused on Paul John (21+).**

## 10. Release
Deploy the platform with `EXT_GENERIC_ENABLED=true`, then build `dist-live-universal`. Commit separately. If anything in `dist-live` breaks, set the switch to `false`, redeploy and report.

## 11. Report (at most 20 lines)
1. Live result per site: works, works with one more step, or fails, with the reason
2. Test totals, and confirmation that `dist-live` is unchanged
3. Exact permissions of the universal build
4. Commit, rollback commands and how to switch the mode off
5. What I must do: folder to load in Chrome, and what to click
