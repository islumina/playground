"""Exact check of the dice paytable. Integers and fractions only, no floats in any verdict.

  D ~ Uniform{0..ticks-1}, bet over t: p = (ticks - t) / ticks,
  payout = floor(r / p, d decimals), RTP(t) <= r on the whole grid.
"""
from fractions import Fraction as F
import json, sys

def table(ticks, r, d):
    scale = 10 ** d
    rows = []
    for n in range(1, ticks):              # n = number of winning results
        p = F(n, ticks)
        pay = F((r / p * scale).__floor__(), scale)
        rows.append((n, p, pay, p * pay))
    return rows

def report(ticks, r, d):
    rows = table(ticks, r, d)
    assert all(rtp <= r for *_, rtp in rows), 'RTP above target'
    assert all(r - rtp < p / 10 ** d for _, p, _, rtp in rows), 'floor loss out of bound'
    live = [x for x in rows if x[2] > 1]   # a win must return more than the stake
    lo = min(live, key=lambda x: x[3]); hi = max(live, key=lambda x: x[3])
    exact = sum(x[3] == r for x in live)
    print(f'ticks={ticks} r={r} d={d}: rows {len(rows)}, playable n={live[0][0]}..{live[-1][0]}, '
          f'RTP {float(lo[3]):.6%} (n={lo[0]}, pays {float(lo[2])}) .. {float(hi[3]):.6%}, exact at target {exact}')
    return live

if __name__ == '__main__':
    R = F(99, 100)
    live = report(100, R, 2)
    report(10_000, R, 2); report(10_000, R, 4)
    print(' n   chance   pays     RTP       SD per unit')
    for n, p, pay, rtp in live:
        if n in (1, 2, 5, 10, 25, 33, 49, 50, 66, 75, 90, 95, 97, 98):
            print(f'{n:2}  {float(p):6.2%}  {float(pay):6.2f}  {float(rtp):8.4%}  {float(pay) * float(p * (1 - p)) ** .5:7.4f}')
    u = 2 ** 32
    print('uint32: plain modulo bias on 100 =', u % 100, 'extra low values, limit', u // 100 * 100, 'reject p', float(F(u % 100, u)))
    if '--write' in sys.argv:
        json.dump({'ticks': 100, 'rtp': '99/100', 'pays': {n: int(pay * 100) for n, _, pay, _ in live}}, open('math/paytable.json', 'w'), indent=1)
