# Performance log

One line per round of work on a metric of [goals.md](goals.md): newest last. Numbers as the suite
reports them (sida-m1-pro, a shipped build, medians of runs).

| Date | Metric | Before | After | Commit | Who |
|---|---|---|---|---|---|
| 2026-12-21 | 1 Launch (15,000 notes): first frame on the display | 866 ms | 390 ms | 5dd24444, 639f8c6a, 1e87b888 | Performance |
| 2026-12-21 | 1 Launch (15,000 notes): content | 866 ms | 684 ms | 5dd24444, 639f8c6a, 1e87b888 | Performance |
| 2026-12-21 | 8 Idle: wake-ups a second (guides / 15,000) | 3.17 / 3.32 | 0.84 / 1.06 | dd90234d | Performance |
| 2026-12-21 | 8 Idle: CPU (guides / 15,000) | 0.13 / 0.19 % | 0.05 / 0.12 % | dd90234d | Performance |
