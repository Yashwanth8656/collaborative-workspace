import React, { useState, useEffect } from 'react';
import CollaborativeEditor from './components/CollaborativeEditor';
import './App.css';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:4000';

function App() {
  const [token, setToken] = useState(localStorage.getItem('token'));
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [documents, setDocuments] = useState([]);
  const [selectedDocument, setSelectedDocument] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newDocTitle, setNewDocTitle] = useState('');

  // Check if user is already logged in
  useEffect(() => {
    if (token) {
      fetchUserData();
      fetchDocuments();
    }
  }, [token]);

  const fetchUserData = async () => {
    try {
      const response = await fetch(`${API_URL}/api/auth/me`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.ok) {
        const data = await response.json();
        setUser(data.user);
      } else {
        // Token invalid, logout
        handleLogout();
      }
    } catch (err) {
      console.error('Failed to fetch user data:', err);
    }
  };

  const fetchDocuments = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/documents`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.ok) {
        const data = await response.json();
        setDocuments(data.documents);
      }
    } catch (err) {
      console.error('Failed to fetch documents:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });

      const data = await response.json();

      if (response.ok) {
        setToken(data.token);
        setUser(data.user);
        localStorage.setItem('token', data.token);
        fetchDocuments();
      } else {
        alert(data.error || 'Login failed');
      }
    } catch (err) {
      alert('Login failed: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    setDocuments([]);
    setSelectedDocument(null);
    localStorage.removeItem('token');
  };

  const handleCreateDocument = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/api/documents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          title: newDocTitle || 'Untitled Document',
          content: '',
          isPublic: false
        })
      });

      const data = await response.json();

      if (response.ok) {
        setNewDocTitle('');
        setShowCreateForm(false);
        fetchDocuments();
        alert('Document created successfully!');
      } else {
        alert(data.error || 'Failed to create document');
      }
    } catch (err) {
      alert('Failed to create document: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenDocument = (doc) => {
    setSelectedDocument(doc);
  };

  const handleBackToList = () => {
    setSelectedDocument(null);
    fetchDocuments(); // Refresh list
  };

  // Login Screen
  if (!token) {
    return (
      <div style={styles.container}>
        <div style={styles.loginBox}>
          <h1 style={styles.title}>📝 Collaborative Workspace</h1>
          <h2 style={styles.subtitle}>Login</h2>
          <form onSubmit={handleLogin}>
            <div style={styles.formGroup}>
              <input
                type="email"
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={styles.input}
                required
              />
            </div>
            <div style={styles.formGroup}>
              <input
                type="password"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={styles.input}
                required
              />
            </div>
            <button 
              type="submit"
              style={styles.button}
              disabled={loading}
            >
              {loading ? 'Logging in...' : 'Login'}
            </button>
          </form>
          <div style={styles.testAccounts}>
            <p style={styles.testAccountsTitle}>Test Accounts:</p>
            <p style={styles.testAccount}>📧 admin@example.com | 🔑 password123</p>
            <p style={styles.testAccount}>📧 test@example.com | 🔑 password123</p>
            <p style={styles.testAccount}>📧 john@example.com | 🔑 password123</p>
          </div>
        </div>
      </div>
    );
  }

  // Document Editor Screen
  if (selectedDocument) {
    return (
      <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
        <div style={styles.editorHeader}>
          <button onClick={handleBackToList} style={styles.backButton}>
            ← Back to Documents
          </button>
          <h2 style={styles.docTitle}>{selectedDocument.title}</h2>
          <div style={styles.userInfo}>
            Logged in as: <strong>{user?.username}</strong>
            <button onClick={handleLogout} style={styles.logoutButton}>Logout</button>
          </div>
        </div>
        <CollaborativeEditor 
          documentId={selectedDocument._id}
          token={token} 
          user={user} 
        />
      </div>
    );
  }

  // Document List Screen
  return (
    <div style={styles.container}>
      <div style={styles.documentList}>
        <div style={styles.header}>
          <h1 style={styles.title}>📝 My Documents</h1>
          <div style={styles.headerActions}>
            <span style={styles.welcomeText}>Welcome, <strong>{user?.username}</strong></span>
            <button onClick={handleLogout} style={styles.logoutButton}>Logout</button>
          </div>
        </div>

        <div style={styles.actions}>
          <button 
            onClick={() => setShowCreateForm(!showCreateForm)}
            style={styles.createButton}
          >
            {showCreateForm ? '✖ Cancel' : '+ New Document'}
          </button>
        </div>

        {showCreateForm && (
          <div style={styles.createForm}>
            <form onSubmit={handleCreateDocument}>
              <input
                type="text"
                placeholder="Document title..."
                value={newDocTitle}
                onChange={(e) => setNewDocTitle(e.target.value)}
                style={styles.input}
                autoFocus
              />
              <button type="submit" style={styles.button} disabled={loading}>
                {loading ? 'Creating...' : 'Create Document'}
              </button>
            </form>
          </div>
        )}

        {loading && documents.length === 0 ? (
          <p style={styles.loadingText}>Loading documents...</p>
        ) : documents.length === 0 ? (
          <div style={styles.emptyState}>
            <p style={styles.emptyText}>No documents yet. Create your first document!</p>
          </div>
        ) : (
          <div style={styles.grid}>
            {documents.map(doc => (
              <div 
                key={doc._id} 
                style={styles.card}
                onClick={() => handleOpenDocument(doc)}
              >
                <h3 style={styles.cardTitle}>{doc.title}</h3>
                <p style={styles.cardMeta}>
                  {doc.isPublic ? '🌐 Public' : '🔒 Private'} • 
                  By {doc.owner?.username || 'Unknown'}
                </p>
                <p style={styles.cardDate}>
                  Updated: {new Date(doc.updatedAt).toLocaleDateString()}
                </p>
                <div style={styles.cardFooter}>
                  <span style={styles.version}>v{doc.version}</span>
                  <span style={styles.openLink}>Open →</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const styles = {
  container: {
    minHeight: '100vh',
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '20px'
  },
  loginBox: {
    background: 'white',
    borderRadius: '12px',
    padding: '40px',
    boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
    maxWidth: '400px',
    width: '100%'
  },
  documentList: {
    background: 'white',
    borderRadius: '12px',
    padding: '30px',
    boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
    maxWidth: '1200px',
    width: '100%',
    maxHeight: '90vh',
    overflow: 'auto'
  },
  title: {
    textAlign: 'center',
    color: '#333',
    marginBottom: '10px',
    fontSize: '28px'
  },
  subtitle: {
    textAlign: 'center',
    color: '#666',
    marginBottom: '30px',
    fontSize: '20px'
  },
  formGroup: {
    marginBottom: '15px'
  },
  input: {
    width: '100%',
    padding: '12px',
    fontSize: '16px',
    border: '2px solid #e0e0e0',
    borderRadius: '6px',
    boxSizing: 'border-box',
    transition: 'border-color 0.3s'
  },
  button: {
    width: '100%',
    padding: '12px',
    fontSize: '16px',
    fontWeight: 'bold',
    cursor: 'pointer',
    background: '#667eea',
    color: 'white',
    border: 'none',
    borderRadius: '6px',
    transition: 'background 0.3s'
  },
  testAccounts: {
    marginTop: '30px',
    padding: '15px',
    background: '#f5f5f5',
    borderRadius: '6px'
  },
  testAccountsTitle: {
    fontSize: '14px',
    fontWeight: 'bold',
    marginBottom: '10px',
    color: '#666'
  },
  testAccount: {
    fontSize: '13px',
    color: '#666',
    margin: '5px 0'
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '20px',
    flexWrap: 'wrap'
  },
  headerActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '15px'
  },
  welcomeText: {
    color: '#666',
    fontSize: '14px'
  },
  logoutButton: {
    padding: '8px 16px',
    background: '#f44336',
    color: 'white',
    border: 'none',
    borderRadius: '6px',
    cursor: 'pointer',
    fontSize: '14px'
  },
  actions: {
    marginBottom: '20px'
  },
  createButton: {
    padding: '10px 20px',
    background: '#4CAF50',
    color: 'white',
    border: 'none',
    borderRadius: '6px',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: 'bold'
  },
  createForm: {
    marginBottom: '20px',
    padding: '20px',
    background: '#f9f9f9',
    borderRadius: '8px'
  },
  loadingText: {
    textAlign: 'center',
    color: '#666',
    padding: '40px'
  },
  emptyState: {
    textAlign: 'center',
    padding: '60px 20px'
  },
  emptyText: {
    color: '#999',
    fontSize: '18px'
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
    gap: '20px'
  },
  card: {
    padding: '20px',
    border: '2px solid #e0e0e0',
    borderRadius: '8px',
    cursor: 'pointer',
    transition: 'all 0.3s',
    background: 'white'
  },
  cardTitle: {
    margin: '0 0 10px 0',
    fontSize: '18px',
    color: '#333'
  },
  cardMeta: {
    fontSize: '13px',
    color: '#666',
    margin: '5px 0'
  },
  cardDate: {
    fontSize: '12px',
    color: '#999',
    margin: '10px 0'
  },
  cardFooter: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: '15px',
    paddingTop: '15px',
    borderTop: '1px solid #f0f0f0'
  },
  version: {
    fontSize: '12px',
    color: '#999',
    fontFamily: 'monospace'
  },
  openLink: {
    fontSize: '14px',
    color: '#667eea',
    fontWeight: 'bold'
  },
  editorHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '15px 20px',
    background: '#667eea',
    color: 'white',
    boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
  },
  backButton: {
    padding: '8px 16px',
    background: 'rgba(255,255,255,0.2)',
    color: 'white',
    border: 'none',
    borderRadius: '6px',
    cursor: 'pointer',
    fontSize: '14px'
  },
  docTitle: {
    margin: 0,
    fontSize: '20px',
    flex: 1,
    textAlign: 'center'
  },
  userInfo: {
    fontSize: '14px',
    display: 'flex',
    alignItems: 'center',
    gap: '10px'
  }
};

export default App;