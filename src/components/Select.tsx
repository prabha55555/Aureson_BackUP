import { Children, Fragment, isValidElement, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown } from 'lucide-react';

/*
 * The site's one dropdown. It replaces the browser's own <select> list (which ignores the site's colours, fonts and corners)
 * and keeps the same way of being used: give it <option> children, a value (or defaultValue), a name and an onChange.
 *   - onChange receives { target: { value, name } }, so handlers written for a native select keep working.
 *   - Inside a <form> it submits through a hidden input with the given `name`, and a form reset puts the default back.
 *   - Keyboard: Arrow keys, Home, End, Enter, Space, Escape, Tab, and typing the first letters of an option.
 *   - The list is drawn in a portal, so a table, a modal or an `overflow: auto` box can never clip it. It opens upwards when
 *     there is more room above than below.
 *   - Screen readers get the select-only combobox pattern: a combobox button controlling a listbox of options.
 */
export interface SelectOption { value: string; label: string; disabled?: boolean }
export interface SelectChange { target: { value: string; name: string }; currentTarget: { value: string; name: string } }

const text = (n: ReactNode): string => (typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(text).join('') : isValidElement(n) ? text((n.props as { children?: ReactNode }).children) : '');

function readOptions(children: ReactNode): SelectOption[] {
  const out: SelectOption[] = [];
  const walk = (nodes: ReactNode) => Children.forEach(nodes, (c) => {
    if (!isValidElement(c)) return;
    const p = c.props as { value?: string | number; disabled?: boolean; children?: ReactNode };
    if (c.type === Fragment) walk(p.children);
    else if (c.type === 'option') { const label = text(p.children); out.push({ value: p.value !== undefined ? String(p.value) : label, label, disabled: p.disabled }); }
    else if (c.type === 'optgroup') walk(p.children);
  });
  walk(children);
  return out;
}

interface Props {
  children?: ReactNode;
  options?: SelectOption[];
  value?: string;
  defaultValue?: string;
  name?: string;
  id?: string;
  onChange?: (e: SelectChange) => void;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  className?: string;
  'aria-label'?: string;
}

const MAX_H = 288;

