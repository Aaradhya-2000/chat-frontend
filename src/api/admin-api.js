import axios from 'axios';

const BackendURL = `http://192.168.1.4:3001`;
const API_URL = `${BackendURL}/api/admin`;

export const adminLoginApi = async (credentials) => {
    try {
        const response = await axios.post(`${API_URL}/login`, credentials);
        return response.data; 
    } catch (error) {
        throw error.response?.data || { message: "Security Server Offline" };
    }
};