# Toolcollectie

Startcollectie voor de bibliotheek Tools in Asset Library. Koppel deze map, of een eigen map met tools, op de pagina Mappen aan de bibliotheek Tools.

## Wat telt als tool

De app toont Grasshopper-definities (`.gh`, `.ghx`), Python-scripts (`.py`) en RhinoScript-bestanden (`.rvb`). De bovenste submap is de categorie, tenzij het metadatabestand een andere categorie noemt.

## Metadata en voorbeeld

Een JSON-bestand met dezelfde naam naast de tool geeft beschrijving, invoer en plug-ins, bijvoorbeeld `Schaduwstudie.json` naast `Schaduwstudie.py`:

```json
{
  "naam": "Schaduwstudie",
  "beschrijving": "Wat de tool doet, in een of twee zinnen.",
  "categorie": "Analyse",
  "invoer": ["Locatie", "Datum"],
  "plugins": ["Ladybug"],
  "rhino": "8",
  "versie": "0.1",
  "auteur": "Friso"
}
```

Een afbeelding met dezelfde naam (`.png`, `.jpg`, `.webp`) is het voorbeeld. Zonder afbeelding gebruikt de app de miniatuur die Grasshopper bij het opslaan in een `.gh`- of `.ghx`-bestand zet.

## Starten in Rhino

De knop Starten in Rhino schrijft een verzoek naar `%LOCALAPPDATA%\AssetLibrary\rhino-tools`. De Asset Library-plugin in Rhino laadt bij het opstarten en pakt het verzoek op: een Grasshopper-definitie opent in Grasshopper, een script wordt uitgevoerd. Draait Rhino nog niet, dan start de app Rhino 9, 8 of 7 uit de standaardinstallatiemap en voert de plugin het verzoek uit zodra Rhino klaar is. Vanuit Rhino zelf start het commando `AssetTool` een tool op pad.

## Inhoud

- `Analyse/Schaduwstudie.py`: zon op locatie en datum, per tijdstap een PNG van de actieve viewport.
- `Omgeving/Omgeving importeren (OSM).py`: gebouwen als extrusies en wegen als lijnen uit OpenStreetMap rond een punt.
- `Bodem/Bodemonderzoek (BRO).py`: sonderingen en geotechnische boringen uit de Basisregistratie Ondergrond rond een punt, met de conusweerstand als grafiek.
- `Weergave/FJBC-standaard.py`: weergavemodus, lagen met drie lijndiktes (0,30 / 0,13 / 0,09 mm, arcering grijs 147,149,152) en maatstijl in de FJBC-huisstijl, met de optie om er een Rhino-sjabloon van te maken.
- `Weergave/Exporteren (PNG, JPEG, TIFF, PDF).py`: actieve viewport, alle viewports of alle layouts in één keer naar afbeeldingen en een PDF.

De scripts zijn voor Rhino 8 geschreven en nog niet in Rhino getest.
