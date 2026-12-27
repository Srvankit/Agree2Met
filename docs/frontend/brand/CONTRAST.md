# Contrast verification

WCAG AA target: at least 4.5:1 for normal text, 3:1 for large text or essential controls. These are calculated flat-color pairings, not a site accessibility audit.

| Theme | Pair | Ratio | Threshold | Result |
|---|---|---:|---:|---|
| Light | foreground / background | 13.52:1 | 4.5:1 | PASS |
| Light | foreground / surface | 14.43:1 | 4.5:1 | PASS |
| Light | muted-foreground / background | 4.75:1 | 4.5:1 | PASS |
| Light | muted-foreground / surface | 5.07:1 | 4.5:1 | PASS |
| Light | primary-foreground / primary | 14.43:1 | 4.5:1 | PASS |
| Light | primary-foreground / primary-hover | 17.42:1 | 4.5:1 | PASS |
| Light | accent-foreground / accent | 5.03:1 | 4.5:1 | PASS |
| Light | accent-foreground / accent-hover | 6.67:1 | 4.5:1 | PASS |
| Light | link / background | 4.71:1 | 4.5:1 | PASS |
| Light | link / surface | 5.03:1 | 4.5:1 | PASS |
| Light | success / success-bg | 6.06:1 | 4.5:1 | PASS |
| Light | warning / warning-bg | 5.51:1 | 4.5:1 | PASS |
| Light | danger / danger-bg | 5.98:1 | 4.5:1 | PASS |
| Light | info / info-bg | 6.32:1 | 4.5:1 | PASS |
| Light | ring / surface | 5.03:1 | 3:1 | PASS |
| Light | ring / background | 4.71:1 | 3:1 | PASS |
| Light | control-border / surface | 3.50:1 | 3:1 | PASS |
| Light | control-border / background | 3.28:1 | 3:1 | PASS |
| Dark | foreground / background | 16.31:1 | 4.5:1 | PASS |
| Dark | foreground / surface | 14.41:1 | 4.5:1 | PASS |
| Dark | muted-foreground / background | 8.74:1 | 4.5:1 | PASS |
| Dark | muted-foreground / surface | 7.72:1 | 4.5:1 | PASS |
| Dark | primary-foreground / primary | 6.99:1 | 4.5:1 | PASS |
| Dark | primary-foreground / primary-hover | 9.46:1 | 4.5:1 | PASS |
| Dark | accent-foreground / accent | 10.32:1 | 4.5:1 | PASS |
| Dark | accent-foreground / accent-hover | 12.10:1 | 4.5:1 | PASS |
| Dark | link / background | 10.32:1 | 4.5:1 | PASS |
| Dark | link / surface | 9.12:1 | 4.5:1 | PASS |
| Dark | success / success-bg | 7.63:1 | 4.5:1 | PASS |
| Dark | warning / warning-bg | 7.92:1 | 4.5:1 | PASS |
| Dark | danger / danger-bg | 7.65:1 | 4.5:1 | PASS |
| Dark | info / info-bg | 6.80:1 | 4.5:1 | PASS |
| Dark | ring / surface | 9.12:1 | 3:1 | PASS |
| Dark | ring / background | 10.32:1 | 3:1 | PASS |
| Dark | control-border / surface | 4.41:1 | 3:1 | PASS |
| Dark | control-border / background | 4.99:1 | 3:1 | PASS |

Raw brand teal is not intended for normal-size text on white, and logo lettering is exempt from the semantic text palette. Use accent/link colors instead. Test all actual component states, borders, hover behavior, charts and overlays in the real application.
