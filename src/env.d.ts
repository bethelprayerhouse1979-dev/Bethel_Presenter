import type { PresenterAPI } from '../shared/display';

declare global {
  interface Window {
    presenter: PresenterAPI;
  }
}

export {};
