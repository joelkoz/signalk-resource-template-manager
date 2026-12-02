import { ReactNode, useEffect, useRef } from 'react'

interface Props {
  title: string
  children: ReactNode
  actions: ReactNode
  onClose: () => void
  wide?: boolean
}

export function Modal({ title, children, actions, onClose, wide }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  // The latest onClose, read by the Escape handler. Callers pass a new
  // function on every render; depending on it would re-run the effect and
  // pull the focus back to the dialog on every keystroke inside it.
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    // Focus the dialog once, when it opens, unless a field inside it has
    // already taken the focus (autoFocus).
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div className="modal-backdrop">
      <div className={`modal${wide ? ' modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <h2>{title}</h2>
        <div className="modal-body">{children}</div>
        <div className="modal-actions">{actions}</div>
      </div>
    </div>
  )
}

export interface ConfirmRequest {
  title: string
  message: ReactNode
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
}

export function ConfirmDialog({ request, onClose }: { request: ConfirmRequest; onClose: () => void }) {
  return (
    <Modal
      title={request.title}
      onClose={onClose}
      actions={
        <>
          <button type="button" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className={request.danger ? 'danger' : 'primary'}
            onClick={() => {
              onClose()
              request.onConfirm()
            }}
          >
            {request.confirmLabel}
          </button>
        </>
      }
    >
      {request.message}
    </Modal>
  )
}
