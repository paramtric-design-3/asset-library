#! python3
"""Schaduwstudie: zet de zon van het model op een locatie en datum en legt per tijdstap
de actieve viewport vast als PNG. Gemaakt voor Rhino 8 (RhinoCommon, rhinoscriptsyntax).
Nog niet getest in Rhino: controleer de eerste uitvoer met de Sun-instellingen van Rhino."""
import os
import datetime
import System
import Rhino
import rhinoscriptsyntax as rs
import scriptcontext as sc


def zomertijd(datum):
    """Europese zomertijd: van de laatste zondag van maart tot de laatste zondag van oktober."""
    def laatste_zondag(maand):
        dag = datetime.date(datum.year, maand, 31)
        return dag - datetime.timedelta(days=(dag.weekday() + 1) % 7)
    return laatste_zondag(3) <= datum < laatste_zondag(10)


def main():
    doc = sc.doc
    lat = rs.GetReal("Breedtegraad", 52.3676)
    if lat is None: return
    lon = rs.GetReal("Lengtegraad", 4.9041)
    if lon is None: return
    tekst = rs.GetString("Datum (jjjj-mm-dd)", "%d-03-21" % datetime.date.today().year)
    if not tekst: return
    try:
        datum = datetime.date.fromisoformat(tekst.strip())
    except ValueError:
        print("Schaduwstudie: datum niet herkend, gebruik jjjj-mm-dd.")
        return
    begin = rs.GetInteger("Eerste uur", 8, 0, 23)
    eind = rs.GetInteger("Laatste uur", 18, 0, 23)
    stap = rs.GetInteger("Stap in minuten", 60, 5, 240)
    if None in (begin, eind, stap): return
    map_uit = rs.BrowseForFolder(message="Map voor de afbeeldingen")
    if not map_uit: return

    sun = doc.Lights.Sun
    # Rhino 8 vraagt om BeginChange/EndChange rond wijzigingen aan de zon.
    begin_change = getattr(sun, "BeginChange", None)
    if begin_change: begin_change(Rhino.Render.RenderContent.ChangeContexts.Program)
    sun.Enabled = True
    sun.ManualControl = False
    sun.Latitude = lat
    sun.Longitude = lon
    sun.TimeZone = 1.0
    sun.DaylightSavingOn = zomertijd(datum)
    sun.DaylightSavingMinutes = 60
    if hasattr(sun, "EndChange"): sun.EndChange()

    view = doc.Views.ActiveView
    rendered = Rhino.Display.DisplayModeDescription.FindByName("Rendered")
    if rendered: view.ActiveViewport.DisplayMode = rendered

    tijd = datetime.datetime(datum.year, datum.month, datum.day, begin, 0)
    laatste = datetime.datetime(datum.year, datum.month, datum.day, eind, 0)
    aantal = 0
    while tijd <= laatste:
        if begin_change: begin_change(Rhino.Render.RenderContent.ChangeContexts.Program)
        sun.SetDateTime(System.DateTime(tijd.year, tijd.month, tijd.day, tijd.hour, tijd.minute, 0), System.DateTimeKind.Local)
        if hasattr(sun, "EndChange"): sun.EndChange()
        doc.Views.Redraw()
        Rhino.RhinoApp.Wait()
        beeld = view.CaptureToBitmap(view.ActiveViewport.Size)
        pad = os.path.join(map_uit, "schaduw_%s_%02d%02d.png" % (datum.isoformat(), tijd.hour, tijd.minute))
        beeld.Save(pad)
        aantal += 1
        tijd += datetime.timedelta(minutes=stap)
    print("Schaduwstudie: %d afbeeldingen opgeslagen in %s" % (aantal, map_uit))


main()
