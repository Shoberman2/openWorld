"""The track of the Coney Island Cyclone, from the laser survey of 2014, for client/src/earth/landmarks/cyclone.ts.

  python cyclone.py        prints the track: every 3 m its place and height in decimeters

OpenStreetMap has two of the ride's three laps, without a height, so the line is the survey's own (level 13, a point about every 0.3 m).
PATH is a first look: where the track runs in the side views and the unrolled turns of the points, in the order the train takes it
(station, lift, first drop, high turn in the south, high turn in the north, the two turns under them, the low turn, the tunnel). Each spot
then moves to the middle and the height of the points around it. East and north are meters from 40.5745, -73.9779, turned by the ride's own
4.906 degrees; heights are over the sea. Within 0.1 m of the points where the survey sees the track; in the station, in the tunnel and where
it runs less than a meter over the ground, the height is the first look's. Needs numpy, scipy, laspy and lazrs.
"""
import math
import numpy as np, shapely
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree
from boardwalks import laser, units
from rails import UNIT

PATH = [
    (19, 42, 3.6), (17, 52, 3.1), (15.5, 60, 3), (13.2, 71, 3), (12.8, 76, 2.9), (14.5, 80, 2.8), (18, 81.5, 2.7), (21.8, 80, 2.7), (23.6, 76, 2.7), (23.8, 70, 3),  # station, turn
    (23.8, 60, 6.6), (23.8, 50, 11), (23.8, 40, 15.5), (23.7, 30, 20), (23.6, 20, 24.5), (23.5, 13, 26), (23.2, 8, 25.4), (22, 3, 23),  # lift
    (20.5, -2, 17.5), (18.5, -7, 11), (16, -13, 5), (13.5, -20, 2.6), (11, -27, 2.2), (8.4, -34, 6.3), (7.5, -41, 11.8), (6, -48, 18.5), (7.5, -53.5, 21.8), (11, -57, 23), (16, -58.2, 23.3), (21, -56.5, 22.6), (24.5, -52, 20.6), (26, -46, 16.7), (25.8, -39, 11), (25, -32, 4.5),  # first drop, high south turn
    (23.5, -25, 1.9), (22, -18, 1.8), (21.3, -10, 5), (20.9, -2, 12.5), (20.6, 5, 18), (20.4, 14, 20.5), (20, 22, 19), (19.3, 28, 15.5), (18.3, 34, 9.5), (17, 40, 5), (15, 47, 2.5), (12.5, 53, 2.8), (10, 60, 7), (7.7, 67, 13), (6.6, 73, 17), (8, 78, 18.8), (11.5, 81.6, 19.5), (16, 82.7, 19.6), (21, 81.3, 19.4), (25, 77, 19.2), (26, 71, 19),  # high north turn
    (26.3, 62, 16.5), (26.5, 55, 10), (26.5, 48, 4.5), (26.5, 40, 2.4), (26.5, 32, 3.5), (26.5, 24, 8.5), (26.5, 16, 14.5), (26.5, 8, 16.3), (26.5, 0, 15), (26.5, -8, 10), (26.5, -16, 4.5), (26.5, -24, 2.2), (26.5, -31, 3), (26.5, -38, 7.5), (26.3, -46, 12), (25, -52, 13.5), (21, -56.5, 14.8), (16, -58.2, 15.2), (11, -57, 15), (7.5, -53.5, 14), (5.2, -48, 12.6), (5, -41, 9),  # third turn, under the first
    (6.4, -34, 4.5), (8.3, -27, 2.3), (11.5, -19, 3), (14.3, -12, 7.5), (15.6, -5, 12), (16.3, 2, 13.3), (17, 9, 11.5), (17.6, 16, 7.5), (17.8, 23, 3.5), (16.8, 30, 2.6), (15.3, 36, 4.4), (13.5, 42, 4.5), (11, 49, 2.8), (8.7, 56, 2.5), (7, 63, 4.5), (6.3, 69, 7), (7, 75, 8.8), (10, 80, 10.6), (16, 82.3, 11.2), (21.5, 81, 10), (25, 77, 7.4), (25.7, 71, 5),  # fourth turn
    (25.5, 63, 2.6), (25.3, 55, 2.4), (25.2, 45, 2.4), (24.6, 36, 2.7), (24.1, 29, 4.8), (24, 21, 8.6), (24.4, 14, 9.3), (24.3, 8, 6.5), (24.2, 1, 2.9), (24, -6, 2.5), (23.6, -13, 5.2), (23, -20, 7.3), (22, -27, 8.7), (19, -32, 9.4), (14.5, -34, 9.3), (10, -32.5, 8.8), (7, -28, 7.9), (7, -22, 5.6), (8.7, -15, 3.2), (11.3, -8, 5), (14, -1, 7.4), (16.5, 5, 7.5), (18.5, 12, 7.2), (19.6, 20, 6.4), (19.8, 30, 5), (19.5, 38, 4),  # last turn, tunnel, brakes
]

