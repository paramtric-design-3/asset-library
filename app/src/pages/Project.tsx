import { Button, Checkbox, Input, SectionLabel, Select, Tabs } from '../components/atelier';

const PHASES = ['Schetsontwerp', 'Voorlopig ontwerp', 'Definitief ontwerp', 'Technisch ontwerp', 'Uitvoering'];

/** Project settings: one form, fields aligned left on their labels, a thin line under each field. */
export function Project() {
  return (
    <>
      <header className="at-header g-head">
        <div>
          <span className="at-header-eyebrow">Projecten</span>
          <h1 className="at-header-title">Woning Bloemendaal</h1>
        </div>
        <div className="at-header-actions" style={{ gap: 'var(--space-2)' }}>
          <Button variant="ghost" className="pdf-btn">Annuleren</Button>
          <Button variant="primary">Opslaan</Button>
        </div>
      </header>
      <div className="g-bar">
        <div style={{ flex: '1 1 auto', minWidth: 0 }}>
          <Tabs items={['Algemeen', 'Documenten']} defaultValue="Algemeen" />
        </div>
      </div>
      <div className="g-body">
        <form className="project-form" onSubmit={(e) => e.preventDefault()}>
          <section className="project-section">
            <div className="project-grid project-grid-2">
              <div className="at-field">
                <label className="at-field-label" htmlFor="f-name">Projectnaam</label>
                <Input id="f-name" defaultValue="Woning Bloemendaal" />
                <span className="at-field-hint">Zoals op de tekeningen.</span>
              </div>
              <div className="at-field">
                <label className="at-field-label" htmlFor="f-client">Opdrachtgever</label>
                <Input id="f-client" placeholder="Naam of bedrijf" />
              </div>
              <div className="at-field">
                <label className="at-field-label" htmlFor="f-addr">Adres</label>
                <Input id="f-addr" placeholder="Straat, huisnummer, plaats" />
              </div>
              <div className="at-field">
                <label className="at-field-label" htmlFor="f-phase">Fase</label>
                <Select id="f-phase" options={PHASES} defaultValue="Definitief ontwerp" />
              </div>
            </div>
          </section>

          <section className="project-section">
            <SectionLabel>Bouwkundige gegevens</SectionLabel>
            <div className="project-grid project-grid-3">
              <div className="at-field">
                <label className="at-field-label" htmlFor="f-year">Bouwjaar</label>
                <Input id="f-year" defaultValue="1932" inputMode="numeric" />
              </div>
              <div className="at-field">
                <label className="at-field-label" htmlFor="f-area">Gebruiksoppervlakte</label>
                <Input id="f-area" defaultValue="164" suffix="m²" inputMode="decimal" />
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
              <Checkbox label="Rijksmonument, vergunning nodig" defaultChecked />
              <Checkbox label="Asbestinventarisatie aanwezig" />
            </div>
          </section>

          <section className="project-section">
            <SectionLabel>Notities</SectionLabel>
            <div className="at-field">
              <label className="at-field-label" htmlFor="f-notes">Uitgangspunten</label>
              <textarea id="f-notes" className="at-textarea" placeholder="Wensen, randvoorwaarden en afspraken" />
            </div>
          </section>
        </form>
      </div>
    </>
  );
}
