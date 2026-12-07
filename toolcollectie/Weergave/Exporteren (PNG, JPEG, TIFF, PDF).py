#! python3
"""Exporteren: zet de actieve viewport, alle viewports of alle layouts in één keer om naar PNG, JPEG,
TIFF en PDF. Afbeeldingen worden in de weergavemodus FJBC vastgelegd als die bestaat (zie FJBC-standaard),
zonder raster en assen, met de printdiktes van de lagen. Layouts gaan samen in één PDF met een pagina per layout.
Nog niet getest in Rhino: controleer de eerste export op maat en resolutie."""
import os
import System
import Rhino
import rhinoscriptsyntax as rs
import scriptcontext as sc

FORMATEN = [
    ("PNG", ".png", System.Drawing.Imaging.ImageFormat.Png),
    ("JPEG", ".jpg", System.Drawing.Imaging.ImageFormat.Jpeg),
    ("TIFF", ".tif", System.Drawing.Imaging.ImageFormat.Tiff),
]


def veilige_naam(tekst):
    return "".join(c if c.isalnum() or c in " -_" else "_" for c in tekst).strip() or "tekening"


def views(doc, bron):
    if bron == "Actief":
        return [doc.Views.ActiveView]
    if bron == "Layouts":
        return list(doc.Views.GetPageViews())
    return [v for v in doc.Views.GetViewList(True, False)]


def afbeelding(view, breedte, modus):
    """De view als bitmap op de gevraagde breedte in pixels; bij een layout de hele pagina."""
    vorige = view.ActiveViewport.DisplayMode
    if modus is not None and not isinstance(view, Rhino.Display.RhinoPageView):
        view.ActiveViewport.DisplayMode = modus
    try:
        grootte = view.ActiveViewport.Size
        hoogte = int(round(breedte * grootte.Height / float(max(grootte.Width, 1))))
        vastlegger = Rhino.Display.ViewCapture()
        vastlegger.Width = breedte
        vastlegger.Height = hoogte
        vastlegger.ScaleScreenItems = False
        vastlegger.DrawAxes = False
        vastlegger.DrawGrid = False
        vastlegger.DrawGridAxes = False
        vastlegger.TransparentBackground = False
        return vastlegger.CaptureToBitmap(view)
    finally:
        view.ActiveViewport.DisplayMode = vorige


def pdf_pagina(view, dpi):
    """Instellingen voor een PDF-pagina: een layout op zijn papierformaat, een viewport op A3 liggend."""
    if isinstance(view, Rhino.Display.RhinoPageView):
        return Rhino.Display.ViewCaptureSettings(view, dpi)
    a3 = System.Drawing.Size(int(420 / 25.4 * dpi), int(297 / 25.4 * dpi))
    return Rhino.Display.ViewCaptureSettings(view, a3, dpi)


def main():
    doc = sc.doc
    bron = rs.GetString("Wat exporteren", "Actief", ["Actief", "AlleViewports", "Layouts"])
    if not bron: return
    keuze = rs.GetBoolean("Formaten", (("PNG", "Nee", "Ja"), ("JPEG", "Nee", "Ja"), ("TIFF", "Nee", "Ja"), ("PDF", "Nee", "Ja")), (True, False, False, True))
    if keuze is None: return
    dpi = rs.GetInteger("Resolutie in dpi", 300, 72, 1200)
    if dpi is None: return
    breedte = rs.GetInteger("Breedte van afbeeldingen in pixels", 3000, 400, 12000)
    if breedte is None: return
    map_uit = rs.BrowseForFolder(message="Map voor de export")
    if not map_uit: return

    # Printdiktes en printkleuren tonen, zodat afbeeldingen dezelfde lijndiktes hebben als de PDF.
    Rhino.RhinoApp.RunScript("_-PrintDisplay _State=_On _Color=_Display _Thickness=1 _Enter", False)
    lijst = views(doc, bron)
    if not lijst:
        print("Exporteren: geen views gevonden voor %s." % bron)
        return
    modus = Rhino.Display.DisplayModeDescription.FindByName("FJBC")
    basis = veilige_naam(os.path.splitext(doc.Name or "tekening")[0])
    geschreven = []
    for (naam, extensie, formaat), aan in zip(FORMATEN, keuze[:3]):
        if not aan: continue
        for view in lijst:
            bitmap = afbeelding(view, breedte, modus)
            if bitmap is None: continue
            pad = os.path.join(map_uit, "%s - %s%s" % (basis, veilige_naam(view.MainViewport.Name), extensie))
            bitmap.SetResolution(dpi, dpi)
            bitmap.Save(pad, formaat)
            geschreven.append(pad)
    if keuze[3]:
        pdf = Rhino.FileIO.FilePdf.Create()
        for view in lijst:
            vorige = view.ActiveViewport.DisplayMode
            if modus is not None and not isinstance(view, Rhino.Display.RhinoPageView):
                view.ActiveViewport.DisplayMode = modus
            try:
                pdf.AddPage(pdf_pagina(view, dpi))
            finally:
                view.ActiveViewport.DisplayMode = vorige
        pad = os.path.join(map_uit, basis + ".pdf")
        pdf.Write(pad)
        geschreven.append(pad)
    print("Exporteren: %d bestanden in %s" % (len(geschreven), map_uit))


main()
