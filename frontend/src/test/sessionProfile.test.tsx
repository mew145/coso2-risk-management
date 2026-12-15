import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@lib/api', () => ({ api: { get: vi.fn(), post: vi.fn() }, refreshTokens: vi.fn() }));
vi.mock('../lib/socket.js', () => ({ connectSocket: vi.fn(), disconnectSocket: vi.fn() }));

import { ProfileGate } from '@components/auth/ProfileGate';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';

const ME = { id: 'u1', email: 'a@b.co', fullName: 'Tester', role: 'ADMIN' };
const get = vi.mocked(api.get);
const post = vi.mocked(api.post);

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  localStorage.clear();
  useAuthStore.setState({
    user: null,
    accessToken: null,
    refreshToken: null,
    isAuthenticated: false,
  });
});

describe('login: la sesión no se inicia sin el perfil', () => {
  beforeEach(() => {
    post.mockResolvedValue({ data: { data: { accessToken: 'at', refreshToken: 'rt' } } });
  });

  it('no marca isAuthenticated ni persiste tokens mientras /users/me está pendiente', async () => {
    let responder: (v: unknown) => void = () => {};
    get.mockReturnValue(
      new Promise((r) => {
        responder = r;
      }),
    );

    const login = useAuthStore.getState().login('a@b.co', 'x');
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(localStorage.getItem('accessToken')).toBeNull();

    responder({ data: { data: ME } });
    await login;
    expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: true, user: ME });
  });

  it('si /users/me falla, la sesión se inicia igual (ProfileGate recupera el perfil)', async () => {
    get.mockRejectedValue(new Error('red'));
    await useAuthStore.getState().login('a@b.co', 'x');
    expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: true, user: null });
  });
});

describe('<ProfileGate />', () => {
  it('con perfil muestra la aplicación sin pedirlo de nuevo', () => {
    useAuthStore.setState({ user: ME as never, isAuthenticated: true });
    render(<ProfileGate>app</ProfileGate>);
    expect(screen.getByText('app')).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it('sesión persistida sin perfil: lo pide y recién entonces muestra la aplicación', async () => {
    useAuthStore.setState({ isAuthenticated: true });
    get.mockResolvedValue({ data: { data: ME } });
    render(<ProfileGate>app</ProfileGate>);
    expect(screen.queryByText('app')).not.toBeInTheDocument();
    expect(await screen.findByText('app')).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('si falla ofrece reintentar, y el reintento recupera la sesión', async () => {
    useAuthStore.setState({ isAuthenticated: true });
    get.mockRejectedValueOnce(new Error('red')).mockResolvedValueOnce({ data: { data: ME } });
    render(<ProfileGate>app</ProfileGate>);
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('app')).toBeInTheDocument();
  });
});