export default function Select({ children, options: given, value, defaultValue, name = '', id, onChange, disabled, required, placeholder, className = '', 'aria-label': ariaLabel }: Props) {
  const options = useMemo(() => given ?? readOptions(children), [given, children]);
  const controlled = value !== undefined;
  const firstEnabled = options.find((o) => !o.disabled)?.value ?? '';
  const initial = defaultValue !== undefined && options.some((o) => o.value === defaultValue) ? defaultValue : placeholder ? '' : firstEnabled;
  const [inner, setInner] = useState(initial);
  const current = controlled ? value : inner;
  const selIdx = options.findIndex((o) => o.value === current);
  const sel = selIdx >= 0 ? options[selIdx] : undefined;

  const uid = useId(); const btnId = id ?? `sel-${uid}`; const listId = `${btnId}-list`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxH: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null); const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ s: '', t: 0 });

  const commit = useCallback((v: string) => {
    if (!controlled) setInner(v);
    if (v !== current) { const t = { value: v, name }; onChange?.({ target: t, currentTarget: t }); }
  }, [controlled, current, name, onChange]);

  // an uncontrolled select goes back to its default when the form around it is reset (as a native one does)
  useEffect(() => {
    if (controlled) return;
    const form = btn.current?.closest('form'); if (!form) return;
    const back = () => setInner(initial);
    form.addEventListener('reset', back); return () => form.removeEventListener('reset', back);
  }, [controlled, initial]);

  const place = useCallback(() => {
    const el = btn.current; if (!el) return;
    const r = el.getBoundingClientRect(); const gap = 6; const edge = 10;
    const below = window.innerHeight - r.bottom - gap - edge; const above = r.top - gap - edge;
    const want = Math.min(MAX_H, options.length * 42 + 14);
    const up = below < Math.min(want, 200) && above > below;
    const width = Math.max(r.width, 176);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    setPos({ left, width, up, top: up ? undefined : r.bottom + gap, bottom: up ? window.innerHeight - r.top + gap : undefined, maxH: Math.max(128, Math.min(MAX_H, up ? above : below)) });
  }, [options.length]);

  useLayoutEffect(() => { if (open) place(); }, [open, place]);
  useEffect(() => {
    if (!open) return;
    let raf = 0; const again = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place); };
    const away = (e: PointerEvent) => { const t = e.target as Node; if (!btn.current?.contains(t) && !list.current?.contains(t)) setOpen(false); };
    window.addEventListener('resize', again); window.addEventListener('scroll', again, true); document.addEventListener('pointerdown', away);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', again); window.removeEventListener('scroll', again, true); document.removeEventListener('pointerdown', away); };
  }, [open, place]);
  useEffect(() => { if (!disabled) return; setOpen(false); }, [disabled]);

  // keep the highlighted option in view inside the list
  useEffect(() => {
    if (!open || active < 0) return;
    const box = list.current; const el = box?.querySelector<HTMLElement>(`[data-i="${active}"]`); if (!box || !el) return;
    if (el.offsetTop < box.scrollTop) box.scrollTop = el.offsetTop - 6;
    else if (el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop + el.offsetHeight - box.clientHeight + 6;
  }, [open, active, pos]);

  const enabled = (i: number) => i >= 0 && i < options.length && !options[i].disabled;
  const step = (from: number, d: 1 | -1) => { for (let i = from + d; i >= 0 && i < options.length; i += d) if (enabled(i)) return i; return from; };
  const openList = (at?: number) => { if (disabled) return; setActive(at ?? (enabled(selIdx) ? selIdx : step(-1, 1))); setOpen(true); };
  const pick = (i: number) => { if (!enabled(i)) return; commit(options[i].value); setOpen(false); btn.current?.focus({ preventScroll: true }); };

  const onKey = (e: React.KeyboardEvent) => {
    if (disabled) return;
    const k = e.key;
    if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); if (!open) openList(k === 'ArrowUp' && !enabled(selIdx) ? step(options.length, -1) : undefined); else setActive((a) => step(a, k === 'ArrowDown' ? 1 : -1)); }
    else if (k === 'Home' || k === 'End') { e.preventDefault(); const i = k === 'Home' ? step(-1, 1) : step(options.length, -1); if (open) setActive(i); else pick(i); }
    else if (k === 'Enter' || k === ' ') { if (k === ' ' && typed.current.s) { typed.current.s += ' '; return; } e.preventDefault(); if (!open) openList(); else pick(active); }
    else if (k === 'Escape') { if (open) { e.preventDefault(); e.stopPropagation(); setOpen(false); } }
    else if (k === 'Tab') setOpen(false);
    else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { // type the first letters to jump to an option
      const now = Date.now(); const ty = typed.current; ty.s = now - ty.t > 700 ? k.toLowerCase() : ty.s + k.toLowerCase(); ty.t = now;
      const from = open ? active : selIdx; const start = from < 0 ? 0 : from + (ty.s.length > 1 ? 0 : 1); // a repeated first letter moves on to the next match
      const order = options.map((_, n) => (start + n) % options.length);
      const hit = order.find((i) => enabled(i) && options[i].label.toLowerCase().startsWith(ty.s));
      if (hit !== undefined) { e.preventDefault(); if (open) setActive(hit); else commit(options[hit].value); }
    }
  };

  const shown = sel?.label ?? placeholder ?? '';
  return (
    <>
      {/* no wrapper element: width and margin classes given in className land on the button, exactly as they did on a native select */}
      <button ref={btn} id={btnId} type="button" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined} aria-label={ariaLabel} aria-required={required || undefined} aria-activedescendant={open && active >= 0 ? `${btnId}-o${active}` : undefined}
        disabled={disabled} onClick={() => (open ? setOpen(false) : openList())} onKeyDown={onKey}
        className={`field select-trigger flex items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-60 ${className}`}>
        <span className={`min-w-0 flex-1 truncate ${sel ? '' : 'text-ink-400'}`}>{shown || ' '}</span>
        <ChevronDown size={16} aria-hidden className={`shrink-0 text-ink-500 transition-transform duration-300 ${open ? 'rotate-180 text-brand-600' : ''}`} />
      </button>
      {name && <input type="hidden" name={name} value={current} disabled={disabled} />}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {open && pos && (
            <motion.div ref={list} id={listId} role="listbox" aria-labelledby={btnId} data-lenis-prevent
              initial={{ opacity: 0, y: pos.up ? 6 : -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: pos.up ? 4 : -4, scale: 0.98 }} transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              onMouseDown={(e) => e.preventDefault()}
              style={{ position: 'fixed', left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxH, transformOrigin: pos.up ? 'bottom' : 'top' }}
              className="select-panel z-[90] overflow-y-auto overscroll-contain p-1.5">
              {options.length === 0 && <p className="px-3 py-2.5 text-sm text-ink-500">No options</p>}
              {options.map((o, i) => (
                <div key={`${o.value}-${i}`} id={`${btnId}-o${i}`} data-i={i} role="option" aria-selected={i === selIdx} aria-disabled={o.disabled || undefined}
                  onMouseMove={() => { if (!o.disabled && active !== i) setActive(i); }} onClick={() => pick(i)}
                  className={`select-opt ${i === active ? 'is-active' : ''} ${i === selIdx ? 'is-selected' : ''} ${o.disabled ? 'is-disabled' : ''}`}>
                  <span className="min-w-0 flex-1 leading-snug">{o.label || ' '}</span>
                  {i === selIdx && <Check size={16} aria-hidden className="shrink-0" />}
                </div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>, document.body)}
    </>
  );
}
