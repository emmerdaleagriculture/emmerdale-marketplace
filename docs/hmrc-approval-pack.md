# HMRC production approval pack: Emmerdale Books (MTD VAT)

Prepared 9 December 2026. Sources: HMRC's VAT (MTD) end-to-end service guide
(updated 23 June 2026), Developer Hub terms of use and "Getting started" pages,
read 9 December 2026.

## The process and the dates

1. **Sandbox testing: done 9 December 2026** (evidence below).
2. **Email SDSTeam@hmrc.gov.uk within 2 weeks of finishing testing, so by
   Wednesday 23 December 2026.** This lets HMRC look at our sandbox calls in its
   logs. If we miss the window, we run the sandbox tests again and then email.
3. HMRC replies with **2 questionnaires**, then checks our fraud prevention
   headers and our VAT API testing. **The outcome takes 10 working days.**
4. **In the Developer Hub, request production credentials** for the app (the
   questions are answered below) and accept the terms of use. HMRC checks the
   request in **up to 10 working days**. Progress on the request is deleted
   after 6 months.
5. Once approved: put the production client ID and secret on Vercel Production,
   set `HMRC_ENV=live`, remove `HMRC_SANDBOX_VRN`, and make a **first live
   submission** with HPM's real VAT number. HMRC asks for that submission and
   the VRN before listing the software on GOV.UK.

Already sent: the 9 December email to softwaredevelopersupport@service.hmrc.gov.uk
about the three headers we cannot collect (see "Fraud prevention headers").

## Email to SDSTeam@hmrc.gov.uk (draft)

