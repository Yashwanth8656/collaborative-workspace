import React, { useEffect, useState, useRef, useCallback } from 'react';
import io from 'socket.io-client';
import './CollaborativeEditor.css';

const CollaborativeEditor = ({ documentId, token, user }) => {
  const [socket, setSocket] = useState(null);
  const [content, setContent] = useState('');
  const [activeUsers, setActiveUsers] = useState([]);
  const [cursors, setCursors] = useState({});
  const [isConnected, setIsConnected] = useState(false);
  const [version, setVersion] = useState(0);
  
  const editorRef = useRef(null);
  const selectionRef = useRef({ start: 0, end: 0 });
  const pendingOperations = useRef([]);
  const isApplyingOperation = useRef(false);
  
  // Initialize WebSocket connection
  useEffect(() => {
    const newSocket = io(process.env.REACT_APP_SOCKET_URL || 'http://localhost:4000', {
      auth: { token },
      transports: ['websocket', 'polling']
    });
    
    newSocket.on('connect', () => {
      console.log('Connected to server');
      setIsConnected(true);
      
      // Join document room
      newSocket.emit('join-document', documentId);
    });
    
    newSocket.on('disconnect', () => {
      console.log('Disconnected from server');
      setIsConnected(false);
    });
    
    newSocket.on('document-state', (state) => {
      console.log('Received document state:', state);
      setContent(state.content || '');
      setVersion(state.version || 0);
    });
    
    newSocket.on('active-users', (users) => {
      setActiveUsers(users);
    });
    
    newSocket.on('user-joined', (userData) => {
      console.log('User joined:', userData.username);
      setActiveUsers(prev => [...prev, userData]);
    });
    
    newSocket.on('user-left', (userData) => {
      console.log('User left:', userData.username);
      setActiveUsers(prev => prev.filter(u => u.userId !== userData.userId));
      setCursors(prev => {
        const newCursors = { ...prev };
        delete newCursors[userData.userId];
        return newCursors;
      });
    });
    
    newSocket.on('operation', (data) => {
      applyRemoteOperation(data);
    });
    
    newSocket.on('cursor-update', (data) => {
      setCursors(prev => ({
        ...prev,
        [data.userId]: {
          username: data.username,
          position: data.position,
          selection: data.selection
        }
      }));
    });
    
    newSocket.on('access-denied', () => {
      alert('You do not have access to this document');
    });
    
    setSocket(newSocket);
    
    return () => {
      newSocket.close();
    };
  }, [documentId, token]);
  
  // Apply remote operations from other users
  const applyRemoteOperation = useCallback((data) => {
    if (isApplyingOperation.current) {
      pendingOperations.current.push(data);
      return;
    }
    
    isApplyingOperation.current = true;
    
    const { operation, version: opVersion } = data;
    
    // Save current selection
    const editor = editorRef.current;
    if (!editor) {
      isApplyingOperation.current = false;
      return;
    }
    
    const selStart = editor.selectionStart;
    const selEnd = editor.selectionEnd;
    
    // Apply the operation
    setContent(currentContent => {
      let newContent = currentContent;
      
      switch (operation.type) {
        case 'insert':
          newContent = 
            currentContent.slice(0, operation.position) +
            operation.text +
            currentContent.slice(operation.position);
          break;
          
        case 'delete':
          newContent = 
            currentContent.slice(0, operation.position) +
            currentContent.slice(operation.position + operation.length);
          break;
          
        default:
          break;
      }
      
      return newContent;
    });
    
    setVersion(opVersion);
    
    // Restore selection with adjustment
    setTimeout(() => {
      if (editor === document.activeElement) {
        let newStart = selStart;
        let newEnd = selEnd;
        
        if (operation.type === 'insert' && operation.position <= selStart) {
          newStart += operation.text.length;
          newEnd += operation.text.length;
        } else if (operation.type === 'delete' && operation.position < selStart) {
          newStart -= Math.min(operation.length, selStart - operation.position);
          newEnd -= Math.min(operation.length, selEnd - operation.position);
        }
        
        editor.setSelectionRange(newStart, newEnd);
      }
      
      isApplyingOperation.current = false;
      
      // Process pending operations
      if (pendingOperations.current.length > 0) {
        const nextOp = pendingOperations.current.shift();
        applyRemoteOperation(nextOp);
      }
    }, 0);
  }, []);
  
  // Handle local text changes
  const handleChange = useCallback((e) => {
    if (isApplyingOperation.current) return;
    
    const newContent = e.target.value;
    const oldContent = content;
    
    // Calculate the operation
    const operation = calculateOperation(oldContent, newContent, selectionRef.current);
    
    if (operation && socket) {
      // Send operation to server
      socket.emit('operation', {
        documentId,
        operation,
        version
      });
      
      // Optimistically update local state
      setContent(newContent);
    }
  }, [content, socket, documentId, version]);
  
  // Calculate operation from content diff
  const calculateOperation = (oldContent, newContent, selection) => {
    const oldLen = oldContent.length;
    const newLen = newContent.length;
    
    if (newLen > oldLen) {
      // Insertion
      const insertPos = selection.start - (newLen - oldLen);
      const insertedText = newContent.slice(insertPos, selection.start);
      
      return {
        type: 'insert',
        position: insertPos,
        text: insertedText
      };
    } else if (newLen < oldLen) {
      // Deletion
      const deletePos = selection.start;
      const deleteLen = oldLen - newLen;
      
      return {
        type: 'delete',
        position: deletePos,
        length: deleteLen
      };
    }
    
    return null;
  };
  
  // Handle selection change (for cursor position)
  const handleSelect = useCallback((e) => {
    const start = e.target.selectionStart;
    const end = e.target.selectionEnd;
    
    selectionRef.current = { start, end };
    
    // Throttle cursor position updates
    if (socket && isConnected) {
      socket.emit('cursor-position', {
        documentId,
        position: start,
        selection: { start, end }
      });
    }
  }, [socket, documentId, isConnected]);
  
  // Render cursor overlays
  const renderCursors = () => {
    return Object.entries(cursors).map(([userId, cursor]) => {
      if (userId === user.id) return null;
      
      const colors = ['#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A', '#98D8C8'];
      const color = colors[parseInt(userId) % colors.length];
      
      return (
        <div
          key={userId}
          className="remote-cursor"
          style={{
            left: `${cursor.position * 7.2}px`,
            borderLeftColor: color
          }}
        >
          <div className="cursor-label" style={{ backgroundColor: color }}>
            {cursor.username}
          </div>
        </div>
      );
    });
  };
  
  return (
    <div className="collaborative-editor">
      <div className="editor-header">
        <div className="connection-status">
          <span className={`status-indicator ${isConnected ? 'connected' : 'disconnected'}`} />
          {isConnected ? 'Connected' : 'Disconnected'}
        </div>
        
        <div className="active-users">
          <span className="users-label">Active users ({activeUsers.length}):</span>
          {activeUsers.map((u, idx) => (
            <span key={u.userId} className="user-badge">
              {u.username}
            </span>
          ))}
        </div>
        
        <div className="version-info">
          v{version}
        </div>
      </div>
      
      <div className="editor-container">
        {renderCursors()}
        <textarea
          ref={editorRef}
          className="editor-textarea"
          value={content}
          onChange={handleChange}
          onSelect={handleSelect}
          placeholder="Start typing..."
          disabled={!isConnected}
        />
      </div>
    </div>
  );
};

export default CollaborativeEditor;