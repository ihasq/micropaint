import type { ReactNode, ReactElement } from 'react'
import { CheckmarkRegular, ChevronDownRegular } from '@fluentui/react-icons'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuPortal,
} from '@/components/ui/dropdown-menu'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
export const down = <ChevronDownRegular className="down" />
export function Menu({
  trigger,
  children,
  side = 'bottom',
}: {
  trigger: ReactElement
  children: ReactNode
  side?: 'top' | 'bottom'
}) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent side={side} align="start" collisionPadding={5}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
export const Sep = DropdownMenuSeparator
export function Item({
  icon,
  children,
  keys,
  run,
  off,
  checked,
  sub,
}: {
  icon?: ReactNode
  children: ReactNode
  keys?: string
  run?: () => void
  off?: boolean
  checked?: boolean
  sub?: ReactNode
}) {
  const label = (
    <>
      {checked ? <CheckmarkRegular /> : icon}
      {children}
      {keys && <small>{keys}</small>}
    </>
  )
  return sub ? (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>{label}</DropdownMenuSubTrigger>
      <DropdownMenuPortal>
        <DropdownMenuSubContent>{sub}</DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  ) : (
    <DropdownMenuItem disabled={off} onSelect={run}>
      {label}
    </DropdownMenuItem>
  )
}
export function Modal({
  title,
  close,
  ok,
  submit,
  children,
  extra,
}: {
  title: string
  close: () => void
  ok?: string
  submit?: () => void
  children: ReactNode
  extra?: ReactNode
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>{title}</DialogTitle>
        <form
          onSubmit={(ev) => {
            ev.preventDefault()
            submit?.()
          }}
        >
          {children}
          <div className="buttons">
            {submit && <Button type="submit">{ok || 'OK'}</Button>}
            {extra}
            <Button type="button" variant="outline" onClick={close}>
              {submit ? 'Cancel' : 'Close'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
