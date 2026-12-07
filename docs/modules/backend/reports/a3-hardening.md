# Hardening report: client IP behind proxies, orphan sweep of rowless objects, rate-limit notes

Branch `agent-3/hardening`, created from `origin/main` `00744eb` (#28 and #31 merged). Pushed. Not merged.
Every result below is **agent-reported**: run by Agent 3 on 2026-12-06 and not yet verified by the Architect.

## What changed

### (a) Client IP behind a proxy

- New `shared.api.ClientAddresses`, used by the login limiter (`AuthController`) and by the shared-viewer limiter (`SharedResponseFilter`). Nothing else reads `getRemoteAddr()` any more.
- New setting `chalkandtalk.http.trusted-proxies` (`TRUSTED_PROXIES`): a comma-separated list of IP addresses or CIDR ranges, empty by default.
  - **Empty (default):** `X-Forwarded-For` is ignored and the TCP peer is the client. This is the earlier behaviour.
  - **Set:** the header is honoured only when the TCP peer is a trusted proxy.
    - It is read from right to left, skipping trusted proxies, and the first other address is the client.
    - A malformed entry, such as `unknown`, a host name or `ip:port`, stops the walk at the last trusted hop. A client therefore cannot put its own address in front of the proxy's entry.
    - At most 20 hops are examined.
  - Entries are parsed only as IPv4 or IPv6 literals, so there are no DNS lookups.
  - An invalid `TRUSTED_PROXIES` entry fails startup.
- The commented-out `server.forward-headers-strategy` hint was removed from `application.yml`, so there is one mechanism, not two.
- `.env.example` documents `TRUSTED_PROXIES=` with placeholder examples from the documentation ranges only (`192.0.2.10`, `198.51.100.0/24`).

### (b) The orphan sweeper also removes old objects that no row references

- `ObjectStorage.list` now returns `StoredObject(key, lastModified)`. The filesystem adapter takes the time from the file's mtime; the S3 adapter takes it from `ListObjectsV2` `LastModified`.
- `OrphanObjectSweeper` now also removes an object when **no** asset row references it and it was last written more than **24 h** ago (`UNREFERENCED_MIN_AGE`). This covers an upload that stored its object and then crashed before its row committed.
  - Younger objects are kept, because an upload in progress stores the object before inserting the row.
  - Removal re-checks the references under the storage-key advisory lock, the same lock that delete, Duplicate and Copy board take. If a row appears while the sweeper waits for the lock, the object is kept.

### (c) Notes on rate limits

The README sharing section and the known-gaps list now state:
- All rate limits are in memory and per instance: login, viewers per IP, and Copy board per user.
- N instances allow up to N times each limit.
- **A distributed limiter is required before multi-instance production.**

The A3-T9 report's gaps are updated to match.

## Tests

`./gradlew build` → **BUILD SUCCESSFUL, 371 tests, 0 failures** (16 more than #31). `exportOpenApi` was run and produced no change, because the API is unchanged.

- **`ClientAddressesTest`** (7 unit tests) covers:
  - the default mode ignores the header;
  - an untrusted peer is ignored;
  - a trusted proxy forwards the client;
  - the rightmost untrusted entry wins, including across several header lines;
  - a malformed entry, a host name or `ip:port` stops the walk;
  - IPv4 and IPv6 CIDR matching;
  - invalid configuration fails fast.
- **`TrustedProxiesTest`** (3 integration tests, run with `trusted-proxies` set) covers:
  - the login limit applies to the forwarded client, and another client behind the same proxy is unaffected;
  - an untrusted peer cannot choose its address;
  - the shared-viewer limit applies to the forwarded client.
- **The default mode** is covered at integration level by `AuthControllerTest.forwardedForIsIgnoredByDefault` and `SharingTest.forwardedForCannotDodgeTheViewerLimitByDefault`.
- **`OrphanObjectSweeperTest`** gains 2 tests and extends 1:
  - an object with no row is kept at 23 h and removed after 24 h, while a referenced object of any age is kept;
  - the lock re-check holds for an old object with no row.
- **The storage contract tests** (filesystem and S3 on Silo) now check that the listing reports a last-modified time.

## Known gaps

- Rate limits are still in memory and per instance (see (c)). A distributed limiter is needed before multi-instance production.
- An object's age comes from the storage clock (file mtime or S3 `LastModified`). Large clock skew between storage and the API could shorten or lengthen the 24 h grace period.
