# STEP -> raw GLB with OpenCascade (keeps assembly names and colors).
# Setup once: uv venv -p 3.12 .venv && uv pip install -p .venv/bin/python cadquery-ocp
# Run: .venv/bin/python step2glb.py "FTC Everybot.step" raw.glb 0.4 0.5   (linear mm, angular rad)
# Then: node optimize.mjs raw.glb ../../public/models/everybot.glb 0.003 12000
import sys, time
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString, TCollection_AsciiString
from OCP.XCAFDoc import XCAFDoc_DocumentTool
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.RWGltf import RWGltf_CafWriter
from OCP.collections import IndexedDataMap_TCollection_AsciiString_TCollection_AsciiString as InfoMap
from OCP.Message import Message_ProgressRange
from OCP.IFSelect import IFSelect_RetDone
t = time.time()
doc = TDocStd_Document(TCollection_ExtendedString("XmlOcaf"))
r = STEPCAFControl_Reader(); r.SetNameMode(True); r.SetColorMode(True); r.SetLayerMode(False)
assert r.ReadFile(sys.argv[1]) == IFSelect_RetDone
assert r.Transfer(doc)
print("read", time.time() - t, flush=True)
# reader's shape shares TShapes with the doc, so meshing it meshes the doc
BRepMesh_IncrementalMesh(r.ChangeReader().OneShape(), float(sys.argv[3]), False, float(sys.argv[4]), True)
print("mesh", time.time() - t, flush=True)
w = RWGltf_CafWriter(TCollection_AsciiString(sys.argv[2]), True)
w.Perform(doc, InfoMap(), Message_ProgressRange())
print("done", time.time() - t)
