import { circuitConnections, pinKey, validLabelName } from './schematic.ts';
import type { CircuitBody, NetLabel, Position } from './schematic.ts';

export function namedSchematicNets(graph: CircuitBody) {
 const labels = (graph.labels ?? []).filter(label => validLabelName(label.name));
 const { pinNodes, wiredGroups } = circuitConnections({ ...graph, labels }, [], true);
 const labelsByNet = new Map<string, NetLabel[]>();
 for (const label of labels) {
  const net = pinNodes[pinKey(label.anchor)];
  const group = labelsByNet.get(net) ?? [];
  group.push(label);
  labelsByNet.set(net, group);
 }
 return { pinNodes, wiredGroups: wiredGroups!, labelsByNet };
}

type LabelAnchor = { group: string; point: Position };

// Join disjoint groups at their nearest anchors. Each group already has a path along its wires.
export function netGuideLinks(anchors: LabelAnchor[]): [Position, Position][] {
 if (anchors.length < 2) return [];
 const linked = new Set<string>();
 const nearest = new Array<{ from: number; length: number } | undefined>(anchors.length);
 const links: [Position, Position][] = [];

 function addGroup(group: string) {
  linked.add(group);
  anchors.forEach((source, from) => {
   if (source.group !== group) return;
   anchors.forEach((target, to) => {
    if (linked.has(target.group)) return;
    const length = Math.hypot(source.point.x - target.point.x, source.point.y - target.point.y);
    if (!nearest[to] || length < nearest[to].length) nearest[to] = { from, length };
   });
  });
 }

 addGroup(anchors[0].group);
 while (true) {
  let next = -1;
  nearest.forEach((edge, index) => {
   if (edge && !linked.has(anchors[index].group) && (next === -1 || edge.length < nearest[next]!.length)) next = index;
  });
  if (next === -1) return links;
  const edge = nearest[next]!;
  if (edge.length > 0) links.push([anchors[edge.from].point, anchors[next].point]);
  addGroup(anchors[next].group);
 }
}
