import Rhino
import scriptcontext as sc

SPECS = [[[0,0,180,2400,950,260],[0,400,440,2400,150,360],[-1100,0,440,200,950,180],[1100,0,440,200,950,180],[-500,-60,440,980,750,120],[500,-60,440,980,750,120]],[[0,0,380,700,700,140],[0,280,520,700,140,380],[-290,0,520,120,700,150],[290,0,520,120,700,150],[0,0,0,550,550,380]],[[0,0,720,2000,900,40],[-860,-310,0,80,80,720],[-860,310,0,80,80,720],[860,-310,0,80,80,720],[860,310,0,80,80,720]],[[0,0,330,1100,650,70],[-330,0,0,220,500,330],[330,0,0,220,500,330]],[[0,0,0,500,500,180],[0,0,180,25,25,650]],[[0,0,100,1800,450,650],[-700,0,0,80,350,100],[700,0,0,80,350,100]],[[0,0,430,480,500,50],[0,220,480,480,55,390],[-190,-190,0,45,45,430],[-190,190,0,45,45,430],[190,-190,0,45,45,430],[190,190,0,45,45,430]],[[0,0,0,350,350,40],[0,0,40,30,30,1450],[0,0,1490,400,400,220]],[[0,0,0,220,220,300]],[[0,0,380,550,450,120],[0,0,0,430,330,380]]]

def build(index):
    scale = Rhino.RhinoMath.UnitScale(Rhino.UnitSystem.Millimeters, sc.doc.ModelUnitSystem)
    ids = []
    for x,y,z,w,d,h in SPECS[index-1]:
        box = Rhino.Geometry.BoundingBox(Rhino.Geometry.Point3d((x-w/2)*scale,(y-d/2)*scale,z*scale), Rhino.Geometry.Point3d((x+w/2)*scale,(y+d/2)*scale,(z+h)*scale))
        ids.append(sc.doc.Objects.AddBrep(box.ToBrep()))
    sc.doc.Views.Redraw()
    return ids

if __name__ == '__main__':
    import rhinoscriptsyntax as rs
    index = rs.GetInteger('Collection object number', 1, 1, 10)
    if index is not None: build(index)
