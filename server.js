require('dotenv').config();
// Initialize database (loads models and runs sequelize.authenticate in database/models/index.js)
const db = require('./database/models');
const express = require('express');
const cors = require('cors');
const auditLogRoutes = require('./routes/auditLogRoutes');
const router = require('./routes/index');
const errorHandler = require('./middlewares/global-error-handler.middleware');
const notFoundHandler = require('./middlewares/global-route-not-found.middleware');
const app = express();
app.use(cors());
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use('/audit-logs', auditLogRoutes);
app.use('/api', router);
app.use(notFoundHandler);
app.use(errorHandler);
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});