/* Atelier components: a TypeScript port of the Atelier design system bundle.
   The styles live in design/components.css; every value there is a token. */
import {
  Children, cloneElement, isValidElement, useId, useState,
  type AnchorHTMLAttributes, type ButtonHTMLAttributes, type InputHTMLAttributes,
  type ReactElement, type ReactNode, type SelectHTMLAttributes,
} from 'react';

const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

const PATHS: Record<string, string[]> = {
  search: ['M9 15.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z', 'M13.8 13.8l3.7 3.7'],
  plus: ['M10 4v12', 'M4 10h12'],
  'plus-circle': ['M10 17.5a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15z', 'M10 6.8v6.4', 'M6.8 10h6.4'],
  refresh: ['M16.5 10a6.5 6.5 0 1 1-1.9-4.6', 'M16.5 3.5v3.5H13'],
  grid: ['M3.5 3.5h5v5h-5z', 'M11.5 3.5h5v5h-5z', 'M3.5 11.5h5v5h-5z', 'M11.5 11.5h5v5h-5z'],
  list: ['M3.5 5h13', 'M3.5 10h13', 'M3.5 15h13'],
  sliders: ['M5 3v14', 'M10 3v14', 'M15 3v14', 'M3.5 7h3', 'M8.5 13h3', 'M13.5 8.5h3'],
  'arrow-right': ['M4 10h12', 'M11.5 5.5L16 10l-4.5 4.5'],
  'arrow-left': ['M16 10H4', 'M8.5 5.5L4 10l4.5 4.5'],
  'chevron-down': ['M5.5 8l4.5 4.5L14.5 8'],
  'chevron-right': ['M8 5.5l4.5 4.5L8 14.5'],
  close: ['M5 5l10 10', 'M15 5L5 15'],
  check: ['M4.5 10.5l3.5 3.5 7.5-8'],
  download: ['M10 3.5v9', 'M6 9l4 4 4-4', 'M4 16.5h12'],
  more: ['M4.5 10h.01', 'M10 10h.01', 'M15.5 10h.01'],
  folder: ['M2.5 5.5a1 1 0 0 1 1-1h4l1.5 2h7.5a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1z'],
  cube: ['M10 2.5l6.5 3.75v7.5L10 17.5l-6.5-3.75v-7.5z', 'M3.5 6.25L10 10l6.5-3.75', 'M10 10v7.5'],
  layers: ['M10 3l7 3.5-7 3.5-7-3.5z', 'M3 10l7 3.5 7-3.5', 'M3 13.5L10 17l7-3.5'],
  settings: ['M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', 'M10 2.5v2', 'M10 15.5v2', 'M2.5 10h2', 'M15.5 10h2', 'M4.7 4.7l1.4 1.4', 'M13.9 13.9l1.4 1.4', 'M4.7 15.3l1.4-1.4', 'M13.9 6.1l1.4-1.4'],
  file: ['M5 2.5h6.5L15 6v11.5H5z', 'M11.5 2.5V6H15'],
  user: ['M10 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M4 17c.8-3 3.2-4.5 6-4.5s5.2 1.5 6 4.5'],
};
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, strokeWidth = 1.5, className, label }: { name: IconName; size?: number; strokeWidth?: number; className?: string; label?: string }) {
  const d = PATHS[name] || PATHS.more;
  return (
    <svg className={cx('at-icon', className)} width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden={label ? undefined : true} role={label ? 'img' : undefined} aria-label={label}>
      {d.map((x, i) => <path key={i} d={x} />)}
    </svg>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost'; size?: 'md' | 'sm'; icon?: IconName; iconRight?: IconName | null; block?: boolean;
};
export function Button({ variant = 'secondary', size = 'md', icon, iconRight, block, className, children, type = 'button', ...rest }: ButtonProps) {
  const right = iconRight === undefined && variant === 'primary' ? 'arrow-right' : iconRight;
  return (
    <button type={type} className={cx('at-btn', 'at-btn-' + variant, size === 'sm' && 'at-btn-sm', block && 'at-btn-block', className)} {...rest}>
      {icon ? <Icon name={icon} size={size === 'sm' ? 16 : 18} /> : null}
      {children}
      {right ? <Icon name={right} size={size === 'sm' ? 14 : 16} /> : null}
    </button>
  );
}

export function IconButton({ icon, label, variant, size, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string; variant?: 'outline'; size?: 'sm' }) {
  return (
    <button type="button" aria-label={label} title={label}
      className={cx('at-iconbtn', variant === 'outline' && 'at-iconbtn-outline', size === 'sm' && 'at-iconbtn-sm', className)} {...rest}>
      <Icon name={icon} size={size === 'sm' ? 16 : 20} />
    </button>
  );
}

export function Input({ icon, invalid, className, suffix, ...rest }: InputHTMLAttributes<HTMLInputElement> & { icon?: IconName; invalid?: boolean; suffix?: string }) {
  return (
    <div className={cx('at-input', invalid && 'at-input-invalid', className)}>
      {icon ? <Icon name={icon} size={16} /> : null}
      <input aria-invalid={invalid ? true : undefined} {...rest} />
      {suffix ? <span className="at-field-hint">{suffix}</span> : null}
    </div>
  );
}

export function Select({ options, className, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { options: Array<string | { value: string; label: string }> }) {
  return (
    <div className={cx('at-input', className)}>
      <select {...rest}>
        {options.map((o) => {
          const v = typeof o === 'string' ? o : o.value;
          return <option key={v} value={v}>{typeof o === 'string' ? o : o.label}</option>;
        })}
      </select>
      <Icon name="chevron-down" size={16} />
    </div>
  );
}

export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string; children: ReactElement<{ id?: string; invalid?: boolean }>; className?: string }) {
  const id = useId();
  const child = isValidElement(children) ? cloneElement(children, { id, invalid: !!error }) : Children.only(children);
  return (
    <div className={cx('at-field', className)}>
      <label className="at-field-label" htmlFor={id}>{label}</label>
      {child}
      {error ? <span className="at-field-error">{error}</span> : hint ? <span className="at-field-hint">{hint}</span> : null}
    </div>
  );
}

export function Checkbox({ label, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label className={cx('at-check', className)}><input type="checkbox" {...rest} />{label}</label>;
}

export function Toggle({ label, checked, defaultChecked, onChange, disabled, className }: { label: string; checked?: boolean; defaultChecked?: boolean; onChange?: (on: boolean) => void; disabled?: boolean; className?: string }) {
  const [own, setOwn] = useState(!!defaultChecked);
  const on = checked !== undefined ? checked : own;
  return (
    <label className={cx('at-toggle', className)}>
      <button type="button" role="switch" aria-checked={on} disabled={disabled}
        onClick={() => { if (checked === undefined) setOwn(!on); onChange?.(!on); }} />
      {label}
    </label>
  );
}

export function Tabs({ items, value, defaultValue, onChange, className }: { items: string[]; value?: string; defaultValue?: string; onChange?: (v: string) => void; className?: string }) {
  const [own, setOwn] = useState(defaultValue || items[0]);
  const cur = value !== undefined ? value : own;
  return (
    <div className={cx('at-tabs', className)} role="tablist">
      {items.map((v) => (
        <button key={v} type="button" role="tab" className="at-tab" aria-selected={v === cur} onClick={() => { setOwn(v); onChange?.(v); }}>{v}</button>
      ))}
    </div>
  );
}

export function SectionLabel({ children, aside, className }: { children: ReactNode; aside?: ReactNode; className?: string }) {
  return <div className={cx('at-section', className)}><span>{children}</span>{aside ? <small>{aside}</small> : null}</div>;
}

export function SpecTable({ rows, compact, className }: { rows: Array<[ReactNode, ReactNode]>; compact?: boolean; className?: string }) {
  return (
    <table className={cx('at-spec', compact && 'at-spec-compact', className)}>
      <tbody>{rows.map((r, i) => <tr key={i}><th scope="row">{r[0]}</th><td>{r[1]}</td></tr>)}</tbody>
    </table>
  );
}

/* Product colours of real fabrics, for Swatch only. They are material data, not interface colours. */
const MAT: Record<string, string> = { linen: '#e9e4d8', walnut: '#6b3a26', navy: '#1f2a44', ochre: '#b8892f', steel: '#9a9b98' };
export function Swatch({ material = 'linen', color, name, code, className }: { material?: string; color?: string; name: string; code?: string; className?: string }) {
  return (
    <div className={cx('at-swatch', className)}>
      <div className="at-swatch-chip" style={{ background: color || MAT[material] || MAT.linen }} />
      <div className="at-swatch-name"><b>{name}</b>{code}</div>
    </div>
  );
}

export function ObjectCard({ name, meta, badge, children, className, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { name: string; meta?: string; badge?: string }) {
  return (
    <a className={cx('at-card', className)} {...rest}>
      <div className="at-card-well">{badge ? <span className="at-card-badge">{badge}</span> : null}{children}</div>
      <div><div className="at-card-name">{name}</div>{meta ? <div className="at-card-meta">{meta}</div> : null}</div>
    </a>
  );
}

export type NavItem = { label: string; href?: string; count?: number; current?: boolean; children?: Array<{ label: string; href?: string; current?: boolean }> };
export function SideNav({ items, label = 'Hoofdnavigatie' }: { items: NavItem[]; label?: string }) {
  return (
    <nav className="at-nav" aria-label={label}>
      {items.map((it) => (
        <div key={it.label} className="at-nav-group">
          <a className="at-nav-item" href={it.href || '#'} aria-current={it.current ? 'page' : undefined}>
            <span>{it.label}</span>
            {it.count !== undefined ? <span className="at-nav-count">{it.count}</span> : null}
          </a>
          {it.children ? (
            <div className="at-nav-sub">
              {it.children.map((c) => (
                <a key={c.label} className="at-nav-subitem" href={c.href || '#'} aria-current={c.current ? 'page' : undefined}>{c.label}</a>
              ))}
            </div>
          ) : null}
        </div>
      ))}
    </nav>
  );
}

export function CtaPanel({ title, action, className }: { title: string; action?: ReactNode; className?: string }) {
  return <section className={cx('at-cta', className)}><h2>{title}</h2>{action}</section>;
}
