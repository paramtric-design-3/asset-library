# Design system Asset Library

Basis is My Canvas (december 2026): de productbladen van Volumen, rond by prado en Richard Lampert, de factuur en de kaart "Heb je een project in gedachten?". De tokens staan in `app/src/design/tokens.css`, de gedeelde onderdelen in `app/src/design/system.css`. Die twee bestanden laden als laatste, dus ze winnen van `style.css` en `fjbc.css`.

## Uitgangspunt

De app is wit (#ffffff): kop, menu, pagina's, detailvenster, menu's en meldingen. Tegels en kaarten zijn lichtgrijs (#f3f3f1): galerijtegels, toolkaarten en het beeldvlak achter een afbeelding in een blad. Onder de aanwijzer wordt een tegel iets donkerder (#ebebe8). Een documentpagina (PDF, tekst) blijft wit met een fijne rand. Sinds 10 december 2026 vervangt dit het grijze werkvlak (#d4d4d4), naar het voorbeeld van de Claude-app.

Contrast op wit en op de tegel: inkt 16,1 en 14,5 tegen 1, tekst in 70 % inkt 6,0 en 5,7 tegen 1. Beide halen WCAG AA voor kleine tekst (4,5 tegen 1). Plaatshoudertekst in 50 % inkt haalt 3,2 tegen 1.

Er is één inkt (#212121) voor tekst, lijnen en de primaire knop. De interface heeft geen accentkleur. Oranje (#d5593e) is alleen een markering in tekeningen en kaarten: eigen gebouw, zon, gekozen boring.

## Typografie

BDO Grotesk voor tekst, Geist Mono voor getallen die meten of tellen (maten, aantallen, schaal). Zes maten: 11 (meta, voetnoot), 13 (labels, specificaties, knoppen, menu's, onderschriften), 15 (lopende tekst, navigatie), 20 (sectie), 30 (paginatitel en titel van een blad), 56 (alleen voor een lege startpagina). Titels zijn regular met -1,5 % letterafstand. Medium alleen voor namen en kopjes van specificaties. Geen hoofdletters als stijl.

## Ruimte, vorm en lijnen

Ruimte volgt een raster van 4 px: 4, 8, 12, 16, 24, 32, 48, 64. Hoeken: 3 px voor knoppen en velden, 6 px voor icoonknoppen en menuregels, 8 px voor bladen, kaarten en menu's.

Lijnen volgen de drie diktes van de FJBC-tekenstandaard. Hoofdlijn 1 px inkt: onder de kop van de app en onder de titel van een blad. Overige lijn 0,5 px inkt: actieve markering en de secundaire knop. Fijne lijn 0,5 px grijs: specificatieregels, lijstregels, velden, menu's. Lijnen vervangen kaders; schaduw alleen onder een zwevend menu.

## Onderdelen

**Knoppen.** De primaire knop is zwart met witte tekst, 32 px hoog, 13 px tekst, zoals "Neem contact op" op het canvas. Per scherm is er één: de stap die het werk begint (Foto kiezen, Ophalen, Bestanden kiezen, Kopiëren, Openen in programma). Opslaan als, Omzetten en Toon in map zijn secundair. De secundaire knop heeft dezelfde maat met een dunne inktlijn. Een tekstactie is een onderstreept woord, bijvoorbeeld Filters wissen en Naadloos herhalen testen. Een icoonknop is 36 x 36 zonder lijn, met een lichte vlak bij aanwijzen. Verwijderen is inkt en wordt pas rood bij aanwijzen. Klassen: `.btn-primary`, `.btn-secondary`, `.text-action`, `.icon-action`; de oudere klassen `.sheet-primary`, `.tool-primary` en `.transfer-run` krijgen dezelfde opmaak.

**Navigatie.** Hoofdgroepen in inkt, onderdelen in 70 % inkt aan een fijne hulplijn. Het gekozen item is medium en krijgt een korte inktlijn van 2 px op de hulplijn. Geen gekleurd blok.

**Galerijtegel.** Beeld op een lichtgrijze tegel met 8 px hoek, zonder lijn. Daaronder de naam (13, medium) en de categorie (13, 70 %). Bij aanwijzen wordt de tegel iets donkerder.

**Blad.** Opbouw zoals een productblad: bovenregel met bron of terugknop links en sluiten rechts, fijne lijn, kleine referentie (11), titel (30), hoofdlijn, dan beeld links en specificaties rechts. Specificaties zijn regels met een label (70 %) en een waarde (inkt), gescheiden door fijne lijnen. Maatvoering onder het beeld in Geist Mono 11. Dit geldt voor het detailvenster, de bestandsviewer en elk tool-werkvlak.

**Toolkaart.** Lichtgrijze tegel met 8 px hoek op de witte pagina: icoon, genummerde naam, korte omschrijving onderaan. Bij aanwijzen iets donkerder, zonder lijn of schaduw.

**Menu.** Wit blad, 8 px hoek, fijne rand en een zachte schaduw, regels van 13 px met 6 px hoek.

**Velden.** Transparant met fijne lijn, bij focus een inktlijn. Vinkjes en schuiven in inkt.

**Melding.** Wit blad met een fijne rand en een korte Nederlandse zin, knoppen volgens de knopregels, technische tekst ingeklapt.

## Regels voor nieuw werk

Gebruik alleen tokens uit `tokens.css`, geen losse kleuren of pixelmaten. Gebruik de bestaande klassen voor knoppen, bladen en specificaties. Alle tekst in de interface is Nederlands en de app heet overal Asset Library.