LAT, LON, LEAN = 40.5745, -73.9779, math.radians(4.906)
def points():
    """The survey's points on the ride: east, north (turned), height."""
    a = units(np.array([[-73.9785, 40.5753], [-73.9774, 40.5737]])); p = laser(shapely.box(a[0, 0], a[0, 1], a[1, 0], a[1, 1]), 13)
    o = units(np.array([[LON, LAT]]))[0]; k = UNIT * math.cos(math.radians(LAT)); x, y = (p[:, 0] - o[0]) * k, (o[1] - p[:, 2]) * k
    q = np.c_[x * math.cos(LEAN) - y * math.sin(LEAN), x * math.sin(LEAN) + y * math.cos(LEAN), p[:, 1]]; return q[q[:, 2] < 30]
def track(a, step=3):
    P = np.array(PATH, float); C = np.r_[P, P[:1]]; s = np.r_[0, np.cumsum(np.hypot(*np.diff(C, axis=0)[:, :2].T))]; n = round(s[-1] / step); Q = CubicSpline(s, C, bc_type='periodic')(np.arange(n) * s[-1] / n)
    for turn in range(12):
        T = np.roll(Q, -1, 0) - np.roll(Q, 1, 0); T /= np.hypot(T[:, 0], T[:, 1])[:, None]; N = np.c_[-T[:, 1], T[:, 0]]; D = np.zeros((n, 2)); own = cKDTree(Q).query(a)[1]   # a point belongs to the lap it is nearest to
        for i, q in enumerate(Q):
            d = a[:, :2] - q[:2]; al = d @ T[i, :2]; ac = d @ N[i]; dz = a[:, 2] - q[2] - al * T[i, 2]; m = (abs((own - i + n // 2) % n - n // 2) < 4) & (abs(al) < 1.8) & (abs(ac) < 2) & (abs(dz) < (1.3 if turn < 3 else 0.8)); on, mid = m & (a[:, 2] > 3.3), m & (abs(ac) < 1.2)
            if mid.sum() > 4 and q[2] >= 3.2: D[i, 1] = np.median(dz[mid])
            if on.sum() > 14:
                lo, hi = np.percentile(ac[on], [4, 96])
                if hi - lo > 2.2: D[i, 0] = (lo + hi) / 2 * 0.8
        for _ in range(2): D = (np.roll(D, 1, 0) + 2 * D + np.roll(D, -1, 0)) / 4
        Q[:, :2] += N * np.clip(D[:, :1], -0.6, 0.6); Q[:, 2] += D[:, 1] * 0.8
    for k in (0.5, -0.53) * 2: Q = Q + k * ((np.roll(Q, 1, 0) + np.roll(Q, -1, 0)) / 2 - Q)
    return Q
if __name__ == '__main__':
    Q = track(points()); print(len(Q), 'spots,', round(np.hypot(*np.diff(np.r_[Q, Q[:1]], axis=0)[:, :2].T).sum()), 'm around, highest', Q[:, 2].max().round(1)); print(','.join(map(str, np.round(Q * 10).astype(int).ravel())))
