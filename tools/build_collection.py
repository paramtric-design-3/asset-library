"""Generate native Rhino mesh files and matching OBJ geometry from rounded design components."""
import json, math
from pathlib import Path
import rhino3dm as rh
import trimesh
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
ASSETS=ROOT/'assets'
def rounded(x,y,z,w,d,h,r):
    # Rounded cuboid: subdivided box projected onto rounded-box surface.
    m=trimesh.creation.box(extents=[w,d,h])
    for _ in range(4): m=m.subdivide()
    half=np.array([w,d,h])/2
    r=min(r,min(half)*.95)
    core=np.clip(m.vertices,-half+r,half-r)
    delta=m.vertices-core
    m.vertices=core+delta/np.maximum(np.linalg.norm(delta,axis=1)[:,None],1e-9)*r
    m.apply_translation([x,y,z+h/2])
    return m
def cylinder(x,y,z,r,h,r2=None):
    if r2 is None: m=trimesh.creation.cylinder(radius=r,height=h,sections=64)
    else: m=trimesh.creation.revolve([[0,0],[r,0],[r2,h],[0,h]],sections=64);m.apply_translation([0,0,-h/2])
    m.apply_translation([x,y,z+h/2]);return m
def lathe(profile):
    return trimesh.creation.revolve(profile,sections=96)
def b(*args):return rounded(*args)
def c(*args):return cylinder(*args)
models=[
[b(0,0,90,2400,980,340,100),b(0,355,360,2400,270,440,110),b(-1080,0,350,240,900,260,100),b(1080,0,350,240,900,260,100),b(-480,-80,380,940,730,140,65),b(480,-80,380,940,730,140,65)],
[b(0,0,280,820,790,240,115),b(0,260,440,760,270,440,125),b(-320,0,390,180,680,210,85),b(320,0,390,180,680,210,85),c(0,0,0,280,280)],
[b(0,0,710,2000,950,50,24),c(-650,0,0,135,710),c(650,0,0,135,710)],
[b(0,0,300,1200,750,85,40),c(-340,0,0,150,300),c(340,0,0,150,300)],
[lathe([[0,0],[210,0],[260,45],[230,110],[90,200],[25,220],[0,220]]),c(0,0,220,8,650)],
[b(0,0,110,1800,450,620,28),*[b(x,-229,140,565,22,555,8) for x in [-590,0,590]],*[c(x,y,0,32,110) for x in [-730,730] for y in [-145,145]]],
[b(0,0,420,480,500,65,28),b(0,215,500,480,80,330,38),*[c(x,y,0,24,420,19) for x in [-175,175] for y in [-180,180]]],
[c(0,0,0,180,35),c(0,0,35,15,1450),lathe([[0,1485],[210,1485],[185,1650],[60,1720],[0,1720]])],
[lathe([[0,0],[85,0],[125,60],[140,150],[110,235],[60,300],[52,300],[96,230],[128,150],[113,65],[76,12],[0,12]])],
[b(0,0,380,560,470,140,65),c(0,0,0,190,380,155)]
]
def main():
    manifest=json.loads((ASSETS/'index.json').read_text())
    for item,parts in zip(manifest,models):
        folder=ASSETS/item['id'];folder.mkdir(exist_ok=True)
        doc=rh.File3dm();doc.Settings.ModelUnitSystem=rh.UnitSystem.Millimeters
        for part in parts:
            if not part.is_watertight: raise ValueError(f"Open mesh {item['id']}")
            mesh=rh.Mesh()
            for v in part.vertices: mesh.Vertices.Add(*map(float,v))
            for face in part.faces: mesh.Faces.AddFace(*map(int,face))
            mesh.Normals.ComputeNormals()
            if not mesh.IsValid: raise ValueError('Invalid Rhino mesh')
            doc.Objects.AddMesh(mesh)
        target=folder/'model.3dm'
        if not doc.Write(str(target),8): raise IOError(target)
        check=rh.File3dm.Read(str(target))
        if check is None or len(check.Objects)!=len(parts): raise ValueError('Roundtrip failed')
        combined=trimesh.util.concatenate(parts)
        combined.export(folder/'model.obj')
        item.update(obj=f"assets/{item['id']}/model.obj",rhino=f"assets/{item['id']}/model.3dm",status="mesh-design-candidate",dimensions=" × ".join(str(round(x)) for x in combined.extents)+" mm")
        (folder/'metadata.json').write_text(json.dumps({**item,"units":"mm","upAxis":"Z","geometry":"closed mesh components"},indent=2))
    (ASSETS/'index.json').write_text(json.dumps(manifest,indent=2))
if __name__=='__main__':main()
