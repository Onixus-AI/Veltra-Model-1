'use client';

// Shared pill/tab switcher.
// Styles live in styles/workspace-foundation.css (".pill-tabs"/".pill-tab"),
// not a co-located CSS import here: this component is imported by
// workspace-pathway.tsx and team-responsibilities.tsx, both of which are
// exercised by plain `node --test` + tsx in test/, which has no CSS loader
// and will crash on `import './x.css'` at the component level. Replaces the two competing tab treatments that
// used to exist in this app (plain bordered links in workspace-foundation.css,
// rounded pills in onixus-design.css, each applying to different pages). Use
// this everywhere a tab, view switcher or category filter is needed: Build /
// Growth, the Business Team tabs, the Responsibilities category filter, etc.

export type PillTabOption = {
  id: string;
  label: string;
  /** Shown as a small inline badge when > 0, e.g. a "Blocked" count. */
  count?: number;
  /** Badge color when count > 0; defaults to the rose/blocked accent. */
  countColor?: string;
};

export default function PillTabs({
  options,
  value,
  onChange,
  ariaLabel,
  renderAsLinks,
}: {
  options: PillTabOption[];
  value: string;
  onChange?: (id: string) => void;
  ariaLabel: string;
  /** When options also carry an href, render <a> tags instead of <button>s. */
  renderAsLinks?: (id: string) => string | undefined;
}) {
  return (
    <div className="pill-tabs" role={renderAsLinks ? 'navigation' : 'tablist'} aria-label={ariaLabel}>
      {options.map((option) => {
        const active = option.id === value;
        const href = renderAsLinks?.(option.id);
        const content = (
          <>
            <span>{option.label}</span>
            {!!option.count && (
              <small className="pill-tabs-count" style={option.countColor ? { color: option.countColor, borderColor: option.countColor } : undefined}>
                {option.count}
              </small>
            )}
          </>
        );
        if (href) {
          return (
            <a key={option.id} href={href} aria-current={active ? 'page' : undefined} className="pill-tab">
              {content}
            </a>
          );
        }
        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={active}
            className="pill-tab"
            onClick={() => onChange?.(option.id)}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}
