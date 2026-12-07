#! python3
"""FJBC-standaard: zet de FJBC-huisstijl in het open Rhino-document. Maakt de weergavemodus FJBC,
de lagen onder FJBC met kleur, lijntype en printdikte, en de maatstijl FJBC, en zet de viewports op FJBC.
Kan het resultaat opslaan als Rhino-sjabloon, zodat nieuwe tekeningen er meteen mee beginnen.
Kleuren en lettertypen komen uit het FJBC-designsysteem van Asset Library (app/src/fjbc.css).
Nog niet getest in Rhino: controleer de weergavemodus onder Opties > Weergave."""
import os
import System
import Rhino
import rhinoscriptsyntax as rs
import scriptcontext as sc

Color = System.Drawing.Color
# FJBC-tokens: papier, inkt, inkt 70/50/15 procent op papier, accent.
PAPIER = Color.FromArgb(234, 234, 234)
INKT = Color.FromArgb(19, 19, 19)
INKT_70 = Color.FromArgb(89, 89, 89)
INKT_50 = Color.FromArgb(126, 126, 126)
INKT_15 = Color.FromArgb(201, 201, 201)
ACCENT = Color.FromArgb(213, 89, 62)
PALET = [INKT, INKT_70, INKT_50, INKT_15, ACCENT]
LETTERS = ["BDO Grotesk", "Arial"]
MODUS = "FJBC"

# Laag: (naam, kleur, printdikte in mm, lijntype of None)
LAGEN = [
    ("Doorsnede", INKT, 0.50, None),
    ("Aanzicht", INKT, 0.25, None),
    ("Verborgen", INKT_50, 0.18, "Hidden"),
    ("Hartlijnen", INKT_50, 0.13, "Center"),
    ("Hulplijnen", INKT_15, 0.13, None),
    ("Arcering", INKT_15, 0.13, None),
    ("Maatvoering", INKT, 0.18, None),
    ("Tekst", INKT, 0.18, None),
    ("Accent", ACCENT, 0.35, None),
]


def zet(doel, eigenschap, waarde):
    """Zet een eigenschap als deze Rhino-versie hem kent; anders wordt hij overgeslagen."""
    try:
        if hasattr(doel, eigenschap):
            setattr(doel, eigenschap, waarde)
            return True
    except Exception:
        pass
    return False


def weergavemodus():
    """De weergavemodus FJBC: lijntekening op papierkleur, zonder raster en assen. Gebaseerd op Pen of Technical."""
    DMD = Rhino.Display.DisplayModeDescription
    modus = DMD.FindByName(MODUS)
    if modus is None:
        basis = DMD.FindByName("Pen") or DMD.FindByName("Technical") or DMD.FindByName("Shaded")
        nieuw = DMD.CopyDisplayMode(basis.Id, MODUS)
        modus = DMD.GetDisplayMode(nieuw)
    a = modus.DisplayAttributes
    zet(a, "FillMode", Rhino.Display.DisplayPipelineAttributes.FrameBufferFillMode.SolidColor)
    try:
        a.SetFill(PAPIER)
    except Exception:
        pass
    for eigenschap in ("ShowGrid", "ShowGridAxes", "ShowWorldAxes", "ShowIsoCurves"):
        zet(a, eigenschap, False)
    zet(a, "CurveThickness", 1)
    DMD.UpdateDisplayMode(modus)
    return modus


def lijntype(doc, naam):
    if not naam: return -1
    return doc.Linetypes.Find(naam)


def lagen(doc):
    if not rs.IsLayer("FJBC"):
        rs.AddLayer("FJBC", INKT)
    indexen = {}
    for naam, kleur, dikte, lt in LAGEN:
        pad = "FJBC::" + naam
        if not rs.IsLayer(pad):
            rs.AddLayer(naam, kleur, parent="FJBC")
        index = doc.Layers.FindByFullPath(pad, -1)
        laag = doc.Layers[index]
        laag.Color = kleur
        laag.PlotColor = kleur
        laag.PlotWeight = dikte
        lt_index = lijntype(doc, lt)
        if lt_index >= 0:
            laag.LinetypeIndex = lt_index
        doc.Layers.Modify(laag, index, True)
        indexen[naam] = index
    return indexen


