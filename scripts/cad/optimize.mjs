// Setup once (any scratch folder): npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer three
// Run: node optimize.mjs raw.glb ../../public/models/everybot.glb 0.003 12000   (simplify error, heavy-mesh triangle threshold)
// raw.glb (OCCT export) -> everybot.glb: fasteners dropped, one mesh per part, labels, simplified, meshopt-compressed.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { weld, simplify, quantize, dedup, prune, joinPrimitives, transformPrimitive } from "@gltf-transform/functions";
import { MeshoptSimplifier, MeshoptEncoder } from "meshoptimizer";
import { Matrix4 } from "three";

const [inFile, outFile, errArg] = process.argv.slice(2);
await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const doc = await io.read(inFile);
const scene = doc.getRoot().listScenes()[0];
const top = scene.listChildren()[0];

const SUBSYSTEMS = { "01": "drivetrain", "02": "frame", "03": "intake", "04": "catapult", "05": "hopper", "06": "flower-arm", "07": "flower-hood", "08": "electronics" };
const DROP = /Locknut|^Socket M|Countersunk|cap screw|Ziptie|Origin Cube/i;
const LABELS = [
	[/Mecanum Wheel \((Left|Right) Slant/i, (m) => `104mm mecanum wheel (${m[1].toLowerCase()} slant)`],
	[/Planetary Gear Motor.*435 RPM/i, () => "Yellow Jacket gear motor, 435 RPM"],
	[/Yellow Jacket Motor.*6000 RPM/i, () => "Yellow Jacket motor, 6000 RPM"],
	[/^Configurable Extrusion/i, () => "Extrusion"],
	[/^(CirPattern|Revolve)/i, () => "Roller"],
	[/^Pollen Placebo/i, () => "POLLEN game piece"],
	[/^Backstop Placebo/i, () => "Backstop"],
	[/(\d+) links #25 chain/i, (m) => `#25 chain, ${m[1]} links`],
];
function label(raw) {
	const n = raw.trim().replace(/\s*<\d+>$/, "");
	for (const [re, f] of LABELS) { const m = n.match(re); if (m) return f(m); }
	return n.replace(/^\d\d_/, "").replace(/_/g, " ").replace(/-2$|2$/, "").replace(/\s*\((GB|REV-[\d-]+)\)$/, "").replace(/\s+(REV-[\d-]+|\d{3,4}-[\d-]+|am-[\d-]+)$/i, "").replace(/\s+/g, " ").trim();
}

const m4 = (a) => new Matrix4().fromArray(a);
let kept = 0, dropped = 0;
for (const sub of top.listChildren()) {
	const id = SUBSYSTEMS[sub.getName().slice(0, 2)];
	if (!id) throw new Error("unknown subassembly " + sub.getName());
	sub.setName(id).setExtras({ subsystem: id });
	for (const part of sub.listChildren()) {
		if (DROP.test(part.getName())) { part.traverse((n) => n.dispose()); dropped++; continue; }
		// Bake every descendant mesh into the part's own space, one primitive per material.
		const inv = m4(part.getWorldMatrix()).invert();
		const byMat = new Map();
		part.traverse((n) => {
			const mesh = n.getMesh(); if (!mesh) return;
			const rel = inv.clone().multiply(m4(n.getWorldMatrix())).toArray();
			for (const p of mesh.listPrimitives()) {
				const q = p.clone();
				// clone() shares accessors; instanced meshes would be transformed once per instance without this.
				for (const sem of q.listSemantics()) q.setAttribute(sem, q.getAttribute(sem).clone());
				q.setIndices(q.getIndices().clone());
				transformPrimitive(q, rel);
				const k = q.getMaterial(); if (!byMat.has(k)) byMat.set(k, []); byMat.get(k).push(q);
			}
		});
		for (const c of part.listChildren()) c.traverse((n) => n.dispose());
		const mesh = doc.createMesh(label(part.getName()));
		for (const prims of byMat.values()) mesh.addPrimitive(prims.length > 1 ? joinPrimitives(prims) : prims[0]);
		part.setMesh(mesh).setName(label(part.getName())).setExtras({ label: label(part.getName()) });
		kept++;
	}
}
// glTF is Y-up; the CAD is Z-up.
top.setRotation([-Math.SQRT1_2, 0, 0, Math.SQRT1_2]).setName("everybot");
console.error("parts kept", kept, "dropped", dropped);

// Heavy parts (the mecanum rollers): drop normals so faces weld into one surface the simplifier can collapse; three.js flat-shades meshes without normals.
const HEAVY = Number(process.argv[5] ?? 30000);
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) if (p.getIndices().getCount() / 3 > HEAVY) p.setAttribute("NORMAL", null);
await doc.transform(
	prune(), dedup(), weld(),
	simplify({ simplifier: MeshoptSimplifier, ratio: 0, error: Number(errArg ?? 0.002), lockBorder: false }),
	prune(), dedup(),
	quantize({ quantizePosition: 14, quantizeNormal: 10 }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(outFile, doc);
let t = 0; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) t += p.getIndices().getCount() / 3;
console.error("tris", t, "meshes", doc.getRoot().listMeshes().length, "materials", doc.getRoot().listMaterials().length);
