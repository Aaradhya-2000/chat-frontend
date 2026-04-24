import { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate } from "react-router-dom";
import { FaTicketAlt, FaCheck, FaCheckDouble, FaSpinner, FaTimes } from "react-icons/fa";
import { FiSend, FiLogOut } from "react-icons/fi";
import io from "socket.io-client";
import axios from 'axios';
import './ProfessionalChat.css';

const BackendURL = `http://192.168.1.4:3001`;
let socket = null;

const ProfessionalChat = () => {
  const navigate = useNavigate();
  const storedName = localStorage.getItem("userName") || "Member";
  const userId = localStorage.getItem("userId") || Date.now().toString();

  if (!localStorage.getItem("userId")) {
    localStorage.setItem("userId", userId);
  }

  const [messageInput, setMessageInput] = useState("");
  const [messages, setMessages] = useState([]);
  const [isSending, setIsSending] = useState(false);
  const [isAdminTyping, setIsAdminTyping] = useState(false);
  const [currentTicket, setCurrentTicket] = useState(null);
  const [showTicketForm, setShowTicketForm] = useState(false);
  const [ticketDescription, setTicketDescription] = useState("");
  const [ticketSubject, setTicketSubject] = useState("");
  const [loading, setLoading] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);
  const [lastMessageCount, setLastMessageCount] = useState(0);

  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const socketInitialized = useRef(false);
  const messageIdsRef = useRef(new Set());

  // Initialize socket
  useEffect(() => {
    if (!socketInitialized.current) {
      socket = io(BackendURL, {
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 1000
      });

      socket.on('connect', () => {
        console.log('✅ User socket connected');
        setSocketConnected(true);
        if (currentTicket?._id && currentTicket.status === "approved") {
          socket.emit("join_chat", { room: currentTicket._id, user: storedName, isAdmin: false, userId });
        }
      });

      socket.on('disconnect', () => {
        console.log('❌ Socket disconnected');
        setSocketConnected(false);
      });

      socketInitialized.current = true;
    }

    return () => {
      if (socket) {
        socket.off('connect');
        socket.off('disconnect');
      }
    };
  }, []);

  const fetchTicketAndHistory = useCallback(async () => {
    if (!userId) return;
    
    setLoading(true);
    try {
      const res = await axios.get(`${BackendURL}/api/ticket/active/${userId}`);
      const ticket = res.data?.ticket || null;
      setCurrentTicket(ticket);

      if (ticket && ticket.status === "approved") {
        const history = await axios.get(`${BackendURL}/api/message/history/${ticket._id}`);
        setMessages(history.data || []);
        setLastMessageCount(history.data.length);
        messageIdsRef.current.clear();
        history.data.forEach(msg => messageIdsRef.current.add(msg._id));

        if (socket && socketConnected) {
          socket.emit("join_chat", { room: ticket._id, user: storedName, isAdmin: false, userId });
          socket.emit("message_seen", { room: ticket._id });
        }
      }
    } catch (err) {
      console.error("Fetch error:", err);
    } finally {
      setLoading(false);
    }
  }, [userId, storedName, socketConnected]);

  useEffect(() => {
    fetchTicketAndHistory();
  }, [fetchTicketAndHistory]);

  // 🔥 POLLING FOR NEW MESSAGES - Har 2 second mein
  useEffect(() => {
    if (!currentTicket || currentTicket.status !== "approved") return;
    
    const interval = setInterval(async () => {
      try {
        const res = await axios.get(`${BackendURL}/api/message/history/${currentTicket._id}`);
        if (res.data.length !== lastMessageCount) {
          console.log("📩 New messages via polling!");
          setMessages(res.data);
          setLastMessageCount(res.data.length);
          await axios.put(`${BackendURL}/api/message/mark-read/${currentTicket._id}`);
          if (socket && socketConnected) {
            socket.emit("message_seen", { room: currentTicket._id });
          }
        }
      } catch (err) {
        console.error("Polling error:", err);
      }
    }, 2000);
    
    return () => clearInterval(interval);
  }, [currentTicket, lastMessageCount, socketConnected]);

  // Socket event listeners
  useEffect(() => {
    if (!socket) return;

    const handleReceiveMessage = (data) => {
      console.log("📩 Message received via socket:", data);
      if (currentTicket && data.room === currentTicket._id) {
        if (messageIdsRef.current.has(data._id)) return;
        messageIdsRef.current.add(data._id);
        setMessages(prev => [...prev, data]);
        setLastMessageCount(prev => prev + 1);
        
        if (data.isAdmin && socket && socketConnected) {
          socket.emit("message_seen", { room: currentTicket._id });
        }
      }
    };

    const handleUserReadMessages = (data) => {
      if (currentTicket && data.room === currentTicket._id) {
        setMessages(prev => prev.map(m => ({ ...m, read: true })));
      }
    };

    const handleMessageReadByUser = (data) => {
      if (currentTicket && data.room === currentTicket._id) {
        setMessages(prev => prev.map(m => 
          m._id === data.messageId ? { ...m, read: true } : m
        ));
      }
    };

    const handleDisplayTyping = (data) => {
      if (data.isAdmin && currentTicket && data.room === currentTicket._id) {
        setIsAdminTyping(true);
        setTimeout(() => setIsAdminTyping(false), 3000);
      }
    };

    const handleTicketUpdated = (data) => {
      console.log("🎫 Ticket updated:", data);
      if (data.ticket) {
        setCurrentTicket(data.ticket);
        if (data.status === "approved" && socket && socketConnected) {
          axios.get(`${BackendURL}/api/message/history/${data.ticket._id}`)
            .then(res => {
              setMessages(res.data || []);
              setLastMessageCount(res.data.length);
            })
            .catch(err => console.error(err));
          socket.emit("join_chat", { room: data.ticket._id, user: storedName, isAdmin: false, userId });
        }
      }
    };

    socket.on("receive_message", handleReceiveMessage);
    socket.on("user_read_messages", handleUserReadMessages);
    socket.on("message_read_by_user", handleMessageReadByUser);
    socket.on("display_typing", handleDisplayTyping);
    socket.on("ticket_updated", handleTicketUpdated);

    return () => {
      socket.off("receive_message", handleReceiveMessage);
      socket.off("user_read_messages", handleUserReadMessages);
      socket.off("message_read_by_user", handleMessageReadByUser);
      socket.off("display_typing", handleDisplayTyping);
      socket.off("ticket_updated", handleTicketUpdated);
      messageIdsRef.current.clear();
    };
  }, [currentTicket, socketConnected, storedName, userId]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!messageInput.trim() || isSending || currentTicket?.status !== "approved") return;

    const payload = {
      room: currentTicket._id,
      senderId: userId,
      senderName: storedName,
      message: messageInput,
      isAdmin: false,
      read: false,
      time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
    };

    try {
      setIsSending(true);
      const res = await axios.post(`${BackendURL}/api/message/send`, payload);

      if (res.data.success) {
        const newMessage = { ...payload, _id: res.data.data?._id || Date.now().toString() };
        messageIdsRef.current.add(newMessage._id);
        
        if (socket && socketConnected) {
          socket.emit("send_message", newMessage);
        }
        
        setMessages(prev => [...prev, newMessage]);
        setLastMessageCount(prev => prev + 1);
        setMessageInput("");
        
        if (socket && socketConnected) {
          socket.emit("typing", { room: currentTicket._id, user: storedName, isAdmin: false, isTyping: false });
        }
      }
    } catch (err) {
      console.error("Send error:", err);
    } finally {
      setIsSending(false);
    }
  };

  const handleInputChange = (e) => {
    setMessageInput(e.target.value);
    const room = currentTicket?._id;
    if (room && currentTicket?.status === "approved" && socket && socketConnected) {
      socket.emit("typing", { room, user: storedName, isAdmin: false, isTyping: true });
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        if (socket && socketConnected) {
          socket.emit("typing", { room, user: storedName, isAdmin: false, isTyping: false });
        }
      }, 3000);
    }
  };

  const createNewTicket = async () => {
    if (!ticketDescription.trim()) return;

    try {
      setLoading(true);
      const response = await axios.post(`${BackendURL}/api/ticket/create`, {
        userId,
        userName: storedName,
        subject: ticketSubject || "Support Request",
        description: ticketDescription
      });

      if (response.data.success) {
        setShowTicketForm(false);
        setTicketDescription("");
        setTicketSubject("");
        
        if (socket && socketConnected) {
          socket.emit("new_ticket", response.data.ticket);
        }
        
        setCurrentTicket(response.data.ticket);
        setLoading(false);
      }
    } catch (err) {
      console.error("Create ticket error:", err);
      alert(err.response?.data?.message || "Failed to create ticket");
      setLoading(false);
    }
  };

  // Polling for ticket status
  useEffect(() => {
    const interval = setInterval(() => {
      if (currentTicket && currentTicket.status === "pending") {
        axios.get(`${BackendURL}/api/ticket/active/${userId}`)
          .then(res => {
            const updatedTicket = res.data?.ticket;
            if (updatedTicket && updatedTicket.status !== currentTicket.status) {
              setCurrentTicket(updatedTicket);
              if (updatedTicket.status === "approved") {
                axios.get(`${BackendURL}/api/message/history/${updatedTicket._id}`)
                  .then(res => {
                    setMessages(res.data || []);
                    setLastMessageCount(res.data.length);
                  })
                  .catch(err => console.error(err));
              }
            }
          })
          .catch(err => console.error(err));
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [currentTicket, userId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  if (loading && !currentTicket) {
    return (
      <div className="app-portal">
        <div className="portal-container">
          <div className="loading-state">
            <FaSpinner className="spinner" />
            <p>Loading...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-portal">
      <div className="portal-container">
        <header className="portal-header">
          <div className="user-brand">
            <div className="brand-avatar">{storedName[0].toUpperCase()}</div>
            <div className="brand-info">
              <h3>Support Center</h3>
              <div className="status-indicator">
                <span className={`dot ${currentTicket?.status === "approved" ? "active" : "inactive"}`}></span>
                {currentTicket?.status === "approved" ? "Chat Active" :
                 currentTicket?.status === "pending" ? "Waiting for approval" : "No Active Ticket"}
              </div>
            </div>
          </div>
          <button onClick={() => {
            if (socket) socket.disconnect();
            localStorage.clear();
            navigate("/");
          }} className="logout-btn">
            <FiLogOut />
          </button>
        </header>

        <main className="chat-feed">
          {!currentTicket ? (
            <div className="empty-ticket-state">
              <FaTicketAlt size={50} />
              <h3>No Active Ticket</h3>
              <button onClick={() => setShowTicketForm(true)} className="create-ticket-btn">Create New Ticket</button>
            </div>
          ) : currentTicket.status === "pending" ? (
            <div className="pending-ticket-state">
              <FaSpinner className="spinner" size={40} />
              <h3>Ticket Pending Approval</h3>
              <div className="ticket-details-preview">
                <strong>Subject:</strong> {currentTicket.subject}<br />
                <strong>Description:</strong> {currentTicket.description}
              </div>
            </div>
          ) : currentTicket.status === "rejected" ? (
            <div className="rejected-ticket-state">
              <FaTimes size={50} />
              <h3>Ticket Rejected</h3>
              <button onClick={() => setShowTicketForm(true)} className="create-ticket-btn">Create New Ticket</button>
            </div>
          ) : currentTicket.status === "closed" ? (
            <div className="closed-ticket-state">
              <FaTicketAlt size={50} />
              <h3>Ticket Closed</h3>
              <button onClick={() => setShowTicketForm(true)} className="create-ticket-btn">Create New Ticket</button>
            </div>
          ) : (
            <>
              <div className="system-msg">Ticket ID: {currentTicket._id?.slice(-8)}</div>
              {messages.map((msg, idx) => (
                <div key={msg._id || idx} className={`msg-row ${msg.isAdmin ? 'them' : 'me'}`}>
                  <div className="msg-bubble">
                    <div className="msg-sender">{msg.senderName}</div>
                    <div className="msg-text">{msg.message}</div>
                    <div className="msg-time">
                      {msg.time}
                      {!msg.isAdmin && (
                        <span className="read-status" title={msg.read ? "Read" : "Sent"}>
                          {msg.read ? <FaCheckDouble size={12} color="#4fc3f7" /> : <FaCheck size={12} />}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              {isAdminTyping && (
                <div className="typing-indicator">
                  <span className="typing-dots"></span>
                  <span className="typing-text">Support is typing...</span>
                </div>
              )}
            </>
          )}
          <div ref={messagesEndRef} />
        </main>

        <footer className="interaction-area">
          {currentTicket?.status === "approved" ? (
            <form onSubmit={handleSendMessage} className="input-group">
              <input 
                value={messageInput} 
                onChange={handleInputChange} 
                placeholder="Type your message..." 
                disabled={isSending}
              />
              <button type="submit" disabled={!messageInput.trim() || isSending}>
                {isSending ? <FaSpinner className="spinner" /> : <FiSend />}
              </button>
            </form>
          ) : (!currentTicket || currentTicket.status === "pending" || currentTicket.status === "rejected" || currentTicket.status === "closed") && (
            <button onClick={() => setShowTicketForm(true)} className="create-ticket-btn full-width">Create Support Ticket</button>
          )}
        </footer>

        {showTicketForm && (
          <div className="ticket-modal-overlay" onClick={() => setShowTicketForm(false)}>
            <div className="ticket-modal" onClick={(e) => e.stopPropagation()}>
              <h3>Create New Ticket</h3>
              <input type="text" placeholder="Subject" value={ticketSubject} onChange={(e) => setTicketSubject(e.target.value)} className="ticket-input" />
              <textarea placeholder="Describe your issue..." value={ticketDescription} onChange={(e) => setTicketDescription(e.target.value)} className="ticket-textarea" rows="5" />
              <div className="modal-actions">
                <button onClick={createNewTicket} className="submit-btn" disabled={!ticketDescription.trim() || loading}>
                  {loading ? <FaSpinner className="spinner" /> : "Submit Ticket"}
                </button>
                <button onClick={() => setShowTicketForm(false)} className="cancel-btn">Cancel</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ProfessionalChat;