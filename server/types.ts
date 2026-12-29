export interface UserDTO {
  id: string;
  username: string;
  displayName: string;
  libraryName: string;
  libraryDescription: string;
  createdAt: string;
  updatedAt: string;
}

export interface BookDTO {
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
  readStatus: 'unread' | 'reading' | 'read';
  rating: number | null;
  tags: string[];
  notes: string;
  acquiredDate: string;
  coverImage: string;
  coverUrl: string | null;
  siblingEditionCount: number;
  createdAt: string;
  updatedAt: string;
}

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

declare global {
  namespace Express {
    interface Request {
      user?: UserDTO;
      sessionTokenHash?: string;
    }
  }
}
