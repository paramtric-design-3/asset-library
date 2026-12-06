#! python3
"""Omgeving importeren: haalt gebouwen en wegen rond een punt op uit OpenStreetMap (Overpass API)
en tekent ze in Rhino. Gebouwen worden extrusies met een hoogte uit de tags height of
building:levels (3 m per laag), anders 9 m. Coördinaten zijn lokaal in meters rond het gekozen punt,
omgerekend naar de eenheid van het document. Nog niet getest in Rhino."""
import json
import math
import urllib.parse
import urllib.request
import Rhino
import rhinoscriptsyntax as rs
import scriptcontext as sc

OVERPASS = "https://overpass-api.de/api/interpreter"
STANDAARD_HOOGTE = 9.0
LAAGHOOGTE = 3.0


def hoogte(tags):
    for sleutel in ("height", "building:height"):
        waarde = tags.get(sleutel, "").replace("m", "").replace(",", ".").strip()
        try:
            return float(waarde)
        except ValueError:
            pass
    try:
        return float(tags.get("building:levels", "")) * LAAGHOOGTE
    except ValueError:
        return STANDAARD_HOOGTE


def laag(naam, kleur):
    pad = "Omgeving::" + naam
    if not rs.IsLayer(pad):
        if not rs.IsLayer("Omgeving"): rs.AddLayer("Omgeving")
        rs.AddLayer(naam, kleur, parent="Omgeving")
    return sc.doc.Layers.FindByFullPath(pad, -1)


def main():
    doc = sc.doc
    lat = rs.GetReal("Breedtegraad van het midden", 52.3676)
    if lat is None: return
    lon = rs.GetReal("Lengtegraad van het midden", 4.9041)
    if lon is None: return
    straal = rs.GetReal("Straal in meters", 150, 20, 1000)
    if straal is None: return

    query = "[out:json][timeout:60];(way[\"building\"](around:%d,%f,%f);way[\"highway\"](around:%d,%f,%f););out geom;" % (straal, lat, lon, straal, lat, lon)
    verzoek = urllib.request.Request(OVERPASS, data=urllib.parse.urlencode({"data": query}).encode(), headers={"User-Agent": "AssetLibrary-Rhino-tool"})
    print("Omgeving: gegevens ophalen uit OpenStreetMap…")
    with urllib.request.urlopen(verzoek, timeout=90) as antwoord:
        data = json.loads(antwoord.read().decode("utf-8"))

    schaal = Rhino.RhinoMath.UnitScale(Rhino.UnitSystem.Meters, doc.ModelUnitSystem)
    kx = math.cos(math.radians(lat)) * 111320.0
    ky = 110540.0

    def punt(knoop):
        return Rhino.Geometry.Point3d((knoop["lon"] - lon) * kx * schaal, (knoop["lat"] - lat) * ky * schaal, 0)

    gebouwen = laag("Gebouwen", (160, 160, 160))
    wegen = laag("Wegen", (90, 90, 90))
    aantal_gebouwen = aantal_wegen = 0
    for element in data.get("elements", []):
        geometrie = element.get("geometry")
        if element.get("type") != "way" or not geometrie or len(geometrie) < 2: continue
        tags = element.get("tags", {})
        punten = [punt(knoop) for knoop in geometrie]
        attr = Rhino.DocObjects.ObjectAttributes()
        attr.SetUserString("osm_id", str(element.get("id")))
        if "building" in tags and len(punten) >= 4 and punten[0].DistanceTo(punten[-1]) < 0.01 * schaal:
            curve = Rhino.Geometry.PolylineCurve(punten)
            if curve.ClosedCurveOrientation(Rhino.Geometry.Plane.WorldXY) == Rhino.Geometry.CurveOrientation.Clockwise:
                curve.Reverse()
            extrusie = Rhino.Geometry.Extrusion.Create(curve, hoogte(tags) * schaal, True)
            if extrusie:
                attr.LayerIndex = gebouwen
                doc.Objects.AddExtrusion(extrusie, attr)
                aantal_gebouwen += 1
        elif "highway" in tags:
            attr.LayerIndex = wegen
            doc.Objects.AddPolyline(punten, attr)
            aantal_wegen += 1
    doc.Views.Redraw()
    print("Omgeving: %d gebouwen en %d wegen geïmporteerd. Bron: OpenStreetMap-bijdragers (ODbL)." % (aantal_gebouwen, aantal_wegen))


main()
