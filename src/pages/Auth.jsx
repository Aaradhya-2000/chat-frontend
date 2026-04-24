import React, { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { FaUser, FaLock, FaIdCard, FaArrowRight, FaSpinner, FaUserShield, FaEnvelope } from "react-icons/fa";
import { toast } from "react-toastify";
import { loginApi, registerApi } from "../api/auth-api";
import { adminLoginApi } from "../api/admin-api";
import "../css/Auth.css";

const Auth = () => {
  const navigate = useNavigate();
  const [authType, setAuthType] = useState("user"); 
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  
  const [formData, setFormData] = useState({ 
    name: "", 
    userId: "", 
    email: "", 
    password: "" 
  });

  // Check for existing sessions
  const userToken = localStorage.getItem("token");
  const adminToken = localStorage.getItem("admintoken");
  const currentRole = localStorage.getItem("role");

  // Redirect logic
  if (userToken && currentRole === "user") {
    return <Navigate to="/chat" replace />;
  }
  
  if (adminToken && currentRole === "admin") {
    return <Navigate to="/admin-terminal" replace />;
  }

  const handleInputChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);

    try {
      let result;
      
      if (authType === "admin") {
        // Admin login
        result = await adminLoginApi({ email: formData.email, password: formData.password });
        
        if (result && result.success) {
          localStorage.setItem("admintoken", result.token);
          localStorage.setItem("role", "admin");
          localStorage.setItem("userName", result.user?.name || "Admin");
          localStorage.setItem("userId", result.user?.userId || "admin_01");
          toast.success("Admin login successful!");
          navigate("/admin-terminal");
        } else {
          toast.error(result?.message || "Admin login failed");
        }
      } else {
        // User login/register
        if (isLogin) {
          result = await loginApi({ userId: formData.userId, password: formData.password });
          
          if (result && result.success) {
            localStorage.setItem("token", result.token);
            localStorage.setItem("role", "user");
            localStorage.setItem("userName", result.user?.name);
            localStorage.setItem("userId", result.user?.userId);
            toast.success("Login successful!");
            navigate("/chat");
          } else {
            toast.error(result?.message || "Login failed");
          }
        } else {
          // Register
          if (!formData.name || !formData.userId || !formData.password) {
            toast.error("All fields are required for registration");
            setLoading(false);
            return;
          }
          
          result = await registerApi({ 
            name: formData.name, 
            userId: formData.userId, 
            password: formData.password 
          });
          
          if (result && result.success) {
            localStorage.setItem("token", result.token);
            localStorage.setItem("role", "user");
            localStorage.setItem("userName", result.user?.name);
            localStorage.setItem("userId", result.user?.userId);
            toast.success("Registration successful!");
            navigate("/chat");
          } else {
            toast.error(result?.message || "Registration failed");
          }
        }
      }
    } catch (error) {
      toast.error(error.message || "Connection Error");
      console.error("Auth error:", error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-wrapper">
      <div className="auth-card">
        <div className="role-toggle">
          <button 
            className={authType === "user" ? "active" : ""} 
            onClick={() => { setAuthType("user"); setIsLogin(true); setFormData({ name: "", userId: "", email: "", password: "" }); }}
          >
            User Portal
          </button>
          <button 
            className={authType === "admin" ? "active" : ""} 
            onClick={() => { setAuthType("admin"); setIsLogin(true); setFormData({ name: "", userId: "", email: "", password: "" }); }}
          >
            Admin Portal
          </button>
        </div>

        <div className="auth-header">
          <div className="auth-logo">{authType === "admin" ? <FaUserShield /> : "H"}</div>
          <h2>{authType === "admin" ? "Admin Secure Login" : (isLogin ? "Member Login" : "New Registration")}</h2>
          <p>{authType === "admin" ? "Encrypted Root Access" : "Hariom Financial Network"}</p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          {/* Registration fields - only for user registration */}
          {!isLogin && authType === "user" && (
            <>
              <div className="input-group">
                <FaUser className="input-icon" />
                <input 
                  type="text" 
                  name="name" 
                  placeholder="Full Name" 
                  required 
                  value={formData.name} 
                  onChange={handleInputChange} 
                />
              </div>
              <div className="input-group">
                <FaIdCard className="input-icon" />
                <input 
                  type="text" 
                  name="userId" 
                  placeholder="User ID" 
                  required 
                  value={formData.userId} 
                  onChange={handleInputChange} 
                />
              </div>
            </>
          )}

          {/* Login fields */}
          {authType === "admin" ? (
            <div className="input-group">
              <FaEnvelope className="input-icon" />
              <input 
                type="email" 
                name="email" 
                placeholder="Admin Email" 
                required 
                value={formData.email} 
                onChange={handleInputChange} 
              />
            </div>
          ) : (
            isLogin && (
              <div className="input-group">
                <FaIdCard className="input-icon" />
                <input 
                  type="text" 
                  name="userId" 
                  placeholder="User ID" 
                  required 
                  value={formData.userId} 
                  onChange={handleInputChange} 
                />
              </div>
            )
          )}

          {/* Password field for all */}
          <div className="input-group">
            <FaLock className="input-icon" />
            <input 
              type="password" 
              name="password" 
              placeholder="Password" 
              required 
              value={formData.password} 
              onChange={handleInputChange} 
            />
          </div>

          <button type="submit" className="auth-submit" disabled={loading}>
            {loading ? <FaSpinner className="animate-spin" /> : (isLogin ? "Authorize" : "Register")} 
            {!loading && <FaArrowRight />}
          </button>
        </form>

        {authType === "user" && (
          <div className="auth-toggle-text">
            {isLogin ? "Need a member account?" : "Already registered?"}
            <button 
              type="button" 
              onClick={() => {
                setIsLogin(!isLogin);
                setFormData({ name: "", userId: "", email: "", password: "" });
              }}
            >
              {isLogin ? "Create Account" : "Login here"}
            </button>
          </div>
        )}

        {/* Admin demo credentials hint */}
        {authType === "admin" && (
          <div className="demo-credentials">
            <p>Demo Admin Access:</p>
            <small>Email: admin@hariom.com</small>
            <small>Password: admin123</small>
          </div>
        )}
      </div>
    </div>
  );
};

export default Auth;