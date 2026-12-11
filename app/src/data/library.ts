/** Sample documents for the reader. Each paragraph is a list of sentences, so a sentence can be marked on its own. */
export type DocPage = { title: string; paras: string[][] };
export type Doc = { id: string; title: string; kind: 'EPUB' | 'PDF'; pages: DocPage[] };

export const LIBRARY: Doc[] = [
  { id: 'licht', title: 'Licht en materiaal', kind: 'EPUB', pages: [
    { title: '1. Noorderlicht', paras: [
      ['Een atelier op het noorden krijgt de hele dag hetzelfde licht.', 'Er valt geen direct zonlicht binnen, dus er zijn geen harde schaduwen en geen verblinding op het werkblad.', 'Schilders en tekenaars kozen daarom eeuwenlang voor deze oriëntatie.'],
      ['De kleur van noorderlicht is koeler dan die van zuiderlicht.', 'Witte wanden ogen daardoor lichtgrijs, en warme materialen zoals eiken of baksteen worden juist belangrijker in de ruimte.'],
      ['Een daklicht op het noorden, zoals bij een sheddak, geeft het meest gelijkmatige licht.', 'De glasstrook staat dan schuin en kijkt weg van de zon.'],
    ] },
    { title: '2. Materiaal onder licht', paras: [
      ['Materiaal leest pas goed bij strijklicht.', 'Licht dat bijna evenwijdig langs een wand valt, laat elke oneffenheid zien: de voeg in metselwerk, de draad van gezaagd hout, de korrel van een gietvloer.'],
      ['Geolied eiken krijgt na een paar jaar een honingkleur.', 'Onbehandeld eiken vergrijst buiten tot zilver.', 'Dezelfde soort hout geeft dus twee totaal verschillende ruimtes, afhankelijk van afwerking en licht.'],
      ['Het is verstandig om materialen altijd te bemonsteren op de plek zelf, op het tijdstip dat de ruimte het meest gebruikt wordt.'],
    ] },
    { title: '3. Donker als ontwerpmiddel', paras: [
      ['Een gang die donkerder is dan de kamer erachter, maakt die kamer groter.', 'Het oog past zich aan op de donkere ruimte en ervaart de volgende ruimte daarna als lichter en ruimer.'],
      ['Een lage, donkere entree voor een hoge, lichte ruimte is daarom een van de oudste middelen in de architectuur.'],
    ] },
  ] },
  { id: 'toel', title: 'DO toelichting Bloemendaal', kind: 'PDF', pages: [
    { title: 'Uitgangspunten', paras: [
      ['De woning heeft bouwjaar 1932 en is een gemeentelijk monument.', 'De voorgevel en de kap blijven ongewijzigd.', 'Alle ingrepen vinden plaats aan de achterzijde en in het interieur.'],
    ] },
    { title: 'Constructie', paras: [
      ['De bestaande houten balklaag op de eerste verdieping is gecontroleerd door de constructeur.', 'De doorbuiging valt binnen de norm bij het huidige gebruik.', 'Voor de nieuwe badkamer is een extra raveling nodig onder de douchevloer.'],
      ['De nieuwe aanbouw krijgt een fundering op staal.', 'Het sonderingsrapport moet nog worden aangeleverd voordat de fundering definitief wordt berekend.'],
    ] },
    { title: 'Installaties', paras: [
      ['De woning gaat van het gas af.', 'Een lucht-water warmtepomp komt in de berging, met vloerverwarming in de aanbouw en lage-temperatuurradiatoren in de bestaande kamers.'],
      ['Ventilatie volgt systeem C met vraaggestuurde afzuiging in keuken, badkamer en toilet.'],
    ] },
  ] },
];
