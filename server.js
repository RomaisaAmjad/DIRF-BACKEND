'use strict';

const path = require('path');
// Load environment variables exactly once at the top of server.js using an absolute path
require('dotenv').config({ path: path.join(__dirname, '.env') });

const db = require('./database/models');
const app = require('./app');

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    await db.sequelize.authenticate();
    console.log('DB connected');

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start server - Database connection error:', err.message);
    process.exit(1);
  }
}

startServer();
