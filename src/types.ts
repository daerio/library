export interface User {
  id: string;
  username: string;
  displayName: string;
  libraryName: string;
  libraryDescription: string;
  createdAt: string;
  updatedAt: string;
}

export interface Book {
  id: string;
  userId: string;
  workKey: string;
  title: string;
  subtitle: string;
  authors: string[];
  genre: string;
  isbn13: string;
  isbn10: string;
  editionLabel: string;
  format: string;
  publisher: string;
  publishYear: number | null;
  publishPlace: string;
  language: string;
  pages: number | null;
  translator: string;
  illustrator: string;
  openlibraryEditionKey: string;
  condition: string;
  shelfLocation: string;
  tags: string[];
  notes: string;
  acquiredDate: string;
  coverImage: string;
  coverUrl: string | null;
  siblingEditionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface LibraryStats {
  totalBooks: number;
  uniqueWorks: number;
  multiEditionWorks: number;
}

export interface LibraryFacets {
  genres: string[];
  formats: string[];
  languages: string[];
  conditions: string[];
  shelves: string[];
  tags: string[];
  publishers: string[];
}

export interface BooksResponse {
  books: Book[];
  stats: LibraryStats;
  facets: LibraryFacets;
}

export interface BookDetailResponse {
  book: Book;
  siblingEditions: Book[];
}

export interface BookInput {
  title: string;
  subtitle?: string;
  authors: string[];
  genre?: string;
  isbn?: string;
  isbn13?: string;
  isbn10?: string;
  workKey?: string;
  editionLabel?: string;
  format?: string;
  publisher?: string;
  publishYear?: number | null;
  publishPlace?: string;
  language?: string;
  pages?: number | null;
  translator?: string;
  illustrator?: string;
  openlibraryEditionKey?: string;
  condition?: string;
  shelfLocation?: string;
  tags?: string[];
  notes?: string;
  acquiredDate?: string;
  coverUrl?: string | null;
}

export interface BookFilters {
  q: string;
  genre: string;
  format: string;
  language: string;
  publisher: string;
  yearFrom: string;
  yearTo: string;
  onlyMultiEdition: boolean;
  sort: BookSort;
}

export type BookSort =
  | 'created_desc'
  | 'created_asc'
  | 'title_asc'
  | 'title_desc'
  | 'author_asc'
  | 'author_desc'
  | 'year_desc'
  | 'year_asc';

export interface LookupEdition {
  source: 'libris' | 'openlibrary' | 'google';
  workKey: string;
  openlibraryEditionKey: string;
  title: string;
  subtitle: string;
  authors: string[];
  genre: string;
  isbn13: string;
  isbn10: string;
  editionLabel: string;
  format: string;
  publisher: string;
  publishYear: number | null;
  publishPlace: string;
  language: string;
  pages: number | null;
  translator: string;
  illustrator: string;
  coverUrl: string | null;
}

export interface LookupWork {
  workKey: string;
  title: string;
  authors: string[];
  firstPublishYear: number | null;
  coverUrl: string | null;
  editionCount: number;
  sampleIsbn: string;
  sources: Array<'libris' | 'openlibrary' | 'google'>;
}

export const BOOK_GENRES = [
  'Sci-Fi',
  'Fantasy',
  'Äventyr',
  'Deckare & Thriller',
  'Skönlitteratur',
  'Klassiker',
  'Barnbok',
  'Ungdom',
  'Historisk',
  'Biografi',
  'Facklitteratur',
  'Skräck',
  'Romantik',
  'Poesi',
  'Seriealbum',
  'Övrigt',
];

export const BOOK_FORMATS = [
  'Inbunden',
  'Pocket',
  'Storpocket',
  'Häftad',
  'Danskt band',
  'Kartonnage',
  'E-bok',
  'Ljudbok',
];

export const BOOK_LANGUAGES = [
  'Svenska',
  'Engelska',
  'Norska',
  'Danska',
  'Finska',
  'Tyska',
  'Franska',
  'Spanska',
  'Italienska',
];

export const SORT_OPTIONS: Array<{ value: BookSort }> = [
  { value: 'created_desc' },
  { value: 'created_asc' },
  { value: 'title_asc' },
  { value: 'title_desc' },
  { value: 'author_asc' },
  { value: 'author_desc' },
  { value: 'year_desc' },
  { value: 'year_asc' },
];
