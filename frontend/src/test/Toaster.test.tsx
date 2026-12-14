import { Toaster } from '@components/ui/Toaster';
import { toast } from '@lib/toast';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

describe('<Toaster />', () => {
  it('no renderiza nada cuando no hay toasts', () => {
    const { container } = render(<Toaster />);
    expect(container.querySelectorAll('[role="region"]').length).toBe(0);
  });

  it('renderiza mensaje cuando toast.success se dispara', () => {
    render(<Toaster />);
    act(() => toast.success('Operación exitosa', 10000));
    expect(screen.getByText('Operación exitosa')).toBeInTheDocument();
  });

  it('renderiza con role=alert en errores', () => {
    render(<Toaster />);
    act(() => toast.error('Algo falló', 10000));
    expect(screen.getByRole('alert')).toHaveTextContent('Algo falló');
  });

  it('botón cerrar elimina el toast', async () => {
    const user = userEvent.setup();
    render(<Toaster />);
    act(() => toast.info('Mensaje único cerrable XYZ', 10000));

    const msg = screen.getByText('Mensaje único cerrable XYZ');
    expect(msg).toBeInTheDocument();

    // Buscar el botón Cerrar dentro del contenedor del toast específico
    const toastEl = msg.closest('[role="status"], [role="alert"]');
    expect(toastEl).not.toBeNull();
    const closeBtn = toastEl!.querySelector('button[aria-label="Cerrar"]') as HTMLButtonElement;
    expect(closeBtn).not.toBeNull();

    await user.click(closeBtn);
    expect(screen.queryByText('Mensaje único cerrable XYZ')).not.toBeInTheDocument();
  });
});
