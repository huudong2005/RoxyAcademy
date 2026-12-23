import axiosClient from '@/api/axiosClient';
import type {
  LoginResponse,
  ZaloLinkRequest,
  ZaloLinkResponse,
  ZaloLoginRequest,
  ZaloLoginResponse,
} from '@/types/auth';

export async function loginWithPassword(
  phoneNumber: string,
  password: string
): Promise<LoginResponse> {
  const response = await axiosClient.post<LoginResponse>('/Auth/login', {
    phoneNumber,
    password,
  });
  return response.data;
}

export async function zaloLogin(
  payload: ZaloLoginRequest
): Promise<ZaloLoginResponse> {
  const response = await axiosClient.post<ZaloLoginResponse>(
    '/Auth/zalo-login',
    payload
  );
  return response.data;
}

export async function zaloLink(
  payload: ZaloLinkRequest
): Promise<ZaloLinkResponse> {
  const response = await axiosClient.post<ZaloLinkResponse>(
    '/Auth/zalo-link',
    payload
  );
  return response.data;
}
