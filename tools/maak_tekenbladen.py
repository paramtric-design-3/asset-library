"""Maakt de FJBC-tekenbladen A0 tot en met A4 (liggend) als PDF met invulbare velden.

Elk formaat krijgt twee varianten: een leeg tekenblad en een blad met inhoudsopgave (tekeningenlijst).
Het titelblok staat in een smalle kolom rechts: woordmerk, bureau, projectomschrijving, situatie met
noordpijl, opmerkingen, revisies, projectgegevens en het tekeningnummer in een zwart vak.

Kleuren en lettertypen komen uit het FJBC-designsysteem (app/src/fjbc.css). Lijnen volgen de
FJBC-lijnstandaard: 0,30 mm voor kader en vakgrenzen, 0,13 mm voor overige lijnen en 0,09 mm in grijs
(147, 149, 152) voor ondergeschikte lijnen zoals rijscheidingen. Het papier is wit, zodat
een afdruk geen grijze vlakken krijgt. BDO Grotesk en Geist Mono worden uit de woff2-bestanden van de
app omgezet en ingesloten. Invulbare velden gebruiken Helvetica, omdat PDF-lezers ingevulde tekst
alleen betrouwbaar met de standaardletters tonen.

Gebruik:  pip install reportlab fonttools brotli
          python tools/maak_tekenbladen.py [uitvoermap]
"""
import os
import sys
import tempfile

from fontTools.ttLib import TTFont as FTFont
from reportlab.lib.colors import Color, white
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

HIER = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.join(HIER, "..", "app", "src", "fonts")
UIT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HIER, "..", "templatecollectie", "Tekenbladen")

# FJBC-tokens
INKT = Color(19 / 255, 19 / 255, 19 / 255)
INKT_70 = Color(89 / 255, 89 / 255, 89 / 255)
INKT_50 = Color(126 / 255, 126 / 255, 126 / 255)
INKT_15 = Color(201 / 255, 201 / 255, 201 / 255)
ACCENT = Color(213 / 255, 89 / 255, 62 / 255)
GRIJS = Color(147 / 255, 149 / 255, 152 / 255)  # ondergeschikte lijnen en arceringen
# FJBC-lijnstandaard: drie diktes in mm.
HOOFD, OVERIG, FIJN = 0.30, 0.13, 0.09
LEEG = Color(1, 1, 1, alpha=0)

# Formaat: (breedte, hoogte) liggend in mm, kolombreedte in mm, schaal voor tekst en vaste hoogtes.
FORMATEN = {
    "A0": ((1189, 841), 84, 1.2),
    "A1": ((841, 594), 72, 1.0),
    "A2": ((594, 420), 64, 0.88),
    "A3": ((420, 297), 58, 0.74),
    "A4": ((297, 210), 54, 0.62),
}
MARGE = 10  # mm rondom
REVISIES = 4


def letters():
    """Zet de woff2-letters om naar ttf en registreer ze bij reportlab."""
    tmp = tempfile.mkdtemp()
    for naam, bestand in (
        ("BDO", "BDOGrotesk-Regular"),
        ("BDO-M", "BDOGrotesk-Medium"),
        ("Mono", "GeistMono-Regular"),
        ("Mono-M", "GeistMono-Medium"),
    ):
        f = FTFont(os.path.join(FONTS, bestand + ".woff2"))
        f.flavor = None
        pad = os.path.join(tmp, bestand + ".ttf")
        f.save(pad)
        pdfmetrics.registerFont(TTFont(naam, pad))


