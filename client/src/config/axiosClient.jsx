import axios from 'axios';
import Cookies from 'js-cookie';
import { requestRefreshToken } from './request';

export class ApiClient {
    constructor(baseURL) {
        // Base URL có thể đến từ .env hoặc mặc định
        this.baseURL = baseURL || import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

        // Tạo instance của axios
        this.axiosInstance = axios.create({
            baseURL: this.baseURL,
            timeout: 10000,
            withCredentials: true, // quan trọng nếu dùng cookie-based auth
        });

        this.isRefreshing = false;
        this.failedQueue = [];

        this.setupInterceptors();
    }

    setupInterceptors() {
        // ✅ Request interceptor
        this.axiosInstance.interceptors.request.use(
            (config) => {
                // Có thể thêm Authorization nếu cần
                const token = Cookies.get('accessToken');
                if (token) {
                    config.headers.Authorization = `Bearer ${token}`;
                }
                return config;
            },
            (error) => Promise.reject(error),
        );

        // ✅ Response interceptor
        this.axiosInstance.interceptors.response.use(
            (response) => response,
            async (error) => {
                const originalRequest = error.config;

                // Nếu lỗi là 401 (token hết hạn)
                if (error.response?.status === 401 && !originalRequest._retry) {
                    originalRequest._retry = true;

                    // Nếu đang refresh thì chờ
                    if (this.isRefreshing) {
                        return new Promise((resolve, reject) => {
                            this.failedQueue.push({ resolve, reject });
                        })
                            .then(() => this.axiosInstance(originalRequest))
                            .catch((err) => Promise.reject(err));
                    }

                    this.isRefreshing = true;

                    try {
                        await this.refreshToken();
                        this.processQueue(null); // thực hiện các request đang chờ
                        return this.axiosInstance(originalRequest);
                    } catch (refreshError) {
                        this.processQueue(refreshError);
                        this.handleAuthFailure();
                        return Promise.reject(refreshError);
                    } finally {
                        this.isRefreshing = false;
                    }
                }

                return Promise.reject(error);
            },
        );
    }

    // ✅ Gọi API refresh token
    async refreshToken() {
        try {
            const { accessToken } = await requestRefreshToken();
            if (accessToken) {
                Cookies.set('accessToken', accessToken);
                console.log('✅ Token refreshed successfully');
            } else {
                throw new Error('No access token returned');
            }
        } catch (error) {
            console.error('❌ Failed to refresh token:', error);
            throw error;
        }
    }

    // ✅ Xử lý hàng đợi request đang chờ refresh
    processQueue(error) {
        this.failedQueue.forEach(({ resolve, reject }) => {
            if (error) reject(error);
            else resolve();
        });
        this.failedQueue = [];
    }

    // ✅ Nếu refresh thất bại → logout
    handleAuthFailure() {
        this.logout().finally(() => {
            Cookies.remove('logged');
            Cookies.remove('accessToken');
            window.location.href = '/login';
        });
    }

    // ✅ Check trạng thái đăng nhập
    isLoggedIn() {
        return Cookies.get('logged') === '1';
    }

    // ✅ Logout API
    async logout() {
        try {
            await this.axiosInstance.get('/users/logout');
        } catch (error) {
            console.error('Logout error:', error);
        }
    }

    // ✅ Các method chuẩn
    get(url, config) {
        return this.axiosInstance.get(url, config);
    }

    post(url, data, config) {
        return this.axiosInstance.post(url, data, config);
    }

    put(url, data, config) {
        return this.axiosInstance.put(url, data, config);
    }

    delete(url, config) {
        return this.axiosInstance.delete(url, config);
    }

    patch(url, data, config) {
        return this.axiosInstance.patch(url, data, config);
    }
}

// ✅ Export instance
export const apiClient = new ApiClient(import.meta.env.VITE_API_URL);
