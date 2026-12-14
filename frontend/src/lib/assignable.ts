import type { ApiResponse, AssignableUser, Role } from '../types/index.js';
import { api } from './api';

/** GET /users/assignable — permitido a ADMIN, GERENTE y SUPERVISOR. */
export async function fetchAssignableUsers(roles?: Role[]): Promise<AssignableUser[]> {
  const qs = roles && roles.length > 0 ? `?role=${roles.join(',')}` : '';
  const { data } = await api.get<ApiResponse<AssignableUser[]>>(`/users/assignable${qs}`);
  return data.success && data.data ? data.data : [];
}
