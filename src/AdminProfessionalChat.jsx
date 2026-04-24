import { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate } from "react-router-dom";
import { FaChevronLeft, FaRegComments, FaCircle, FaCheck, FaTimes, FaLock, FaCheckDouble, FaSpinner } from "react-icons/fa";
import { FiSend, FiLogOut, FiUser } from "react-icons/fi";
import io from "socket.io-client";
import axios from 'axios';
import './AdminChat.css';

const BackendURL = `http://192.168.1.3:3001`;
let socket = null;

const AdminProfessionalChat = () => {
  const navigate = useNavigate();
  const adminName = localStorage.getItem("userName") || "Admin";
  const adminId = localStorage.getItem("userId") || "admin_01";

  const [activeQueue, setActiveQueue] = useState([]);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [messageInput, setMessageInput] = useState("");
  const [messages, setMessages] = useState([]);
  const [isSending, setIsSending] = useState(false);
  const [userIsTyping, setUserIsTyping] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [newTicketAlert, setNewTicketAlert] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);
  const [lastMessageCount, setLastMessageCount] = useState(0);
  const [lastTicketCount, setLastTicketCount] = useState(0);

  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const socketInitialized = useRef(false);
  const messageIdsRef = useRef(new Set());

  // 🔥 FETCH TICKETS (POLLING EVERY 2 SECONDS)
  const fetchQueue = useCallback(async () => {
    try {
      const res = await axios.get(`${BackendURL}/api/ticket/all`);
      const newTickets = res.data;
      
      if (newTickets.length > lastTicketCount && lastTicketCount > 0) {
        console.log("🎫 New ticket detected via polling!");
        setNewTicketAlert(true);
        setTimeout(() => setNewTicketAlert(false), 3000);
      }
      
      setActiveQueue(newTickets);
      setLastTicketCount(newTickets.length);
    } catch (err) { console.error(err); }
  }, [lastTicketCount]);

  // 🔥 FETCH MESSAGES (POLLING EVERY 2 SECONDS)
  const fetchMessages = useCallback(async (roomId) => {
    if (!roomId) return;
    try {
      const res = await axios.get(`${BackendURL}/api/message/history/${roomId}`);
      if (res.data.length !== lastMessageCount) {
        console.log("📩 New messages detected via polling!");
        setMessages(res.data);
        setLastMessageCount(res.data.length);
        await axios.put(`${BackendURL}/api/message/mark-read/${roomId}`);
      }
    } catch (err) { console.error(err); }
  }, [lastMessageCount]);

  const fetchChatHistory = useCallback(async (roomId) => {
    if (!roomId) return;
    setLoadingMessages(true);
    try {
      const res = await axios.get(`${BackendURL}/api/message/history/${roomId}`);
      setMessages(res.data || []);
      setLastMessageCount(res.data.length);
      messageIdsRef.current.clear();
      res.data.forEach(msg => messageIdsRef.current.add(msg._id));
      await axios.put(`${BackendURL}/api/message/mark-read/${roomId}`);
      if (socket && socketConnected) {
        socket.emit("message_seen", { room: roomId });
      }
    } catch (err) { console.error(err); }
    setLoadingMessages(false);
  }, [socketConnected]);

  // Socket init
  useEffect(() => {
    if (!socketInitialized.current) {
      socket = io(BackendURL, { transports: ['websocket', 'polling'], reconnection: true });
      socket.on('connect', () => {
        console.log('✅ Admin socket connected');
        setSocketConnected(true);
        socket.emit("join_chat", { room: "admin_global_room", user: adminName, isAdmin: true, userId: adminId });
      });
      socket.on('disconnect', () => setSocketConnected(false));
      socketInitialized.current = true;
    }
    return () => {
      if (socket) {
        socket.off('connect');
        socket.off('disconnect');
      }
    };
  }, [adminName, adminId]);

  // 🔥 POLLING FOR TICKETS - Har 2 second mein
  useEffect(() => {
    fetchQueue();
    const interval = setInterval(() => fetchQueue(), 2000);
    return () => clearInterval(interval);
  }, [fetchQueue]);

  // 🔥 POLLING FOR MESSAGES - Har 2 second mein
  useEffect(() => {
    if (!selectedRoom || selectedRoom.status !== "approved") return;
    fetchMessages(selectedRoom._id);
    const interval = setInterval(() => fetchMessages(selectedRoom._id), 2000);
    return () => clearInterval(interval);
  }, [selectedRoom, fetchMessages]);

  // Socket listeners
  useEffect(() => {
    if (!socket) return;

    socket.on("ticket_updated_broadcast", (updatedTicket) => {
      setActiveQueue(prev => prev.map(t => t._id === updatedTicket._id ? updatedTicket : t));
      if (selectedRoom?._id === updatedTicket._id) setSelectedRoom(updatedTicket);
    });

    socket.on("receive_message", (data) => {
      if (selectedRoom && data.room === selectedRoom._id) {
        if (messageIdsRef.current.has(data._id)) return;
        messageIdsRef.current.add(data._id);
        setMessages(prev => [...prev, data]);
        setLastMessageCount(prev => prev + 1);
        socket.emit("message_seen", { room: selectedRoom._id });
        axios.put(`${BackendURL}/api/message/mark-read/${selectedRoom._id}`);
      }
    });

    socket.on("display_typing", (data) => {
      if (selectedRoom && data.room === selectedRoom._id && !data.isAdmin) {
        setUserIsTyping(true);
        setTimeout(() => setUserIsTyping(false), 3000);
      }
    });

    socket.on("update_online_users", (users) => {
      setOnlineUsers(users);
    });

    return () => {
      socket.off("ticket_updated_broadcast");
      socket.off("receive_message");
      socket.off("display_typing");
      socket.off("update_online_users");
      messageIdsRef.current.clear();
    };
  }, [selectedRoom, socketConnected]);

  const handleSelectUser = async (user) => {
    if (selectedRoom?._id === user._id) return;
    setSelectedRoom(user);
    setUserIsTyping(false);
    setMessages([]);
    setLastMessageCount(0);
    messageIdsRef.current.clear();
    await fetchChatHistory(user._id);
    if (socket && socketConnected) {
      socket.emit("join_chat", { room: user._id, user: adminName, isAdmin: true, userId: user.userId });
      socket.emit("message_seen", { room: user._id });
    }
  };

  const handleAdminSend = async (e) => {
    e.preventDefault();
    if (!messageInput.trim() || !selectedRoom || isSending || selectedRoom.status !== "approved") return;
    
    const payload = {
      room: selectedRoom._id,
      senderId: adminId,
      senderName: adminName,
      message: messageInput,
      isAdmin: true,
      read: false,
      time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
    };
    
    try {
      setIsSending(true);
      const res = await axios.post(`${BackendURL}/api/message/send`, payload);
      if (res.data.success) {
        const newMessage = { ...payload, _id: res.data.data?._id || Date.now() };
        messageIdsRef.current.add(newMessage._id);
        if (socket && socketConnected) socket.emit("send_message", newMessage);
        setMessages(prev => [...prev, newMessage]);
        setLastMessageCount(prev => prev + 1);
        setMessageInput("");
        if (socket && socketConnected) socket.emit("typing", { room: selectedRoom._id, user: adminName, isAdmin: true, isTyping: false });
      }
    } catch (err) { console.error(err); } finally { setIsSending(false); }
  };

  const handleInputChange = (e) => {
    setMessageInput(e.target.value);
    if (selectedRoom && socket && socketConnected && selectedRoom.status === "approved") {
      socket.emit("typing", { room: selectedRoom._id, user: adminName, isAdmin: true, isTyping: true });
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        if (socket && socketConnected) {
          socket.emit("typing", { room: selectedRoom._id, user: adminName, isAdmin: true, isTyping: false });
        }
      }, 3000);
    }
  };

  const handleApproveTicket = async (id) => {
    await axios.put(`${BackendURL}/api/ticket/${id}/approve`);
    if (socket && socketConnected) socket.emit("ticket_status_changed", { ticketId: id, status: "approved" });
    await fetchQueue();
  };
  
  const handleRejectTicket = async (id) => {
    await axios.put(`${BackendURL}/api/ticket/${id}/reject`);
    if (socket && socketConnected) socket.emit("ticket_status_changed", { ticketId: id, status: "rejected" });
    await fetchQueue();
  };

  const handleCloseTicket = async (id) => {
    if (!window.confirm("Close this ticket?")) return;
    try {
      await axios.put(`${BackendURL}/api/ticket/${id}/close`);
      if (socket && socketConnected) socket.emit("ticket_status_changed", { ticketId: id, status: "closed" });
      await fetchQueue();
      if (selectedRoom?._id === id) {
        setSelectedRoom(null);
        setMessages([]);
      }
    } catch (err) { console.error(err); }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const isOnline = (userId) => onlineUsers.some(u => u.userId === userId);

  return (
    <div className={`admin-portal ${selectedRoom ? 'chat-open' : 'list-open'}`}>
      <div className="admin-layout">
        <aside className="sidebar">
          <header className="sidebar-header">
            <h1>Tickets {newTicketAlert && <span className="new-ticket-badge">New!</span>}</h1>
            <button onClick={() => { if (socket) socket.disconnect(); navigate("/"); }} className="logout-btn"><FiLogOut /></button>
          </header>
          <div className="user-list">
            {activeQueue.map(ticket => (
              <div 
                key={ticket._id} 
                onClick={() => handleSelectUser(ticket)} 
                className={`user-card ${selectedRoom?._id === ticket._id ? 'active' : ''}`}
              >
                <div className="user-avatar-wrapper">
                  <div className="user-avatar">
                    {ticket.userName ? ticket.userName[0].toUpperCase() : <FiUser />}
                  </div>
                  {isOnline(ticket.userId) && <FaCircle className="online-indicator-dot" />}
                </div>
                <div className="user-info">
                  <span className="username">{ticket.userName}</span>
                  <p className="ticket-description">{ticket.description?.substring(0, 40)}...</p>
                  <span className={`ticket-status status-${ticket.status}`}>{ticket.status}</span>
                </div>
                {ticket.status === "pending" && (
                  <div className="ticket-actions">
                    <button onClick={(e) => { e.stopPropagation(); handleApproveTicket(ticket._id); }} className="approve-btn" title="Approve">
                      <FaCheck />
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); handleRejectTicket(ticket._id); }} className="reject-btn" title="Reject">
                      <FaTimes />
                    </button>
                  </div>
                )}
                {ticket.status === "approved" && (
                  <button onClick={(e) => { e.stopPropagation(); handleCloseTicket(ticket._id); }} className="close-btn" title="Close Ticket">
                    <FaLock />
                  </button>
                )}
              </div>
            ))}
            {activeQueue.length === 0 && (
              <div className="empty-queue">No tickets available</div>
            )}
          </div>
        </aside>

        <main className="workspace">
          {selectedRoom ? (
            <div className="chat-container">
              <header className="chat-header">
                <button onClick={() => setSelectedRoom(null)} className="back-btn">
                  <FaChevronLeft />
                </button>
                <div className="chat-header-info">
                  <h2>{selectedRoom.userName}</h2>
                  <p className="ticket-subject">{selectedRoom.subject}</p>
                </div>
                <div className="chat-status">
                  {isOnline(selectedRoom.userId) ? (
                    <span className="online-status"><FaCircle /> Online</span>
                  ) : (
                    <span className="offline-status"><FaCircle /> Offline</span>
                  )}
                </div>
              </header>
              
              <div className="message-area">
                {loadingMessages && (
                  <div className="loading-messages">
                    <FaSpinner className="spinner" /> Loading messages...
                  </div>
                )}
                {messages.map((msg, idx) => (
                  <div key={msg._id || idx} className={`msg-row ${msg.isAdmin ? 'admin' : 'client'}`}>
                    <div className="msg-bubble">
                      <div className="msg-sender">{msg.senderName}</div>
                      <p>{msg.message}</p>
                      <div className="msg-time">
                        {msg.time}
                        {msg.isAdmin && (
                          <span className="tick-icon" title={msg.read ? "Read" : "Sent"}>
                            {msg.read ? <FaCheckDouble size={12} color="#4fc3f7" /> : <FaCheck size={12} />}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                {userIsTyping && (
                  <div className="typing-indicator">
                    <span className="typing-dots"></span>
                    <span className="typing-text">User is typing...</span>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>
              
              <footer className="chat-footer">
                <form onSubmit={handleAdminSend} className="input-group">
                  <input 
                    value={messageInput} 
                    onChange={handleInputChange} 
                    placeholder="Type a message..." 
                    disabled={selectedRoom.status !== "approved"}
                  />
                  <button type="submit" disabled={!messageInput.trim() || isSending || selectedRoom.status !== "approved"}>
                    {isSending ? <FaSpinner className="spinner" /> : <FiSend />}
                  </button>
                </form>
                {selectedRoom.status !== "approved" && (
                  <div className="chat-disabled-msg">Chat is only available for approved tickets</div>
                )}
              </footer>
            </div>
          ) : (
            <div className="empty-state">
              <FaRegComments />
              <h3>Select a ticket to start chatting</h3>
              <p>Click on any ticket from the sidebar</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default AdminProfessionalChat;