class Blad:
    def __init__(self, c, formaat, inhoud, waarden=None):
        self.waarden = waarden or {}
        (self.W, self.H), self.kb, self.s = FORMATEN[formaat]
        self.c, self.formaat, self.inhoud = c, formaat, inhoud
        self.p = 2.6 * self.s  # binnenmarge in de kolom
        self.x0 = self.W - MARGE - self.kb  # linkerkant titelkolom
        self.x1 = self.W - MARGE

    # Hulpfuncties in mm ---------------------------------------------------
    def lijn(self, x1, y1, x2, y2, dikte=OVERIG, kleur=INKT):
        c = self.c
        c.setStrokeColor(kleur)
        c.setLineWidth(dikte * mm)
        c.line(x1 * mm, y1 * mm, x2 * mm, y2 * mm)

    def rechthoek(self, x, y, b, h, dikte=OVERIG, kleur=INKT, vul=None):
        c = self.c
        c.setStrokeColor(kleur)
        c.setLineWidth(dikte * mm)
        if vul is not None:
            c.setFillColor(vul)
        c.rect(x * mm, y * mm, b * mm, h * mm, stroke=1 if dikte else 0, fill=1 if vul is not None else 0)

    def tekst(self, x, y, t, font="BDO", pt=6.5, kleur=INKT, rechts=False):
        c = self.c
        c.setFillColor(kleur)
        c.setFont(font, pt * self.s)
        if rechts:
            c.drawRightString(x * mm, y * mm, t)
        else:
            c.drawString(x * mm, y * mm, t)

    def label(self, x, y, t):
        self.tekst(x, y, t.upper(), "BDO-M", 5.2, INKT_70)

    def veld(self, naam, x, y, b, h, pt=7, meer=False, kleur=INKT, rechts=False, tip=None):
        flags = "multiline" if meer else ""
        self.c.acroForm.textfield(
            name=naam, tooltip=tip or naam, x=x * mm, y=y * mm, width=b * mm, height=h * mm,
            fontName="Helvetica", fontSize=pt * self.s, borderWidth=0, borderColor=LEEG,
            fillColor=LEEG, textColor=kleur, fieldFlags=flags, forceBorder=False,
            value=self.waarden.get(naam, ""),
        )

    # Onderdelen ------------------------------------------------------------
    def kader(self):
        self.rechthoek(MARGE, MARGE, self.W - 2 * MARGE, self.H - 2 * MARGE, dikte=HOOFD)
        self.lijn(self.x0, MARGE, self.x0, self.H - MARGE, dikte=HOOFD)
        # Centreermerken op de middens van de zijden, buiten het kader.
        for x, y, dx, dy in (
            (self.W / 2, 0, 0, 1), (self.W / 2, self.H, 0, -1), (0, self.H / 2, 1, 0), (self.W, self.H / 2, -1, 0)
        ):
            self.lijn(x + dx * 3, y + dy * 3, x + dx * MARGE, y + dy * MARGE, dikte=OVERIG)

    def scheiding(self, y):
        self.lijn(self.x0, y, self.x1, y, dikte=HOOFD, kleur=INKT)

    def kolom(self):
        s, p, x, b = self.s, self.p, self.x0 + self.p, self.kb - 2 * self.p
        top = self.H - MARGE
        onder = MARGE

        # Tekeningnummer in zwart vak, onderaan.
        hz = 22 * s
        self.rechthoek(self.x0, onder, self.kb, hz, dikte=0, vul=INKT)
        self.tekst(x, onder + hz - p - 1.8 * s, "TEKENINGNUMMER", "BDO-M", 5.2, Color(1, 1, 1, alpha=0.7))
        self.veld("tekeningnummer", x, onder + p * 0.6, b, hz - 2 * p - 1.8 * s, pt=26, kleur=white,
                  tip="Tekeningnummer, bijvoorbeeld N001")
        y = onder + hz

        # Projectgegevens als rijen label | veld.
        rijen = [
            ("Projectnummer", "projectnummer"), ("Opdrachtgever", "opdrachtgever"), ("Project", "project"),
            ("Tekening", "tekening"), ("Locatie", "locatie"), ("Fase", "fase"), ("Getekend", "getekend"),
            ("Gecontroleerd", "gecontroleerd"), ("Datum", "datum"), ("Schaal", "schaal"),
        ]
        rh = 5.6 * s
        lb = 21 * s
        for i, (lab, naam) in enumerate(reversed(rijen)):
            ry = y + i * rh
            if i:
                self.lijn(x, ry, self.x1 - p, ry, dikte=FIJN, kleur=GRIJS)
            self.label(x, ry + 1.9 * s, lab)
            self.veld(naam, x + lb, ry + 0.1 * s, b - lb, rh - 1 * s, pt=6.8)
        y += len(rijen) * rh
        # Formaat staat vast per blad.
        self.lijn(x, y, self.x1 - p, y, dikte=FIJN, kleur=GRIJS)
        self.label(x, y + 1.9 * s, "Formaat")
        self.tekst(x + lb + 0.6 * s, y + 1.9 * s, self.formaat + " liggend", "Mono", 6.2)
        y += rh
        self.scheiding(y + p * 0.4)
        y += p * 0.4

        # Revisies.
        rvh = 4.8 * s
        kol = [(0, "Rev"), (7 * s, "Datum"), (21 * s, "Omschrijving"), (b - 7 * s, "Get.")]
        for i in range(REVISIES):
            ry = y + p * 0.6 + i * rvh
            self.lijn(x, ry, self.x1 - p, ry, dikte=FIJN, kleur=GRIJS)
            n = REVISIES - i
            grenzen = [k[0] for k in kol] + [b]
            for j, (kx, kn) in enumerate(kol):
                self.veld(f"revisie_{n}_{kn.lower().strip('.')}", x + kx, ry + 0.4 * s,
                          grenzen[j + 1] - kx - 0.6 * s, rvh - 0.8 * s, pt=6)
        hy = y + p * 0.6 + REVISIES * rvh
        self.lijn(x, hy, self.x1 - p, hy, dikte=OVERIG, kleur=INKT)
        for kx, kn in kol:
            self.label(x + kx, hy + 1.6 * s, kn)
        self.label(x, hy + 1.6 * s + 4.6 * s, "Revisies")
        y = hy + 1.6 * s + 4.6 * s + 3.2 * s
        self.scheiding(y)
        ondergrens = y

        # Bovenkant: woordmerk en bureaugegevens.
        y = top - p
        mh = 9 * s
        self.rechthoek(x, y - mh, mh * 0.42, mh, dikte=0, vul=ACCENT)
        self.tekst(x + mh * 0.42 + 2 * s, y - mh + 0.8 * s, "FJBC", "BDO-M", 25)
        y -= mh + p
        bh = 13 * s
        self.veld("bureau", x, y - bh, b, bh, pt=6, meer=True,
                  tip="Bureaugegevens: naam, adres, telefoon, e-mail, website")
        y -= bh + p * 0.6
        self.scheiding(y)

        # Projectomschrijving.
        y -= p + 1.8 * s
        self.label(x, y, "Projectomschrijving")
        ph = 14 * s
        self.veld("projectomschrijving", x, y - ph - 1 * s, b, ph, pt=6, meer=True)
        y -= ph + 1 * s + p * 0.6
        self.scheiding(y)

        # Situatie met noordpijl, en opmerkingen: verdelen de resterende ruimte.
        rest = y - ondergrens
        sit = rest * 0.48
        y -= p + 1.8 * s
        self.label(x, y, "Situatie")
        self.noordpijl(self.x1 - p - 3.2 * s, y + 0.4 * s, 3.2 * s)
        vak_top = y - 5.2 * s
        vak_h = sit - (p + 1.8 * s) - 5.2 * s - p
        self.rechthoek(x, vak_top - vak_h, b, vak_h, dikte=OVERIG, kleur=INKT)
        self.veld("situatie", x + 1 * s, vak_top - vak_h + 1 * s, b - 2 * s, vak_h - 2 * s, pt=6, meer=True,
                  tip="Situatie: plaats hier een kaartuitsnede of tekst")
        y = vak_top - vak_h - p
        self.scheiding(y)
        y -= p + 1.8 * s
        self.label(x, y, "Opmerkingen")
        oh = y - 1 * s - ondergrens - p
        self.veld("opmerkingen", x, ondergrens + p, b, oh, pt=6, meer=True)

    def noordpijl(self, cx, cy, r):
        c = self.c
        cy = cy - r + 1.4 * self.s
        c.setStrokeColor(INKT)
        c.setLineWidth(OVERIG * mm)
        c.circle(cx * mm, cy * mm, r * mm, stroke=1, fill=0)
        p = c.beginPath()
        p.moveTo(cx * mm, (cy + r * 0.82) * mm)
        p.lineTo((cx + r * 0.38) * mm, (cy - r * 0.55) * mm)
        p.lineTo(cx * mm, (cy - r * 0.25) * mm)
        p.close()
        c.setFillColor(INKT)
        c.drawPath(p, stroke=0, fill=1)
        p = c.beginPath()
        p.moveTo(cx * mm, (cy + r * 0.82) * mm)
        p.lineTo((cx - r * 0.38) * mm, (cy - r * 0.55) * mm)
        p.lineTo(cx * mm, (cy - r * 0.25) * mm)
        p.close()
        c.drawPath(p, stroke=1, fill=0)
        self.tekst(cx - r - 3.2 * self.s, cy - 0.7 * self.s, "N", "BDO-M", 5.5)

    def inhoudsopgave(self):
        """Tekeningenlijst linksboven in het tekenvlak."""
        s = self.s
        x = MARGE + 8 * s
        y = self.H - MARGE - 10 * s
        self.tekst(x, y, "INHOUDSOPGAVE", "BDO-M", 8)
        y -= 6 * s
        kol = [(0, "Nr."), (14 * s, "Titel"), (96 * s, "Schaal"), (114 * s, "Formaat"), (130 * s, "Rev")]
        breedte = 140 * s
        for kx, kn in kol:
            self.label(x + kx, y, kn)
        y -= 1.6 * s
        self.lijn(x, y, x + breedte, y, dikte=OVERIG, kleur=INKT)
        rh = 4.6 * s
        beschikbaar = y - (MARGE + 10 * s)
        n = min(60, int(beschikbaar / rh))
        grenzen = [k[0] for k in kol] + [breedte]
        for i in range(n):
            ry = y - (i + 1) * rh
            for j, (kx, kn) in enumerate(kol):
                self.veld(f"lijst_{i + 1:02d}_{kn.lower().strip('.')}", x + kx, ry + 0.4 * s,
                          grenzen[j + 1] - kx - 0.8 * s, rh - 0.8 * s, pt=6.2)
            self.lijn(x, ry, x + breedte, ry, dikte=FIJN, kleur=GRIJS)

    def maak(self):
        self.kader()
        self.kolom()
        if self.inhoud:
            self.inhoudsopgave()


