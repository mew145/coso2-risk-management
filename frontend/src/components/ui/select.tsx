import { Select as BaseSelect } from '@base-ui/react/select';
import { cn } from '@lib/utils';
import { Check, ChevronDown } from 'lucide-react';
import { forwardRef, type ReactNode } from 'react';

// ─── Root ─────────────────────────────────────────────────────────────────────

interface SelectProps {
  value: string;
  onValueChange: (value: string) => void;
  children: ReactNode;
  disabled?: boolean;
  name?: string;
}

export function Select({ value, onValueChange, children, disabled, name }: SelectProps) {
  return (
    <BaseSelect.Root
      value={value}
      onValueChange={(v) => onValueChange((v as string) ?? '')}
      disabled={disabled}
      name={name}
    >
      {children}
    </BaseSelect.Root>
  );
}

// ─── Trigger ──────────────────────────────────────────────────────────────────

interface SelectTriggerProps {
  id?: string;
  className?: string;
  children: ReactNode;
}

export const SelectTrigger = forwardRef<HTMLButtonElement, SelectTriggerProps>(
  ({ id, className, children }, ref) => (
    <BaseSelect.Trigger
      id={id}
      ref={ref}
      className={cn(
        'flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm',
        'ring-offset-background focus:outline-none focus:ring-2 focus:ring-[#E8A838]/40 focus:border-[#E8A838]/60',
        'disabled:cursor-not-allowed disabled:opacity-50 transition-colors',
        '[&>span]:line-clamp-1',
        className,
      )}
    >
      {children}
      <BaseSelect.Icon className="ml-2 shrink-0 opacity-60">
        <ChevronDown className="size-4" />
      </BaseSelect.Icon>
    </BaseSelect.Trigger>
  ),
);
SelectTrigger.displayName = 'SelectTrigger';

// ─── Value (placeholder) ──────────────────────────────────────────────────────

interface SelectValueProps {
  placeholder?: string;
  className?: string;
  displayMap?: (value: string) => ReactNode;
}

/**
 * SelectValue shows the currently-selected value's label inside the trigger.
 * Pass `displayMap` to convert raw value (e.g. UUID) into a human-friendly label.
 * Without `displayMap`, raw value is shown.
 */
export function SelectValue({ placeholder, className, displayMap }: SelectValueProps) {
  return (
    <BaseSelect.Value className={cn('truncate text-left', className)}>
      {(value) => {
        const v = (value as string) ?? '';
        if (!v)
          return <span className="text-muted-foreground">{placeholder ?? 'Selecciona…'}</span>;
        return <span className="text-foreground truncate">{displayMap ? displayMap(v) : v}</span>;
      }}
    </BaseSelect.Value>
  );
}

// ─── Content (popup + portal) ────────────────────────────────────────────────

interface SelectContentProps {
  children: ReactNode;
  className?: string;
}

export function SelectContent({ children, className }: SelectContentProps) {
  return (
    <BaseSelect.Portal>
      <BaseSelect.Positioner sideOffset={4} className="z-50 outline-none">
        <BaseSelect.Popup
          className={cn(
            'max-h-[var(--available-height)] min-w-[var(--anchor-width)] overflow-y-auto',
            'rounded-md border border-border bg-popover text-popover-foreground shadow-lg shadow-black/10',
            'data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[starting-style]:scale-95',
            'transition-[opacity,transform] duration-150',
            'p-1',
            className,
          )}
        >
          <BaseSelect.List>{children}</BaseSelect.List>
        </BaseSelect.Popup>
      </BaseSelect.Positioner>
    </BaseSelect.Portal>
  );
}

// ─── Item ─────────────────────────────────────────────────────────────────────

interface SelectItemProps {
  value: string;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}

export const SelectItem = forwardRef<HTMLDivElement, SelectItemProps>(
  ({ value, children, className, disabled }, ref) => (
    <BaseSelect.Item
      ref={ref}
      value={value}
      disabled={disabled}
      className={cn(
        'relative flex w-full cursor-pointer select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none',
        'data-[highlighted]:bg-[#1B3A5C] data-[highlighted]:text-white',
        'data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
        'transition-colors',
        className,
      )}
    >
      <BaseSelect.ItemIndicator className="absolute left-2 flex size-4 items-center justify-center">
        <Check className="size-4" />
      </BaseSelect.ItemIndicator>
      <BaseSelect.ItemText>{children}</BaseSelect.ItemText>
    </BaseSelect.Item>
  ),
);
SelectItem.displayName = 'SelectItem';

// ─── Group / Label / Separator ────────────────────────────────────────────────

export function SelectGroup({ children, className }: { children: ReactNode; className?: string }) {
  return <BaseSelect.Group className={cn('py-1', className)}>{children}</BaseSelect.Group>;
}

export function SelectGroupLabel({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <BaseSelect.GroupLabel
      className={cn(
        'px-2 py-1.5 text-[10px] font-bold uppercase tracking-widest text-[#E8A838]',
        className,
      )}
    >
      {children}
    </BaseSelect.GroupLabel>
  );
}

export function SelectSeparator({ className }: { className?: string }) {
  return <BaseSelect.Separator className={cn('mx-1 my-1 h-px bg-border', className)} />;
}
