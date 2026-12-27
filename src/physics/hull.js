// The body of a car as something to lean on, land on and be shoved by: for the things that are knocked over by it or thrown at it (poles.js, bodies.js). Its outline seen from above is the crushed one of
// structure.js, its height at every place along it is topOf()'s, the cabin is narrower than the body, and there is room to pass under it.
import { FRONT, REAR, LEFT, RIGHT } from './structure.js';
import { structureOf } from './contact.js';
import { topOf, wideOf } from './carshapes.js';

/** How far the road is below the sills (m). */
export const UNDER = 0.21;
/** ...and under the floor, between the wheels, where what lies flat on the road goes. */
export const FLOOR = 0.31;
/**
 * A ball of radius r at (x, y, z) against the car as it was `back` seconds ago: false if it is clear of it, else the shortest way out in `out`: { nx, ny, nz, deep } and how the metal there is moving
 * { vx, vz }. `flat`: there is room for it under the car. `under`: how much.
 */
export function pushOut(c, back, x, y, z, r, flat, out, under = UNDER) {
  const px = c.x - c.vx * back, pz = c.z - c.vz * back, h = c.heading - c.yaw * back, dx = x - px, dz = z - pz, R = c.reach + r; if (dx * dx + dz * dz > R * R) return false;
  const s = Math.sin(h), k = Math.cos(h), lx = dx * k - dz * s, lz = dx * s + dz * k, up = y - (c.group?.position.y ?? 0), F = structureOf(c).faces, over = c.overturned, len = c.spec.len / 2;
  if (Math.abs(lz) > len + r || Math.abs(lx) > c.spec.wid / 2 + r || c.spec.bike) return false; const top = (over ? 1.35 : topOf(c, lz)) + r - up; if (top <= 0) return false;
  const low = up - ((over ? 0 : under) - r); if (low <= 0) return false;
  const e = F[lz > 0 ? FRONT : REAR], i = e.column(lx), end = e.H - e.r0[i] - e.C[i] + r - Math.abs(lz); if (end <= 0) return false;
  const g = F[lx > 0 ? LEFT : RIGHT], j = g.column(lz), cabin = over ? 0 : c.spec.wid / 2 - wideOf(c, up), side = g.H - g.r0[j] - g.C[j] - cabin + r - Math.abs(lx); if (side <= 0) return false;
  out.nx = out.ny = out.nz = 0; out.vx = c.vx + c.yaw * dz; out.vz = c.vz - c.yaw * dx; const sz = lz > 0 ? 1 : -1, sx = lx > 0 ? 1 : -1;
  if (flat && !over && low < end && low < side && low < top) { out.ny = -1; out.deep = low; }
  else if (top <= end && top <= side) { out.ny = 1; out.deep = top; }
  else if (end <= side) { out.nx = sz * s; out.nz = sz * k; out.deep = end; } else { out.nx = sx * k; out.nz = -sx * s; out.deep = side; }
  return true;
}
