import { apiClient, type ApiClient } from '@cat/api-client';
import { createContext, useContext } from 'react';

/** The API client the shell uses. Tests provide a scripted one; the app uses the default. */
export const ApiClientContext = createContext<ApiClient>(apiClient);

export function useApiClient(): ApiClient {
  return useContext(ApiClientContext);
}