VOORBEELD = {
    "tekeningnummer": "N001", "bureau": "FJBC\nStraatnaam 1, 1234 AB Plaats\ninfo@voorbeeld.nl",
    "projectomschrijving": "Verbouwing woning, tweede verdieping en nieuwe dakopbouw.",
    "projectnummer": "2026-014", "opdrachtgever": "Opdrachtgever", "project": "Woning Voorbeeldstraat",
    "tekening": "Inhoudsopgave", "locatie": "Plaats", "fase": "Ontwerp", "getekend": "FC",
    "gecontroleerd": "FC", "datum": "07-12-2026", "schaal": "1:100",
    "revisie_1_rev": "A", "revisie_1_datum": "07-12-26", "revisie_1_omschrijving": "Eerste uitgave", "revisie_1_get": "FC",
    "opmerkingen": "Maten in mm, tenzij anders vermeld.\nMaten controleren op de bouw.",
}
for i, (t, sch) in enumerate([("Inhoudsopgave", "-"), ("Situatie", "1:500"), ("Begane grond", "1:100"),
                               ("Eerste verdieping", "1:100"), ("Tweede verdieping", "1:100"),
                               ("Doorsneden", "1:50"), ("Gevels", "1:100"), ("Details", "1:5")], 1):
    VOORBEELD.update({f"lijst_{i:02d}_nr": f"N{i:03d}", f"lijst_{i:02d}_titel": t,
                      f"lijst_{i:02d}_schaal": sch, f"lijst_{i:02d}_formaat": "A1", f"lijst_{i:02d}_rev": "A"})


def bestand(formaat, inhoud, waarden=None, pad=None):
    naam = f"FJBC tekenblad {formaat}" + (" inhoudsopgave" if inhoud else "")
    pad = pad or os.path.join(UIT, naam + ".pdf")
    (w, h), _, _ = FORMATEN[formaat]
    c = canvas.Canvas(pad, pagesize=(w * mm, h * mm))
    c.setTitle(naam)
    c.setAuthor("FJBC")
    c.setSubject(f"Tekenblad {formaat} liggend met titelblok in FJBC-huisstijl")
    Blad(c, formaat, inhoud, waarden).maak()
    c.showPage()
    c.save()
    return pad


if __name__ == "__main__":
    letters()
    if "--voorbeeld" in sys.argv:
        # Ingevuld A1-blad met inhoudsopgave, voor een voorbeeldafbeelding (pdftoppm -png).
        print(bestand("A1", True, VOORBEELD, sys.argv[-1]))
        sys.exit()
    os.makedirs(UIT, exist_ok=True)
    for f in FORMATEN:
        for inhoud in (False, True):
            print(bestand(f, inhoud))
