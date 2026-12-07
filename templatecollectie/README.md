# Templatecollectie

Startcollectie voor de bibliotheek Templates in Asset Library. Koppel deze map op de pagina Mappen aan de bibliotheek Templates.

## Tekenbladen

De map `Tekenbladen` bevat PDF-tekenbladen in A0, A1, A2, A3 en A4, liggend, in de FJBC-huisstijl. Elk formaat bestaat los en met een inhoudsopgave (tekeningenlijst) linksboven in het tekenvlak.

Het titelblok staat in een smalle kolom rechts. Van boven naar onder: woordmerk en bureaugegevens, projectomschrijving, situatie met noordpijl, opmerkingen, revisies, projectgegevens en het tekeningnummer in een zwart vak. Het kader ligt 10 mm uit de rand, met centreermerken op de middens van de zijden. De lijnen volgen de FJBC-lijnstandaard: 0,30 mm voor het kader en de vakgrenzen van het titelblok, 0,13 mm voor overige lijnen en 0,09 mm in grijs (RGB 147, 149, 152) voor rijscheidingen.

Alle tekstvakken zijn invulbare PDF-velden. Ingevulde tekst staat in Helvetica, omdat PDF-lezers formuliervelden alleen in de standaardletters betrouwbaar tonen. Vaste teksten staan in BDO Grotesk en Geist Mono. Het papier is wit, zodat een afdruk geen grijze vlakken krijgt.

## Opnieuw maken

De bladen komen uit `tools/maak_tekenbladen.py`. Na een wijziging in het ontwerp:

```
pip install reportlab fonttools brotli
python tools/maak_tekenbladen.py
```

`python tools/maak_tekenbladen.py --voorbeeld voorbeeld.pdf` maakt een ingevuld A1-blad voor een voorbeeldafbeelding.
