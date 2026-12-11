import { useState } from 'react';
import { Button, CtaPanel, IconButton, ObjectCard, Tabs } from '../components/atelier';
import { routes } from '../router';

type Obj = { name: string; meta: string; tab: string; art: string; href?: string };

const OBJECTS: Obj[] = [
  { name: 'Aspen Armchair AS10S', meta: 'Stoelen · Volumen', tab: 'Meubels', href: routes.object,
    art: 'M34 70 Q30 50 40 46 H80 Q90 50 86 70 Z M38 46 Q34 22 48 20 Q60 16 72 20 Q86 22 82 46 M48 20 V44 M60 18 V44 M72 20 V44 M44 70 V76 H76 V70' },
  { name: 'WF Res Coffee Table 05', meta: 'Tafels', tab: 'Meubels',
    art: 'M18 38 L62 20 L104 38 L60 56 Z M18 38 V42 L60 60 L104 42 V38 M22 44 V76 M58 60 V86 M100 44 V76 M62 24 V30 M22 66 L58 80 L100 66' },
  { name: 'WF Res Floor Lamp 02', meta: 'Verlichting', tab: 'Verlichting',
    art: 'M30 84 h24 M42 84 V34 Q42 10 70 10 Q90 10 96 22 M88 22 h16 l-4 8 h-8 z' },
  { name: 'WF Res Indoor Plant 03', meta: 'Planten', tab: 'Decoratie',
    art: 'M48 62 h24 l-3 22 h-18 z M60 62 V30 M60 44 Q44 40 40 24 Q56 26 60 40 M60 36 Q72 22 84 22 Q80 38 60 46 M60 30 Q56 16 62 6 Q70 16 60 30' },
  { name: 'Mandarin Sofa 3-zits', meta: 'Banken · Volumen', tab: 'Meubels',
    art: 'M10 40 Q10 30 22 30 H98 Q110 30 110 40 V62 H10 Z M10 50 H110 M60 30 V62 M18 62 V68 M102 62 V68' },
  { name: 'Empty floor box Ø60', meta: 'Installatie · rond', tab: 'Installatie',
    art: 'M42 16 H78 V28 H42 Z M44 28 V72 H76 V28 M50 72 V78 M70 72 V78 M52 34 V66 M60 34 V66 M68 34 V66' },
  { name: 'WF Res Books 02', meta: 'Decoratie', tab: 'Decoratie',
    art: 'M30 20 H40 V80 H30 Z M40 26 H50 V80 H40 Z M50 18 H58 V80 H50 Z M58 30 H68 V80 H58 Z M70 34 L80 30 L96 76 L86 80 Z M24 80 H100' },
  { name: 'Pendel Linea 120', meta: 'Verlichting', tab: 'Verlichting',
    art: 'M40 4 V40 M80 4 V40 M20 40 H100 V48 H20 Z M30 48 L26 70 M90 48 L94 70' },
];

const TABS = ['Alle', 'Meubels', 'Verlichting', 'Decoratie', 'Installatie'];

export function Objects() {
  const [tab, setTab] = useState('Alle');
  const shown = OBJECTS.filter((o) => tab === 'Alle' || o.tab === tab);
  return (
    <>
      <header className="at-header g-head">
        <div>
          <span className="at-header-eyebrow">Bibliotheek</span>
          <h1 className="at-header-title">3D objecten</h1>
        </div>
        <div className="at-header-actions">
          <IconButton icon="refresh" label="Vernieuwen" />
          <IconButton icon="plus-circle" label="Object toevoegen" />
          <IconButton icon="grid" label="Rasterweergave" aria-pressed="true" />
          <IconButton icon="sliders" label="Filters" />
        </div>
      </header>
      <div className="g-bar">
        <div style={{ flex: '1 1 480px', minWidth: 0 }}>
          <Tabs items={TABS} value={tab} onChange={setTab} />
        </div>
        <span className="caption" style={{ color: 'var(--ink-muted)', paddingBottom: 'var(--space-3)' }}>
          {shown.length} {shown.length === 1 ? 'object' : 'objecten'} · laatst bijgewerkt 10 dec 2026
        </span>
      </div>
      <div className="g-body">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 'var(--space-8) var(--space-6)' }}>
          {shown.map((o) => (
            <ObjectCard key={o.name} name={o.name} meta={o.meta} href={o.href}>
              <svg className="at-card-art" viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true"><path d={o.art} /></svg>
            </ObjectCard>
          ))}
        </div>
        <div style={{ marginTop: 'var(--space-12)', maxWidth: 440 }}>
          <CtaPanel title="Mist er een object?" className="cta-clear" action={<Button variant="primary" size="sm">Object aanvragen</Button>} />
        </div>
      </div>
    </>
  );
}
