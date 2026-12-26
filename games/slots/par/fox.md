# PAR sheet: fox

Written by `node games/slots/math/par.ts`. RTP includes every feature.

| | |
| --- | --- |
| **Total RTP, exact** | **99.000043%** |
| Distance from 99% | 4.31e-5 percentage points |
| Hit rate, exact | 0.46309 (1 in 2.2) |
| Paid spins | 24.156348% |
| Respin 1, ×2 | 7.216337% |
| Respin 2, ×3 | 14.290131% |
| Respin 3, ×4 | 21.603369% |
| Respin 4, ×5 | 17.711613% |
| Later respins, ×5 | 14.022245% |
| Walk chance | 0.069865 (1 in 14.3) |
| Mean respins per walk | 4.158 |
| Standard deviation, exact | 5.4020 bets |
| Largest single spin | 2430 bets |
| Cost of the cap | below 8.79e-12 of the bet (exponential bound, theta 0.0062) |
| Round limit | 5000 bets |
| Simulation | 100,000,000 rounds, seed 42, shipped engine |
| Simulated RTP | 98.998427% ± 0.1059 (95% CI), z = -0.03 |
| Simulated hit rate | 0.46304 |
| Rounds that pay the bet back or more | 0.11039 (1 in 9.1) |
| Standard deviation, simulated | 5.403 bets |
| Volatility index (90%) | 8.89 |
| Largest round seen | 2442.1 bets |
| Rounds that hit the limit | 0 |

| Symbol | 3 | 4 | 5 | Reel 1 (74) | Reel 2 (73) | Reel 3 (76) | Reel 4 (88) | Reel 5 (81) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cone | 0.2 | 0.35 | 0.6 | 10 | 10 | 12 | 14 | 16 |
| acorn | 0.2 | 0.35 | 0.7 | 12 | 8 | 14 | 8 | 8 |
| rowan | 0.25 | 0.45 | 0.8 | 16 | 14 | 12 | 13 | 10 |
| mushroom | 0.25 | 0.45 | 1 | 12 | 9 | 8 | 15 | 14 |
| feather | 0.4 | 0.7 | 1.5 | 7 | 12 | 9 | 11 | 13 |
| hare | 0.5 | 0.9 | 2 | 5 | 8 | 9 | 14 | 7 |
| owl | 0.6 | 1.25 | 3 | 6 | 6 | 6 | 6 | 6 |
| stag | 0.75 | 2 | 6 | 6 | 6 | 6 | 6 | 6 |
| fox (wild) |  |  |  | 0 | 0 | 0 | 1 | 1 |

Pays in bets per way, times the number of ways. A fox covers its reel and counts once. Multipliers by spin of the walk: 1, 2, 3, 4, 5.

Reel strips, by symbol number from 0, top to bottom:

```
1: 0 1 2 3 5 1 2 3 0 2 4 1 3 2 0 1 2 6 6 5 3 4 0 2 1 7 7 7 3 2 0 1 4 2 3 1 0 5 2 3 6 6 4 2 1 3 0 2 1 4 2 3 5 0 1 2 3 0 2 4 1 3 2 7 7 7 6 6 0 1 5 3 2 4
2: 2 4 1 0 5 2 3 4 6 6 2 0 1 4 5 3 2 0 4 1 2 5 3 0 4 2 7 7 7 1 5 2 4 0 3 2 6 6 4 1 0 3 2 5 4 2 0 3 1 5 4 2 0 6 6 3 4 1 2 5 0 4 2 3 1 2 4 0 5 7 7 7 3
3: 2 1 3 0 5 2 1 4 0 3 5 2 1 6 6 4 0 1 2 3 5 1 0 7 7 7 4 2 1 0 5 3 4 6 6 2 0 1 5 2 4 1 3 0 2 1 0 5 3 4 1 7 7 7 2 0 5 1 4 2 3 6 6 0 1 5 2 4 0 1 3 2 0 5 1 4
4: 3 4 0 2 5 1 3 5 0 2 4 1 3 2 0 5 4 3 6 6 5 2 0 1 3 4 0 5 3 2 7 7 7 5 0 4 1 3 2 0 5 3 4 2 5 6 6 0 3 1 2 4 5 0 3 2 4 3 1 5 0 2 3 0 5 8 4 1 2 5 3 0 7 7 7 4 3 6 6 5 2 1 0 4 2 3 0 5
5: 4 2 3 0 5 6 6 4 7 7 7 0 1 3 2 5 0 4 3 2 1 0 4 3 0 4 3 5 2 0 1 4 3 0 5 2 6 6 3 4 0 8 1 2 0 3 4 0 5 2 3 4 1 7 7 7 0 3 4 5 0 1 2 3 4 0 6 6 2 3 1 4 0 5 3 0 2 4 3 1 0
```
