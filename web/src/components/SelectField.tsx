/** 文件作用：网页端共享下拉选择控件，统一菜单定位、键盘和关闭行为。 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown } from 'lucide-react'

export type SelectOption = string | { value: string; label: string }
type SelectVariant = 'default' | 'compact' | 'bare'

let activeClose: (() => void) | null = null

function claimSelect(close: () => void) {
  if (activeClose && activeClose !== close) activeClose()
  activeClose = close
}

function releaseSelect(close: () => void) {
  if (activeClose === close) activeClose = null
}

function normalizeOptions(options: SelectOption[]) {
  return options.map(option => typeof option === 'string' ? { value: option, label: option } : option)
}

export function SelectField({
  value,
  options,
  onChange,
  placeholder = '请选择',
  ariaLabel,
  triggerId,
  disabled = false,
  allowEmpty = true,
  includeCurrent = true,
  scrollTo,
  variant = 'default',
  className = '',
  dataTestId,
}: {
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
  placeholder?: string
  ariaLabel?: string
  triggerId?: string
  disabled?: boolean
  allowEmpty?: boolean
  includeCurrent?: boolean
  scrollTo?: string
  variant?: SelectVariant
  className?: string
  dataTestId?: string
}) {
  const [open, setOpen] = useState(false)
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0, width: 0, maxHeight: 240 })
  const [portalRoot, setPortalRoot] = useState<HTMLElement | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const normalized = normalizeOptions(options)
  if (includeCurrent && value && !normalized.some(option => option.value === value)) normalized.push({ value, label: value })
  const selected = normalized.find(option => option.value === value)

  const close = useCallback((restoreFocus = false) => {
    setOpen(false)
    releaseSelect(close)
    if (restoreFocus) window.setTimeout(() => triggerRef.current?.focus(), 0)
  }, [])

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const below = Math.max(0, window.innerHeight - rect.bottom - 12)
    const above = Math.max(0, rect.top - 12)
    const openUp = below < 190 && above > below
    const available = Math.max(120, openUp ? above : below)
    const maxHeight = Math.min(240, available)
    setMenuPosition({
      top: openUp ? Math.max(8, rect.top - maxHeight - 4) : rect.bottom + 4,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)),
      width: rect.width,
      maxHeight,
    })
  }, [])

  const openMenu = () => {
    if (disabled) return
    setPortalRoot(rootRef.current?.closest('dialog') ?? document.body)
    setOpen(true)
  }

  useLayoutEffect(() => {
    if (!open) return
    updatePosition()
    claimSelect(close)
    const target = value || scrollTo
    const option = target ? menuRef.current?.querySelector<HTMLElement>(`[data-option-value="${CSS.escape(target)}"]`) : null
    const focusTarget = option || menuRef.current?.querySelector<HTMLElement>('[role="option"]')
    focusTarget?.focus({ preventScroll: true })
    focusTarget?.scrollIntoView({ block: 'center' })
  }, [open, value, scrollTo, close, updatePosition])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return
      close()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close(true)
    }
    const onReposition = () => updatePosition()
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onReposition, true)
    window.addEventListener('resize', onReposition)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onReposition, true)
      window.removeEventListener('resize', onReposition)
    }
  }, [open, close, updatePosition])

  useEffect(() => {
    if (disabled) close()
  }, [disabled, close])

  useEffect(() => () => releaseSelect(close), [close])

  const moveFocus = (direction: 1 | -1 | 'first' | 'last') => {
    const buttons = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [])]
    if (!buttons.length) return
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next = direction === 'first' ? 0
      : direction === 'last' ? buttons.length - 1
      : (current + direction + buttons.length) % buttons.length
    buttons[next]?.focus()
  }

  const choose = (next: string) => {
    close(true)
    onChange(next)
  }

  const menu = open && portalRoot ? createPortal(
    <div
      ref={menuRef}
      id={menuId}
      className="ui-select-menu"
      role="listbox"
      style={{ top: menuPosition.top, left: menuPosition.left, width: menuPosition.width, maxHeight: menuPosition.maxHeight }}
      onKeyDown={event => {
        if (event.key === 'ArrowDown') { event.preventDefault(); moveFocus(1) }
        else if (event.key === 'ArrowUp') { event.preventDefault(); moveFocus(-1) }
        else if (event.key === 'Home') { event.preventDefault(); moveFocus('first') }
        else if (event.key === 'End') { event.preventDefault(); moveFocus('last') }
        else if (event.key === 'Escape') { event.preventDefault(); close(true) }
        else if (event.key === 'Tab') close()
      }}
    >
      {allowEmpty ? <button type="button" role="option" aria-selected={!value} className={`ui-select-option ${!value ? 'active' : ''}`} data-option-value="" onClick={() => choose('')}>{placeholder}</button> : null}
      {normalized.map(option => <button
        type="button"
        role="option"
        key={option.value}
        aria-selected={option.value === value}
        className={`ui-select-option ${option.value === value ? 'active' : ''}`}
        data-option-value={option.value}
        onClick={() => choose(option.value)}
      >{option.label}</button>)}
    </div>,
    portalRoot,
  ) : null

  return <div ref={rootRef} className={`ui-select ${variant} ${className}`.trim()}>
    <button
      ref={triggerRef}
      id={triggerId}
      type="button"
      role="combobox"
      className="ui-select-trigger"
      aria-label={ariaLabel}
      aria-expanded={open}
      aria-haspopup="listbox"
      aria-controls={open ? menuId : undefined}
      disabled={disabled}
      data-testid={dataTestId}
      onClick={() => open ? close() : openMenu()}
      onKeyDown={event => {
        if (!open && ['ArrowDown', 'Enter', ' '].includes(event.key)) {
          event.preventDefault()
          openMenu()
        }
      }}
    >
      <span className={selected ? '' : 'placeholder'}>{selected?.label || placeholder}</span>
      <ChevronDown size={15} aria-hidden="true" />
    </button>
    {menu}
  </div>
}
