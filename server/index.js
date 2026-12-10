// AI Export Lead Agent - Backend Server
const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const db = require('./db');
const leadsRoutes = require('./routes/leads');
const analysisRoutes = require('./routes/analysis');
const emailRoutes = require('./routes/email');
const settingsRoutes = require('./routes/settings');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Serve static files from client dist if exists
const clientDistPath = path.join(__dirname, '..', 'client', 'dist');
if (require('fs').existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
}

// API Routes
app.use('/api/leads', leadsRoutes);
app.use('/api/analysis', analysisRoutes);
app.use('/api/email', emailRoutes);
app.use('/api/settings', settingsRoutes);

// Root API info
app.get('/api', (req, res) => {
  res.json({
    name: 'AI Export Lead Agent API',
    version: '1.0.0',
    endpoints: {
      leads: '/api/leads',
      analysis: '/api/analysis',
      email: '/api/email',
      settings: '/api/settings',
      stats: '/api/settings/stats/overview'
    }
  });
});

// Catch all for client-side routing
app.get('*', (req, res) => {
  const indexPath = path.join(clientDistPath, 'index.html');
  if (require('fs').existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.json({
      message: 'AI Export Lead Agent Backend API',
      status: 'Client not built yet. Build the client in /client directory to serve frontend.',
      api_docs: 'Visit /api for available endpoints'
    });
  }
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Server Error:', err);
  res.status(500).json({ success: false, error: err.message });
});

// Initialize database and start server
async function startServer() {
  try {
    await db.initDatabase();
    console.log('✅ Database initialized');
    
    app.listen(PORT, () => {
      console.log('');
      console.log('╔══════════════════════════════════════════════╗');
      console.log('║   AI Export Lead Agent - Backend Server      ║');
      console.log('╠══════════════════════════════════════════════╣');
      console.log(`║   Server running on http://localhost:${PORT}    ║`);
      console.log('║   API available at http://localhost:' + PORT + '/api  ║');
      console.log('╚══════════════════════════════════════════════╝');
      console.log('');
    });
  } catch (err) {
    console.error('❌ Failed to start server:', err);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\nShutting down gracefully...');
  db.closeDatabase();
  process.exit(0);
});

process.on('exit', () => {
  db.closeDatabase();
});

startServer();
