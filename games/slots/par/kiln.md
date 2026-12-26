# PAR sheet: kiln

Written by `node games/slots/math/par.ts`. RTP includes every feature.

| | |
| --- | --- |
| **Total RTP, exact** | **99.000024%** |
| Distance from 99% | 2.42e-5 percentage points |
| Hit rate, exact | 0.36250 (1 in 2.8) |
| Lines | 59.334977% |
| Hold round, all | 39.665047% |
|   of which full kiln prize | 6.444275% |
|   of which doubled shelves | 4.965317% |
| Hold round chance | 0.014917 (1 in 67.0) |
| Mean hold round pay | 26.590 bets |
| Full kiln chance | 0.00012889 (1 in 7758.8) |
| Cost of the cap | 0: no round can pay more than 2250 bets |
| Round limit | 2250 bets |
| Simulation | 100,000,000 rounds, seed 42, shipped engine |
| Simulated RTP | 98.986123% ± 0.1439 (95% CI), z = -0.19 |
| Simulated hit rate | 0.36245 |
| Rounds that pay the bet back or more | 0.19977 (1 in 5.0) |
| Standard deviation, simulated | 7.339 bets |
| Volatility index (90%) | 12.07 |
| Largest round seen | 703 bets |
| Rounds that hit the limit | 0 |

| Symbol | 3 | 4 | 5 | Reel 1 (47) | Reel 2 (48) | Reel 3 (50) | Reel 4 (48) | Reel 5 (48) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cup | 0.4 | 1 | 3 | 7 | 9 | 9 | 9 | 6 |
| plate | 0.4 | 1.2 | 4 | 3 | 3 | 8 | 9 | 4 |
| bowl | 0.6 | 1.6 | 5 | 9 | 8 | 3 | 10 | 4 |
| bottle | 0.8 | 2.4 | 8 | 8 | 13 | 2 | 3 | 3 |
| teapot | 1 | 4 | 16 | 10 | 4 | 5 | 7 | 7 |
| jar | 1.6 | 6 | 30 | 2 | 2 | 12 | 2 | 12 |
| vase | 2 | 10 | 50 | 3 | 3 | 3 | 2 | 7 |
| kintsugi (wild) | 2 | 10 | 50 | 1 | 2 | 2 | 2 | 1 |
| ember |  |  |  | 4 | 4 | 6 | 4 | 4 |

Pays in bets per line, 20 lines. 6+ embers start the hold round: 3 respins, reset by each new ember, which lands on an empty cell with chance 1/15. Ember values in bets with weights: 0.5 (30), 1 (30), 2 (20), 3 (10), 5 (6), 10 (3), 25 (1). A full shelf pays ×2, a full kiln adds 500. Lines, by row (0 at the top) on reels 1 to 5: 11111 00000 22222 01210 21012 00122 22100 10001 12221 01110 21112 10101 12121 01010 21212 11011 11211 02020 20202 10121.

Reel strips, by symbol number from 0, top to bottom:

```
1: 2 0 4 3 2 4 0 6 3 2 1 4 2 0 8 4 3 5 7 4 2 0 3 2 4 3 6 0 4 1 2 3 0 4 2 8 8 8 3 4 2 5 6 0 4 3 1
2: 6 0 3 2 4 3 0 2 3 0 5 1 3 2 8 8 8 3 4 0 6 3 8 2 3 0 2 3 4 0 7 1 3 2 0 3 5 6 2 3 4 0 3 1 0 2 3 7
3: 4 0 5 1 6 5 0 8 8 8 3 1 5 2 0 4 5 1 0 6 5 4 1 5 7 2 0 5 8 8 8 1 0 4 5 1 0 6 5 4 1 5 0 3 5 2 0 1 5 7
4: 2 0 4 1 2 5 3 0 2 1 4 0 2 8 8 8 1 4 0 2 6 1 7 2 4 1 0 5 3 2 0 1 4 2 8 0 1 2 4 0 1 3 2 4 0 1 7 6
5: 6 0 5 1 4 5 2 6 5 3 4 0 1 5 6 0 8 5 2 4 3 6 5 1 4 5 0 6 5 2 4 5 0 6 1 5 3 2 4 5 6 0 5 4 7 8 8 8
```
