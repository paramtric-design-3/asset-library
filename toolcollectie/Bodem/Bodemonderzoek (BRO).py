#! python3
"""Bodemonderzoek: haalt sonderingen (CPT) en geotechnische boringen (BHR-GT) rond een punt op
uit de Basisregistratie Ondergrond (BRO) en tekent ze in Rhino. Elke sondering wordt een verticale
lijn tot de einddiepte, met desgewenst de conusweerstand (qc) als grafiek ernaast. Coördinaten zijn
lokaal in meters rond het gekozen punt, zoals in Omgeving importeren (OSM), zodat beide op elkaar passen.
Nog niet getest in Rhino en niet tegen de live BRO-dienst: controleer de eerste uitvoer in BROloket."""
import json
import math
import datetime
import urllib.request
import xml.etree.ElementTree as ET
import Rhino
import rhinoscriptsyntax as rs
import scriptcontext as sc

BRO = "https://publiek.broservices.nl/sr"
# Registratieobject, pad van de zoekdienst en laagnaam.
SOORTEN = [
    ("CPT", "cpt/v1", "Sonderingen"),
    ("BHR-GT", "bhrgt/v2", "Boringen"),
]
GEEN_WAARDE = -999999.0
QC_SCHAAL = 0.2   # meter grafiekbreedte per MPa conusweerstand


def naam(element):
    """De naam van een XML-element zonder namespace."""
    return element.tag.rsplit("}", 1)[-1]


def eerste(element, lokale_naam):
    for kind in element.iter():
        if naam(kind) == lokale_naam:
            return kind
    return None


def post(pad, lichaam):
    verzoek = urllib.request.Request(
        "%s/%s/characteristics/searches?requestReference=asset-library" % (BRO, pad),
        data=json.dumps(lichaam).encode("utf-8"),
        headers={"Content-Type": "application/json", "Accept": "application/xml", "User-Agent": "AssetLibrary-Rhino-tool"})
    with urllib.request.urlopen(verzoek, timeout=90) as antwoord:
        return ET.fromstring(antwoord.read())


def get(pad, bro_id):
    verzoek = urllib.request.Request("%s/%s/objects/%s" % (BRO, pad, bro_id), headers={"Accept": "application/xml", "User-Agent": "AssetLibrary-Rhino-tool"})
    with urllib.request.urlopen(verzoek, timeout=90) as antwoord:
        return ET.fromstring(antwoord.read())


def kenmerken(wortel):
    """Per gevonden object: BRO-id, breedte- en lengtegraad (ETRS89) en einddiepte, voor zover aanwezig."""
    rijen = []
    for document in wortel.iter():
        if naam(document) != "dispatchDocument": continue
        bro_id = eerste(document, "broId")
        if bro_id is None or not bro_id.text: continue
        locatie = eerste(document, "standardizedLocation")
        positie = eerste(locatie, "pos") if locatie is not None else None
        if positie is None or not positie.text: continue
        try:
            lat, lon = [float(v) for v in positie.text.split()[:2]]
        except ValueError:
            continue
        diepte = None
        for veld in ("finalDepth", "finalSampleDepth", "boredDepth"):
            element = eerste(document, veld)
            if element is not None and element.text:
                try:
                    diepte = float(element.text); break
                except ValueError:
                    pass
        rijen.append((bro_id.text.strip(), lat, lon, diepte))
    return rijen


def conusweerstand(wortel):
    """Diepte en qc uit de meetwaarden van een sondering. Kolom 0 is sondeertrajectlengte,
    kolom 1 diepte, kolom 3 conusweerstand in MPa; -999999 betekent geen waarde."""
    waarden = eerste(wortel, "values")
    if waarden is None or not waarden.text: return []
    punten = []
    for rij in waarden.text.strip().split(";"):
        kolommen = rij.split(",")
        if len(kolommen) < 4: continue
        try:
            lengte, diepte, qc = float(kolommen[0]), float(kolommen[1]), float(kolommen[3])
        except ValueError:
            continue
        if qc == GEEN_WAARDE: continue
        punten.append((diepte if diepte != GEEN_WAARDE else lengte, qc))
    return punten


def laag(naam_laag, kleur):
    pad = "Bodemonderzoek::" + naam_laag
    if not rs.IsLayer(pad):
        if not rs.IsLayer("Bodemonderzoek"): rs.AddLayer("Bodemonderzoek")
        rs.AddLayer(naam_laag, kleur, parent="Bodemonderzoek")
    return sc.doc.Layers.FindByFullPath(pad, -1)


def main():
    doc = sc.doc
    lat0 = rs.GetReal("Breedtegraad van het midden", 52.3676)
    if lat0 is None: return
    lon0 = rs.GetReal("Lengtegraad van het midden", 4.9041)
    if lon0 is None: return
    straal = rs.GetReal("Straal in meters", 250, 20, 2000)
    if straal is None: return
    grafiek = rs.GetBoolean("Conusweerstand tekenen", ("Grafiek", "Nee", "Ja"), (True,))
    if grafiek is None: return
    grafiek = grafiek[0]

    schaal = Rhino.RhinoMath.UnitScale(Rhino.UnitSystem.Meters, doc.ModelUnitSystem)
    kx, ky = math.cos(math.radians(lat0)) * 111320.0, 110540.0
    zoekvraag = {
        "registrationPeriod": {"beginDate": "2015-01-01", "endDate": datetime.date.today().isoformat()},
        "area": {"enclosingCircle": {"center": {"lat": lat0, "lon": lon0}, "radius": straal / 1000.0}},
    }
    verslag = []
    for soort, pad, laagnaam in SOORTEN:
        try:
            rijen = kenmerken(post(pad, zoekvraag))
        except Exception as fout:
            verslag.append("%s: niet opgehaald (%s)" % (soort, fout))
            continue
        index = laag(laagnaam, (150, 110, 60) if soort == "CPT" else (60, 110, 150))
        for bro_id, lat, lon, diepte in rijen:
            x, y = (lon - lon0) * kx * schaal, (lat - lat0) * ky * schaal
            attr = Rhino.DocObjects.ObjectAttributes()
            attr.LayerIndex = index
            attr.Name = bro_id
            attr.SetUserString("bro_id", bro_id)
            attr.SetUserString("bro_type", soort)
            boven = Rhino.Geometry.Point3d(x, y, 0)
            doc.Objects.AddPoint(boven, attr)
            doc.Objects.AddTextDot(Rhino.Geometry.TextDot(bro_id, boven), attr)
            if diepte:
                doc.Objects.AddLine(boven, Rhino.Geometry.Point3d(x, y, -diepte * schaal), attr)
            if soort == "CPT" and grafiek:
                try:
                    metingen = conusweerstand(get(pad, bro_id))
                except Exception as fout:
                    verslag.append("%s: meetwaarden niet opgehaald (%s)" % (bro_id, fout))
                    metingen = []
                if len(metingen) > 1:
                    lijn = [Rhino.Geometry.Point3d(x + qc * QC_SCHAAL * schaal, y, -d * schaal) for d, qc in metingen]
                    doc.Objects.AddPolyline(lijn, attr)
        verslag.append("%s: %d gevonden" % (soort, len(rijen)))
    doc.Views.Redraw()
    print("Bodemonderzoek: " + "; ".join(verslag) + ". Bron: Basisregistratie Ondergrond (BRO).")


main()
