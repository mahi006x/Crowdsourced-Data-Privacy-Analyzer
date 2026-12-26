# Scoring Evaluation (Synthetic Inputs)

> **Caveat:** Every entry in `backend/eval/sites.json` is **synthetic** (hand-crafted signal values, not real crawled sites). This evaluation checks how `calculateRisk` behaves on known combinations of signals. **It does NOT prove real-world accuracy.**

## Command

```bash
node backend/eval/run.js
```

## Exact Output

```text
=== Synthetic Scoring Evaluation (NOT real-world accuracy) ===

PASS  clean-privacy.example              expected=LOW      actual=LOW      score=91
PASS  good-docs.example                  expected=LOW      actual=LOW      score=87
PASS  strong-headers-1tracker.example    expected=LOW      actual=LOW      score=87
PASS  minimal-static.example             expected=LOW      actual=LOW      score=86
PASS  basic-https-no-reviews.example     expected=MODERATE actual=MODERATE score=70
PASS  blog-with-analytics.example        expected=MODERATE actual=MODERATE score=67
PASS  shop-few-cookies.example           expected=MODERATE actual=MODERATE score=65
MISS  portal-moderate.example            expected=MODERATE actual=HIGH     score=57
MISS  news-heavy-ads.example             expected=MODERATE actual=HIGH     score=40
PASS  ad-network-page.example            expected=HIGH     actual=HIGH     score=44
MISS  tracker-heavy-social.example       expected=HIGH     actual=CRITICAL score=33
PASS  mixed-reputation.example           expected=HIGH     actual=HIGH     score=42
PASS  untrusted-login.example            expected=HIGH     actual=HIGH     score=45
PASS  plain-http-blog.example            expected=CRITICAL actual=CRITICAL score=30
PASS  http-with-trackers.example         expected=CRITICAL actual=CRITICAL score=9
PASS  ip-host-suspicious.example         expected=CRITICAL actual=CRITICAL score=10
PASS  low-rating-many-reports.example    expected=CRITICAL actual=CRITICAL score=23
PASS  max-tracking-no-reviews.example    expected=CRITICAL actual=CRITICAL score=19
PASS  reported-typosquat.example         expected=CRITICAL actual=CRITICAL score=20
PASS  admin-blacklisted.example          expected=CRITICAL actual=CRITICAL score=0

Matched: 17/20

Mismatches:
  - portal-moderate.example: expected MODERATE, got HIGH (score 57)
  - news-heavy-ads.example: expected MODERATE, got HIGH (score 40)
  - tracker-heavy-social.example: expected HIGH, got CRITICAL (score 33)
```

## Notes on Mismatches

- `portal-moderate.example` scored `57` (`HIGH`) instead of `MODERATE` because a `3.0` community rating subtracts `-8` on top of `-5` cookies and `-8` trackers.
- `news-heavy-ads.example` scored `40` (`HIGH`) instead of `MODERATE` because `> 20` cookies (`-10`) plus 5 trackers (`-20`) leaves the site at the bottom of `HIGH`.
- `tracker-heavy-social.example` scored `33` (`CRITICAL`) instead of `HIGH` because 6 trackers (`-24`), `> 10` cookies (`-5`), and a `3.2` rating (`-8`) push the score below `40`.
