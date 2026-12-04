# NetShield (browser) Static Ruleset Sources

Generated deterministically by `scripts/build-netshield.mjs` on `2026-12-04`.

- Total bundled static rules: **27000** (below Firefox's 30,000 `GUARANTEED_MINIMUM_STATIC_RULES` ceiling).
- Proton API and proxy domains (`account.proton.me`, `account.protonvpn.com`, `api.protonvpn.ch`, `*.protonvpn.net`) are unconditionally excluded from every ruleset.
- Generated JSON files under `public/rulesets/` are committed so `npm run build` requires zero network access.

## Ruleset Summary

| Ruleset ID | Output File | Rule ID Range | Emitted Rules | Ceiling |
| --- | --- | --- | ---: | ---: |
| `netshield-ads` | `public/rulesets/netshield-ads.json` | `100001..111000` | 11000 | 11000 |
| `netshield-trackers` | `public/rulesets/netshield-trackers.json` | `200001..210000` | 10000 | 10000 |
| `netshield-malware` | `public/rulesets/netshield-malware.json` | `300001..306000` | 6000 | 6000 |

## Pinned Upstream Blocklists

| Ruleset | Source | License | Pinned Commit SHA | Extracted Domains | Retrieval Date |
| --- | --- | --- | --- | ---: | --- |
| `netshield-ads` | [StevenBlack/hosts (AdAway)](https://github.com/StevenBlack/hosts/blob/30ecf3ecd9396174674aaa968135c6168864ebf6/data/adaway.org/hosts) | MIT | `30ecf3ecd9396174674aaa968135c6168864ebf6` | 7325 | 2026-12-04 |
| `netshield-ads` | [StevenBlack/hosts (Peter Lowe yoyo.org)](https://github.com/StevenBlack/hosts/blob/30ecf3ecd9396174674aaa968135c6168864ebf6/data/yoyo.org/hosts) | MIT | `30ecf3ecd9396174674aaa968135c6168864ebf6` | 3569 | 2026-12-04 |
| `netshield-ads` | [AdGuard BaseFilter (adservers)](https://github.com/AdguardTeam/AdguardFilters/blob/f59547881dc61e7712d11fba9ce9b6e60f2ead40/BaseFilter/sections/adservers.txt) | GPL-3.0 | `f59547881dc61e7712d11fba9ce9b6e60f2ead40` | 1198 | 2026-12-04 |
| `netshield-trackers` | [AdGuard SpywareFilter (tracking servers)](https://github.com/AdguardTeam/AdguardFilters/blob/f59547881dc61e7712d11fba9ce9b6e60f2ead40/SpywareFilter/sections/tracking_servers.txt) | GPL-3.0 | `f59547881dc61e7712d11fba9ce9b6e60f2ead40` | 4220 | 2026-12-04 |
| `netshield-trackers` | [AdGuard SpywareFilter (first-party trackers)](https://github.com/AdguardTeam/AdguardFilters/blob/f59547881dc61e7712d11fba9ce9b6e60f2ead40/SpywareFilter/sections/tracking_servers_firstparty.txt) | GPL-3.0 | `f59547881dc61e7712d11fba9ce9b6e60f2ead40` | 6119 | 2026-12-04 |
| `netshield-trackers` | [StevenBlack/hosts (2o7Net analytics)](https://github.com/StevenBlack/hosts/blob/30ecf3ecd9396174674aaa968135c6168864ebf6/data/add.2o7Net/hosts) | MIT | `30ecf3ecd9396174674aaa968135c6168864ebf6` | 2030 | 2026-12-04 |
| `netshield-malware` | [StevenBlack/hosts (Risk malware hosts)](https://github.com/StevenBlack/hosts/blob/30ecf3ecd9396174674aaa968135c6168864ebf6/data/add.Risk/hosts) | MIT | `30ecf3ecd9396174674aaa968135c6168864ebf6` | 2189 | 2026-12-04 |
| `netshield-malware` | [HaGeZi Threat Intelligence Feeds Mini (includes URLhaus/ThreatFox)](https://github.com/hagezi/dns-blocklists/blob/28b8149fe798bc064e4025c54306f6fdcff52d30/wildcard/tif.mini-onlydomains.txt) | GPL-3.0 | `28b8149fe798bc064e4025c54306f6fdcff52d30` | 148369 | 2026-12-04 |
