import axios from "axios";
import { ENV } from "../config/env";
import { getAuthToken } from "../lib/storage";

let inMemoryToken = null;

export function setApiToken(token) {
  inMemoryToken = token || null;
}

export const api = axios.create({
  baseURL: ENV.apiUrl,
  timeout: 60000,
});

api.interceptors.request.use(async (config) => {
  const token = inMemoryToken || (await getAuthToken());
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const message =
      error.response?.data?.message ||
      error.message ||
      "Something went wrong. Please try again.";
    return Promise.reject(Object.assign(error, { userMessage: message }));
  }
);
