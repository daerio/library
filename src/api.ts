import type {
  Book,
  BookDetailResponse,
  BookFilters,
  BookInput,
  BooksResponse,
  LookupEdition,
  LookupWork,
  User,
} from './types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

import { getStoredLanguage } from './i18n';

const BASE_PATH = import.meta.env.BASE_URL.replace(/\/+$/, '');

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const fullUrl = url.startsWith('/') ? `${BASE_PATH}${url}` : url;
  const lang = getStoredLanguage();
  const headers = new Headers(options.headers);
  if (!headers.has('Accept-Language')) {
    headers.set('Accept-Language', lang);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(fullUrl, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    let message =
      lang === 'en'
        ? `An error occurred (${res.status}).`
        : `Ett fel uppstod (${res.status}).`;
    try {
      const data = await res.json();
      if (data && typeof data.error === 'string') message = data.error;
    } catch {
      // Ignore parse error
    }
    throw new ApiError(message, res.status);
  }

  return res.json() as Promise<T>;
}

export const authApi = {
  getConfig: () => request<{ requiresInviteCode: boolean }>('/api/auth/config'),
  me: () => request<{ user: User }>('/api/auth/me'),
  login: (payload: { username: string; password: string }) =>
    request<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  register: (payload: {
    username: string;
    password: string;
    displayName: string;
    libraryName?: string;
    inviteCode?: string;
  }) =>
    request<{ user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  updateProfile: (payload: {
    displayName: string;
    libraryName: string;
    libraryDescription: string;
  }) =>
    request<{ user: User }>('/api/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    request<{ ok: boolean }>('/api/auth/password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export const booksApi = {
  list: (filters: Partial<BookFilters> = {}) => {
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.genre) params.set('genre', filters.genre);
    if (filters.format) params.set('format', filters.format);
    if (filters.language) params.set('language', filters.language);
    if (filters.publisher) params.set('publisher', filters.publisher);
    if (filters.yearFrom) params.set('yearFrom', filters.yearFrom);
    if (filters.yearTo) params.set('yearTo', filters.yearTo);
    if (filters.onlyMultiEdition) params.set('onlyMultiEdition', 'true');
    if (filters.sort) params.set('sort', filters.sort);
    const qs = params.toString();
    return request<BooksResponse>(`/api/books${qs ? `?${qs}` : ''}`);
  },
  get: (id: string) => request<BookDetailResponse>(`/api/books/${encodeURIComponent(id)}`),
  create: (input: BookInput) =>
    request<{ book: Book }>('/api/books', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  update: (id: string, input: BookInput) =>
    request<{ book: Book }>(`/api/books/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  remove: (id: string) =>
    request<{ ok: boolean }>(`/api/books/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  uploadCover: (id: string, file: Blob, filename = 'cover.jpg') => {
    const form = new FormData();
    form.append('cover', file, filename);
    return request<{ book: Book }>(`/api/books/${encodeURIComponent(id)}/cover`, {
      method: 'POST',
      body: form,
    });
  },
  deleteCover: (id: string) =>
    request<{ book: Book }>(`/api/books/${encodeURIComponent(id)}/cover`, {
      method: 'DELETE',
    }),
  exportUrl: (format: 'json' | 'csv') =>
    `${BASE_PATH}/api/books/export?format=${format}&lang=${getStoredLanguage()}`,
};

export const lookupApi = {
  byIsbn: (isbn: string) =>
    request<{ isbn13: string; isbn10: string; editions: LookupEdition[] }>(
      `/api/lookup/isbn/${encodeURIComponent(isbn)}`
    ),
  search: (q: string) =>
    request<{ works: LookupWork[] }>(`/api/lookup/search?q=${encodeURIComponent(q)}`),
  editions: (params: { workKey?: string; title?: string; author?: string }) => {
    const sp = new URLSearchParams();
    if (params.workKey) sp.set('workKey', params.workKey);
    if (params.title) sp.set('title', params.title);
    if (params.author) sp.set('author', params.author);
    return request<{ editions: LookupEdition[] }>(`/api/lookup/editions?${sp.toString()}`);
  },
};