> **Subject:** VAT (MTD) sandbox testing complete: Emmerdale Books
>
> Hello,
>
> We have finished testing the VAT (MTD) API in the sandbox and would like you
> to review our testing, as your end-to-end service guide asks.
>
> - Organisation: Emmerdale Agriculture Online Ltd, company number 17435453
> - Product: Emmerdale Books (bookkeeping within https://www.emmerdaleagriculture.com)
> - Developer Hub application: [APP NAME], sandbox client ID 5amMzm2jGAYdFcWikAkcbEpEmTCV
> - Connection method: WEB_APP_VIA_SERVER
> - Test organisation: VRN 848284783, created with the Create Test User API
> - Testing completed: 9 December 2026
>
> Endpoints tested:
> - Retrieve VAT obligations
> - Submit VAT return for period (period 18A2, accepted, form bundle 709890127718)
> - View VAT return
> - Retrieve VAT liabilities
> - Retrieve VAT payments
>
> Our software is for businesses filing their own returns. The business owner
> connects with their own Government Gateway credentials and makes the
> declaration themselves. We checked our fraud prevention headers with the Test
> Fraud Prevention Headers API. We wrote to softwaredevelopersupport@service.hmrc.gov.uk
> on 9 December about the three headers we cannot collect
> (Gov-Client-Public-Port, Gov-Client-Multi-Factor, Gov-Vendor-License-IDs).
>
> Please send us the questionnaires.
>
> Kind regards,
> Tom Oswald, Emmerdale Agriculture Online Ltd

## Testing evidence (sandbox, 9 December 2026, UK time = UTC)

| Step | Result |
|---|---|
| Test organisation | Created with the Create Test User API; VRN 848284783 |
| OAuth connect (`read:vat write:vat`) | Authorised as the test organisation; redirected to `http://localhost:3000/api/books/hmrc-oauth`; tokens stored sealed |
| Retrieve obligations | 18A1 (Jan–Mar 2017, F) and 18A2 (Apr–Jun 2017, O) listed |
| Submit return 18A2 | **Accepted 15:16:36**; processingDate 2026-12-09T15:16:36.045Z; formBundleNumber 709890127718; receipt stored in `books_vat_submissions` |
| View return 18A2 | Returned the submitted figures |
| View return 18A1 | 404, handled ("HMRC couldn't find a return for this period") |
| Liabilities / payments (default) | 404 = none, shown as "owe nothing" / "no payments" |
| Liabilities / payments (`Gov-Test-Scenario` MULTIPLE_LIABILITIES / MULTIPLE_PAYMENTS) | 4 liabilities, 6 payments shown; total outstanding £474,210.38 |
| Test Fraud Prevention Headers, from localhost | INVALID_HEADERS: the 3 below, plus 3 IP findings because the client was `::1` (local only) |
| Test Fraud Prevention Headers, from a Vercel preview deployment | INVALID_HEADERS: **only** public-port, multi-factor and license-ids. All IP headers pass |

Screenshots of these steps were taken during testing but not kept. Rerun the
sandbox flow (see the PR description) to produce fresh ones if HMRC asks.

## Fraud prevention headers (WEB_APP_VIA_SERVER)

Sent on every call: Gov-Client-Connection-Method, Gov-Client-Device-ID,
Gov-Client-User-IDs, Gov-Client-Timezone, Gov-Client-Public-IP,
Gov-Client-Public-IP-Timestamp, Gov-Client-Browser-JS-User-Agent,
Gov-Client-Screens, Gov-Client-Window-Size, Gov-Vendor-Version,
Gov-Vendor-Product-Name, Gov-Vendor-Public-IP, Gov-Vendor-Forwarded.

Not sent, with the reasons emailed to HMRC on 9 December:
- **Gov-Client-Public-Port:** Vercel's edge ends TLS and forwards the client IP
  but not its source port.
- **Gov-Client-Multi-Factor:** sign-in is single-factor.
- **Gov-Vendor-License-IDs:** there are no licence keys; access comes from the
  account and its membership.

We omit these headers rather than sending placeholders. Wait for HMRC's reply
before going live, in case they ask for empty values instead.

## Developer Hub: production credentials questions

**Bold** answers need you to confirm or act before submitting.

### About your organisation
| Question | Answer |
|---|---|
| Responsible individual | **Tom Oswald, director: confirm name, role and email** |
| Organisation URL | https://www.emmerdaleagriculture.com |
| Official registration | Companies House number 17435453 |

### Marketing
| Question | Answer |
|---|---|
| Do you use HMRC logos? | No |
| Do adverts in your software comply with UK standards? | There are no adverts inside Books. Our own adverts for the site follow the CAP Code |
| Do you advertise your software as "HMRC recognised"? | No. We will not, and will not claim "compatible" or "ready" for MTD, until the recognition process is complete |
| Do you get customers' consent before sharing personal data for marketing? | Yes. We don't share customers' personal data for others' marketing |

### Processes
| Question | Answer |
|---|---|
| Do your development practices follow HMRC's guidance? | Yes. One call per action, no polling, obligations limited to 365 days, fraud headers on every call |
| Does your error handling meet HMRC's specification? | Yes. HMRC error codes are mapped to plain-English messages. 401 / INVALID_CREDENTIALS asks the user to reconnect. 404 "no data" is handled. A 5xx or timeout on submit is recorded as "unknown", never as sent |
| Does your software meet accessibility standards (WCAG 2.1 AA)? | Yes, on automated testing: axe-core 4.12.1 (WCAG 2.0/2.1/2.2 A + AA rules) found 0 violations on Books › VAT, connected and preparing a return, at 1280px and 390px (9 Dec 2026). Photo-header text was measured separately against every header photo (title ≥ 3.95:1, name line ≥ 7.89:1). Scrolling tables can be reached by keyboard. No manual audit by a third party yet |
| Can customers or third parties report a security risk? | Yes: CONTACT_EMAIL, the privacy policy "Security" section, and `/.well-known/security.txt` (added in this PR) |
| Process for notifying HMRC of a security breach (within 72 hours)? | **See "Breach process" below: adopt it, then answer Yes** |

### Personal data and software
| Question | Answer |
|---|---|
| UK GDPR compliant? | Yes. Privacy policy v2.4 has a section specific to HMRC filing (added in this PR) |
| Do you encrypt all customer data? | Yes. TLS in transit; Supabase encrypts at rest (AES-256). HMRC tokens are additionally sealed with AES-256-GCM under an app-held key, bound to the ledger |
| Is each customer's data kept separate? | Yes. Each business's books are a separate ledger. Row-level security limits users to their own ledger. HMRC connection and submission tables are not reachable from the browser at all (service role only) |
| Is employee access controlled? | **Confirm: only you (the admin account) can reach the database or admin pages** |
| Can customers export or delete their data? | Yes. CSV downloads in Books, plus account deletion at /delete-account, which removes the ledger |
| Do you store customers' HMRC sign-in details? | No. OAuth 2.0 only; we never see the Government Gateway login |

### Software security (SaaS)
| Question | Answer |
|---|---|
| Has your application passed penetration testing? | **No independent test yet.** An internal security review was done on 8 Nov 2026 (rate limits, function exposure fixed). See action 4 |
| Do you audit security controls against data protection law? | **Partly.** Admin › Security keeps an audit log and probe detection; there is no scheduled audit. See action 5 |

### Fraud prevention data
| Question | Answer |
|---|---|
| Does your software submit fraud prevention data? | Yes, on every call |
| Have you checked it's correct? | Yes, with the Test Fraud Prevention Headers API from a deployed build. 3 headers are uncollectable, and HMRC was emailed on 9 Dec 2026 |

### Customers authorising your software
| Question | Answer |
|---|---|
| Where are your servers that process customer information? | Frankfurt, Germany (EU): Vercel `fra1` and Supabase (Frankfurt) |
| Privacy policy URL | https://www.emmerdaleagriculture.com/privacy (v2.4 adds the HMRC section; it must be live before you submit) |
| Terms and conditions URL | https://www.emmerdaleagriculture.com/terms (v2.22 adds "Premium: sending VAT returns to HMRC"; it must be live before you submit) |

## Breach process (to adopt)

1. Whoever notices a suspected breach tells Tom straight away.
2. Contain it: rotate the affected keys (`BOOKS_SECRETS_KEY` re-seal, HMRC client
   secret, Supabase service key) and mark affected HMRC connections
   `needs_reconnect`.
3. **Within 72 hours,** if HMRC data or connections may be affected, raise it with
   HMRC through the Developer Hub support form ("security breach") and email
   SDSTeam@hmrc.gov.uk. If personal data is at risk, report it to the ICO within
   the same 72 hours.
4. Tell the affected customers without undue delay.
5. Write it up: what happened, what was affected, what changed.

## Actions before submitting

1. **Merge PR #461** (after review) so the privacy and terms changes are live. HMRC
   checks the URLs. Read both new passages first: they are legal text.
2. **Fill in [APP NAME]** in the SDST email and send it by **23 December**.
3. **Accessibility: done 9 Dec 2026** (see the answer above). A screen-reader
   pass by a person would make the "Yes" stronger.
4. **Penetration test:** answer honestly. HMRC may ask for one before or after
   approval; a CREST-accredited web app test of the Books and HMRC routes is the
   usual answer.
5. **Confirm** the responsible individual, employee access, and the breach process.
6. Once the questionnaires arrive, paste them in and the answers above will
   carry across.
