export interface ApiError {
  field?: string;
  code: string;
  message: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  message: string;
  errors: ApiError[];
}

export interface PaginatedResult<T> {
  items: T[];
  nextCursor: string | null;
  totalCount: number;
}

export function successResponse<T>(data: T, message = 'OK'): ApiResponse<T> {
  return { success: true, data, message, errors: [] };
}

export function errorResponse(message: string, errors: ApiError[] = []): ApiResponse<null> {
  return { success: false, data: null, message, errors };
}