def lettertype():
    """BDO Grotesk als die op deze computer staat, anders Arial."""
    geinstalleerd = set(familie.Name for familie in System.Drawing.FontFamily.Families)
    for naam in LETTERS:
        if naam in geinstalleerd:
            return naam
    return "Arial"


def maatstijl(doc):
    """Maatstijl FJBC: millimeters, tekst 2,5 mm, schuine streep als pijl, in het FJBC-lettertype."""
    if doc.DimStyles.FindName(MODUS) is None:
        doc.DimStyles.Add(MODUS)
    stijl = doc.DimStyles.FindName(MODUS).Duplicate()
    try:
        stijl.Font = Rhino.DocObjects.Font(lettertype())
    except Exception:
        pass
    zet(stijl, "TextHeight", 2.5)
    zet(stijl, "ArrowLength", 1.5)
    zet(stijl, "ExtensionLineExtension", 1.0)
    zet(stijl, "ExtensionLineOffset", 1.0)
    zet(stijl, "DimensionLengthDisplay", Rhino.DocObjects.DimensionStyle.LengthDisplay.Millmeters)
    zet(stijl, "LengthResolution", 0)
    zet(stijl, "ArrowType1", Rhino.DocObjects.DimensionStyle.ArrowType.Tick)
    zet(stijl, "ArrowType2", Rhino.DocObjects.DimensionStyle.ArrowType.Tick)
    opgeslagen = doc.DimStyles.FindName(MODUS)
    doc.DimStyles.Modify(stijl, opgeslagen.Id, True)
    doc.DimStyles.SetCurrent(opgeslagen.Index, False)
    return doc.DimStyles.FindName(MODUS)


def viewports(doc, modus):
    for view in doc.Views.GetViewList(True, True):
        view.ActiveViewport.DisplayMode = modus
        for detail in (view.GetDetailViews() if hasattr(view, "GetDetailViews") else []):
            detail.Viewport.DisplayMode = modus
            detail.CommitViewportChanges()


def rhino_kleuren():
    """Optioneel: achtergrond, raster en selectiekleur van Rhino zelf in FJBC-kleuren. Geldt voor alle bestanden."""
    instellingen = Rhino.ApplicationSettings.AppearanceSettings
    zet(instellingen, "ViewportBackgroundColor", PAPIER)
    zet(instellingen, "SelectedObjectColor", ACCENT)
    zet(instellingen, "GridThinLineColor", INKT_15)
    zet(instellingen, "GridThickLineColor", INKT_50)


def toepassen(doc):
    """De standaard in het document zetten. Geeft de weergavemodus, de laagindexen en de maatstijl terug."""
    modus = weergavemodus()
    indexen = lagen(doc)
    stijl = maatstijl(doc)
    viewports(doc, modus)
    return modus, indexen, stijl


def main():
    doc = sc.doc
    kleuren = rs.GetBoolean("Ook de kleuren van Rhino zelf aanpassen (alle bestanden)", ("RhinoKleuren", "Nee", "Ja"), (False,))
    if kleuren is None: return
    sjabloon = rs.GetBoolean("Opslaan als Rhino-sjabloon FJBC", ("Sjabloon", "Nee", "Ja"), (False,))
    if sjabloon is None: return
    undo = doc.BeginUndoRecord("FJBC-standaard")
    try:
        toepassen(doc)
        if kleuren[0]: rhino_kleuren()
    finally:
        doc.EndUndoRecord(undo)
    doc.Views.Redraw()
    if sjabloon[0]:
        map_sjablonen = Rhino.ApplicationSettings.FileSettings.TemplateFolder
        pad = os.path.join(map_sjablonen, "FJBC.3dm")
        Rhino.RhinoApp.RunScript('_-SaveAsTemplate "%s" _Enter' % pad, False)
        print("FJBC-standaard: sjabloon opgeslagen als %s" % pad)
    print("FJBC-standaard: weergavemodus, lagen en maatstijl FJBC staan in dit document.")


if __name__ == "__main__":
    main()
