import React from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import Auth from "./pages/Auth"; 
import ProfessionalChat from "./ProfessionalChat";
import AdminProfessionalChat from "./AdminProfessionalChat";

// 1. Create a Helper for Protection
const ProtectedRoute = ({ children, roleRequired }) => {
  const userToken = localStorage.getItem("token");
  const adminToken = localStorage.getItem("admintoken");
  const role = localStorage.getItem("role");

  if (roleRequired === "admin") {
    return adminToken && role === "admin" ? children : <Navigate to="/" replace />;
  }
  if (roleRequired === "user") {
    return userToken && role === "user" ? children : <Navigate to="/" replace />;
  }
  return children;
};

const AppRouter = () => {
  return (
    <Router>
      <Routes>
        {/* Public Route - Auth component handles its own internal redirect if logged in */}
        <Route path="/" element={<Auth />} />
        
        {/* User Route */}
        <Route 
          path="/chat" 
          element={
            <ProtectedRoute roleRequired="user">
              <ProfessionalChat />
            </ProtectedRoute>
          } 
        />

        {/* Admin Route */}
        <Route 
          path="/admin-terminal" 
          element={
            <ProtectedRoute roleRequired="admin">
              <AdminProfessionalChat />
            </ProtectedRoute>
          } 
        />

        {/* Catch-all */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
};

export default AppRouter;