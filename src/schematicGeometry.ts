import { pins, pinKey, newDevice } from './schematic.ts';
import type { Position, Wire, Device, NetLabel, Schematic, CircuitBody } from './schematic.ts';
export function pinPositions(devices: Device[]) { return new Map(devices.flatMap(d => pins(d).map(p => [pinKey({ device: d.id, pin: p.pin }), { x: p.x, y: p.y }] as const))); }
const equal = (a: Position, b: Position) => a.x === b.x && a.y === b.y;
export function orthogonalRoute(points: Position[], verticalFirst = false) {
 const out: Position[] = [];
 for (const p of points) {
  const previous = out.at(-1);
  if (previous && previous.x !== p.x && previous.y !== p.y) out.push(verticalFirst ? { x: previous.x, y: p.y } : { x: p.x, y: previous.y });
  if (!out.length || !equal(out.at(-1)!, p)) out.push({ ...p });
 }
 return out;
}
export function wireRoute(w: Wire, positions: Map<string, Position>) {
 const a = positions.get(pinKey(w.a)), b = positions.get(pinKey(w.b));
 if (!a || !b) return [];
 if (!w.points && (a.x === b.x || a.y === b.y)) return orthogonalRoute([a,b]);
 return orthogonalRoute(w.points === undefined ? [a, { x: (a.x + b.x) / 2, y: a.y }, { x: (a.x + b.x) / 2, y: b.y }, b] : [a, ...w.points, b]);
}
export function routePath(points: Position[]) { return points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' '); }
const distance = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.y - b.y);
export function routeLength(points: Position[]) { return points.slice(1).reduce((sum, p, i) => sum + distance(points[i], p), 0); }
export function pointOnRoute(points: Position[], fraction: number) {
 let remaining = routeLength(points) * fraction;
 for (let i = 1; i < points.length; i++) { const length = distance(points[i - 1], points[i]); if (remaining <= length && length > 0) { const t = remaining / length; return { x: points[i - 1].x + (points[i].x - points[i - 1].x) * t, y: points[i - 1].y + (points[i].y - points[i - 1].y) * t }; } remaining -= length; }
 return points.at(-1) || { x: 0, y: 0 };
}
export function nearestOnRoute(points: Position[], cursor: Position) {
 let best = { point: points[0] || { x: 0, y: 0 }, segment: 0, fraction: 0 }, bestDistance = Infinity, travelled = 0;
 const length = routeLength(points);
 for (let i = 0; i < points.length - 1; i++) {
  const a = points[i], b = points[i + 1], p = { x: Math.max(Math.min(a.x, b.x), Math.min(Math.max(a.x, b.x), cursor.x)), y: Math.max(Math.min(a.y, b.y), Math.min(Math.max(a.y, b.y), cursor.y)) }, d = distance(p, cursor);
  if (d < bestDistance) { bestDistance = d; best = { point: p, segment: i, fraction: length ? (travelled + distance(a, p)) / length : 0 }; }
  travelled += distance(a, b);
 }
 return best;
}
export function stretchSegment(route: Position[], index: number, delta: Position) {
 const a = route[index], b = route[index + 1], horizontal = a.y === b.y;
 const first = horizontal ? { x: a.x, y: a.y + delta.y } : { x: a.x + delta.x, y: a.y };
 const second = horizontal ? { x: b.x, y: b.y + delta.y } : { x: b.x + delta.x, y: b.y };
 return orthogonalRoute([...route.slice(0, index), ...(index === 0 ? [a] : []), first, second, ...(index + 1 === route.length - 1 ? [b] : []), ...route.slice(index + 2)]);
}
export function moveCorner(route: Position[], index: number, target: Position) {
 const points = route.map(p => ({ ...p })), old = points[index], a = points[index - 1], b = points[index + 1];
 if (!a || !b) return route;
 const incomingVertical = a.x === old.x, outgoingVertical = b.x === old.x;
 points[index] = target;
 const before: Position[] = [], after: Position[] = [];
 if (index > 1) { if (incomingVertical) a.x = target.x; else a.y = target.y; }
 else before.push(incomingVertical ? { x: target.x, y: a.y } : { x: a.x, y: target.y });
 if (index + 1 < points.length - 1) { if (outgoingVertical) b.x = target.x; else b.y = target.y; }
 else after.push(outgoingVertical ? { x: target.x, y: b.y } : { x: b.x, y: target.y });
 return orthogonalRoute([...points.slice(0,index), ...before, target, ...after, ...points.slice(index+1)]);
}
export function labelAnchor(l: NetLabel, graph: CircuitBody, positions = pinPositions(graph.devices)) {
 const wire = l.wire && graph.wires.find(w => w.id === l.wire);
 return wire ? pointOnRoute(wireRoute(wire, positions), l.at ?? .5) : positions.get(pinKey(l.anchor)) || { x: 0, y: 0 };
}
/** Split a real wire for an explicit T junction. Crossing geometry alone never joins. */
export function branchWire(graph: Schematic, wire: Wire, cursor: Position, suffix: string) {
 const route = wireRoute(wire, pinPositions(graph.devices)), hit = nearestOnRoute(route, cursor);
 if (hit.fraction < 1e-6) return { graph, terminal: wire.a };
 if (hit.fraction > 1 - 1e-6) return { graph, terminal: wire.b };
 let count = 1; while (graph.devices.some(d => d.id === 'J' + count)) count++;
 const d = newDevice('J', 'J' + count, hit.point.x, hit.point.y), terminal = { device: d.id, pin: 'p' }, secondId = suffix;
 const firstRoute = [...route.slice(0, hit.segment + 1), hit.point], secondRoute = [hit.point, ...route.slice(hit.segment + 1)];
 const first: Wire = { ...wire, b: terminal, points: firstRoute.slice(1, -1) }, second: Wire = { id: secondId, a: terminal, b: wire.b, points: secondRoute.slice(1, -1) };
 const labels = (graph.labels || []).map(l => {
  if (l.wire !== wire.id) return l;
  return (l.at ?? .5) <= hit.fraction ? { ...l, anchor: first.a, at: (l.at ?? .5) / hit.fraction } : { ...l, anchor: second.a, wire: secondId, at: ((l.at ?? .5) - hit.fraction) / (1 - hit.fraction) };
 });
 return { graph: { ...graph, devices: [...graph.devices, d], wires: graph.wires.flatMap(w => w.id === wire.id ? [first, second] : [w]), labels }, terminal };
}
