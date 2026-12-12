# Design system Asset Library (V2, Atelier)

> Update 11 december 2026: de frontend is opnieuw opgebouwd op branch `redesign/atelier`. De stylesheets zijn nu `app/src/design/components.css`, `atelier.css` en `app.css`, geladen vanuit `main.tsx`. De lagen `legacy`, `tokens.css`, `index.css`, `system.css`, `style.css` en `fjbc.css` bestaan niet meer. Kleur en typografie hieronder gelden nog.

Sinds 10 december 2026 volgt de app het Atelier-ontwerp uit "Asset manager UI" en de bijbehorende app-template. Atelier is opgebouwd uit productbladen (Volumen, rond by prado), een Bauhaus-affiche, een factuur en een objectbibliotheek. De tokens staan in `app/src/design/tokens.css`, de Atelier-onderdelen in `app/src/design/atelier.css` en de toepassing op de app in `app/src/design/app.css`. `app/src/design/index.css` laadt ze in die volgorde.

## Opbouw van de stylesheets

De V1-regels (`style.css`, `fjbc.css` en de oude `design/system.css`) staan in de cascade-laag `legacy`. Regels buiten een laag winnen altijd van een laag, ongeacht hun specificiteit. Daardoor bepalen `atelier.css` en `app.css` het beeld, en vullen de V1-regels alleen aan wat Atelier nog niet beschrijft. Nieuw werk komt in `app.css` en gebruikt alleen Atelier-tokens. Een V1-regel die niet meer nodig is, mag weg zodra het scherm in `app.css` staat.

## Kleur

Eén zwart en twee witten. Inkt is #161615 voor tekst, iconen, de primaire knop en gekozen items. Wit 1 (#ffffff) is de pagina, het zijmenu, velden, menu's en dialogen. Wit 2 (#f3f2ee) is het beeldvlak van een kaart, een paneel, een secundaire knop en de hover van een menu-item. De rest is inkt op lagere sterkte: 68 % voor waarden en onderschriften, 55 % voor sectielijnen en randen van vinkjes, 12 % voor haarlijnen, 40 % voor de achtergrond achter een dialoog. Er zijn geen statuskleuren: een toestand staat in woorden. Oranje (#d5593e) blijft alleen een markering in tekeningen en kaarten.

Contrast: inkt op beide witten 16 tegen 1, inkt 68 % 6,0 tegen 1 op wit en 5,6 tegen 1 op wit 2. Beide halen WCAG AA voor kleine tekst.

## Typografie

BDO Grotesk (300 tot 700) voor alles wat gelezen wordt, Geist Mono voor data: maten, aantallen, codes, archiefnummers en de kleine bovenregel (eyebrow). De stijlen zijn display 44, title 28 (paginatitel), heading 20, body 15, body-sm 13, label 13 medium, caption 12, numeric 13 mono en micro 11 mono in hoofdletters. Een scherm gebruikt in het hoofdvlak hoogstens drie maten.

## Ruimte en vorm

Ruimte volgt een raster van 4 px: 4, 8, 12, 16, 24, 32, 48, 64, 96. Pagina-marge 48 px, kolomafstand 24 px, kaartpadding 16 px. Knoppen en velden zijn 36 px hoog. Hoeken: 3 px voor knoppen, velden en tags, 8 px voor kaarten en menu's, 12 px voor dialogen. Alleen menu's en dialogen hebben een schaduw.

## Schil

Links staat het zijmenu van 240 px op wit: het beeldmerk (28 px hoog) met de naam Asset Library, het zoekveld (Ctrl K), Objecten met het aantal en de drie bibliotheken, dan Templates, Bronnen en Tools. Onderaan staan Mappen, Prullenbak en Instellingen. Een gekozen item krijgt een inktlijn van 1 px links en inkt als tekstkleur; de andere onderdelen staan in 68 % inkt. Rechts staat de pagina met een paginakop: eyebrow (micro), titel (28) en hoogstens vier icoonknoppen rechts. Onder de kop staan tekst-tabs per categorie of map, met het aantal rechts.

## Onderdelen

**Kaart.** Een beeldvlak van 4:3 op wit 2 met een hoek van 8 px, daaronder de naam (label) en de categorie (caption). Bij aanwijzen komt een ring van 1 px in 55 % inkt binnen het beeldvlak.

**Productblad.** Het detail van een object, bestand, materiaal of tool vult de pagina naast het zijmenu. Bovenaan een terugkoppeling ("← 3D objecten"), dan de titel met de acties rechts. Links het beeld, rechts de secties. Elke sectie opent met een sectielabel: een lijn in 55 % inkt, het label links en een notitie rechts. Daaronder een specificatietabel: label in inkt (medium), waarde in 68 % inkt, een haarlijn onder elke regel. Maten en nummers in Geist Mono.

**Knoppen.** De primaire knop is inkt met witte tekst en, als hij verder leidt, een pijl rechts. Eén per scherm. De secundaire knop is wit 2 zonder rand, met een ring bij aanwijzen. Een icoonknop is 36 x 36 zonder rand; ingedrukt is hij inkt. Een tekstactie is een onderstreept woord.

**Velden.** Wit 2 zonder rand, 36 px hoog, focus als inktlijn van 2 px op 2 px afstand. Vinkjes 16 px met een inktvulling.

**Menu en dialoog.** Wit, 8 px (menu) of 12 px (dialoog) hoek, de overlay-schaduw. Een dialoog staat op een achtergrond van 40 % inkt.

**Iconen.** Lijniconen op een raster van 20, lijndikte 1,5 px, ronde uiteinden, in de tekstkleur (`Glyph.tsx`).

## Regels voor nieuw werk

Gebruik alleen tokens uit `tokens.css`, geen losse kleuren of pixelmaten voor tekst. Gebruik de bestaande klassen voor paginakop (`PageHeader`), tabs (`at-tabs`), kaarten (`.object`), productblad (`sheet-*`, `technical-data`) en knoppen. Alle tekst in de interface is Nederlands en de app heet overal Asset Library.
