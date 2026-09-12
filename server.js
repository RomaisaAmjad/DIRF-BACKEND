require('dotenv').config();
// Initialize database (loads models and runs sequelize.authenticate in database/models/index.js)
const db = require('./database/models');
const app = require('./app');

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});