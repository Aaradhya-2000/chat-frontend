import axios from "axios";

const BackendURL = `http://192.168.1.4:3001`;
const API_BASE_URL = `${BackendURL}/api/user`;

export const loginApi = async (credentials) => {
  try {
    const response = await axios.post(`${API_BASE_URL}/login`, credentials);
    return response.data;
  } catch (error) {
    throw error.response?.data || { message: "Login failed. Please try again." };
  }
};

export const registerApi = async (userData) => {
  try {
    const response = await axios.post(`${API_BASE_URL}/register`, userData);
    return response.data;
  } catch (error) {
    throw error.response?.data || { message: "Registration failed. Please try again." };
  }
};