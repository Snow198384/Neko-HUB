/// <reference types="vite/client" />
import type { UniDriveApi } from '../shared/ipc';

declare global {
  interface Window {
    unidrive: UniDriveApi;
  }
}
