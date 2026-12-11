import { Button, SectionLabel, SpecTable, Swatch, Tabs } from '../components/atelier';
import { routes } from '../router';

const SPECS: Array<[string, string]> = [
  ['Structuur', 'Massief hout, multiplex'],
  ['Vering', 'Elastische singels'],
  ['Zitting en rug', 'HR-schuim, polyester vulling'],
  ['Draaivoet H 5 cm', 'Massief hout, zwart RAL 9005, siliconen doppen'],
  ['Bekleding', 'Stof, 14 kwaliteiten'],
  ['Certificering', 'FSC, hout uit gecontroleerde bron'],
];

const DIMS: Array<[string, string]> = [
  ['Breedte × diepte × hoogte', '80 × 83 × 68'],
  ['Zithoogte', '40'],
  ['Zitdiepte', '57'],
  ['Draaihoek', '360°'],
];

const VIEWS = [
  { caption: 'Zijaanzicht', svg: <><path d="M20 76 H80 V50 H20 Z M58 50 Q56 22 70 20 Q84 22 80 50 M10 50 H14 M10 76 H14 M12 50 V76" /><text x="4" y="66" fontSize="6" fill="var(--ink-muted)" stroke="none">40</text></> },
  { caption: 'Vooraanzicht', svg: <><path d="M18 76 H82 V52 H18 Z M22 52 Q18 24 34 22 Q50 18 66 22 Q82 24 78 52 M38 22 V50 M50 20 V50 M62 22 V50 M18 88 H82 M18 85 V91 M82 85 V91" /><text x="46" y="96" fontSize="6" fill="var(--ink-muted)" stroke="none">80</text></> },
  { caption: 'Bovenaanzicht · Ø72 voet', svg: <><circle cx="50" cy="54" r="30" /><path d="M24 40 Q30 18 50 16 Q70 18 76 40 M36 22 Q40 34 38 44 M64 22 Q60 34 62 44" /><circle cx="50" cy="54" r="22" strokeDasharray="2 2" /></> },
];

export function ObjectDetail() {
  return (
    <>
      <header className="at-header g-head">
        <div>
          <a href={routes.objects} className="at-header-eyebrow" style={{ textDecoration: 'none', color: 'var(--ink-muted)' }}>← 3D objecten</a>
          <h1 className="at-header-title">Aspen <span style={{ color: 'var(--ink-muted)' }}>Armchair AS10S</span></h1>
        </div>
        <div className="at-header-actions" style={{ gap: 'var(--space-2)' }}>
          <Button variant="ghost" className="pdf-btn" icon="download">Productblad pdf</Button>
          <Button variant="primary">Toevoegen aan project</Button>
        </div>
      </header>
      <div className="g-body">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-12)' }}>
          <section style={{ flex: '1 1 420px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
            <div style={{ aspectRatio: '4 / 3', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 'var(--radius-md)', background: 'var(--surface-000)' }}>
              <svg viewBox="0 0 160 120" width="60%" fill="none" stroke="var(--ink)" strokeWidth="0.8" role="img" aria-label="Lijntekening Aspen fauteuil">
                <path d="M44 92 Q38 66 52 60 H108 Q122 66 116 92 Z M48 60 Q42 28 62 24 Q80 18 98 24 Q118 28 112 60 M62 24 V58 M80 21 V58 M98 24 V58 M54 92 V100 H106 V92" />
              </svg>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 'var(--space-4)' }}>
              {VIEWS.map((v) => (
                <figure key={v.caption} style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                  <div style={{ aspectRatio: '1', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--surface-000)' }}>
                    <svg viewBox="0 0 100 100" width="70%" fill="none" stroke="var(--ink)" strokeWidth="0.8" aria-hidden="true">{v.svg}</svg>
                  </div>
                  <figcaption className="caption" style={{ color: 'var(--ink-muted)' }}>{v.caption}</figcaption>
                </figure>
              ))}
            </div>
          </section>

          <section style={{ flex: '1 1 420px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
            <Tabs items={['Overzicht', 'Specificaties', 'Materialen', 'Documenten']} defaultValue="Specificaties" />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
              <span className="label">Op voorraad</span>
              <span className="caption" style={{ color: 'var(--ink-muted)' }}>· levertijd 6–8 weken</span>
            </div>
            <SpecTable rows={SPECS} />
            <div>
              <SectionLabel aside="3 van 14">Voorgestelde stoffen</SectionLabel>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-4)', marginTop: 'var(--space-2)' }}>
                <Swatch material="linen" name="Volumen 900" code="Orsetto 01/1" />
                <Swatch material="walnut" name="Volumen 700" code="Mazurka 11" />
                <Swatch material="navy" name="Volumen 700" code="Yoredale 35" />
              </div>
            </div>
            <div>
              <SectionLabel aside="cm">Afmetingen</SectionLabel>
              <SpecTable compact rows={DIMS} />
            </div>
            <p className="caption" style={{ margin: 0, color: 'var(--ink-muted)' }}>Maten in centimeters. Kleuren op scherm zijn indicatief; vraag een stofstaal aan voor de definitieve keuze.</p>
          </section>
        </div>
      </div>
    </>
  );
}
