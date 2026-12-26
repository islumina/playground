# PAR sheet: orchard

Written by `node games/slots/math/par.ts`. RTP includes every feature.

| | |
| --- | --- |
| **Total RTP, exact** | **99.000003%** |
| Distance from 99% | 3.34e-6 percentage points |
| Hit rate, exact | 0.38780 (1 in 2.6) |
| Paid spins | 68.923614% |
| Free spins | 30.076389% |
| Free spins chance | 0.011444 (1 in 87.4) |
| Mean free round pay | 26.281 bets |
| Mean free spins per free round | 13.784 |
| Cost of the cap | below 1.03e-9 of the bet (exponential bound, theta 0.005) |
| Round limit | 5000 bets |
| Simulation | 100,000,000 rounds, seed 42, shipped engine |
| Simulated RTP | 98.918792% ± 0.0988 (95% CI), z = -1.61 |
| Simulated hit rate | 0.38774 |
| Rounds that pay the bet back or more | 0.13487 (1 in 7.4) |
| Standard deviation, simulated | 5.041 bets |
| Volatility index (90%) | 8.29 |
| Largest round seen | 358.7 bets |
| Rounds that hit the limit | 0 |

| Symbol | Weight / 85 | 8-9 | 10-11 | 12+ |
| --- | --- | --- | --- | --- |
| cherry | 14 | 0.1 | 0.35 | 1 |
| plum | 14 | 0.15 | 0.45 | 1.4 |
| lemon | 13 | 0.2 | 0.5 | 2 |
| pear | 12 | 0.25 | 0.7 | 3.5 |
| apple | 11 | 0.45 | 1.1 | 4.5 |
| fig | 10 | 0.5 | 1.9 | 7.5 |
| peach | 9 | 1 | 3.5 | 17 |
| blossom (scatter) | 2 |  |  |  |

Pays in bets, any 8 or more on the 6×5 grid. Tumble multipliers: 1, 2, 3, 5, 8, 10. Free spins: 4+ scatters give 10, 3+ during them give 5 more, up to 30; the multiplier does not go back down between free spins.
